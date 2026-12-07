"use strict";

// Easels page: the gallery (no ?id=) or one board (?id=). Store data reaches the DOM only through
// textContent and attributes, so titles and URLs captured from pages are never parsed as markup.
// The board follows Arc's easel: a full-bleed canvas with the title on it, a tool strip at the
// bottom left (select, image, text, ellipse, rectangle, arrow, pen) and a share corner.

const STORE_URL = "chrome://zennia/content/easels/store.sys.mjs";
const CHANGED_TOPIC = "zennia-easels-changed";
const REFRESH_TOPIC = "zennia-easels-refresh";
const SVG_NS = "http://www.w3.org/2000/svg";
const MIN_W = 24;
const MIN_H = 20;
const SURFACE_MIN_W = 4000;
const SURFACE_MIN_H = 3000;
const SURFACE_PAD = 600;
const NOTE_SAVE_DELAY = 400;
const RENDER_DELAY = 100;
const TICK_INTERVAL = 30000;
const ERROR_VISIBLE_MS = 6000;
const REFRESH_FLASH_MS = 900;
const PASTE_MAX_W = 480;
// Captions float inside the card, so an image item's height is the image's own height.
const CAPTION_H = 0;
const NOTE_SIZE = { w: 240, h: 180 };
const TEXT_SIZE = { w: 280, h: 40 };
const LINK_SIZE = { w: 300, h: 112 };
const SHAPE_SIZE = { w: 140, h: 100 };
const STROKE = 4;
const DRAG_THRESHOLD = 4;
const KIND_NAMES = { snapshot: "Snapshot", live: "Live capture", link: "Link" };
const DRAWN_KINDS = new Set(["text", "ellipse", "rect", "arrow", "draw"]);
const TOOLS = ["select", "image", "text", "ellipse", "rect", "arrow", "pen"];
const TOOL_KEYS = { v: "select", i: "image", t: "text", o: "ellipse", r: "rect", a: "arrow", p: "pen" };
// Arc's twelve-colour palette. "ink" follows the page's text colour, so it reads in light and dark.
const PALETTE = [
  ["ink", "Ink", "var(--text)"],
  ["yellow", "Yellow", "#f5c400"],
  ["orange", "Orange", "#f7931e"],
  ["red", "Red", "#ef4136"],
  ["green", "Green", "#22c06a"],
  ["forest", "Forest", "#2f7d32"],
  ["paper", "White", "#ffffff"],
  ["gray", "Grey", "#9b98a0"],
  ["magenta", "Magenta", "#c837ab"],
  ["cyan", "Cyan", "#19b4e8"],
  ["blue", "Blue", "#3d5afe"],
  ["purple", "Purple", "#8257e6"],
];
const COLORS = new Map(PALETTE.map(([name, , value]) => [name, value]));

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
  editingId: "",
  tool: "select",
  color: "ink",
  gesture: null,
  draft: null,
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
  setAttrs(node, attrs);
  node.append(...children);
  return node;
}

function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  setAttrs(node, attrs);
  return node;
}

function setAttrs(node, attrs) {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false || value === "") continue;
    node.setAttribute(name, value === true ? "" : String(value));
  }
}

function icon(name) {
  return el("span", { class: `icon icon-${name}`, "aria-hidden": "true" });
}

function iconButton(name, label, onClick) {
  const node = el("button", { type: "button", "aria-label": label, title: label }, icon(name));
  node.addEventListener("click", onClick);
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

// Errors and short confirmations share one transient banner at the bottom of the page.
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
  if (item.kind === "text") return `Text: ${item.text || "empty"}`;
  if (item.kind === "ellipse") return "Ellipse";
  if (item.kind === "rect") return "Rectangle";
  if (item.kind === "arrow") return "Arrow";
  if (item.kind === "draw") return "Drawing";
  if (item.kind === "link") return `Link: ${item.sourceUrl}`;
  return `${KIND_NAMES[item.kind] || "Snapshot"}: ${sourceLabel(item)}`;
}

function isImageItem(item) {
  return item.kind === "snapshot" || item.kind === "live";
}

function colorValue(name) {
  return COLORS.get(name) || COLORS.get("ink");
}

// Favicons come from the browser's favicon cache; a page without one shows nothing.
function favicon(url) {
  const img = el("img", { class: "favicon", alt: "" });
  img.addEventListener("error", () => { img.hidden = true; });
  if (/^https?:/i.test(url || "")) img.src = `page-icon:${url}`;
  else img.hidden = true;
  return img;
}

// ---- Images ----

