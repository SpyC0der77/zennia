const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const storeModule = import(pathToFileURL(path.join(__dirname, "../payload/content/easels/store.sys.mjs")).href);

const DIR = "/store";
const INDEX = `${DIR}/index.json`;
const PNG = new Uint8Array([137, 80, 78, 71]);

// An in-memory stand-in for the IOUtils calls the store makes. Writes can be slowed
// down and counted, so the serialization test can see whether two writes overlap.
function fakeIO({ delay = 0 } = {}) {
  const files = new Map();
  const folders = new Set();
  const tracker = { active: 0, maxActive: 0 };
  const pause = () => new Promise((resolve) => setTimeout(resolve, delay));
  async function busy(work) {
    tracker.active++;
    tracker.maxActive = Math.max(tracker.maxActive, tracker.active);
    try {
      await pause();
      return work();
    } finally {
      tracker.active--;
    }
  }
  const io = {
    files,
    folders,
    tracker,
    async exists(file) {
      return files.has(file) || [...files.keys()].some((key) => key.startsWith(`${file}/`));
    },
    async read(file) {
      if (!files.has(file)) throw new Error(`NotFound ${file}`);
      return files.get(file);
    },
    async getChildren(folder) {
      return [...files.keys()].filter((key) => key.startsWith(`${folder}/`) && !key.slice(folder.length + 1).includes("/"));
    },
    async readJSON(file) {
      if (!files.has(file)) throw new Error(`NotFound ${file}`);
      return JSON.parse(files.get(file));
    },
    writeJSON(file, value) {
      return busy(() => files.set(file, JSON.stringify(value)));
    },
    write(file, bytes) {
      return busy(() => files.set(file, bytes));
    },
    async makeDirectory(folder) {
      folders.add(folder);
    },
    async remove(target, { recursive = false, ignoreAbsent = false } = {}) {
      const matches = [...files.keys()].filter((key) => key === target || (recursive && key.startsWith(`${target}/`)));
      if (!matches.length && !ignoreAbsent) throw new Error(`NotFound ${target}`);
      for (const key of matches) files.delete(key);
    },
  };
  return io;
}

async function harness(options = {}) {
  const io = options.io ?? fakeIO();
  let clock = 1000;
  let ids = 0;
  const notices = [];
  const logs = [];
  const { createEaselStore } = await storeModule;
  const store = createEaselStore({
    io,
    dir: DIR,
    now: () => ++clock,
    uuid: () => `id${++ids}`,
    notify: (topic, data) => notices.push([topic, data]),
    log: (...args) => logs.push(args),
  });
  return { io, store, notices, logs };
}


test("create and list show the most recently updated easel first", async () => {
  const { store } = await harness();
  const a = await store.create("Alpha");
  const b = await store.create("Beta");
  assert.deepEqual((await store.list()).map((easel) => easel.title), ["Beta", "Alpha"]);
  await store.rename(a.id, "Alpha renamed");
  const listed = await store.list();
  assert.deepEqual(listed.map((easel) => easel.id), [a.id, b.id]);
  assert.equal(listed[0].itemCount, 0);
  assert.equal(await store.lastUsedId(), null);
});

test("blank titles fall back to the default name", async () => {
  const { store } = await harness();
  assert.equal((await store.create()).title, "Untitled Easel");
  assert.equal((await store.create("   ")).title, "Untitled Easel");
});

test("get returns a copy that callers cannot use to change the stored easel", async () => {
  const { store } = await harness();
  const easel = await store.create("Copy");
  const copy = await store.get(easel.id);
  copy.title = "Changed outside";
  copy.items.push({ id: "fake" });
  const stored = await store.get(easel.id);
  assert.equal(stored.title, "Copy");
  assert.equal(stored.items.length, 0);
  assert.equal(await store.get("missing"), null);
});

