"use strict";

// Easels page: the gallery (no ?id=) or one board (?id=). Store data reaches the DOM only through
// textContent and attributes, so titles and URLs captured from pages are never parsed as markup.

const STORE_URL = "chrome://zennia/content/easels/store.sys.mjs";
const CHANGED_TOPIC = "zennia-easels-changed";
const REFRESH_TOPIC = "zennia-easels-refresh";
const MIN_W = 80;
const MIN_H = 60;
const SURFACE_MIN_W = 4000;
const SURFACE_MIN_H = 3000;
const SURFACE_PAD = 600;
const NOTE_SAVE_DELAY = 400;
const RENDER_DELAY = 100;
const TICK_INTERVAL = 30000;
const ERROR_VISIBLE_MS = 6000;
const PASTE_MAX_W = 480;
// Height of the caption under an image item; item heights include it, so the image keeps its shape.
const CAPTION_H = 30;
const NOTE_SIZE = { w: 240, h: 180 };
const LINK_SIZE = { w: 280, h: 120 };
const KIND_NAMES = { snapshot: "Snapshot", live: "Live capture", link: "Link" };

const byId = id => document.getElementById(id);
// Filled in boot(): in an XHTML page a deferred script can run before the body is parsed.
const ui = {};

let EaselStore = null;
let errorTimer = 0;

const state = {
  view: "",
  easelId: "",
  easel: null,
  selectedId: "",
  gesture: null,
  renderPending: false,
  boardToken: 0,
  galleryToken: 0,
  confirmDeleteId: "",
  itemNodes: new Map(),
  noteTimers: new Map(),
  renderTimer: 0,
  tickTimer: 0,
};

const changeObserver = {
  observe(subject, topic, data) {
    if (topic !== CHANGED_TOPIC) return;
    if (state.view === "gallery" || data === state.easelId) scheduleRender();
  },
};

// ---- DOM helpers ----

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false || value === "") continue;
    node.setAttribute(name, value === true ? "" : String(value));
  }
  node.append(...children);
  return node;
}

function button(label, className, onClick) {
  const node = el("button", { type: "button", class: className }, label);
  node.addEventListener("click", onClick);
  return node;
}

function setView(name) {
  state.view = name;
  ui.gallery.hidden = name !== "gallery";
  ui.board.hidden = name !== "board";
  ui.missing.hidden = name !== "missing";
}

function showMessage(text) {
  setView("missing");
  ui.missingText.textContent = text;
  document.title = "Easels";
}

function showError(message) {
  ui.error.textContent = message;
  ui.error.hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => { ui.error.hidden = true; }, ERROR_VISIBLE_MS);
}

function report(error) {
  console.error(error);
  showError(error?.message || String(error));
}

// Runs a task so that any sync or async failure reaches the error banner.
function guard(task) {
  return Promise.resolve().then(task).catch(report);
}

// ---- Formatting ----