// The store resolves the path; a key on the element stops a re-render from reloading an unchanged image.
function bindImage(img, easelId, item) {
  const key = `${item.id}:${item.imageVersion}`;
  if (img.dataset.key === key) return;
  img.dataset.key = key;
  Promise.resolve(EaselStore.imagePath(easelId, item.id, item.imageFileVersion))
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
      el("span", { class: "card-title" }, summary.title || "Untitled Easel"),
      el("span", { class: "card-meta" }, `${countLabel(summary.itemCount)} · ${relativeTime(summary.updated)}`)));
  const card = el("article", { class: "card" }, link);
  card.append(...buildCardActions(summary.id));
  return card;
}

async function buildThumb(summary) {
  const thumb = el("div", { class: "thumb" });
  const easel = summary.itemCount ? await EaselStore.get(summary.id) : null;
  const first = easel?.items.find(isImageItem);
  if (first) {
    const img = el("img", { alt: "" });
    thumb.append(img);
    bindImage(img, summary.id, first);
  } else {
    thumb.append(icon("easel"));
  }
  return thumb;
}

// Delete is two steps: the bin asks, the confirmation deletes. The pending card survives re-renders.
function buildCardActions(easelId) {
  if (state.confirmDeleteId !== easelId) {
    const remove = iconButton("trash", "Delete easel", () => {
      state.confirmDeleteId = easelId;
      guard(showGallery);
    });
    remove.classList.add("card-delete");
    return [remove];
  }
  return [el("div", { class: "card-confirm", role: "group", "aria-label": "Confirm delete" },
    el("span", {}, "Delete this easel?"),
    el("div", {},
      button("Delete", "danger", () => guard(() => deleteEasel(easelId))),
      button("Cancel", "", () => {
        state.confirmDeleteId = "";
        guard(showGallery);
      })))];
}

async function deleteEasel(easelId) {
  state.confirmDeleteId = "";
  await EaselStore.remove(easelId);
  await showGallery();
}

async function createEasel() {
  const easel = await EaselStore.create("Untitled Easel");
  window.location.href = `?id=${encodeURIComponent(easel.id)}&new=1`;
}

// ---- Board: loading and layout ----

async function showBoard(easelId) {
  state.easelId = easelId;
  setView("board");
  setTool("select");
  EaselStore.setLastUsed(easelId).catch(report);
  await refreshBoard();
  refreshLiveIfShown();
  // A new easel opens with its title selected, ready to be named, as in Arc.
  if (new URLSearchParams(window.location.search).has("new")) {
    history.replaceState(null, "", `?id=${encodeURIComponent(easelId)}`);
    ui.title.focus({ preventScroll: true });
    ui.title.select();
  }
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
  ui.boardEmpty.hidden = easel.items.length > 0;
  syncViewWidth();
  sizeSurface(easel.items);
  reconcileItems(easel.items);
}

function sizeSurface(items) {
  const right = Math.max(0, ...items.map(item => item.x + item.w));
  const bottom = Math.max(0, ...items.map(item => item.y + item.h));
  ui.surface.style.width = `${Math.max(SURFACE_MIN_W, right + SURFACE_PAD)}px`;
  ui.surface.style.height = `${Math.max(SURFACE_MIN_H, bottom + SURFACE_PAD)}px`;
}

// The title and empty hint are centred on the visible canvas, not on the whole surface.
function syncViewWidth() {
  ui.surface.style.setProperty("--view-w", `${ui.scroll.clientWidth}px`);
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
    if (node && node._item?.kind !== item.kind && !(isImageItem(node._item) && isImageItem(item))) {
      node.remove();
      node = null;
    }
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
  } else if (item.kind === "text") {
    node.append(el("textarea", { class: "text-body", "aria-label": "Text", placeholder: "Type something", spellcheck: "false" }));
  } else if (item.kind === "link") {
    node.append(
      el("div", { class: "link-card" },
        el("span", { class: "link-icon" }),
        el("span", { class: "link-text" },
          el("span", { class: "link-host" }),
          el("span", { class: "link-url" }))),
      buildCaption(false));
  } else if (isImageItem(item)) {
    node.append(
      el("img", { class: "shot", alt: "", draggable: "false" }),
      el("span", { class: "live-badge" }, "Live"),
      buildCaption(true));
  } else {
    node.append(svg("svg", { class: "art", "aria-hidden": "true" }));
  }
  node.append(el("div", { class: "resize", "aria-hidden": "true" }));
  bindItemEvents(node);
  return node;
}

// Favicon, title, the live toggle for captures, and a button that opens the source page.
function buildCaption(withLiveToggle) {
  const caption = el("div", { class: "caption" },
    el("span", { class: "caption-icon" }),
    el("span", { class: "caption-title" }),
    el("span", { class: "caption-meta" }));
  if (withLiveToggle) {
    const toggle = iconButton("play", "Make live", event => {
      const node = event.currentTarget.closest(".item");
      guard(() => toggleLive(node._item));
    });
    toggle.classList.add("live-toggle");
    caption.append(toggle);
  }
  const open = iconButton("open", "Open source page", event => {
    const item = event.currentTarget.closest(".item")._item;
    guard(() => openSource(item.sourceUrl));
  });
  open.classList.add("open-source");
  caption.append(open);
  return caption;
}