test("items get ids, cascading z order and defaults; PNG bytes set image versioning", async () => {
  const { store, io } = await harness();
  const easel = await store.create("Board");
  const plain = await store.addItem(easel.id, { kind: "note", text: "hello", x: 5 });
  assert.equal(plain.id, "id2");
  assert.equal(plain.z, 1);
  assert.equal(plain.imageVersion, 0);
  assert.equal(plain.capturedAt, null);
  assert.equal(plain.kind, "note");
  assert.equal(plain.w, 320);
  assert.equal(plain.stale, false);

  const shot = await store.addItem(easel.id, { kind: "snapshot", sourceUrl: "https://a.test/", region: { x: 1, y: 2, w: 3, h: 4, viewportW: 100, viewportH: 80 } }, PNG);
  assert.equal(shot.z, 2);
  assert.equal(shot.imageVersion, 1);
  assert.notEqual(shot.capturedAt, null);
  assert.equal(io.files.get(`${DIR}/${easel.id}/${shot.id}.png`), PNG);
  assert.equal(store.imagePath(easel.id, shot.id), `${DIR}/${easel.id}/${shot.id}.png`);

  const again = await store.setImage(easel.id, shot.id, new Uint8Array([9]));
  assert.equal(again.imageVersion, 2);
  assert.ok(again.capturedAt >= shot.capturedAt);
  assert.equal(io.files.get(store.imagePath(easel.id, shot.id, again.imageFileVersion))[0], 9);
  assert.equal(io.files.has(store.imagePath(easel.id, shot.id)), false);
});

test("failed image index commit preserves the old image and a retry publishes the replacement", async () => {
  const { store, io, notices } = await harness();
  const easel = await store.create("Refresh");
  const item = await store.addItem(easel.id, {}, PNG);
  const oldPath = store.imagePath(easel.id, item.id);
  const writeJSON = io.writeJSON;
  io.writeJSON = async () => { throw new Error("index write failed"); };
  notices.length = 0;
  await assert.rejects(store.setImage(easel.id, item.id, new Uint8Array([9])), /index write failed/);
  const unchanged = (await store.get(easel.id)).items[0];
  assert.equal(unchanged.imageVersion, item.imageVersion);
  assert.equal(unchanged.imageFileVersion, undefined);
  assert.deepEqual(io.files.get(oldPath), PNG);
  assert.deepEqual(notices, []);
  const reopened = await harness({ io });
  assert.equal((await reopened.store.get(easel.id)).items[0].imageFileVersion, undefined);

  io.writeJSON = writeJSON;
  const updated = await store.setImage(easel.id, item.id, new Uint8Array([8]));
  assert.equal(updated.imageFileVersion, 2);
  assert.equal(io.files.get(store.imagePath(easel.id, item.id, updated.imageFileVersion))[0], 8);
  assert.equal(io.files.has(oldPath), false);
  assert.deepEqual(notices, [["zennia-easels-changed", easel.id]]);
  const updatedPath = store.imagePath(easel.id, item.id, updated.imageFileVersion);
  io.writeJSON = async () => { throw new Error("index write failed"); };
  await assert.rejects(store.setImage(easel.id, item.id, new Uint8Array([7])), /index write failed/);
  assert.equal(io.files.get(updatedPath)[0], 8);
  assert.equal((await store.get(easel.id)).items[0].imageFileVersion, 2);
  io.writeJSON = writeJSON;
  await store.removeItem(easel.id, item.id);
  assert.equal(io.files.has(updatedPath), false);
});

test("setImage clears a stale flag and an item cannot overwrite store-owned fields", async () => {
  const { store } = await harness();
  const easel = await store.create("Live");
  const item = await store.addItem(easel.id, { kind: "live" }, PNG);
  const stale = await store.updateItem(easel.id, item.id, { stale: true, imageVersion: 99, capturedAt: 1, id: "other" });
  assert.equal(stale.stale, true);
  assert.equal(stale.imageVersion, 1);
  assert.equal(stale.id, item.id);
  assert.notEqual(stale.capturedAt, 1);
  const refreshed = await store.setImage(easel.id, item.id, PNG);
  assert.equal(refreshed.stale, false);
  assert.equal(refreshed.imageVersion, 2);
});

