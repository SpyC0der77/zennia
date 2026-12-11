/* Easel storage: index.json holds every board and its item geometry, and each
   captured image is one PNG beside it. All reads and writes run through one queue,
   so a capture and a live refresh cannot interleave their writes to index.json. */

const VERSION = 1;
const TOPIC = "zennia-easels-changed";
const DEFAULT_TITLE = "Untitled Easel";
// Fields a caller may set. Ids, versions and capture times are owned by the store.
// Drawn items (text, ellipse, rect, arrow, draw) add a palette colour name, a font size for
// text, and stroke points as fractions of the item's box, so resizing scales the drawing.
const EDITABLE = [
  "kind", "x", "y", "w", "h", "z", "sourceUrl", "sourceTitle", "region", "text", "stale",
  "color", "fontSize", "fontFamily", "points", "docRect",
];
const ITEM_DEFAULTS = {
  kind: "snapshot", x: 0, y: 0, w: 320, h: 240, z: 0, sourceUrl: "", sourceTitle: "",
  region: null, text: "", stale: false, color: "", fontSize: 0, fontFamily: "", points: null, docRect: null,
};
// Easel fields a caller may set besides its title: the title's size step and typeface.
const EASEL_EDITABLE = ["titleSize", "titleFont"];
// Image bookkeeping the store owns. Undo restores geometry and content but keeps these current,
// so a live refresh that happened after the undo point is not rolled back to a deleted file.
const IMAGE_FIELDS = ["imageVersion", "imageFileVersion", "capturedAt"];