function bindItemEvents(node) {
  node.addEventListener("pointerdown", onItemPointerDown);
  node.addEventListener("pointermove", onGesturePointerMove);
  node.addEventListener("pointerup", event => guard(() => finishGesture(event, false)));
  node.addEventListener("pointercancel", event => guard(() => finishGesture(event, true)));
  node.addEventListener("dblclick", onItemDoubleClick);
  const area = node.querySelector("textarea");
  if (area) {
    area.addEventListener("input", () => {
      queueNoteSave(node.dataset.id);
      if (node._item?.kind === "text") fitText(node);
    });
    area.addEventListener("blur", () => {
      flushNoteSave(node.dataset.id);
      if (node._item?.kind === "text") stopEditing(node);
    });
  }
}

function updateItemNode(node, item) {
  const previous = node._item;
  node._item = item;
  applyGeometry(node, item);
  node.style.zIndex = String(item.z);
  node.setAttribute("aria-label", itemLabel(item));
  if (DRAWN_KINDS.has(item.kind)) node.style.setProperty("--ink", colorValue(item.color));
  if (item.kind === "note") updateNote(node, item);
  else if (item.kind === "text") updateText(node, item);
  else if (item.kind === "link") updateLink(node, item);
  else if (isImageItem(item)) updateImageItem(node, item, previous);
  else drawArt(node.querySelector("svg.art"), item);
}

function updateNote(node, item) {
  const area = node.querySelector("textarea");
  if (area !== document.activeElement && area.value !== item.text) area.value = item.text;
}

function updateText(node, item) {
  const area = node.querySelector("textarea");
  area.style.setProperty("--size", `${item.fontSize || 20}px`);
  if (area !== document.activeElement && area.value !== item.text) area.value = item.text;
}

function updateLink(node, item) {
  const iconSlot = node.querySelector(".link-icon");
  if (iconSlot.dataset.url !== item.sourceUrl) {
    iconSlot.dataset.url = item.sourceUrl;
    iconSlot.replaceChildren(favicon(item.sourceUrl));
  }
  node.querySelector(".link-host").textContent = hostOf(item.sourceUrl);
  node.querySelector(".link-url").textContent = item.sourceUrl;
  updateCaption(node, item);
}

function updateImageItem(node, item, previous) {
  node.classList.toggle("item-live", item.kind === "live");
  node.classList.toggle("item-snapshot", item.kind !== "live");
  node.classList.toggle("stale", item.kind === "live" && !!item.stale);
  const img = node.querySelector("img.shot");
  bindImage(img, state.easelId, item);
  img.alt = sourceLabel(item);
  node.querySelector(".live-badge").hidden = item.kind !== "live";
  node.querySelector(".live-badge").textContent = item.kind === "live" && item.stale ? "Paused" : "Live";
  const toggle = node.querySelector(".live-toggle");
  const live = item.kind === "live";
  toggle.replaceChildren(icon(live ? "pause" : "play"));
  toggle.setAttribute("aria-label", live ? "Stop live updates" : "Make live");
  toggle.title = toggle.getAttribute("aria-label");
  toggle.hidden = !item.region;
  node.querySelector(".open-source").hidden = !/^https?:/i.test(item.sourceUrl);
  updateCaption(node, item);
  // A fresh image for a live capture pulses its badge and ring.
  if (live && previous && previous.id === item.id && item.imageVersion > previous.imageVersion) flashRefreshed(node);
}

function updateCaption(node, item) {
  const slot = node.querySelector(".caption-icon");
  if (slot.dataset.url !== item.sourceUrl) {
    slot.dataset.url = item.sourceUrl;
    slot.replaceChildren(favicon(item.sourceUrl));
  }
  node.querySelector(".caption-title").textContent = item.kind === "link" ? item.sourceTitle || hostOf(item.sourceUrl) : sourceLabel(item);
  updateCaptionMeta(node, item);
}

function updateCaptionMeta(node, item) {
  const meta = node.querySelector(".caption-meta");
  if (!meta) return;
  meta.hidden = item.kind !== "live";
  if (item.kind !== "live") return;
  meta.textContent = item.stale ? "Tab closed" : relativeTime(item.capturedAt);
}

function flashRefreshed(node) {
  node.classList.remove("refreshed");
  // Restart the animation when two refreshes land close together.
  void node.offsetWidth;
  node.classList.add("refreshed");
  clearTimeout(node._flashTimer);
  node._flashTimer = setTimeout(() => node.classList.remove("refreshed"), REFRESH_FLASH_MS);
}