test("queued live refreshes do not change an item converted to a snapshot", async () => {
  const { store, io, notices } = await harness();
  const easel = await store.create("Live");
  const item = await store.addItem(easel.id, { kind: "live" }, PNG);
  const conversion = store.updateItem(easel.id, item.id, { kind: "snapshot", stale: false });
  const refresh = store.setImage(easel.id, item.id, new Uint8Array([9]), { requireLive: true });
  const stale = store.updateItem(easel.id, item.id, { stale: true }, { requireLive: true });
  await conversion;
  notices.length = 0;
  assert.equal(await refresh, null);
  assert.equal(await stale, null);
  const saved = (await store.get(easel.id)).items[0];
  assert.equal(saved.kind, "snapshot");
  assert.equal(saved.stale, false);
  assert.equal(saved.imageVersion, item.imageVersion);
  assert.deepEqual(io.files.get(store.imagePath(easel.id, item.id)), PNG);
  assert.equal(io.files.has(store.imagePath(easel.id, item.id, 2)), false);
  assert.deepEqual(notices, []);

  await store.updateItem(easel.id, item.id, { kind: "live" });
  assert.equal((await store.updateItem(easel.id, item.id, { stale: true }, { requireLive: true })).stale, true);
  assert.equal((await store.setImage(easel.id, item.id, PNG, { requireLive: true })).stale, false);
});

test("updateItem and removeItem change only their item; removeItem deletes its PNG", async () => {
  const { store, io } = await harness();
  const easel = await store.create("Edit");
  const first = await store.addItem(easel.id, { x: 1 }, PNG);
  const second = await store.addItem(easel.id, { x: 2 });
  await store.updateItem(easel.id, second.id, { x: 50, y: 60, text: "moved" });
  const loaded = await store.get(easel.id);
  assert.equal(loaded.items.find((item) => item.id === second.id).x, 50);
  assert.equal(loaded.items.find((item) => item.id === first.id).x, 1);
  await store.removeItem(easel.id, first.id);
  assert.equal((await store.get(easel.id)).items.length, 1);
  assert.equal(io.files.has(`${DIR}/${easel.id}/${first.id}.png`), false);
  assert.equal(await store.updateItem(easel.id, "missing", { x: 1 }), null);
  assert.equal(await store.removeItem(easel.id, "missing"), null);
});

test("drawn items keep their colour, font size and stroke points; captures default to none", async () => {
  const { store } = await harness();
  const easel = await store.create("Draw");
  const shot = await store.addItem(easel.id, { kind: "snapshot" }, PNG);
  assert.equal(shot.color, "");
  assert.equal(shot.fontSize, 0);
  assert.equal(shot.points, null);
  const stroke = await store.addItem(easel.id, {
    kind: "draw", x: 10, y: 20, w: 100, h: 50, color: "red", points: [[0, 0], [0.5, 1], [1, 0.25]],
  });
  const text = await store.addItem(easel.id, { kind: "text", text: "Title", color: "ink", fontSize: 20 });
  await store.updateItem(easel.id, stroke.id, { color: "blue" });
  const loaded = await store.get(easel.id);
  const savedStroke = loaded.items.find((item) => item.id === stroke.id);
  assert.equal(savedStroke.color, "blue");
  assert.deepEqual(savedStroke.points, [[0, 0], [0.5, 1], [1, 0.25]]);
  assert.equal(loaded.items.find((item) => item.id === text.id).fontSize, 20);
});

test("removing an easel deletes its item images and its folder contents", async () => {
  const { store, io } = await harness();
  const easel = await store.create("Doomed");
  await store.addItem(easel.id, {}, PNG);
  await store.addItem(easel.id, {}, PNG);
  await store.remove(easel.id);
  assert.equal(await store.get(easel.id), null);
  assert.deepEqual([...io.files.keys()].filter((key) => key.startsWith(`${DIR}/${easel.id}/`)), []);
  assert.deepEqual((await store.list()), []);
});

test("committed item and easel removals notify even if image cleanup fails", async () => {
  const { store, io, notices } = await harness();
  const easel = await store.create("Cleanup");
  const item = await store.addItem(easel.id, {}, PNG);
  io.remove = async () => { throw new Error("cleanup failed"); };

  notices.length = 0;
  await assert.rejects(store.removeItem(easel.id, item.id), /cleanup failed/);
  assert.deepEqual((await store.get(easel.id)).items, []);
  assert.deepEqual(notices, [["zennia-easels-changed", easel.id]]);

  notices.length = 0;
  await assert.rejects(store.remove(easel.id), /cleanup failed/);
  assert.equal(await store.get(easel.id), null);
  assert.deepEqual(notices, [["zennia-easels-changed", easel.id]]);
});

test("lastUsed points at an existing easel and forgets an easel that was removed", async () => {
  const { store } = await harness();
  const easel = await store.create("Recent");
  await store.setLastUsed(easel.id);
  assert.equal(await store.lastUsedId(), easel.id);
  await store.remove(easel.id);
  assert.equal(await store.lastUsedId(), null);
  await store.setLastUsed("missing");
  assert.equal(await store.lastUsedId(), null);
});