export function createEaselStore({
  io,
  dir,
  notify = () => {},
  now = () => Date.now(),
  uuid = () => globalThis.crypto.randomUUID(),
  join = (...parts) => parts.join("/"),
  log = (...args) => console.error(...args),
}) {
  const indexPath = join(dir, "index.json");
  let index = null;
  let queue = Promise.resolve();

  // A failed task must not stop later tasks, so the queue swallows its rejection.
  function serialize(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  async function load() {
    if (!index) index = await readIndex();
    return index;
  }

  async function readIndex() {
    try {
      if (!(await io.exists(indexPath))) return { version: VERSION, easels: [], lastUsed: null };
      const data = await io.readJSON(indexPath);
      if (!Array.isArray(data?.easels)) throw new Error("index.json has no easels list");
      return {
        version: VERSION,
        easels: data.easels.filter(isEasel).map((easel) => ({
          ...easel,
          items: Array.isArray(easel.items) ? easel.items.filter((item) => item && typeof item.id === "string") : [],
        })),
        lastUsed: typeof data.lastUsed === "string" ? data.lastUsed : null,
      };
    } catch (error) {
      log("[Zennia] Could not read the Easels index", error);
      throw error;
    }
  }

  async function commit(data) {
    await io.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
    await io.writeJSON(indexPath, data, { tmpPath: `${indexPath}.tmp` });
    index = data;
  }

  // A task edits a copy of the index. It returns null when nothing changed, or
  // { result, easelId, after } to commit, optionally run a file step after the
  // commit, and notify observers about that easel.
  function mutate(task) {
    return serialize(async () => {
      const next = clone(await load());
      const change = await task(next);
      if (!change) return null;
      await commit(next);
      try {
        if (change.after) await change.after();
      } finally {
        if (change.easelId) notify(TOPIC, change.easelId);
      }
      return change.result;
    });
  }

  const touch = (easel) => {
    easel.updated = now();
  };

  async function writeImage(easelId, itemId, png, version = 0) {
    const folder = join(dir, easelId);
    await io.makeDirectory(folder, { createAncestors: true, ignoreExisting: true });
    const path = imagePath(easelId, itemId, version);
    await io.write(path, png, { tmpPath: `${path}.tmp` });
  }

  function imagePath(easelId, itemId, version = 0) {
    return join(dir, easelId, version ? `${itemId}-${version}.png` : `${itemId}.png`);
  }

  return {
    imagePath,

    list() {
      return serialize(async () => {
        const { easels } = await load();
        return easels
          .map((easel) => ({
            id: easel.id,
            title: easel.title,
            created: easel.created,
            updated: easel.updated,
            itemCount: easel.items.length,
          }))
          .sort((a, b) => b.updated - a.updated || b.created - a.created);
      });
    },

    get(easelId) {
      return serialize(async () => {
        const easel = findEasel(await load(), easelId);
        return easel ? clone(easel) : null;
      });
    },

    create(title = DEFAULT_TITLE) {
      return mutate((data) => {
        const time = now();
        const easel = { id: uuid(), title: cleanTitle(title), created: time, updated: time, items: [] };
        data.easels.unshift(easel);
        return { result: clone(easel), easelId: easel.id };
      });
    },

    rename(easelId, title) {
      return mutate((data) => {
        const easel = findEasel(data, easelId);
        if (!easel) return null;
        easel.title = cleanTitle(title);
        touch(easel);
        return { result: clone(easel), easelId };
      });
    },

    remove(easelId) {
      return mutate((data) => {
        if (!findEasel(data, easelId)) return null;
        data.easels = data.easels.filter((easel) => easel.id !== easelId);
        if (data.lastUsed === easelId) data.lastUsed = null;
        return {
          result: true,
          easelId,
          after: () => io.remove(join(dir, easelId), { recursive: true, ignoreAbsent: true }),
        };
      });
    },

    addItem(easelId, item = {}, png = null) {
      return mutate(async (data) => {
        const easel = findEasel(data, easelId);
        if (!easel) throw new Error(`No easel ${easelId}`);
        const time = now();
        const itemId = uuid();
        const record = {
          ...ITEM_DEFAULTS,
          ...pick(item),
          id: itemId,
          z: easel.items.reduce((top, existing) => Math.max(top, existing.z ?? 0), 0) + 1,
          imageVersion: png ? 1 : 0,
          capturedAt: png ? time : null,
        };
        if (png) await writeImage(easelId, itemId, png);
        easel.items.push(record);
        touch(easel);
        return { result: clone(record), easelId };
      });
    },

    updateItem(easelId, itemId, patch = {}, { requireLive = false } = {}) {
      return mutate((data) => {
        const found = findItem(data, easelId, itemId);
        if (!found || (requireLive && found.item.kind !== "live")) return null;
        Object.assign(found.item, pick(patch));
        touch(found.easel);
        return { result: clone(found.item), easelId };
      });
    },

    // Changes the easel's own fields (the title style); ignores anything else.
    updateEasel(easelId, patch = {}) {
      return mutate((data) => {
        const easel = findEasel(data, easelId);
        if (!easel) return null;
        for (const key of EASEL_EDITABLE) if (key in patch) easel[key] = patch[key];
        if ("title" in patch) easel.title = cleanTitle(patch.title);
        touch(easel);
        return { result: clone(easel), easelId };
      });
    },

    // Removes items from the board but keeps their image files, so an undo can bring them back.
    // prune() deletes the files nothing refers to once the board closes.
    removeItems(easelId, itemIds) {
      const ids = new Set(itemIds);
      return mutate((data) => {
        const easel = findEasel(data, easelId);
        if (!easel || !easel.items.some((item) => ids.has(item.id))) return null;
        easel.items = easel.items.filter((item) => !ids.has(item.id));
        touch(easel);
        return { result: true, easelId };
      });
    },

    // Puts the board's items back to an earlier list (undo and redo). Image bookkeeping of an
    // item that still exists stays current; an item that was removed comes back with its own.
    restoreItems(easelId, items) {
      return mutate((data) => {
        const easel = findEasel(data, easelId);
        if (!easel) return null;
        const current = new Map(easel.items.map((item) => [item.id, item]));
        easel.items = items.filter((item) => item && typeof item.id === "string").map((item) => {
          const record = clone(item);
          const live = current.get(item.id);
          if (live) for (const key of IMAGE_FIELDS) if (key in live) record[key] = live[key];
          return record;
        });
        touch(easel);
        return { result: clone(easel.items), easelId };
      });
    },

    // Changes several items in one write, so a group move or recolour notifies once.
    updateItems(easelId, patches = []) {
      return mutate((data) => {
        const easel = findEasel(data, easelId);
        if (!easel) return null;
        let changed = false;
        for (const { id, ...patch } of patches) {
          const item = easel.items.find((candidate) => candidate.id === id);
          if (!item) continue;
          Object.assign(item, pick(patch));
          changed = true;
        }
        if (!changed) return null;
        touch(easel);
        return { result: clone(easel.items), easelId };
      });
    },

    // Copies items, with their images, into an easel (the same one for duplicate and paste),
    // offset by dx/dy and stacked above everything there. Returns the new items in order.
    // Items are ids in the source easel, or item records copied earlier (a cut item is no
    // longer on its board, but its image file stays until the board is pruned).
    copyItems(fromId, itemsOrIds, toId, { dx = 0, dy = 0 } = {}) {
      return mutate(async (data) => {
        const source = findEasel(data, fromId);
        const target = findEasel(data, toId);
        if (!target) throw new Error("No such easel");
        const picked = itemsOrIds.map((entry) => (typeof entry === "string"
          ? source?.items.find((item) => item.id === entry)
          : entry)).filter((item) => item && typeof item.id === "string");
        if (!picked.length) return null;
        let z = target.items.reduce((top, item) => Math.max(top, item.z ?? 0), 0);
        const copies = [];
        for (const item of picked.sort((a, b) => (a.z ?? 0) - (b.z ?? 0))) {
          const record = { ...clone(item), id: uuid(), x: Math.max(0, item.x + dx), y: Math.max(0, item.y + dy), z: ++z };
          if (item.imageVersion) {
            const bytes = await io.read(imagePath(fromId, item.id, item.imageFileVersion));
            await writeImage(toId, record.id, bytes);
            record.imageVersion = 1;
            delete record.imageFileVersion;
          }
          copies.push(record);
        }
        target.items.push(...copies);
        touch(target);
        return { result: clone(copies), easelId: toId };
      });
    },

    // Deletes image files in an easel's folder that no item refers to any more.
    prune(easelId) {
      return serialize(async () => {
        const easel = findEasel(await load(), easelId);
        if (!easel) return 0;
        const folder = join(dir, easelId);
        if (!(await io.exists(folder))) return 0;
        const keep = new Set(easel.items.filter((item) => item.imageVersion)
          .map((item) => imagePath(easelId, item.id, item.imageFileVersion)));
        let removed = 0;
        for (const path of await io.getChildren(folder)) {
          if (!path.endsWith(".png") || keep.has(path)) continue;
          try {
            await io.remove(path, { ignoreAbsent: true });
            removed++;
          } catch (error) {
            log("[Zennia] Could not remove an unused Easel image", error);
          }
        }
        return removed;
      });
    },

    removeItem(easelId, itemId) {
      return mutate((data) => {
        const found = findItem(data, easelId, itemId);
        if (!found) return null;
        found.easel.items = found.easel.items.filter((item) => item.id !== itemId);
        touch(found.easel);
        return {
          result: true,
          easelId,
          after: () => io.remove(imagePath(easelId, itemId, found.item.imageFileVersion), { ignoreAbsent: true }),
        };
      });
    },

    setImage(easelId, itemId, png, { requireLive = false } = {}) {
      return mutate(async (data) => {
        const found = findItem(data, easelId, itemId);
        if (!found || (requireLive && found.item.kind !== "live")) return null;
        const previousPath = imagePath(easelId, itemId, found.item.imageFileVersion);
        const version = (found.item.imageVersion ?? 0) + 1;
        // Keep the current image intact until the index points to the replacement.
        await writeImage(easelId, itemId, png, version);
        found.item.imageVersion = version;
        found.item.imageFileVersion = version;
        found.item.capturedAt = now();
        found.item.stale = false;
        touch(found.easel);
        return {
          result: clone(found.item), easelId,
          after: async () => {
            try {
              await io.remove(previousPath, { ignoreAbsent: true });
            } catch (error) {
              log("[Zennia] Could not remove the previous Easel image", error);
            }
          },
        };
      });
    },

    lastUsedId() {
      return serialize(async () => {
        const data = await load();
        return findEasel(data, data.lastUsed)?.id ?? null;
      });
    },

    setLastUsed(easelId) {
      return mutate((data) => {
        data.lastUsed = easelId ?? null;
        return { result: null };
      });
    },
  };
}

// The browser's store, created on first use so importing this module touches nothing.
let instance = null;
function browserStore() {
  instance ??= createEaselStore({
    io: IOUtils,
    dir: PathUtils.join(PathUtils.profileDir, "zennia-easels"),
    join: (...parts) => PathUtils.join(...parts),
    notify: (topic, data) => Services.obs.notifyObservers(null, topic, data),
    uuid: () => crypto.randomUUID(),
  });
  return instance;
}

const METHODS = [
  "list", "get", "create", "rename", "remove", "addItem", "updateItem", "removeItem",
  "setImage", "imagePath", "lastUsedId", "setLastUsed", "updateEasel", "removeItems",
  "restoreItems", "copyItems", "prune", "updateItems",
];

// Finds a free spot for a w×h box near an anchor point (the box's preferred centre): the first
// place on a widening ring around it that keeps a gap from every item. Placement in Arc avoids
// covering what is already on the board, so new captures and pastes never land on top.
export function findFreeSpot(items, w, h, anchor, { gap = 24, step = 40, rings = 30 } = {}) {
  const boxes = items.map((item) => ({ x: item.x - gap, y: item.y - gap, w: item.w + gap * 2, h: item.h + gap * 2 }));
  const fits = (x, y) => x >= 0 && y >= 0 && !boxes.some((box) =>
    x < box.x + box.w && x + w > box.x && y < box.y + box.h && y + h > box.y);
  const start = { x: Math.round(anchor.x - w / 2), y: Math.round(anchor.y - h / 2) };
  for (let ring = 0; ring <= rings; ring++) {
    const candidates = [];
    for (let i = -ring; i <= ring; i++) {
      for (const [cx, cy] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
        candidates.push({ x: start.x + cx * step, y: start.y + cy * step, d: Math.hypot(cx, cy) });
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    for (const spot of candidates) if (fits(spot.x, spot.y)) return { x: spot.x, y: spot.y };
  }
  return { x: Math.max(0, start.x), y: Math.max(0, start.y) };
}
export const EaselStore = Object.freeze(Object.fromEntries(METHODS.map((name) =>
  [name, (...args) => browserStore()[name](...args)])));

function isEasel(value) {
  return !!value && typeof value === "object" && typeof value.id === "string";
}

function findEasel(data, easelId) {
  return data.easels.find((easel) => easel.id === easelId) ?? null;
}

function findItem(data, easelId, itemId) {
  const easel = findEasel(data, easelId);
  const item = easel?.items.find((candidate) => candidate.id === itemId);
  return item ? { easel, item } : null;
}

function pick(source) {
  const out = {};
  for (const key of EDITABLE) if (key in source) out[key] = source[key];
  return out;
}

function cleanTitle(title) {
  return String(title ?? "").trim() || DEFAULT_TITLE;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