function relativeTime(time, now = Date.now()) {
  const minutes = Math.floor(Math.max(0, now - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(time).toLocaleDateString();
}

function countLabel(count) {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function sourceLabel(item) {
  return item.sourceTitle || hostOf(item.sourceUrl) || "Captured region";
}

function itemLabel(item) {
  if (item.kind === "note") return "Note";
  if (item.kind === "link") return `Link: ${item.sourceUrl}`;
  return `${KIND_NAMES[item.kind] || "Snapshot"}: ${sourceLabel(item)}`;
}

function isImageItem(item) {
  return item.kind === "snapshot" || item.kind === "live";
}

// ---- Images ----

// The store resolves the path; a key on the element stops a re-render from reloading an unchanged image.
function bindImage(img, easelId, item) {
  const key = `${item.id}:${item.imageVersion}`;
  if (img.dataset.key === key) return;
  img.dataset.key = key;
  Promise.resolve(EaselStore.imagePath(easelId, item.id))
    .then(path => {
      if (img.dataset.key === key) img.src = `${PathUtils.toFileURI(path)}?v=${item.imageVersion}`;
    })
    .catch(report);
}

// ---- Gallery ----

async function showGallery() {
  const token = ++state.galleryToken;
  setView("gallery");
  document.title = "Easels";
  const summaries = await EaselStore.list();
  if (token !== state.galleryToken || state.view !== "gallery") return;
  const cards = await Promise.all(summaries.map(buildCard));
  if (token !== state.galleryToken) return;
  ui.cards.replaceChildren(...cards);
  ui.empty.hidden = summaries.length > 0;
}

async function buildCard(summary) {
  const thumb = await buildThumb(summary);
  const link = el("a", { class: "card-open", href: `?id=${encodeURIComponent(summary.id)}` },
    thumb,
    el("div", { class: "card-body" },
      el("span", { class: "card-title" }, summary.title || "Untitled easel"),
      el("span", { class: "card-meta" }, `${countLabel(summary.itemCount)} · ${relativeTime(summary.updated)}`)));
  return el("article", { class: "card" }, link, buildCardFooter(summary.id));
}

async function buildThumb(summary) {
  const thumb = el("div", { class: "thumb" });
  if (summary.itemCount === 0) return thumb;
  const easel = await EaselStore.get(summary.id);
  const first = easel?.items.find(isImageItem);
  if (first) {
    const img = el("img", { alt: "" });
    thumb.append(img);
    bindImage(img, summary.id, first);
  }
  return thumb;
}

// Delete is two steps: the first click asks, the second confirms. The pending card survives re-renders.
function buildCardFooter(easelId) {
  const footer = el("div", { class: "card-footer" });
  if (state.confirmDeleteId !== easelId) {
    footer.append(button("Delete", "quiet", () => {
      state.confirmDeleteId = easelId;
      guard(showGallery);
    }));
    return footer;
  }
  footer.append(
    el("span", { class: "muted" }, "Delete?"),
    button("Yes", "danger", () => guard(() => deleteEasel(easelId))),
    button("Cancel", "", () => {
      state.confirmDeleteId = "";
      guard(showGallery);
    }),
  );
  return footer;
}

async function deleteEasel(easelId) {
  state.confirmDeleteId = "";
  await EaselStore.remove(easelId);
  await showGallery();
}

async function createEasel() {
  const easel = await EaselStore.create("Untitled Easel");
  window.location.href = `?id=${encodeURIComponent(easel.id)}`;
}

// ---- Board: loading and layout ----

async function showBoard(easelId) {
  state.easelId = easelId;
  setView("board");
  EaselStore.setLastUsed(easelId).catch(report);
  await refreshBoard();
  refreshLiveIfShown();
}

// Live captures refresh every 30 seconds while a board is open. Opening a board, or coming
// back to its tab, refreshes them at once so they never start out stale.
function refreshLiveIfShown() {
  if (state.view !== "board" || document.visibilityState !== "visible") return;
  if (state.easel?.items.some(item => item.kind === "live")) requestLiveRefresh();
}

// Store changes arrive while a drag is in progress; they wait until the gesture ends.
async function refreshBoard() {
  if (state.gesture) {
    state.renderPending = true;
    return;
  }
  const token = ++state.boardToken;
  const easel = await EaselStore.get(state.easelId);
  if (token !== state.boardToken) return;
  if (!easel) {
    showMessage("This easel no longer exists.");
    return;
  }
  if (state.gesture) {
    state.renderPending = true;
    return;
  }
  renderBoard(easel);
}

function renderBoard(easel) {
  state.easel = easel;
  document.title = easel.title || "Easel";
  if (document.activeElement !== ui.title) ui.title.value = easel.title;
  ui.refresh.hidden = !easel.items.some(item => item.kind === "live");
  sizeSurface(easel.items);
  reconcileItems(easel.items);
}

function sizeSurface(items) {
  const right = Math.max(0, ...items.map(item => item.x + item.w));
  const bottom = Math.max(0, ...items.map(item => item.y + item.h));
  ui.surface.style.width = `${Math.max(SURFACE_MIN_W, right + SURFACE_PAD)}px`;
  ui.surface.style.height = `${Math.max(SURFACE_MIN_H, bottom + SURFACE_PAD)}px`;
}

// Nodes are kept by id so a re-render never replaces an element the user is typing in.
function reconcileItems(items) {
  const keep = new Set(items.map(item => item.id));
  for (const [id, node] of state.itemNodes) {
    if (keep.has(id)) continue;
    node.remove();
    state.itemNodes.delete(id);
  }
  for (const item of items) {
    let node = state.itemNodes.get(item.id);
    if (!node) {
      node = createItemNode(item);
      state.itemNodes.set(item.id, node);
      ui.surface.append(node);
    }
    updateItemNode(node, item);
  }
  if (!state.itemNodes.has(state.selectedId)) state.selectedId = "";
  applySelection();
}

function createItemNode(item) {
  const node = el("div", { class: `item item-${item.kind}`, tabindex: "0", role: "group" });
  node.dataset.id = item.id;
  if (item.kind === "note") {
    node.append(el("textarea", { class: "note-text", "aria-label": "Note text", placeholder: "Write a note" }));
  } else if (item.kind === "link") {
    node.append(el("div", { class: "link-card" },
      el("span", { class: "link-host" }),
      el("span", { class: "link-url" })));
  } else {
    node.append(
      el("img", { alt: "", draggable: "false" }),
      el("div", { class: "caption" },
        el("span", { class: "caption-source" }),
        el("span", { class: "live-pill" }, "Live"),
        el("span", { class: "caption-meta" })));
  }
  node.append(el("div", { class: "resize", "aria-hidden": "true" }));
  bindItemEvents(node);
  return node;
}

function bindItemEvents(node) {
  node.addEventListener("pointerdown", onItemPointerDown);
  node.addEventListener("pointermove", onGesturePointerMove);
  node.addEventListener("pointerup", event => guard(() => finishGesture(event, false)));
  node.addEventListener("pointercancel", event => guard(() => finishGesture(event, true)));
  node.addEventListener("dblclick", onItemDoubleClick);
  const area = node.querySelector("textarea");
  if (area) {
    area.addEventListener("input", () => queueNoteSave(node.dataset.id));
    area.addEventListener("blur", () => flushNoteSave(node.dataset.id));
  }
}

function updateItemNode(node, item) {
  node._item = item;
  applyGeometry(node, item);
  node.style.zIndex = String(item.z);
  node.setAttribute("aria-label", itemLabel(item));
  if (item.kind === "note") updateNote(node, item);
  else if (item.kind === "link") updateLink(node, item);
  else updateImageItem(node, item);
}

function updateNote(node, item) {
  const area = node.querySelector("textarea");
  if (area !== document.activeElement && area.value !== item.text) area.value = item.text;
}

function updateLink(node, item) {
  node.querySelector(".link-host").textContent = hostOf(item.sourceUrl);
  node.querySelector(".link-url").textContent = item.sourceUrl;
}

function updateImageItem(node, item) {
  bindImage(node.querySelector("img"), state.easelId, item);
  node.querySelector("img").alt = sourceLabel(item);
  node.querySelector(".caption-source").textContent = sourceLabel(item);
  node.querySelector(".live-pill").hidden = item.kind !== "live";
  updateCaptionMeta(node, item);
}

function updateCaptionMeta(node, item) {
  const meta = node.querySelector(".caption-meta");
  meta.hidden = item.kind !== "live";
  if (item.kind !== "live") return;
  meta.textContent = item.stale ? "Source tab closed" : `updated ${relativeTime(item.capturedAt)}`;
}

function updateLiveTimes() {
  for (const node of state.itemNodes.values()) {
    if (node._item?.kind === "live") updateCaptionMeta(node, node._item);
  }
}

function applySelection() {
  for (const [id, node] of state.itemNodes) node.classList.toggle("selected", id === state.selectedId);
}

function selectItem(itemId) {
  state.selectedId = itemId;
  applySelection();
}

function applyGeometry(node, geometry) {
  node.style.left = `${geometry.x}px`;
  node.style.top = `${geometry.y}px`;
  node.style.width = `${geometry.w}px`;
  node.style.height = `${geometry.h}px`;
}

function topZ() {
  return Math.max(0, ...(state.easel?.items ?? []).map(item => item.z));
}

// ---- Pointer: move and resize ----

function onItemPointerDown(event) {
  if (event.button !== 0 || state.gesture) return;
  const node = event.currentTarget;
  selectItem(node.dataset.id);
  // Text inside a note belongs to the textarea, not to a drag.
  if (event.target.closest("textarea")) return;
  node.focus({ preventScroll: true });
  event.preventDefault();
  startGesture(event, node);
}

function startGesture(event, node) {
  const item = node._item;
  const mode = event.target.closest(".resize") ? "resize" : "move";
  const top = topZ();
  state.gesture = {
    mode,
    node,
    item,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    origin: { x: item.x, y: item.y, w: item.w, h: item.h },
    ratio: mode === "resize" && isImageItem(item) ? item.w / Math.max(1, item.h - CAPTION_H) : 0,
    geometry: { x: item.x, y: item.y, w: item.w, h: item.h },
    z: item.z >= top ? item.z : top + 1,
  };
  node.style.zIndex = String(state.gesture.z);
  node.setPointerCapture(event.pointerId);
}

function onGesturePointerMove(event) {
  const gesture = state.gesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const dx = event.clientX - gesture.startX;
  const dy = event.clientY - gesture.startY;
  gesture.geometry = gesture.mode === "move"
    ? movedGeometry(gesture.origin, dx, dy)
    : resizedGeometry(gesture.origin, dx, dy, gesture.ratio);
  applyGeometry(gesture.node, gesture.geometry);
}

function movedGeometry(origin, dx, dy) {
  return {
    x: Math.max(0, Math.round(origin.x + dx)),
    y: Math.max(0, Math.round(origin.y + dy)),
    w: origin.w,
    h: origin.h,
  };
}

// Image items keep the image's aspect ratio above the caption. The minimum width grows so
// the height never drops below MIN_H.
function resizedGeometry(origin, dx, dy, ratio) {
  const minW = ratio ? Math.max(MIN_W, Math.max(1, MIN_H - CAPTION_H) * ratio) : MIN_W;
  const w = Math.max(minW, origin.w + dx);
  const h = ratio ? w / ratio + CAPTION_H : Math.max(MIN_H, origin.h + dy);
  return { x: origin.x, y: origin.y, w: Math.round(w), h: Math.round(h) };
}

async function finishGesture(event, cancelled) {
  const gesture = state.gesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  state.gesture = null;
  const { item, node } = gesture;
  const next = cancelled
    ? { x: item.x, y: item.y, w: item.w, h: item.h, z: item.z }
    : { ...gesture.geometry, z: gesture.z };
  applyGeometry(node, next);
  node.style.zIndex = String(next.z);
  if (sameGeometry(item, next)) {
    flushRender();
    return;
  }
  Object.assign(item, next);
  try {
    await EaselStore.updateItem(state.easelId, item.id, next);
  } finally {
    flushRender();
  }
}

function sameGeometry(a, b) {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.z === b.z;
}

function flushRender() {
  if (!state.renderPending) return;
  state.renderPending = false;
  guard(refreshBoard);
}

function onItemDoubleClick(event) {
  const item = event.currentTarget._item;
  if (!item || item.kind === "note" || !item.sourceUrl) return;
  guard(() => openSource(item.sourceUrl));
}

// Opens a captured page's URL in the browser, reusing its tab when one is already open.
function openSource(url) {
  if (!/^https?:/i.test(url)) throw new Error("Only web pages can be opened from an easel.");
  const win = window.browsingContext.topChromeWindow;
  if (typeof win.switchToTabHavingURI === "function") win.switchToTabHavingURI(url, true, {});
  else win.openTrustedLinkIn(url, "tab");
}

function onScrollPointerDown(event) {
  if (event.target !== ui.scroll && event.target !== ui.surface) return;
  selectItem("");
}

// ---- Notes ----

function queueNoteSave(itemId) {
  clearTimeout(state.noteTimers.get(itemId));
  state.noteTimers.set(itemId, setTimeout(() => flushNoteSave(itemId), NOTE_SAVE_DELAY));
}

function flushNoteSave(itemId) {
  if (!state.noteTimers.has(itemId)) return;
  clearTimeout(state.noteTimers.get(itemId));
  state.noteTimers.delete(itemId);
  const node = state.itemNodes.get(itemId);
  const area = node?.querySelector("textarea");
  if (!area) return;
  const text = area.value;
  node._item.text = text;
  EaselStore.updateItem(state.easelId, itemId, { text }).catch(report);
}

function cancelNoteSave(itemId) {
  clearTimeout(state.noteTimers.get(itemId));
  state.noteTimers.delete(itemId);
}

// ---- Keyboard ----

function isTyping(target) {
  return target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable]"));
}

function onKeyDown(event) {
  if (state.view !== "board" || !state.selectedId || state.gesture || isTyping(event.target)) return;
  const step = event.shiftKey ? 10 : 1;
  const moves = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    guard(removeSelectedItem);
  } else if (moves[event.key]) {
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    guard(() => nudgeSelectedItem(dx, dy));
  }
}

async function removeSelectedItem() {
  const itemId = state.selectedId;
  if (!itemId) return;
  state.selectedId = "";
  cancelNoteSave(itemId);
  state.itemNodes.get(itemId)?.remove();
  state.itemNodes.delete(itemId);
  await EaselStore.removeItem(state.easelId, itemId);
}

async function nudgeSelectedItem(dx, dy) {
  const item = state.itemNodes.get(state.selectedId)?._item;
  if (!item) return;
  const x = Math.max(0, item.x + dx);
  const y = Math.max(0, item.y + dy);
  if (x === item.x && y === item.y) return;
  item.x = x;
  item.y = y;
  applyGeometry(state.itemNodes.get(item.id), item);
  await EaselStore.updateItem(state.easelId, item.id, { x, y });
}

// ---- Adding items ----

function nextZ() {
  return topZ() + 1;
}

// Top-left corner that centres a box of this size in the visible part of the board.
function viewportCenter(width, height) {
  const scroll = ui.scroll;
  return {
    x: Math.max(0, Math.round(scroll.scrollLeft + (scroll.clientWidth - width) / 2)),
    y: Math.max(0, Math.round(scroll.scrollTop + (scroll.clientHeight - height) / 2)),
  };
}

async function addNoteAt(x, y) {
  const item = await EaselStore.addItem(state.easelId, {
    kind: "note",
    x: Math.round(x),
    y: Math.round(y),
    w: NOTE_SIZE.w,
    h: NOTE_SIZE.h,
    z: nextZ(),
    sourceUrl: "",
    sourceTitle: "",
    region: null,
    text: "",
    capturedAt: Date.now(),
  });
  selectItem(item.id);
  await refreshBoard();
  state.itemNodes.get(item.id)?.querySelector("textarea")?.focus();
}

function addNoteAtCenter() {
  const at = viewportCenter(NOTE_SIZE.w, NOTE_SIZE.h);
  return addNoteAt(at.x, at.y);
}

function onSurfaceDoubleClick(event) {
  if (event.target !== ui.surface) return;
  const rect = ui.surface.getBoundingClientRect();
  guard(() => addNoteAt(event.clientX - rect.left, event.clientY - rect.top));
}

function parseWebUrl(text) {
  const candidate = text.trim();
  if (!candidate || /\s/.test(candidate)) return "";
  try {
    const url = new URL(candidate);
    return /^https?:$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

async function addLinkItem(url) {
  const at = viewportCenter(LINK_SIZE.w, LINK_SIZE.h);
  const item = await EaselStore.addItem(state.easelId, {
    kind: "link",
    x: at.x,
    y: at.y,
    w: LINK_SIZE.w,
    h: LINK_SIZE.h,
    z: nextZ(),
    sourceUrl: url,
    sourceTitle: hostOf(url),
    region: null,
    text: "",
    capturedAt: Date.now(),
  });
  selectItem(item.id);
  await refreshBoard();
}

async function encodePng(bitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  const blob = await new Promise((resolve, reject) => canvas.toBlob(
    result => (result ? resolve(result) : reject(new Error("The image could not be converted to PNG."))),
    "image/png",
  ));
  return new Uint8Array(await blob.arrayBuffer());
}

async function addPastedImage(blob) {
  if (!blob) throw new Error("The pasted image could not be read.");
  const bitmap = await createImageBitmap(blob);
  try {
    const w = Math.min(bitmap.width, PASTE_MAX_W);
    const h = Math.round(w * bitmap.height / bitmap.width) + CAPTION_H;
    // PNG bytes are stored as they are; other formats are redrawn so the store only ever gets PNG.
    const png = blob.type === "image/png"
      ? new Uint8Array(await blob.arrayBuffer())
      : await encodePng(bitmap);
    const at = viewportCenter(w, h);
    const item = await EaselStore.addItem(state.easelId, {
      kind: "snapshot",
      x: at.x,
      y: at.y,
      w,
      h,
      z: nextZ(),
      sourceUrl: "",
      sourceTitle: "Pasted image",
      region: null,
      text: "",
      capturedAt: Date.now(),
    }, png);
    selectItem(item.id);
    await refreshBoard();
  } finally {
    bitmap.close();
  }
}

function onPaste(event) {
  if (state.view !== "board" || isTyping(event.target) || !event.clipboardData) return;
  const data = event.clipboardData;
  const imageFile = [...data.items].find(item => item.kind === "file" && item.type.startsWith("image/"));
  if (imageFile) {
    event.preventDefault();
    guard(() => addPastedImage(imageFile.getAsFile()));
    return;
  }
  const url = parseWebUrl(data.getData("text/plain"));
  if (url) {
    event.preventDefault();
    guard(() => addLinkItem(url));
  }
}

// ---- Title ----

function onTitleKey(event) {
  if (event.key === "Enter") {
    event.preventDefault();
    ui.title.blur();
  } else if (event.key === "Escape") {
    ui.title.value = state.easel?.title ?? "";
    ui.title.blur();
  }
}

async function saveTitle() {
  const easel = state.easel;
  if (!easel || state.view !== "board") return;
  const next = ui.title.value.trim();
  if (!next) {
    ui.title.value = easel.title;
    return;
  }
  if (next === easel.title) return;
  await EaselStore.rename(easel.id, next);
  easel.title = next;
  document.title = next;
}

// ---- Lifecycle ----

function scheduleRender() {
  clearTimeout(state.renderTimer);
  state.renderTimer = setTimeout(() => {
    state.renderTimer = 0;
    guard(refreshCurrentView);
  }, RENDER_DELAY);
}

function refreshCurrentView() {
  if (state.view === "gallery") return showGallery();
  if (state.view === "board") return refreshBoard();
  return null;
}

function requestLiveRefresh() {
  Services.obs.notifyObservers(null, REFRESH_TOPIC, state.easelId);
}

function onPageHide() {
  Services.obs.removeObserver(changeObserver, CHANGED_TOPIC);
  clearInterval(state.tickTimer);
  clearTimeout(state.renderTimer);
  for (const itemId of [...state.noteTimers.keys()]) flushNoteSave(itemId);
}

async function route() {
  const easelId = new URLSearchParams(window.location.search).get("id") || "";
  if (!easelId) return showGallery();
  return showBoard(easelId);
}

// The page runs in a tab as a chrome document, where a plain link click opens a new background
// tab. The page's own links (back to the gallery, a gallery card) navigate in place instead.
function onLinkClick(event) {
  const link = event.target.closest?.("a[href]");
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!link.href.startsWith("chrome://zennia/content/easels/")) return;
  event.preventDefault();
  window.location.assign(link.href);
}

function boot() {
  Object.assign(ui, {
    gallery: byId("gallery"),
    newEasel: byId("new-easel"),
    cards: byId("cards"),
    empty: byId("empty"),
    board: byId("board"),
    title: byId("title"),
    refresh: byId("refresh"),
    addNote: byId("add-note"),
    scroll: byId("scroll"),
    surface: byId("surface"),
    missing: byId("missing"),
    missingText: byId("missing-text"),
    error: byId("error"),
  });
  try {
    ({ EaselStore } = ChromeUtils.importESModule(STORE_URL));
  } catch (error) {
    showMessage(`Easels could not load its store (${error.message}). Restart Zen after installing Zennia.`);
    return;
  }
  Services.obs.addObserver(changeObserver, CHANGED_TOPIC);
  window.addEventListener("pagehide", onPageHide);
  ui.newEasel.addEventListener("click", () => guard(createEasel));
  ui.title.addEventListener("keydown", onTitleKey);
  ui.title.addEventListener("blur", () => guard(saveTitle));
  ui.refresh.addEventListener("click", requestLiveRefresh);
  ui.addNote.addEventListener("click", () => guard(addNoteAtCenter));
  ui.scroll.addEventListener("pointerdown", onScrollPointerDown);
  ui.surface.addEventListener("dblclick", onSurfaceDoubleClick);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("paste", onPaste);
  document.addEventListener("click", onLinkClick);
  document.addEventListener("visibilitychange", refreshLiveIfShown);
  state.tickTimer = setInterval(updateLiveTimes, TICK_INTERVAL);
  guard(route);
}

if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", boot, { once: true });
else boot();