test("concurrent writes are serialized and all land in the saved index", async () => {
  const io = fakeIO({ delay: 2 });
  const { store } = await harness({ io });
  const easel = await store.create("Busy");
  const results = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    store.addItem(easel.id, { x: index }, PNG)));
  assert.equal(io.tracker.maxActive, 1);
  assert.equal(new Set(results.map((item) => item.id)).size, 6);
  const saved = JSON.parse(io.files.get(INDEX));
  assert.equal(saved.easels[0].items.length, 6);
  assert.equal((await store.get(easel.id)).items.length, 6);
});

test("a failed write does not stop later queued writes", async () => {
  const { store } = await harness();
  const easel = await store.create("Recover");
  await assert.rejects(store.addItem("missing", {}), /No easel/);
  const item = await store.addItem(easel.id, { kind: "note" });
  assert.equal((await store.get(easel.id)).items[0].id, item.id);
});

test("a missing index starts empty and the first write creates it", async () => {
  const { store, io } = await harness();
  assert.deepEqual(await store.list(), []);
  assert.equal(io.files.has(INDEX), false);
  await store.create("First");
  const saved = JSON.parse(io.files.get(INDEX));
  assert.equal(saved.version, 1);
  assert.equal(saved.easels[0].title, "First");
});

test("a corrupt index is reported and preserved across failed reads and writes", async () => {
  const io = fakeIO();
  io.files.set(INDEX, "{not json");
  const { store, logs } = await harness({ io });
  await assert.rejects(store.list(), SyntaxError);
  assert.equal(logs.length, 1);
  await assert.rejects(store.create("Would overwrite the index"), SyntaxError);
  assert.equal(io.files.get(INDEX), "{not json");
});

test("an index without an easels list counts as corrupt", async () => {
  const io = fakeIO();
  io.files.set(INDEX, JSON.stringify({ version: 1 }));
  const { store, logs } = await harness({ io });
  await assert.rejects(store.list(), /no easels list/);
  assert.equal(logs.length, 1);
});

test("every easel mutation notifies once with the easel id, and reads do not", async () => {
  const { store, notices } = await harness();
  const easel = await store.create("Notify");
  await store.rename(easel.id, "Renamed");
  const item = await store.addItem(easel.id, {}, PNG);
  await store.updateItem(easel.id, item.id, { x: 3 });
  await store.setImage(easel.id, item.id, PNG);
  await store.removeItem(easel.id, item.id);
  await store.remove(easel.id);
  assert.deepEqual(notices.map(([topic, id]) => [topic, id]), Array(7).fill(["zennia-easels-changed", easel.id]));
  const before = notices.length;
  await store.list();
  await store.get(easel.id);
  await store.setLastUsed(easel.id);
  await store.updateItem("missing", "missing", {});
  assert.equal(notices.length, before);
});

test("easel mutations bump the updated time from the injected clock", async () => {
  const { store } = await harness();
  const easel = await store.create("Clock");
  const renamed = await store.rename(easel.id, "Clock 2");
  assert.ok(renamed.updated > easel.updated);
  const added = await store.addItem(easel.id, {});
  assert.ok((await store.get(easel.id)).updated > renamed.updated);
  assert.ok(added.id);
});

test("updateEasel changes only the title style and title", async () => {
  const { store } = await harness();
  const easel = await store.create("Style");
  const updated = await store.updateEasel(easel.id, { titleSize: 56, titleFont: "serif", items: [{ id: "x" }], title: "  New  " });
  assert.equal(updated.titleSize, 56);
  assert.equal(updated.titleFont, "serif");
  assert.equal(updated.title, "New");
  assert.deepEqual(updated.items, []);
  assert.equal(await store.updateEasel("missing", { titleSize: 1 }), null);
});