function updateLiveTimes() {
  for (const node of state.itemNodes.values()) {
    if (node._item?.kind === "live") updateCaptionMeta(node, node._item);
  }
}

// ---- Drawn items ----

// Points are fractions of the item's box; drawing in pixels keeps the stroke width constant.
function drawArt(root, item) {
  const { w, h } = item;
  root.setAttribute("viewBox", `0 0 ${w} ${h}`);
  root.replaceChildren(...artShapes(item.kind, w, h, item.points));
}

function artShapes(kind, w, h, points) {
  if (kind === "ellipse") return [svg("ellipse", { class: "fill", cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 })];
  if (kind === "rect") return [svg("rect", { class: "fill", x: 0, y: 0, width: w, height: h, rx: 4 })];
  const absolute = (points || []).map(([px, py]) => [px * w, py * h]);
  if (kind === "arrow") return arrowShapes(absolute);
  if (kind === "draw") return [svg("path", { class: "stroke", d: strokePath(absolute), "stroke-width": STROKE })];
  return [];
}

function strokePath(points) {
  if (!points.length) return "";
  const [first, ...rest] = points;
  if (!rest.length) return `M${first[0]} ${first[1]}l0.01 0`;
  // Quadratic curves through midpoints smooth a pointer trace.
  let d = `M${first[0]} ${first[1]}`;
  for (let i = 0; i < rest.length - 1; i++) {
    const [x, y] = rest[i];
    const [nx, ny] = rest[i + 1];
    d += `Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const last = rest[rest.length - 1];
  return `${d}L${last[0]} ${last[1]}`;
}

function arrowShapes(points) {
  if (points.length < 2) return [];
  const [[x1, y1], [x2, y2]] = points;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.min(18, Math.hypot(x2 - x1, y2 - y1) / 2.5);
  const wing = offset => [x2 - head * Math.cos(angle + offset), y2 - head * Math.sin(angle + offset)];
  const [ax, ay] = wing(0.5);
  const [bx, by] = wing(-0.5);
  return [
    svg("path", { class: "stroke", "stroke-width": STROKE, d: `M${x1} ${y1}L${x2} ${y2}` }),
    svg("path", { class: "stroke", "stroke-width": STROKE, d: `M${ax} ${ay}L${x2} ${y2}L${bx} ${by}` }),
  ];
}

// Text items grow to fit what is typed.
function fitText(node) {
  const area = node.querySelector("textarea");
  area.style.height = "auto";
  const height = Math.max(TEXT_SIZE.h, area.scrollHeight);
  area.style.height = "";
  node.style.height = `${height}px`;
  if (node._item) node._item.h = height;
}

function startEditing(node) {
  state.editingId = node.dataset.id;
  node.classList.add("editing");
  const area = node.querySelector("textarea");
  area.focus();
  area.setSelectionRange(area.value.length, area.value.length);
}

function stopEditing(node) {
  node.classList.remove("editing");
  if (state.editingId === node.dataset.id) state.editingId = "";
  const item = node._item;
  if (!item) return;
  // An empty text box disappears when you click away, as in Arc.
  if (!node.querySelector("textarea").value.trim()) guard(() => removeItem(item.id));
}

// ---- Selection ----

function applySelection() {
  for (const [id, node] of state.itemNodes) node.classList.toggle("selected", id === state.selectedId);
  syncColorFromSelection();
}

function selectItem(itemId) {
  state.selectedId = itemId;
  applySelection();
}

function selectedItem() {
  return state.itemNodes.get(state.selectedId)?._item ?? null;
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

// ---- Tools and colour ----

function setTool(tool) {
  if (!TOOLS.includes(tool)) return;
  if (tool === "image") {
    ui.imageInput.value = "";
    ui.imageInput.click();
    return;
  }
  state.tool = tool;
  ui.board.dataset.tool = tool;
  for (const node of ui.tools.querySelectorAll("[data-tool]")) {
    node.setAttribute("aria-pressed", String(node.dataset.tool === tool));
  }
}

function buildPalette() {
  ui.palette.replaceChildren(...PALETTE.map(([name, label, value]) => {
    const swatch = el("button", { type: "button", class: "swatch", role: "radio", "aria-label": label, title: label });
    swatch.dataset.color = name;
    swatch.style.setProperty("--swatch", value);
    if (name === "paper" || name === "yellow") swatch.style.setProperty("--swatch-check", "#18161a");
    swatch.addEventListener("click", () => guard(() => chooseColor(name)));
    return swatch;
  }));
  renderColor();
}

function renderColor() {
  ui.colorButton.style.setProperty("--swatch", colorValue(state.color));
  for (const swatch of ui.palette.children) {
    swatch.setAttribute("aria-checked", String(swatch.dataset.color === state.color));
  }
}

function syncColorFromSelection() {
  const item = selectedItem();
  if (item && DRAWN_KINDS.has(item.kind) && COLORS.has(item.color)) {
    state.color = item.color;
    renderColor();
  }
}

async function chooseColor(name) {
  state.color = name;
  renderColor();
  const item = selectedItem();
  if (!item || !DRAWN_KINDS.has(item.kind) || item.color === name) return;
  item.color = name;
  state.itemNodes.get(item.id)?.style.setProperty("--ink", colorValue(name));
  await EaselStore.updateItem(state.easelId, item.id, { color: name });
}

function togglePopover(pop, anchor, force) {
  const open = force ?? pop.hidden;
  closePopovers(open ? pop : null);
  pop.hidden = !open;
  anchor.setAttribute("aria-expanded", String(open));
  if (open && pop === ui.palette) placePalette(anchor);
}

// The palette sits centred over the colour button, with its pointer on the button.
function placePalette(anchor) {
  const boardBox = ui.board.getBoundingClientRect();
  const anchorBox = anchor.getBoundingClientRect();
  const center = anchorBox.left + anchorBox.width / 2 - boardBox.left;
  const left = Math.max(12, Math.min(center - ui.palette.offsetWidth / 2, boardBox.width - ui.palette.offsetWidth - 12));
  ui.palette.style.left = `${Math.round(left)}px`;
  ui.palette.style.bottom = `${Math.round(boardBox.bottom - anchorBox.top + 12)}px`;
  ui.palette.style.setProperty("--arrow-x", `${Math.round(center - left)}px`);
}

function closePopovers(except = null) {
  for (const [pop, anchor] of [[ui.palette, ui.colorButton], [ui.sharePop, ui.share]]) {
    if (pop === except) continue;
    pop.hidden = true;
    anchor.setAttribute("aria-expanded", "false");
  }
}

// ---- Pointer: move, resize and draw ----

function surfacePoint(event) {
  const rect = ui.surface.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function onItemPointerDown(event) {
  if (event.button !== 0 || state.gesture || state.tool !== "select") return;
  if (event.target.closest(".caption button")) return;
  const node = event.currentTarget;
  closePopovers();
  selectItem(node.dataset.id);
  // Text being edited, and note text, belong to the textarea rather than a drag.
  if (event.target.closest("textarea") && (node._item.kind === "note" || node.classList.contains("editing"))) return;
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
    moved: false,
    origin: { x: item.x, y: item.y, w: item.w, h: item.h },
    ratio: mode === "resize" && isImageItem(item) ? item.w / Math.max(1, item.h - CAPTION_H) : 0,
    geometry: { x: item.x, y: item.y, w: item.w, h: item.h },
    z: item.z >= top ? item.z : top + 1,
  };
  node.style.zIndex = String(state.gesture.z);
  capturePointer(node, event.pointerId);
}

function onGesturePointerMove(event) {
  const gesture = state.gesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const dx = event.clientX - gesture.startX;
  const dy = event.clientY - gesture.startY;
  if (!gesture.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
  gesture.moved = true;
  gesture.node.classList.add("dragging");
  gesture.geometry = gesture.mode === "move"
    ? movedGeometry(gesture.origin, dx, dy)
    : resizedGeometry(gesture.origin, dx, dy, gesture.ratio);
  applyGeometry(gesture.node, gesture.geometry);
  if (gesture.mode === "resize" && !isImageItem(gesture.item) && gesture.item.kind !== "text") {
    const art = gesture.node.querySelector("svg.art");
    if (art) drawArt(art, { ...gesture.item, ...gesture.geometry });
  }
}

function movedGeometry(origin, dx, dy) {
  return {
    x: Math.max(0, Math.round(origin.x + dx)),
    y: Math.max(0, Math.round(origin.y + dy)),
    w: origin.w,
    h: origin.h,
  };
}

// Image items keep the image's aspect ratio. The minimum width grows so the height never drops
// below MIN_H.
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
  node.classList.remove("dragging");
  const next = cancelled || !gesture.moved
    ? { x: item.x, y: item.y, w: item.w, h: item.h, z: item.z }
    : { ...gesture.geometry, z: gesture.z };
  applyGeometry(node, next);
  node.style.zIndex = String(next.z);
  if (sameGeometry(item, next)) {
    flushRender();
    return;
  }
  Object.assign(item, next);
  if (node.querySelector("svg.art")) drawArt(node.querySelector("svg.art"), item);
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

// Drawing tools take the pointer anywhere on the canvas, including over captures.
function onDrawPointerDown(event) {
  if (event.button !== 0 || state.gesture || state.draft) return;
  if (state.tool === "select" || event.target.closest("#tools, #corner, .popover")) return;
  if (event.target.closest(".item-text.editing")) return;
  event.preventDefault();
  event.stopPropagation();
  closePopovers();
  const start = surfacePoint(event);
  if (state.tool === "text") {
    guard(() => addTextAt(start.x - 6, start.y - TEXT_SIZE.h / 2));
    return;
  }
  const root = svg("svg", { id: "draft", "aria-hidden": "true" });
  root.style.setProperty("--ink", colorValue(state.color));
  ui.surface.append(root);
  state.draft = { tool: state.tool, pointerId: event.pointerId, start, points: [[start.x, start.y]], root };
  capturePointer(ui.scroll, event.pointerId);
}

// A pointer that is not active (a synthetic one, or one already released) cannot be captured;
// the gesture still works while it stays over the element.
function capturePointer(node, pointerId) {
  try {
    node.setPointerCapture(pointerId);
  } catch {}
}

function onDrawPointerMove(event) {
  const draft = state.draft;
  if (!draft || event.pointerId !== draft.pointerId) return;
  const point = surfacePoint(event);
  if (draft.tool === "pen") draft.points.push([point.x, point.y]);
  else draft.points = [[draft.start.x, draft.start.y], [point.x, point.y]];
  renderDraft(draft);
}

function renderDraft(draft) {
  const [[x1, y1], last = [x1, y1]] = [draft.points[0], draft.points[draft.points.length - 1]];
  const box = { x: Math.min(x1, last[0]), y: Math.min(y1, last[1]), w: Math.abs(last[0] - x1), h: Math.abs(last[1] - y1) };
  let shapes;
  if (draft.tool === "ellipse") shapes = [svg("ellipse", { class: "fill", cx: box.x + box.w / 2, cy: box.y + box.h / 2, rx: box.w / 2, ry: box.h / 2 })];
  else if (draft.tool === "rect") shapes = [svg("rect", { class: "fill", x: box.x, y: box.y, width: box.w, height: box.h, rx: 4 })];
  else if (draft.tool === "arrow") shapes = arrowShapes(draft.points);
  else shapes = [svg("path", { class: "stroke", d: strokePath(draft.points), "stroke-width": STROKE })];
  draft.root.replaceChildren(...shapes);
}

async function finishDraw(event, cancelled) {
  const draft = state.draft;
  if (!draft || event.pointerId !== draft.pointerId) return;
  state.draft = null;
  draft.root.remove();
  if (ui.scroll.hasPointerCapture(event.pointerId)) ui.scroll.releasePointerCapture(event.pointerId);
  if (cancelled) return;
  const item = drawnItem(draft);
  if (!item) return;
  const added = await EaselStore.addItem(state.easelId, { ...item, z: topZ() + 1, color: state.color });
  // Shapes return to the pointer, as in Arc; the pen stays on for the next stroke.
  if (draft.tool !== "pen") {
    setTool("select");
    selectItem(added.id);
  }
  await refreshBoard();
}

// Turns a finished draft into an item: a box, plus points as fractions of it for strokes.
function drawnItem(draft) {
  const { tool, points } = draft;
  if (tool === "ellipse" || tool === "rect") {
    const [[x1, y1], [x2, y2] = [x1, y1]] = points;
    let box = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    // A click without a drag drops a default-sized shape centred on the pointer.
    if (box.w < 8 && box.h < 8) box = { x: x1 - SHAPE_SIZE.w / 2, y: y1 - SHAPE_SIZE.h / 2, ...SHAPE_SIZE };
    return { kind: tool, ...roundBox(box), points: null };
  }
  if (points.length < 2) return null;
  const pad = STROKE + (tool === "arrow" ? 14 : 2);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const box = {
    x: Math.min(...xs) - pad,
    y: Math.min(...ys) - pad,
    w: Math.max(...xs) - Math.min(...xs) + pad * 2,
    h: Math.max(...ys) - Math.min(...ys) + pad * 2,
  };
  if (tool === "arrow" && Math.hypot(xs[1] - xs[0], ys[1] - ys[0]) < 12) return null;
  const rounded = roundBox(box);
  const relative = points.map(([x, y]) => [
    round3((x - rounded.x) / rounded.w),
    round3((y - rounded.y) / rounded.h),
  ]);
  return { kind: tool === "pen" ? "draw" : "arrow", ...rounded, points: tool === "pen" ? simplify(relative) : relative };
}

function roundBox(box) {
  return {
    x: Math.max(0, Math.round(box.x)),
    y: Math.max(0, Math.round(box.y)),
    w: Math.max(MIN_W, Math.round(box.w)),
    h: Math.max(MIN_H, Math.round(box.h)),
  };
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

// Drops points closer than a hair to the previous one so long strokes stay small in the index.
function simplify(points) {
  const out = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) > 0.004) out.push(point);
  }
  return out;
}

function onItemDoubleClick(event) {
  const node = event.currentTarget;
  const item = node._item;
  if (!item || state.tool !== "select") return;
  if (item.kind === "text") {
    startEditing(node);
    return;
  }
  if (item.kind === "note" || !item.sourceUrl) return;
  guard(() => openSource(item.sourceUrl));
}

// Opens a captured page's URL in the browser, reusing its tab when one is already open.
function openSource(url) {
  if (!/^https?:/i.test(url)) throw new Error("Only web pages can be opened from an easel.");
  const win = window.browsingContext.topChromeWindow;
  if (typeof win.switchToTabHavingURI === "function") win.switchToTabHavingURI(url, true, {});
  else win.openTrustedLinkIn(url, "tab");
}

async function toggleLive(item) {
  if (!item?.region) return;
  const kind = item.kind === "live" ? "snapshot" : "live";
  await EaselStore.updateItem(state.easelId, item.id, { kind, stale: false });
  if (kind === "live") requestLiveRefresh();
}

function onScrollPointerDown(event) {
  if (event.target !== ui.scroll && event.target !== ui.surface && !event.target.closest("#title-wrap")) return;
  closePopovers();
  selectItem("");
}

// ---- Notes and text ----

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
  const patch = { text };
  if (node._item.kind === "text") patch.h = Math.round(node._item.h);
  EaselStore.updateItem(state.easelId, itemId, patch).catch(report);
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
  if (state.view !== "board" || state.gesture) return;
  if (event.key === "Escape") {
    if (state.editingId) {
      document.activeElement?.blur();
      return;
    }
    closePopovers();
    if (state.tool !== "select") setTool("select");
    else selectItem("");
    return;
  }
  if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
  const tool = TOOL_KEYS[event.key.toLowerCase()];
  if (tool && !event.shiftKey) {
    event.preventDefault();
    setTool(tool);
    return;
  }
  if (!state.selectedId) return;
  const step = event.shiftKey ? 10 : 1;
  const moves = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    guard(() => removeItem(state.selectedId));
  } else if (event.key === "Enter" && selectedItem()?.kind === "text") {
    event.preventDefault();
    startEditing(state.itemNodes.get(state.selectedId));
  } else if (moves[event.key]) {
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    guard(() => nudgeSelectedItem(dx, dy));
  }
}

async function removeItem(itemId) {
  if (!itemId) return;
  if (state.selectedId === itemId) state.selectedId = "";
  cancelNoteSave(itemId);
  state.itemNodes.get(itemId)?.remove();
  state.itemNodes.delete(itemId);
  await EaselStore.removeItem(state.easelId, itemId);
}

async function nudgeSelectedItem(dx, dy) {
  const item = selectedItem();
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

async function addTextAt(x, y) {
  const item = await EaselStore.addItem(state.easelId, {
    kind: "text",
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y)),
    w: TEXT_SIZE.w,
    h: TEXT_SIZE.h,
    z: nextZ(),
    text: "",
    color: state.color,
    fontSize: 20,
  });
  setTool("select");
  selectItem(item.id);
  await refreshBoard();
  const node = state.itemNodes.get(item.id);
  if (node) startEditing(node);
}

function onSurfaceDoubleClick(event) {
  if (state.tool !== "select") return;
  if (event.target !== ui.surface && event.target !== ui.scroll) return;
  const at = surfacePoint(event);
  guard(() => addTextAt(at.x - 6, at.y - TEXT_SIZE.h / 2));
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
  });
  selectItem(item.id);
  await refreshBoard();
}

async function encodePng(bitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  const blob = await canvasBlob(canvas);
  return new Uint8Array(await blob.arrayBuffer());
}

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    result => (result ? resolve(result) : reject(new Error("The image could not be converted to PNG."))),
    "image/png",
  ));
}

async function addImageFile(blob, title = "Pasted image") {
  if (!blob) throw new Error("The image could not be read.");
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
      sourceTitle: title,
      region: null,
      text: "",
    }, png);
    selectItem(item.id);
    await refreshBoard();
  } finally {
    bitmap.close();
  }
}

function onImageChosen() {
  const file = ui.imageInput.files?.[0];
  if (file) guard(() => addImageFile(file, file.name));
}

function onPaste(event) {
  if (state.view !== "board" || isTyping(event.target) || !event.clipboardData) return;
  const data = event.clipboardData;
  const imageFile = [...data.items].find(item => item.kind === "file" && item.type.startsWith("image/"));
  if (imageFile) {
    event.preventDefault();
    guard(() => addImageFile(imageFile.getAsFile()));
    return;
  }
  const url = parseWebUrl(data.getData("text/plain"));
  if (url) {
    event.preventDefault();
    guard(() => addLinkItem(url));
  }
}

// ---- Share: a picture of what is on screen ----

async function snapshotBoard() {
  closePopovers();
  ui.board.classList.add("exporting");
  try {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const background = getComputedStyle(ui.scroll).backgroundColor;
    const rect = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const bitmap = await window.browsingContext.currentWindowGlobal.drawSnapshot(rect, window.devicePixelRatio, background);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      return await canvasBlob(canvas);
    } finally {
      bitmap.close?.();
    }
  } finally {
    ui.board.classList.remove("exporting");
  }
}

async function copyImage() {
  const blob = await snapshotBoard();
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  showError("Copied a picture of this easel.");
}

async function savePng() {
  const blob = await snapshotBoard();
  const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
  picker.init(window.browsingContext, "Save Easel", Ci.nsIFilePicker.modeSave);
  picker.appendFilter("PNG image", "*.png");
  picker.defaultString = `${(state.easel?.title || "Easel").replace(/[\\/:*?"<>|]+/g, " ").trim() || "Easel"}.png`;
  picker.defaultExtension = "png";
  const result = await new Promise(resolve => picker.open(resolve));
  if (result === Ci.nsIFilePicker.returnCancel || !picker.file) return;
  await IOUtils.write(picker.file.path, new Uint8Array(await blob.arrayBuffer()));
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

// The tab title, and so the sidebar item, follow the title as it is typed.
function onTitleInput() {
  document.title = ui.title.value.trim() || state.easel?.title || "Easel";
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

function onRefreshClick() {
  ui.refresh.classList.remove("spinning");
  void ui.refresh.offsetWidth;
  ui.refresh.classList.add("spinning");
  requestLiveRefresh();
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
    boardEmpty: byId("board-empty"),
    tools: byId("tools"),
    colorButton: byId("color"),
    palette: byId("palette"),
    galleryButton: byId("gallery-button"),
    refresh: byId("refresh"),
    share: byId("share"),
    sharePop: byId("share-pop"),
    savePng: byId("save-png"),
    copyPng: byId("copy-png"),
    imageInput: byId("image-input"),
    scroll: byId("scroll"),
    surface: byId("surface"),
    missing: byId("missing"),
    missingText: byId("missing-text"),
    error: byId("error"),
  });
  try {
    const { PrivateBrowsingUtils } = ChromeUtils.importESModule("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
    if (PrivateBrowsingUtils.isWindowPrivate(window.browsingContext.topChromeWindow)) {
      showMessage("Easels are unavailable in private windows.");
      return;
    }
    ({ EaselStore } = ChromeUtils.importESModule(STORE_URL));
  } catch (error) {
    showMessage(`Easels could not load its store (${error.message}). Restart Zen after installing Zennia.`);
    return;
  }
  Services.obs.addObserver(changeObserver, CHANGED_TOPIC);
  window.addEventListener("pagehide", onPageHide);
  ui.newEasel.addEventListener("click", () => guard(createEasel));
  ui.title.addEventListener("keydown", onTitleKey);
  ui.title.addEventListener("input", onTitleInput);
  ui.title.addEventListener("blur", () => guard(saveTitle));
  for (const node of ui.tools.querySelectorAll("[data-tool]")) {
    node.addEventListener("click", () => setTool(node.dataset.tool));
  }
  ui.colorButton.addEventListener("click", () => togglePopover(ui.palette, ui.colorButton));
  ui.share.addEventListener("click", () => togglePopover(ui.sharePop, ui.share));
  ui.copyPng.addEventListener("click", () => guard(copyImage));
  ui.savePng.addEventListener("click", () => guard(savePng));
  ui.galleryButton.addEventListener("click", () => window.location.assign("easel.xhtml"));
  ui.refresh.addEventListener("click", onRefreshClick);
  ui.imageInput.addEventListener("change", onImageChosen);
  ui.scroll.addEventListener("pointerdown", onDrawPointerDown, true);
  ui.scroll.addEventListener("pointermove", onDrawPointerMove);
  ui.scroll.addEventListener("pointerup", event => guard(() => finishDraw(event, false)));
  ui.scroll.addEventListener("pointercancel", event => guard(() => finishDraw(event, true)));
  ui.scroll.addEventListener("pointerdown", onScrollPointerDown);
  ui.scroll.addEventListener("dblclick", onSurfaceDoubleClick);
  new ResizeObserver(syncViewWidth).observe(ui.scroll);
  buildPalette();
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("paste", onPaste);
  document.addEventListener("click", onLinkClick);
  document.addEventListener("visibilitychange", refreshLiveIfShown);
  state.tickTimer = setInterval(updateLiveTimes, TICK_INTERVAL);
  guard(route);
}

if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", boot, { once: true });
else boot();
