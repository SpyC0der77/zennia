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
  "color", "fontSize", "points",
];
const ITEM_DEFAULTS = {
  kind: "snapshot", x: 0, y: 0, w: 320, h: 240, z: 0, sourceUrl: "", sourceTitle: "",
  region: null, text: "", stale: false, color: "", fontSize: 0, points: null,
};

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
  "setImage", "imagePath", "lastUsedId", "setLastUsed",
];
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