test("removeItems keeps image files for undo, restoreItems brings them back and prune clears the rest", async () => {
  const { store, io } = await harness();
  const easel = await store.create("Undo");
  const a = await store.addItem(easel.id, { x: 1 }, PNG);
  const b = await store.addItem(easel.id, { x: 2 }, PNG);
  const before = (await store.get(easel.id)).items;
  await store.removeItems(easel.id, [a.id, b.id]);
  assert.deepEqual((await store.get(easel.id)).items, []);
  assert.equal(io.files.has(store.imagePath(easel.id, a.id)), true);
  assert.equal(await store.removeItems(easel.id, ["missing"]), null);

  const restored = await store.restoreItems(easel.id, before);
  assert.deepEqual(restored.map((item) => item.id), [a.id, b.id]);
  await store.removeItems(easel.id, [b.id]);
  assert.equal(await store.prune(easel.id), 1);
  assert.equal(io.files.has(store.imagePath(easel.id, a.id)), true);
  assert.equal(io.files.has(store.imagePath(easel.id, b.id)), false);
});

test("restoreItems keeps the current image bookkeeping of items that still exist", async () => {
  const { store } = await harness();
  const easel = await store.create("Refresh undo");
  const item = await store.addItem(easel.id, { x: 1 }, PNG);
  const before = (await store.get(easel.id)).items;
  await store.updateItem(easel.id, item.id, { x: 99 });
  await store.setImage(easel.id, item.id, PNG);
  const [restored] = await store.restoreItems(easel.id, before);
  assert.equal(restored.x, 1);
  assert.equal(restored.imageVersion, 2);
  assert.equal(restored.imageFileVersion, 2);
});

test("updateItems patches several items in one write and ignores store-owned fields", async () => {
  const { store, notices } = await harness();
  const easel = await store.create("Group");
  const a = await store.addItem(easel.id, { x: 1 });
  const b = await store.addItem(easel.id, { x: 2 });
  notices.length = 0;
  const items = await store.updateItems(easel.id, [{ id: a.id, x: 10, imageVersion: 5 }, { id: b.id, color: "red" }, { id: "missing", x: 3 }]);
  assert.equal(items.find((item) => item.id === a.id).x, 10);
  assert.equal(items.find((item) => item.id === a.id).imageVersion, 0);
  assert.equal(items.find((item) => item.id === b.id).color, "red");
  assert.equal(notices.length, 1);
  assert.equal(await store.updateItems(easel.id, [{ id: "missing", x: 1 }]), null);
});

test("copyItems duplicates items with their images, offset and stacked on top, across easels too", async () => {
  const { store, io } = await harness();
  const from = await store.create("From");
  const to = await store.create("To");
  const shot = await store.addItem(from.id, { x: 5, y: 5, w: 100, h: 50 }, PNG);
  const note = await store.addItem(from.id, { kind: "text", text: "hi", x: 0, y: 0 });
  const copies = await store.copyItems(from.id, [note.id, shot.id], from.id, { dx: 20, dy: -10 });
  assert.equal(copies.length, 2);
  assert.deepEqual(copies.map((item) => [item.x, item.y, item.z]), [[25, 0, 3], [20, 0, 4]]);
  assert.notEqual(copies[0].id, shot.id);
  assert.deepEqual(io.files.get(store.imagePath(from.id, copies[0].id)), PNG);

  // A cut item is no longer on its board but can still be pasted from its record.
  const record = (await store.get(from.id)).items.find((item) => item.id === shot.id);
  await store.removeItems(from.id, [shot.id]);
  const [pasted] = await store.copyItems(from.id, [record], to.id);
  assert.equal(pasted.z, 1);
  assert.deepEqual(io.files.get(store.imagePath(to.id, pasted.id)), PNG);
  await assert.rejects(store.copyItems(from.id, [note.id], "missing"), /No such easel/);
});

test("findFreeSpot centres on the anchor and steps clear of existing items", async () => {
  const { findFreeSpot } = await storeModule;
  assert.deepEqual(findFreeSpot([], 100, 50, { x: 300, y: 200 }), { x: 250, y: 175 });
  const taken = [{ x: 240, y: 165, w: 120, h: 70 }];
  const spot = findFreeSpot(taken, 100, 50, { x: 300, y: 200 });
  const overlaps = spot.x < 240 + 120 + 24 && spot.x + 100 > 240 - 24 && spot.y < 165 + 70 + 24 && spot.y + 50 > 165 - 24;
  assert.equal(overlaps, false);
  assert.ok(spot.x >= 0 && spot.y >= 0);
});

test("the module imports without touching IOUtils, PathUtils or Services", async () => {
  const mod = await storeModule;
  assert.equal(typeof mod.EaselStore.list, "function");
  assert.equal(typeof mod.EaselStore.imagePath, "function");
});
