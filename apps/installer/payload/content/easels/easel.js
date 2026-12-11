"use strict";

// Easels page: the gallery (no ?id=) or one board (?id=). Store data reaches the DOM only through
// textContent and attributes, so titles and URLs captured from pages are never parsed as markup.
// The board follows Arc's easel (dev/references/arc/easels/NOTES.md and the side-by-side test in
// demo-video/easels-parity): a full-bleed canvas with the title on it, a tool strip at the bottom
// left (select, image, text, ellipse, rectangle, arrow, pen, open beside) and a share corner.

const STORE_URL = "chrome://zennia/content/easels/store.sys.mjs";
const CHANGED_TOPIC = "zennia-easels-changed";
const REFRESH_TOPIC = "zennia-easels-refresh";
const COMMAND_TOPIC = "zennia-easels-command";
const SVG_NS = "http://www.w3.org/2000/svg";
const PALETTE_PREF = "zennia.easels.palette";
const GUIDES_PREF = "zennia.easels.alignmentGuides";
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
const PASTE_OFFSET = 30;
const HISTORY_LIMIT = 100;
const SNAP = 6;
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const LINK_W = 300;
const LINK_THUMB_H = 158;
const LINK_BAR_H = 44;
const LINK_FETCH_MS = 8000;
const LINK_MAX_BYTES = 1500000;
const LINK_THUMB_W = 600;
// Captions float inside the card, so an image item's height is the image's own height.
const CAPTION_H = 0;
const NOTE_SIZE = { w: 240, h: 180 };
const TEXT_SIZE = { w: 280, h: 40 };
const SHAPE_SIZE = { w: 140, h: 100 };
// Arc's pen draws a thin line; arrows are a little heavier with an open head.
const PEN_STROKE = 2;
const ARROW_STROKE = 3;
const DRAG_THRESHOLD = 4;
const KIND_NAMES = { snapshot: "Snapshot", live: "Live capture", link: "Link" };
const DRAWN_KINDS = new Set(["text", "ellipse", "rect", "arrow", "draw"]);
const PAINTED_KINDS = new Set(["ellipse", "rect", "arrow", "draw"]);
const TOOLS = ["select", "image", "text", "ellipse", "rect", "arrow", "pen"];
const TOOL_KEYS = { v: "select", i: "image", t: "text", o: "ellipse", r: "rect", a: "arrow", p: "pen" };
// Text and title sizes Arc's + and − step through, and the typefaces Aa cycles.
const TEXT_SIZES = [18, 28, 44];
const TITLE_SIZES = [28, 40, 56];
const FONTS = ["sans", "serif", "wide", "mono"];

// Sans follows the browser font (Zennia's custom font when one is installed). Any other choice
// is marked so the custom-font sheet, which applies everywhere with !important, leaves it alone.
function setFont(node, font) {
  node.dataset.font = font;
  node.toggleAttribute("zennia-own-font", font !== "sans");
}
// Arc's eleven colours in its two rows. "ink" follows the page's text colour, so it reads in
// light and dark.
const PALETTE = [
  ["paper", "White", "#ffffff"],
  ["yellow", "Yellow", "#f5c400"],
  ["orange", "Orange", "#f7931e"],
  ["red", "Red", "#ef4136"],
  ["mint", "Mint", "#3ddc97"],
  ["forest", "Dark Green", "#2f7d32"],
  ["ink", "Black", "var(--text)"],
  ["gray", "Grey", "#9b98a0"],
  ["magenta", "Magenta", "#c837ab"],
  ["cyan", "Cyan", "#19b4e8"],
  ["blue", "Blue", "#3d5afe"],
];
// Colour names earlier versions stored.
const LEGACY_COLORS = { green: "#22c06a", purple: "#8257e6" };
const COLORS = new Map([...PALETTE.map(([name, , value]) => [name, value]), ...Object.entries(LEGACY_COLORS)]);
// New shapes take the next colour, as Arc's do; the pen and text start in ink.
const SHAPE_COLORS = ["mint", "red", "cyan", "orange", "blue", "magenta", "yellow"];

const byId = id => document.getElementById(id);
// Filled in boot(): in an XHTML page a deferred script can run before the body is parsed.
const ui = {};

let EaselStore = null;
let findFreeSpot = null;
let errorTimer = 0;

const state = {
  view: "",
  easelId: "",
  easel: null,
  selected: new Set(),
  editingId: "",
  titleSelected: false,
  titleEditing: false,
  titleBefore: "",
  tool: "select",
  gesture: null,
  draft: null,
  renderPending: false,
  boardToken: 0,
  galleryToken: 0,
  galleryQuery: "",
  itemNodes: new Map(),
  noteTimers: new Map(),
  textBefore: new Map(),
  renderTimer: 0,
  tickTimer: 0,
  zoom: 1,
  shapeColor: 0,
  undo: [],
  redo: [],
  focusId: "",
  dialog: null,
};

const changeObserver = {
  observe(subject, topic, data) {
    if (topic !== CHANGED_TOPIC) return;
    if (state.view === "gallery" || data === state.easelId) scheduleRender();
  },
};

// The browser window asks a board to rename itself or show Share (address bar, tab menu).
const commandObserver = {
  observe(subject, topic, data) {
    let command;
    try {
      command = JSON.parse(data);
    } catch {
      return;
    }
    if (state.view !== "board" || command?.id !== state.easelId) return;
    if (command.action === "rename") startTitleEditing({ selectAll: true });
    else if (command.action === "share") togglePopover(ui.sharePop, ui.share, true);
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

const clone = value => JSON.parse(JSON.stringify(value));

function chromeWindow() {
  return window.browsingContext.topChromeWindow;
}

// The browser window's Easels feature: split view, Glance and the shared item clipboard.
function easels() {
  return chromeWindow()?.Zennia?.easels ?? null;
}

// The tab (or Glance) this page is showing in.
function ownTab() {
  const win = chromeWindow();
  const browser = window.browsingContext.embedderElement;
  return browser ? win?.gBrowser?.getTabForBrowser(browser) ?? null : null;
}

function readPref(name, fallback) {
  try {
    return Services.prefs.getPrefType(name) ? Services.prefs.getStringPref(name) : fallback;
  } catch {
    return fallback;
  }
}

function readBoolPref(name, fallback) {
  try {
    return Services.prefs.getPrefType(name) ? Services.prefs.getBoolPref(name) : fallback;
  } catch {
    return fallback;
  }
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

// The palette's Chill variant softens every colour except black, white and grey.
function colorValue(name) {
  const value = COLORS.get(name) || COLORS.get("ink");
  if (readPref(PALETTE_PREF, "vibrant") !== "chill" || ["ink", "paper", "gray"].includes(name)) return value;
  return `color-mix(in srgb, ${value} 55%, #ffffff)`;
}

// Favicons come from the browser's favicon cache; a page without one shows nothing.
function favicon(url) {
  const img = el("img", { class: "favicon", alt: "" });
  img.addEventListener("error", () => { img.hidden = true; });
  if (/^https?:/i.test(url || "")) img.src = `page-icon:${url}`;
  else img.hidden = true;
  return img;
}

function safeName(title, fallback = "Easel") {
  return (title || fallback).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || fallback;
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

async function encodePng(bitmap, maxWidth = 0) {
  const scale = maxWidth && bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await canvasBlob(canvas);
  return new Uint8Array(await blob.arrayBuffer());
}

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    result => (result ? resolve(result) : reject(new Error("The image could not be converted to PNG."))),
    "image/png",
  ));
}

// ---- Dialog: Arc's centred confirmation with keyboard hints ----

function confirmDialog({ title, text, ok, danger = false, ribbon = false }) {
  closeDialog(false);
  ui.dialogTitle.textContent = title;
  ui.dialogText.textContent = text;
  ui.dialogOkLabel.textContent = ok;
  ui.dialogOk.classList.toggle("danger", danger);
  ui.dialogOk.classList.toggle("primary", !danger);
  ui.dialogRibbon.hidden = !ribbon;
  ui.dialogLayer.hidden = false;
  ui.dialogOk.focus();
  return new Promise(resolve => { state.dialog = resolve; });
}

function closeDialog(result) {
  const resolve = state.dialog;
  state.dialog = null;
  ui.dialogLayer.hidden = true;
  resolve?.(result);
}

function onDialogKey(event) {
  if (!state.dialog) return false;
  if (event.key === "Escape") closeDialog(false);
  else if (event.key === "Enter") closeDialog(true);
  else return true;
  event.preventDefault();
  event.stopPropagation();
  return true;
}

// ---- Gallery ----

async function showGallery() {
  const token = ++state.galleryToken;
  setView("gallery");
  document.title = "Easels";
  const summaries = await EaselStore.list();
  if (token !== state.galleryToken || state.view !== "gallery") return;
  const query = state.galleryQuery.trim().toLowerCase();
  const shown = query ? summaries.filter(summary => (summary.title || "").toLowerCase().includes(query)) : summaries;
  const cards = await Promise.all(shown.map(buildCard));
  if (token !== state.galleryToken) return;
  ui.cards.replaceChildren(...cards);
  ui.empty.hidden = summaries.length > 0;
  ui.empty.textContent = "No easels yet. Capture part of any page with Capture… in the command bar, or start a blank one.";
  if (summaries.length && !shown.length) {
    ui.empty.hidden = false;
    ui.empty.textContent = `No easels match “${state.galleryQuery.trim()}”.`;
  }
  ui.exportAll.disabled = summaries.length === 0;
}

async function buildCard(summary) {
  const thumb = await buildThumb(summary);
  const link = el("a", { class: "card-open", href: `?id=${encodeURIComponent(summary.id)}` },
    thumb,
    el("div", { class: "card-body" },
      el("span", { class: "card-title" }, summary.title || "Untitled Easel"),
      el("span", { class: "card-meta" }, `${countLabel(summary.itemCount)} · ${relativeTime(summary.updated)}`)));
  const card = el("article", { class: "card" }, link);
  const remove = iconButton("trash", "Delete easel", () => guard(() => deleteEasel(summary.id)));
  remove.classList.add("card-delete");
  card.append(remove);
  card.addEventListener("contextmenu", event => {
    event.preventDefault();
    openMenu(event.clientX, event.clientY, [{ label: "Delete", danger: true, run: () => deleteEasel(summary.id) }]);
  });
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

// Deleting asks first, as Arc does, in a dialog with keyboard hints.
async function deleteEasel(easelId) {
  const confirmed = await confirmDialog({
    title: "Are you sure you want to delete this Easel?",
    text: "Doing so will delete the Easel permanently.",
    ok: "Delete",
    danger: true,
  });
  if (!confirmed) return;
  const win = chromeWindow();
  for (const tab of [...(win?.gBrowser?.tabs ?? [])]) {
    const spec = tab.linkedBrowser?.currentURI?.spec ?? "";
    if (tab === ownTab() || !spec.startsWith("chrome://zennia/content/easels/")) continue;
    if (new URL(spec).searchParams.get("id") === easelId) {
      if (tab.pinned) win.gBrowser.unpinTab(tab);
      win.gBrowser.removeTab(tab);
    }
  }
  await EaselStore.remove(easelId);
  if (state.view === "gallery") await showGallery();
}

async function createEasel() {
  const easel = await EaselStore.create("Untitled Easel");
  window.location.href = `?id=${encodeURIComponent(easel.id)}&new=1`;
}

// ---- Export: easels as standalone web pages ----

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function base64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function exportColor(name) {
  const value = colorValue(name);
  return value.includes("var(--text)") ? "#18161a" : value;
}

const FONT_STACKS = {
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  serif: "'New York', ui-serif, Georgia, serif",
  wide: "'SF Pro Expanded', 'Segoe UI Variable Display', -apple-system, sans-serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};

async function itemHtml(easel, item) {
  const box = `left:${item.x}px;top:${item.y}px;width:${item.w}px;height:${item.h}px;z-index:${item.z}`;
  if (item.imageVersion) {
    const bytes = await IOUtils.read(EaselStore.imagePath(easel.id, item.id, item.imageFileVersion));
    const img = `<img src="data:image/png;base64,${base64(bytes)}" alt="${escapeHtml(sourceLabel(item))}">`;
    if (item.kind === "link") {
      return `<a class="item link" style="${box}" href="${escapeHtml(item.sourceUrl)}">${img}<span>${escapeHtml(item.sourceTitle || hostOf(item.sourceUrl))}</span></a>`;
    }
    const inner = /^https?:/i.test(item.sourceUrl) ? `<a href="${escapeHtml(item.sourceUrl)}">${img}</a>` : img;
    return `<div class="item shot" style="${box}">${inner}</div>`;
  }
  if (item.kind === "link") {
    return `<a class="item link plain" style="${box}" href="${escapeHtml(item.sourceUrl)}"><span>${escapeHtml(item.sourceTitle || hostOf(item.sourceUrl))}</span></a>`;
  }
  if (item.kind === "note") return `<div class="item note" style="${box}">${escapeHtml(item.text)}</div>`;
  if (item.kind === "text") {
    return `<div class="item text" style="${box};color:${exportColor(item.color)};font-size:${item.fontSize || TEXT_SIZES[0]}px;font-family:${FONT_STACKS[item.fontFamily] || FONT_STACKS.sans}">${escapeHtml(item.text)}</div>`;
  }
  const art = svg("svg", { xmlns: SVG_NS, width: item.w, height: item.h, viewBox: `0 0 ${item.w} ${item.h}` });
  art.append(...artShapes(item.kind, item.w, item.h, item.points));
  for (const node of art.querySelectorAll(".fill")) {
    node.setAttribute("fill", exportColor(item.color));
    node.setAttribute("stroke", "rgba(0,0,0,0.28)");
    node.setAttribute("stroke-width", "2");
  }
  for (const node of art.querySelectorAll(".stroke")) {
    node.setAttribute("fill", "none");
    node.setAttribute("stroke", exportColor(item.color));
    node.setAttribute("stroke-linecap", "round");
    node.setAttribute("stroke-linejoin", "round");
  }
  return `<div class="item art" style="${box}">${new XMLSerializer().serializeToString(art)}</div>`;
}

async function easelHtml(easel) {
  const items = [...easel.items].sort((a, b) => a.z - b.z);
  const parts = [];
  for (const item of items) parts.push(await itemHtml(easel, item));
  const width = Math.max(1200, ...items.map(item => item.x + item.w + 80));
  const height = Math.max(800, ...items.map(item => item.y + item.h + 80));
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(easel.title)}</title>
<style>
body{margin:0;background:#f7f6f7;color:#18161a;font:14px/1.4 ${FONT_STACKS.sans}}
main{position:relative;width:${width}px;height:${height}px;margin:0 auto}
h1{position:absolute;top:34px;left:0;right:0;margin:0;text-align:center;font-weight:800;font-size:${easel.titleSize || TITLE_SIZES[0]}px;letter-spacing:-0.02em;font-family:${FONT_STACKS[easel.titleFont] || FONT_STACKS.sans};white-space:pre-wrap}
.item{position:absolute;box-sizing:border-box}
.shot img,.link img{display:block;width:100%;height:100%;object-fit:cover;border-radius:8px;box-shadow:0 0 0 .5px rgba(0,0,0,.08),0 8px 24px rgba(0,0,0,.08)}
.link{display:flex;flex-direction:column;overflow:hidden;border-radius:10px;background:#fff;color:inherit;text-decoration:none;box-shadow:0 0 0 .5px rgba(0,0,0,.08),0 8px 24px rgba(0,0,0,.08)}
.link img{height:auto;flex:1;min-height:0;border-radius:0;box-shadow:none}
.link span{padding:12px 14px;font-weight:700}
.note{padding:12px 14px;border-radius:8px;background:#fbf1e3;white-space:pre-wrap}
.text{padding:4px 6px;white-space:pre-wrap;line-height:1.25}
.art svg{overflow:visible}
</style></head>
<body><main><h1>${escapeHtml(easel.title)}</h1>
${parts.join("\n")}
</main></body></html>
`;
}

function pick(mode, title, defaultName = "") {
  const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
  picker.init(window.browsingContext, title, mode);
  if (mode === Ci.nsIFilePicker.modeSave) {
    picker.appendFilter("Web page", "*.html");
    picker.defaultString = defaultName;
    picker.defaultExtension = "html";
  }
  return new Promise(resolve => picker.open(result =>
    resolve(result === Ci.nsIFilePicker.returnCancel ? null : picker.file)));
}

async function exportEasel() {
  closePopovers();
  const easel = await EaselStore.get(state.easelId);
  if (!easel) return;
  const file = await pick(Ci.nsIFilePicker.modeSave, "Save Easel as Web Page", `${safeName(easel.title)}.html`);
  if (!file) return;
  await IOUtils.writeUTF8(file.path, await easelHtml(easel));
  showError(`Saved ${easel.title} as a web page.`);
}

async function exportAll() {
  const folder = await pick(Ci.nsIFilePicker.modeGetFolder, "Export All Easels");
  if (!folder) return;
  const used = new Set();
  let count = 0;
  for (const summary of await EaselStore.list()) {
    const easel = await EaselStore.get(summary.id);
    if (!easel) continue;
    let name = safeName(easel.title);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${safeName(easel.title)} ${n}`;
    used.add(name.toLowerCase());
    await IOUtils.writeUTF8(PathUtils.join(folder.path, `${name}.html`), await easelHtml(easel));
    count++;
  }
  showError(`Exported ${count} ${count === 1 ? "easel" : "easels"} to ${folder.leafName}.`);
}

// ---- Board: loading and layout ----

async function showBoard(easelId) {
  state.easelId = easelId;
  setView("board");
  setTool("select");
  const params = new URLSearchParams(window.location.search);
  state.focusId = params.get("focus") || "";
  // Image files of items deleted in earlier sessions are no longer needed for undo.
  EaselStore.prune(easelId).catch(report);
  EaselStore.setLastUsed(easelId).catch(report);
  await refreshBoard();
  refreshLiveIfShown();
  if (params.has("new") || params.has("focus")) history.replaceState(null, "", `?id=${encodeURIComponent(easelId)}`);
  // A new easel opens with its title selected, ready to style or rename, as in Arc.
  if (params.has("new")) selectTitle();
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
  if (!state.titleEditing) {
    document.title = easel.title || "Easel";
    ui.title.value = easel.title;
  }
  setFont(ui.title, easel.titleFont || "sans");
  ui.title.style.setProperty("--size", `${easel.titleSize || TITLE_SIZES[0]}px`);
  fitTitle();
  ui.boardEmpty.hidden = easel.items.length > 0;
  syncViewWidth();
  sizeSurface(easel.items);
  reconcileItems(easel.items);
  if (state.focusId && state.itemNodes.has(state.focusId)) {
    const node = state.itemNodes.get(state.focusId);
    state.focusId = "";
    selectOnly(node.dataset.id);
    node.scrollIntoView({ block: "center", inline: "center" });
  }
}

function sizeSurface(items) {
  const right = Math.max(0, ...items.map(item => item.x + item.w));
  const bottom = Math.max(0, ...items.map(item => item.y + item.h));
  ui.surface.style.width = `${Math.max(SURFACE_MIN_W, right + SURFACE_PAD)}px`;
  ui.surface.style.height = `${Math.max(SURFACE_MIN_H, bottom + SURFACE_PAD)}px`;
}

// The title and empty hint are centred on the visible canvas, not on the whole surface.
function syncViewWidth() {
  ui.surface.style.setProperty("--view-w", `${ui.scroll.clientWidth / state.zoom}px`);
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
  for (const id of [...state.selected]) if (!state.itemNodes.has(id)) state.selected.delete(id);
  applySelection();
}

function handles() {
  return ["nw", "ne", "sw", "se"].map(corner => el("span", { class: "handle", "data-corner": corner, "aria-hidden": "true" }));
}

function createItemNode(item) {
  const node = el("div", { class: `item item-${item.kind}`, tabindex: "0", role: "group" });
  node.dataset.id = item.id;
  if (item.kind === "note") {
    node.append(el("textarea", { class: "note-text", "aria-label": "Note text", placeholder: "Write a note" }));
  } else if (item.kind === "text") {
    node.append(el("textarea", { class: "text-body", "aria-label": "Text", placeholder: "Start typing to enter text", spellcheck: "false" }));
  } else if (item.kind === "link") {
    node.append(
      el("div", { class: "link-card" },
        el("img", { class: "link-thumb", alt: "", draggable: "false" }),
        el("div", { class: "link-bar" },
          el("span", { class: "link-icon" }),
          el("span", { class: "link-title" }),
          openButton())));
  } else if (isImageItem(item)) {
    node.append(
      el("img", { class: "shot", alt: "", draggable: "false" }),
      buildCaption());
  } else {
    node.append(svg("svg", { class: "art", "aria-hidden": "true" }));
  }
  node.append(...handles());
  bindItemEvents(node);
  return node;
}

function openButton() {
  const open = iconButton("open", "Open source page", event => {
    const item = event.currentTarget.closest(".item")._item;
    guard(() => openSource(item.sourceUrl));
  });
  open.classList.add("open-source");
  return open;
}

// Favicon, title (it opens the page), live state, the live toggle and an open button.
function buildCaption() {
  const title = el("button", { type: "button", class: "caption-title", title: "Open in a Glance" });
  title.addEventListener("click", event => {
    const item = event.currentTarget.closest(".item")._item;
    guard(() => openSource(item.sourceUrl));
  });
  const caption = el("div", { class: "caption" },
    el("span", { class: "caption-icon" }),
    title,
    el("span", { class: "caption-meta" }));
  const toggle = iconButton("play", "Make live", event => {
    const node = event.currentTarget.closest(".item");
    guard(() => toggleLive(node._item));
  });
  toggle.classList.add("live-toggle");
  caption.append(toggle, openButton());
  return caption;
}

function bindItemEvents(node) {
  node.addEventListener("pointerdown", onItemPointerDown);
  node.addEventListener("dblclick", onItemDoubleClick);
  node.addEventListener("contextmenu", onItemContextMenu);
  const area = node.querySelector("textarea");
  if (area) {
    area.addEventListener("input", () => {
      queueNoteSave(node.dataset.id);
      if (node._item?.kind === "text") fitText(node);
    });
    area.addEventListener("focus", () => {
      if (!state.textBefore.has(node.dataset.id)) state.textBefore.set(node.dataset.id, clone(state.easel?.items ?? []));
    });
    area.addEventListener("blur", () => {
      flushNoteSave(node.dataset.id);
      if (node._item?.kind === "text") stopEditing(node);
      else commitTextUndo(node.dataset.id, area.value);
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
  area.style.setProperty("--size", `${item.fontSize || TEXT_SIZES[0]}px`);
  setFont(area, item.fontFamily || "sans");
  if (area !== document.activeElement && area.value !== item.text) area.value = item.text;
}

// Arc's link card: the page's preview image, then its favicon and title. No address.
function updateLink(node, item) {
  const iconSlot = node.querySelector(".link-icon");
  if (iconSlot.dataset.url !== item.sourceUrl) {
    iconSlot.dataset.url = item.sourceUrl;
    iconSlot.replaceChildren(favicon(item.sourceUrl));
  }
  const thumb = node.querySelector(".link-thumb");
  thumb.hidden = !item.imageVersion;
  node.classList.toggle("plain", !item.imageVersion);
  if (item.imageVersion) bindImage(thumb, state.easelId, item);
  node.querySelector(".link-title").textContent = item.sourceTitle || hostOf(item.sourceUrl);
}

function updateImageItem(node, item, previous) {
  const live = item.kind === "live";
  node.classList.toggle("item-live", live);
  node.classList.toggle("item-snapshot", !live);
  node.classList.toggle("stale", live && !!item.stale);
  // A pasted image has no page behind it, so it has no caption.
  node.classList.toggle("no-caption", !item.sourceUrl);
  const img = node.querySelector("img.shot");
  bindImage(img, state.easelId, item);
  img.alt = sourceLabel(item);
  const toggle = node.querySelector(".live-toggle");
  toggle.replaceChildren(icon(live ? "pause" : "play"));
  toggle.setAttribute("aria-label", live ? "Show the screenshot" : "Make live");
  toggle.title = toggle.getAttribute("aria-label");
  toggle.hidden = !(item.region || item.docRect) || !/^https?:/i.test(item.sourceUrl);
  node.querySelector(".open-source").hidden = !/^https?:/i.test(item.sourceUrl);
  updateCaption(node, item);
  // A fresh image for a live capture pulses its ring.
  if (live && previous && previous.id === item.id && item.imageVersion > previous.imageVersion) flashRefreshed(node);
}

function updateCaption(node, item) {
  const slot = node.querySelector(".caption-icon");
  if (slot.dataset.url !== item.sourceUrl) {
    slot.dataset.url = item.sourceUrl;
    slot.replaceChildren(favicon(item.sourceUrl));
  }
  node.querySelector(".caption-title").textContent = sourceLabel(item);
  updateCaptionMeta(node, item);
}

function updateCaptionMeta(node, item) {
  const meta = node.querySelector(".caption-meta");
  if (!meta) return;
  meta.hidden = item.kind !== "live";
  if (item.kind !== "live") return;
  meta.textContent = item.stale ? "Paused" : `Live · ${relativeTime(item.capturedAt)}`;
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
  // Shapes are inset by their outline so the darker edge stays inside the box.
  if (kind === "ellipse") return [svg("ellipse", { class: "fill", cx: w / 2, cy: h / 2, rx: Math.max(1, w / 2 - 1), ry: Math.max(1, h / 2 - 1) })];
  if (kind === "rect") return [svg("rect", { class: "fill", x: 1, y: 1, width: Math.max(1, w - 2), height: Math.max(1, h - 2), rx: 6 })];
  const absolute = (points || []).map(([px, py]) => [px * w, py * h]);
  if (kind === "arrow") return arrowShapes(absolute);
  if (kind === "draw") return [svg("path", { class: "stroke", d: strokePath(absolute), "stroke-width": PEN_STROKE })];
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

// A straight shaft with an open chevron head.
function arrowShapes(points) {
  if (points.length < 2) return [];
  const [[x1, y1], [x2, y2]] = points;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.min(16, Math.hypot(x2 - x1, y2 - y1) / 2.5);
  const wing = offset => [x2 - head * Math.cos(angle + offset), y2 - head * Math.sin(angle + offset)];
  const [ax, ay] = wing(0.62);
  const [bx, by] = wing(-0.62);
  return [
    svg("path", { class: "stroke", "stroke-width": ARROW_STROKE, d: `M${x1} ${y1}L${x2} ${y2}` }),
    svg("path", { class: "stroke", "stroke-width": ARROW_STROKE, d: `M${ax} ${ay}L${x2} ${y2}L${bx} ${by}` }),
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
  placeOverlays();
}

function startEditing(node) {
  state.editingId = node.dataset.id;
  node.classList.add("editing");
  const area = node.querySelector("textarea");
  area.focus();
  area.setSelectionRange(area.value.length, area.value.length);
  placeOverlays();
}

function stopEditing(node) {
  node.classList.remove("editing");
  if (state.editingId === node.dataset.id) state.editingId = "";
  const item = node._item;
  if (!item) return;
  const text = node.querySelector("textarea").value;
  // An empty text box disappears when you click away, as in Arc.
  if (!text.trim()) {
    state.textBefore.delete(item.id);
    guard(() => EaselStore.removeItems(state.easelId, [item.id]));
    return;
  }
  commitTextUndo(item.id, text);
  placeOverlays();
}

// A finished text edit is one undo step: the board as it was when typing began.
function commitTextUndo(itemId, text) {
  const before = state.textBefore.get(itemId);
  state.textBefore.delete(itemId);
  if (!before) return;
  const old = before.find(item => item.id === itemId);
  if (!old || old.text !== text) pushUndo(before);
}

// ---- Undo and redo ----

function pushUndo(before) {
  state.undo.push(clone(before));
  if (state.undo.length > HISTORY_LIMIT) state.undo.shift();
  state.redo = [];
}

// Runs a change to the board as one undo step.
async function change(task) {
  const before = clone((await EaselStore.get(state.easelId))?.items ?? []);
  const result = await task();
  pushUndo(before);
  return result;
}

async function stepHistory(from, to) {
  const target = from.pop();
  if (!target) return;
  const current = (await EaselStore.get(state.easelId))?.items ?? [];
  to.push(clone(current));
  await EaselStore.restoreItems(state.easelId, target);
  // As in Arc, the items the step brought back or changed end up selected.
  const was = new Map(current.map(item => [item.id, JSON.stringify(item)]));
  const touched = target.filter(item => was.get(item.id) !== JSON.stringify(item)).map(item => item.id);
  if (touched.length) {
    state.selected = new Set(touched);
    state.titleSelected = false;
  } else {
    const ids = new Set(target.map(item => item.id));
    for (const id of [...state.selected]) if (!ids.has(id)) state.selected.delete(id);
  }
  await refreshBoard();
}

const undo = () => stepHistory(state.undo, state.redo);
const redo = () => stepHistory(state.redo, state.undo);

// ---- Selection ----

function applySelection() {
  for (const [id, node] of state.itemNodes) node.classList.toggle("selected", state.selected.has(id));
  ui.board.classList.toggle("multi", state.selected.size > 1);
  ui.titleBox.classList.toggle("selected", state.titleSelected);
  ui.titleBox.classList.toggle("editing", state.titleEditing);
  syncColorFromSelection();
  placeOverlays();
}

function selectOnly(itemId) {
  state.selected = new Set(itemId ? [itemId] : []);
  state.titleSelected = false;
  applySelection();
}

function clearSelection() {
  state.selected.clear();
  state.titleSelected = false;
  applySelection();
}

function selectedItems() {
  return [...state.selected].map(id => state.itemNodes.get(id)?._item).filter(Boolean);
}

function singleSelected() {
  const items = selectedItems();
  return items.length === 1 ? items[0] : null;
}

function applyGeometry(node, geometry) {
  node.style.left = `${geometry.x}px`;
  node.style.top = `${geometry.y}px`;
  node.style.width = `${geometry.w}px`;
  node.style.height = `${geometry.h}px`;
}

function bounds(boxes) {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map(box => box.x));
  const y = Math.min(...boxes.map(box => box.y));
  return { x, y, w: Math.max(...boxes.map(box => box.x + box.w)) - x, h: Math.max(...boxes.map(box => box.y + box.h)) - y };
}

function topZ() {
  return Math.max(0, ...(state.easel?.items ?? []).map(item => item.z));
}

function bottomZ() {
  return Math.min(0, ...(state.easel?.items ?? []).map(item => item.z));
}

// The group box, the palette and the text stepper follow the selection.
function placeOverlays() {
  const items = selectedItems();
  const group = state.selected.size > 1 ? bounds(items) : null;
  ui.groupBox.hidden = !group;
  if (group) applyGeometry(ui.groupBox, { x: group.x - 6, y: group.y - 6, w: group.w + 12, h: group.h + 12 });
  // Arc offers colours for shapes and strokes, and none for text or captures.
  const paintable = items.length > 0 && items.every(item => PAINTED_KINDS.has(item.kind)) && !state.gesture;
  if (paintable) showPalette(items);
  else ui.palette.hidden = true;
  const text = singleSelected();
  if (state.titleSelected && !state.gesture) showStepper(ui.titleBox);
  else if (text?.kind === "text" && !state.gesture) showStepper(state.itemNodes.get(text.id));
  else ui.stepper.hidden = true;
}

function boardRect(node) {
  const box = node.getBoundingClientRect();
  const board = ui.board.getBoundingClientRect();
  return { x: box.left - board.left, y: box.top - board.top, w: box.width, h: box.height, boardW: board.width, boardH: board.height };
}

// The palette sits above the selection with its pointer on it, or below when there is no room.
function showPalette(items) {
  const nodes = items.map(item => state.itemNodes.get(item.id)).filter(Boolean);
  const rects = nodes.map(boardRect);
  const box = bounds(rects);
  if (!box) return;
  ui.palette.hidden = false;
  const width = ui.palette.offsetWidth;
  const height = ui.palette.offsetHeight;
  const { boardW } = rects[0];
  const center = box.x + box.w / 2;
  const left = Math.max(12, Math.min(center - width / 2, boardW - width - 12));
  const above = box.y - height - 14 >= 8;
  ui.palette.classList.toggle("below", !above);
  ui.palette.style.left = `${Math.round(left)}px`;
  ui.palette.style.top = `${Math.round(above ? box.y - height - 14 : box.y + box.h + 14)}px`;
  ui.palette.style.setProperty("--arrow-x", `${Math.round(center - left)}px`);
}

// The + / Aa / − stepper sits to the left of the selected text or title.
function showStepper(node) {
  if (!node) return;
  const rect = boardRect(node);
  ui.stepper.hidden = false;
  const width = ui.stepper.offsetWidth;
  const height = ui.stepper.offsetHeight;
  const left = rect.x - width - 12 >= 8 ? rect.x - width - 12 : rect.x + rect.w + 12;
  ui.stepper.style.left = `${Math.round(left)}px`;
  ui.stepper.style.top = `${Math.round(Math.max(8, rect.y + rect.h / 2 - height / 2))}px`;
  const { sizes, size } = stepTarget();
  ui.sizeUp.disabled = size >= sizes[sizes.length - 1];
  ui.sizeDown.disabled = size <= sizes[0];
}

function stepTarget() {
  if (state.titleSelected) {
    return { sizes: TITLE_SIZES, size: state.easel?.titleSize || TITLE_SIZES[0], font: state.easel?.titleFont || "sans" };
  }
  const item = singleSelected();
  return { sizes: TEXT_SIZES, size: item?.fontSize || TEXT_SIZES[0], font: item?.fontFamily || "sans", item };
}

async function stepSize(direction) {
  const { sizes, size, item } = stepTarget();
  const next = direction > 0 ? sizes.find(value => value > size) : [...sizes].reverse().find(value => value < size);
  if (!next) return;
  if (state.titleSelected) {
    await EaselStore.updateEasel(state.easelId, { titleSize: next });
  } else if (item) {
    await change(() => EaselStore.updateItem(state.easelId, item.id, { fontSize: next }));
    const node = state.itemNodes.get(item.id);
    node?.querySelector("textarea").style.setProperty("--size", `${next}px`);
    if (node) fitText(node);
    await saveTextHeight(item.id);
  }
}

async function cycleFont() {
  const { font, item } = stepTarget();
  const next = FONTS[(FONTS.indexOf(font) + 1) % FONTS.length];
  if (state.titleSelected) {
    await EaselStore.updateEasel(state.easelId, { titleFont: next });
  } else if (item) {
    await change(() => EaselStore.updateItem(state.easelId, item.id, { fontFamily: next }));
    const node = state.itemNodes.get(item.id);
    if (node) {
      setFont(node.querySelector("textarea"), next);
      fitText(node);
    }
    await saveTextHeight(item.id);
  }
}

async function saveTextHeight(itemId) {
  const node = state.itemNodes.get(itemId);
  if (node?._item) await EaselStore.updateItem(state.easelId, itemId, { h: Math.round(node._item.h) });
}

// ---- Title: an object on the canvas, as in Arc ----

function selectTitle() {
  state.selected.clear();
  state.titleSelected = true;
  applySelection();
}

function startTitleEditing({ selectAll = false } = {}) {
  closePopovers();
  state.selected.clear();
  state.titleSelected = true;
  state.titleEditing = true;
  state.titleBefore = ui.title.value;
  ui.title.readOnly = false;
  applySelection();
  ui.title.focus({ preventScroll: true });
  if (selectAll) ui.title.select();
  else ui.title.setSelectionRange(ui.title.value.length, ui.title.value.length);
}

function stopTitleEditing() {
  if (!state.titleEditing) return;
  state.titleEditing = false;
  ui.title.readOnly = true;
  applySelection();
  guard(saveTitle);
}

// Enter adds a line; Escape commits, as in Arc.
function onTitleKey(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    ui.title.blur();
    clearSelection();
  }
}

// The sidebar and tab follow the title once it is committed.
async function saveTitle() {
  const easel = state.easel;
  if (!easel || state.view !== "board") return;
  const next = ui.title.value.replace(/[ \t]+$/gm, "").trim();
  if (!next) {
    ui.title.value = easel.title;
    fitTitle();
    return;
  }
  if (next === easel.title) return;
  await EaselStore.rename(easel.id, next);
  easel.title = next;
  document.title = next;
}

// The title box hugs its text: as wide as the longest line, as tall as its lines.
let measure = null;
function fitTitle() {
  measure ??= document.createElement("canvas").getContext("2d");
  const style = getComputedStyle(ui.title);
  measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const letters = parseFloat(style.letterSpacing) || 0;
  const lines = (ui.title.value || ui.title.placeholder || " ").split("\n");
  const widest = Math.max(...lines.map(line => measure.measureText(line).width + letters * line.length));
  ui.title.style.width = `${Math.ceil(widest + parseFloat(style.fontSize) * 0.4)}px`;
  ui.title.style.height = "auto";
  ui.title.style.height = `${ui.title.scrollHeight}px`;
}

function onTitlePointerDown(event) {
  if (event.button !== 0 || state.tool !== "select") return;
  if (state.titleEditing) return;
  event.preventDefault();
  event.stopPropagation();
  closePopovers();
  selectTitle();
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
  if (tool !== "select") {
    state.titleSelected = false;
    applySelection();
  }
}

function buildPalette() {
  ui.palette.replaceChildren(...PALETTE.map(([name, label]) => {
    const swatch = el("button", { type: "button", class: "swatch", role: "radio", "aria-label": label, title: label });
    swatch.dataset.color = name;
    swatch.style.setProperty("--swatch", colorValue(name));
    if (name === "paper" || name === "yellow") swatch.style.setProperty("--swatch-check", "#18161a");
    swatch.addEventListener("click", () => guard(() => chooseColor(name)));
    return swatch;
  }));
  syncColorFromSelection();
}

function syncColorFromSelection() {
  const colors = new Set(selectedItems().filter(item => PAINTED_KINDS.has(item.kind)).map(item => item.color));
  const current = colors.size === 1 ? [...colors][0] : "";
  for (const swatch of ui.palette.children) {
    swatch.setAttribute("aria-checked", String(swatch.dataset.color === current));
  }
}

async function chooseColor(name) {
  const items = selectedItems().filter(item => PAINTED_KINDS.has(item.kind) && item.color !== name);
  if (!items.length) return;
  for (const item of items) state.itemNodes.get(item.id)?.style.setProperty("--ink", colorValue(name));
  await change(() => EaselStore.updateItems(state.easelId, items.map(item => ({ id: item.id, color: name }))));
}

function togglePopover(pop, anchor, force) {
  const open = force ?? pop.hidden;
  closePopovers(open ? pop : null);
  pop.hidden = !open;
  anchor?.setAttribute("aria-expanded", String(open));
}

function closePopovers(except = null) {
  for (const [pop, anchor] of [[ui.sharePop, ui.share]]) {
    if (pop === except) continue;
    pop.hidden = true;
    anchor.setAttribute("aria-expanded", "false");
  }
  closeMenu();
}

// ---- Context menus: Arc's item and canvas menus ----

function openMenu(x, y, entries) {
  closeMenu();
  const build = list => list.map(entry => {
    if (entry === "-") return el("div", { class: "menu-separator", role: "separator" });
    const row = el("button", { type: "button", class: "menu-item", role: entry.checked === undefined ? "menuitem" : "menuitemcheckbox" },
      el("span", { class: "menu-check" }, entry.checked ? "✓" : ""),
      el("span", { class: "menu-label" }, entry.label),
      el("span", { class: "menu-key" }, entry.submenu ? "›" : entry.key || ""));
    row.disabled = !!entry.disabled;
    if (entry.danger) row.classList.add("danger");
    if (entry.checked !== undefined) row.setAttribute("aria-checked", String(!!entry.checked));
    if (entry.submenu) {
      const sub = el("div", { class: "menu submenu", role: "menu" }, ...build(entry.submenu));
      row.append(sub);
      row.classList.add("has-submenu");
    } else {
      row.addEventListener("click", event => {
        event.stopPropagation();
        closeMenu();
        guard(entry.run);
      });
    }
    return row;
  });
  ui.contextMenu.replaceChildren(...build(entries));
  ui.contextMenu.hidden = false;
  const board = document.documentElement.getBoundingClientRect();
  const width = ui.contextMenu.offsetWidth;
  const height = ui.contextMenu.offsetHeight;
  ui.contextMenu.style.left = `${Math.min(x, board.width - width - 6)}px`;
  ui.contextMenu.style.top = `${Math.min(y, board.height - height - 6)}px`;
}

function closeMenu() {
  if (ui.contextMenu) ui.contextMenu.hidden = true;
}

function onItemContextMenu(event) {
  if (state.view !== "board" || event.target.closest("textarea:not([readonly])") && state.editingId) return;
  event.preventDefault();
  event.stopPropagation();
  const id = event.currentTarget.dataset.id;
  if (!state.selected.has(id)) selectOnly(id);
  openMenu(event.clientX, event.clientY, [
    { label: "Bring to Front", run: () => restack(true) },
    { label: "Send to Back", run: () => restack(false) },
    { label: "Delete", key: "⌫", run: deleteSelection },
    "-",
    { label: "Cut", key: accelLabel("X"), run: cutSelection },
    { label: "Copy", key: accelLabel("C"), run: copySelection },
    { label: "Paste", key: accelLabel("V"), run: pasteFromClipboard },
    "-",
    { label: "Duplicate", key: accelLabel("D"), run: duplicateSelection },
  ]);
}

function onCanvasContextMenu(event) {
  if (state.view !== "board" || event.target.closest(".item, #tools, #corner, .popover, #stepper, .menu")) return;
  event.preventDefault();
  const palette = readPref(PALETTE_PREF, "vibrant");
  const point = surfacePoint(event);
  openMenu(event.clientX, event.clientY, [
    { label: "Paste", key: accelLabel("V"), run: () => pasteFromClipboard(point) },
    "-",
    { label: "Color Palette", submenu: [
      { label: "Vibrant", checked: palette !== "chill", run: () => setPalette("vibrant") },
      { label: "Chill", checked: palette === "chill", run: () => setPalette("chill") },
    ] },
    { label: "Use Alignment Guides", checked: readBoolPref(GUIDES_PREF, true), run: () => Services.prefs.setBoolPref(GUIDES_PREF, !readBoolPref(GUIDES_PREF, true)) },
  ]);
}

function setPalette(name) {
  Services.prefs.setStringPref(PALETTE_PREF, name);
  buildPalette();
  for (const node of state.itemNodes.values()) {
    if (DRAWN_KINDS.has(node._item?.kind)) node.style.setProperty("--ink", colorValue(node._item.color));
  }
}

const mac = () => navigator.platform.startsWith("Mac");
function accelLabel(key) {
  return mac() ? `⌘${key}` : `Ctrl+${key}`;
}

async function restack(front) {
  const items = selectedItems().sort((a, b) => a.z - b.z);
  if (!items.length) return;
  let z = front ? topZ() : bottomZ() - items.length;
  await change(() => EaselStore.updateItems(state.easelId, items.map(item => ({ id: item.id, z: ++z }))));
}

// ---- Clipboard: cut, copy, paste and duplicate items ----

// Copied items stay in the browser window, so they can be pasted into another easel. The system
// clipboard gets their text and links; a paste that still finds that text pastes the items.
function itemClipboard() {
  const zennia = chromeWindow()?.Zennia;
  return zennia ? (zennia.easelClipboard ??= { stamp: "", easelId: "", items: [], count: 0 }) : null;
}

function clipboardText(items) {
  return items.map(item => item.text || item.sourceUrl || item.sourceTitle || itemLabel(item)).filter(Boolean).join("\n") || "Easel items";
}

async function copySelection() {
  const items = selectedItems();
  const clip = itemClipboard();
  if (!items.length || !clip) return;
  const stamp = clipboardText(items);
  Object.assign(clip, { stamp, easelId: state.easelId, items: clone(items), count: 0, cut: false });
  await navigator.clipboard.writeText(stamp);
}

// A cut item leaves the board but keeps its image file until the board is next opened, so it
// can still be pasted.
async function cutSelection() {
  await copySelection();
  await deleteSelection();
  const clip = itemClipboard();
  if (clip) clip.cut = true;
}

// Pastes copied items: each paste of a copy steps 30 points further, as in Arc; a cut item
// returns where it was; a paste at a point puts the group's corner there.
async function pasteItems(at = null) {
  const clip = itemClipboard();
  if (!clip?.items.length) return false;
  let dx = 0;
  let dy = 0;
  if (at) {
    const box = bounds(clip.items);
    dx = Math.round(at.x - box.x);
    dy = Math.round(at.y - box.y);
  } else if (!clip.cut && clip.easelId === state.easelId) {
    clip.count = (clip.count ?? 0) + 1;
    dx = PASTE_OFFSET * clip.count;
    dy = PASTE_OFFSET * clip.count;
  }
  const copies = await change(() => EaselStore.copyItems(clip.easelId, clip.items, state.easelId, { dx, dy }));
  if (!copies?.length) return false;
  state.selected = new Set(copies.map(item => item.id));
  await refreshBoard();
  return true;
}

async function pasteFromClipboard(at = null) {
  const clip = itemClipboard();
  const text = await navigator.clipboard.readText().catch(() => "");
  if (clip?.items.length && text === clip.stamp && await pasteItems(at)) return;
  const url = parseWebUrl(text);
  if (url) await addLinkItem(url, at);
  else if (text.trim()) await addTextItem(text.trim(), at);
}

async function duplicateSelection() {
  const items = selectedItems();
  if (!items.length) return;
  const copies = await change(() => EaselStore.copyItems(state.easelId, items.map(item => item.id), state.easelId, { dx: PASTE_OFFSET, dy: PASTE_OFFSET }));
  state.selected = new Set(copies.map(item => item.id));
  await refreshBoard();
}

async function deleteSelection() {
  const ids = [...state.selected];
  if (!ids.length) return;
  for (const id of ids) {
    cancelNoteSave(id);
    state.itemNodes.get(id)?.remove();
    state.itemNodes.delete(id);
  }
  state.selected.clear();
  applySelection();
  await change(() => EaselStore.removeItems(state.easelId, ids));
}

// ---- Pointer: select, move, resize, marquee and draw ----

function surfacePoint(event) {
  const rect = ui.surface.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / state.zoom, y: (event.clientY - rect.top) / state.zoom };
}

function onItemPointerDown(event) {
  if (event.button !== 0 || state.gesture || state.tool !== "select") return;
  if (event.target.closest(".caption button, .link-bar button")) return;
  const node = event.currentTarget;
  const id = node.dataset.id;
  closePopovers();
  state.titleSelected = false;
  if (state.titleEditing) ui.title.blur();
  // Text being edited, and note text, belong to the textarea rather than a drag.
  if (event.target.closest("textarea") && (node._item.kind === "note" || node.classList.contains("editing"))) return;
  event.preventDefault();
  if (event.shiftKey && !event.target.closest(".handle")) {
    if (state.selected.has(id)) {
      state.selected.delete(id);
      applySelection();
      return;
    }
    state.selected.add(id);
  } else if (!state.selected.has(id)) {
    state.selected = new Set([id]);
  }
  applySelection();
  node.focus({ preventScroll: true });
  const corner = event.target.closest(".handle")?.dataset.corner;
  startGesture(event, corner ? "resize" : "move", node, corner);
}

function onGroupPointerDown(event) {
  if (event.button !== 0 || state.gesture) return;
  const corner = event.target.closest(".handle")?.dataset.corner;
  if (!corner) return;
  event.preventDefault();
  event.stopPropagation();
  startGesture(event, "group", ui.groupBox, corner);
}

function startGesture(event, mode, node, corner = "") {
  const items = mode === "resize" ? [node._item] : selectedItems();
  const origins = new Map(items.map(item => [item.id, { x: item.x, y: item.y, w: item.w, h: item.h, z: item.z }]));
  const box = bounds([...origins.values()]);
  const top = topZ();
  state.gesture = {
    mode,
    node,
    corner,
    items,
    origins,
    box,
    before: clone(state.easel?.items ?? []),
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    ratio: mode === "resize" && (isImageItem(node._item) || node._item.kind === "link") ? node._item.w / Math.max(1, node._item.h - CAPTION_H) : 0,
    geometry: new Map(),
    // A moved item comes to the front, as in Arc.
    raise: mode === "move" ? items.filter(item => item.z < top).sort((a, b) => a.z - b.z) : [],
  };
  let z = top;
  for (const item of state.gesture.raise) state.itemNodes.get(item.id).style.zIndex = String(++z);
  capturePointer(ui.scroll, event.pointerId);
  placeOverlays();
}

function onGesturePointerMove(event) {
  const gesture = state.gesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return false;
  const dx = (event.clientX - gesture.startX) / state.zoom;
  const dy = (event.clientY - gesture.startY) / state.zoom;
  if (!gesture.moved && Math.hypot(dx, dy) * state.zoom < DRAG_THRESHOLD) return true;
  gesture.moved = true;
  if (gesture.mode === "marquee") {
    updateMarquee(gesture, event);
    return true;
  }
  for (const id of gesture.origins.keys()) state.itemNodes.get(id)?.classList.add("dragging");
  if (gesture.mode === "move") {
    const [sx, sy] = snapMove(gesture, dx, dy);
    for (const [id, origin] of gesture.origins) {
      gesture.geometry.set(id, { x: Math.max(0, Math.round(origin.x + sx)), y: Math.max(0, Math.round(origin.y + sy)), w: origin.w, h: origin.h });
    }
  } else if (gesture.mode === "resize") {
    const [id, origin] = [...gesture.origins][0];
    gesture.geometry.set(id, resizedGeometry(origin, dx, dy, gesture.ratio, gesture.corner));
  } else {
    const next = resizedGeometry(gesture.box, dx, dy, gesture.box.w / Math.max(1, gesture.box.h), gesture.corner);
    const scale = next.w / Math.max(1, gesture.box.w);
    for (const [id, origin] of gesture.origins) {
      gesture.geometry.set(id, {
        x: Math.round(next.x + (origin.x - gesture.box.x) * scale),
        y: Math.round(next.y + (origin.y - gesture.box.y) * scale),
        w: Math.max(MIN_W, Math.round(origin.w * scale)),
        h: Math.max(MIN_H, Math.round(origin.h * scale)),
      });
    }
  }
  for (const [id, geometry] of gesture.geometry) {
    const node = state.itemNodes.get(id);
    if (!node) continue;
    applyGeometry(node, geometry);
    const art = node.querySelector("svg.art");
    if (art && gesture.mode !== "move") drawArt(art, { ...node._item, ...geometry });
  }
  placeOverlays();
  return true;
}

// Alignment guides: the moving box's edges and centre snap to other items' edges and centres.
function snapMove(gesture, dx, dy) {
  hideGuides();
  if (!readBoolPref(GUIDES_PREF, true)) return [dx, dy];
  const box = gesture.box;
  const others = (state.easel?.items ?? []).filter(item => !gesture.origins.has(item.id));
  const lines = axis => others.flatMap(item => axis === "x"
    ? [item.x, item.x + item.w / 2, item.x + item.w]
    : [item.y, item.y + item.h / 2, item.y + item.h]);
  const best = (edges, targets) => {
    let pick = null;
    for (const edge of edges) for (const target of targets) {
      const distance = target - edge;
      if (Math.abs(distance) <= SNAP / state.zoom && (!pick || Math.abs(distance) < Math.abs(pick.distance))) pick = { distance, at: target };
    }
    return pick;
  };
  const x = box.x + dx;
  const y = box.y + dy;
  const snapX = best([x, x + box.w / 2, x + box.w], lines("x"));
  const snapY = best([y, y + box.h / 2, y + box.h], lines("y"));
  if (snapX) {
    dx += snapX.distance;
    showGuide(ui.guideX, { x: snapX.at, y: 0, w: 1, h: parseFloat(ui.surface.style.height) || SURFACE_MIN_H });
  }
  if (snapY) {
    dy += snapY.distance;
    showGuide(ui.guideY, { x: 0, y: snapY.at, w: parseFloat(ui.surface.style.width) || SURFACE_MIN_W, h: 1 });
  }
  return [dx, dy];
}

function showGuide(node, geometry) {
  node.hidden = false;
  applyGeometry(node, geometry);
}

function hideGuides() {
  ui.guideX.hidden = true;
  ui.guideY.hidden = true;
}

// Corner resizing. Images and link cards keep their aspect ratio; the opposite corner stays put.
function resizedGeometry(origin, dx, dy, ratio, corner = "se") {
  const west = corner.includes("w");
  const north = corner.includes("n");
  const minW = ratio ? Math.max(MIN_W, Math.max(1, MIN_H - CAPTION_H) * ratio) : MIN_W;
  let w = Math.max(minW, origin.w + (west ? -dx : dx));
  let h = ratio ? w / ratio + CAPTION_H : Math.max(MIN_H, origin.h + (north ? -dy : dy));
  if (!ratio) w = Math.max(MIN_W, w);
  const x = west ? origin.x + origin.w - w : origin.x;
  const y = north ? origin.y + origin.h - h : origin.y;
  return { x: Math.round(Math.max(0, x)), y: Math.round(Math.max(0, y)), w: Math.round(w), h: Math.round(h) };
}

function updateMarquee(gesture, event) {
  const start = gesture.surfaceStart;
  const point = surfacePoint(event);
  const rect = { x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), w: Math.abs(point.x - start.x), h: Math.abs(point.y - start.y) };
  ui.marquee.hidden = false;
  applyGeometry(ui.marquee, rect);
  const hit = (state.easel?.items ?? []).filter(item =>
    item.x < rect.x + rect.w && item.x + item.w > rect.x && item.y < rect.y + rect.h && item.y + item.h > rect.y);
  state.selected = new Set([...gesture.keep, ...hit.map(item => item.id)]);
  applySelection();
}

async function finishGesture(event, cancelled) {
  const gesture = state.gesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return false;
  state.gesture = null;
  hideGuides();
  if (ui.scroll.hasPointerCapture(event.pointerId)) ui.scroll.releasePointerCapture(event.pointerId);
  if (gesture.mode === "marquee") {
    ui.marquee.hidden = true;
    applySelection();
    flushRender();
    return true;
  }
  for (const id of gesture.origins.keys()) state.itemNodes.get(id)?.classList.remove("dragging");
  const moved = !cancelled && gesture.moved && gesture.geometry.size;
  const patches = [];
  if (moved) {
    let z = topZ();
    const raised = new Map(gesture.raise.map(item => [item.id, ++z]));
    for (const [id, geometry] of gesture.geometry) {
      const patch = { id, ...geometry };
      if (raised.has(id)) patch.z = raised.get(id);
      patches.push(patch);
    }
  }
  // Put everything back where the store has it; a successful write re-renders the new places.
  for (const [id, origin] of gesture.origins) {
    const node = state.itemNodes.get(id);
    if (!node) continue;
    const next = patches.find(patch => patch.id === id) ?? origin;
    applyGeometry(node, next);
    node.style.zIndex = String(next.z ?? node._item.z);
    Object.assign(node._item, next);
    const art = node.querySelector("svg.art");
    if (art) drawArt(art, node._item);
  }
  placeOverlays();
  if (patches.length) {
    pushUndo(gesture.before);
    try {
      await EaselStore.updateItems(state.easelId, patches);
    } finally {
      flushRender();
    }
  } else {
    flushRender();
  }
  return true;
}

function flushRender() {
  if (!state.renderPending) return;
  state.renderPending = false;
  guard(refreshBoard);
}

// Pointer presses on the canvas: draw with a tool, or select and marquee with the pointer.
function onScrollPointerDown(event) {
  if (event.button !== 0 || state.gesture || state.draft) return;
  if (event.target.closest("#tools, #corner, .popover, #stepper, .menu, #group-box .handle")) return;
  if (state.tool !== "select") {
    onDrawPointerDown(event);
    return;
  }
  if (event.target.closest(".item, #title-box")) return;
  closePopovers();
  if (state.titleEditing) ui.title.blur();
  const keep = event.shiftKey ? [...state.selected] : [];
  if (!event.shiftKey) clearSelection();
  state.titleSelected = false;
  state.gesture = {
    mode: "marquee",
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    surfaceStart: surfacePoint(event),
    keep,
    moved: false,
    origins: new Map(),
  };
  capturePointer(ui.scroll, event.pointerId);
}

function onScrollPointerMove(event) {
  if (onGesturePointerMove(event)) return;
  onDrawPointerMove(event);
}

function onScrollPointerUp(event, cancelled) {
  guard(async () => {
    if (await finishGesture(event, cancelled)) return;
    await finishDraw(event, cancelled);
  });
}

// Drawing tools take the pointer anywhere on the canvas, including over captures.
function onDrawPointerDown(event) {
  if (event.target.closest(".item-text.editing")) return;
  event.preventDefault();
  event.stopPropagation();
  closePopovers();
  const start = surfacePoint(event);
  if (state.tool === "text") {
    guard(() => addTextAt(start.x - 6, start.y - TEXT_SIZE.h / 2));
    return;
  }
  const color = state.tool === "pen" ? "ink" : SHAPE_COLORS[state.shapeColor % SHAPE_COLORS.length];
  const root = svg("svg", { id: "draft", "aria-hidden": "true" });
  root.style.setProperty("--ink", colorValue(color));
  ui.surface.append(root);
  state.draft = { tool: state.tool, pointerId: event.pointerId, start, points: [[start.x, start.y]], root, color };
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
  else if (draft.tool === "rect") shapes = [svg("rect", { class: "fill", x: box.x, y: box.y, width: box.w, height: box.h, rx: 6 })];
  else if (draft.tool === "arrow") shapes = arrowShapes(draft.points);
  else shapes = [svg("path", { class: "stroke", d: strokePath(draft.points), "stroke-width": PEN_STROKE })];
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
  if (draft.tool !== "pen") state.shapeColor++;
  const added = await change(() => EaselStore.addItem(state.easelId, { ...item, color: draft.color }));
  // Shapes return to the pointer, as in Arc; the pen stays on for the next stroke.
  if (draft.tool !== "pen") {
    setTool("select");
    selectOnly(added.id);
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
  const stroke = tool === "arrow" ? ARROW_STROKE : PEN_STROKE;
  const pad = stroke + (tool === "arrow" ? 14 : 2);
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

// Opens a captured page: its tab when it is open, otherwise in a Glance, as Arc's Peek does.
function openSource(url) {
  if (!/^https?:/i.test(url)) throw new Error("Only web pages can be opened from an easel.");
  const feature = easels();
  if (feature?.openSource) {
    feature.openSource(url);
    return;
  }
  chromeWindow().openTrustedLinkIn(url, "tab");
}

// Arc asks before turning a screenshot into a live view; turning it back needs no question.
async function toggleLive(item) {
  if (!(item?.region || item?.docRect)) return;
  if (item.kind !== "live") {
    const confirmed = await confirmDialog({
      title: "Replace this screenshot with the live website?",
      text: "See an up-to-date view of whatever you've captured. It refreshes from the page while this easel is open, even after you close its tab. This does not work on all sites. You can always flip back to the screenshot by pressing ⏸.",
      ok: "Make it Live",
      ribbon: true,
    });
    if (!confirmed) return;
  }
  const kind = item.kind === "live" ? "snapshot" : "live";
  await change(() => EaselStore.updateItem(state.easelId, item.id, { kind, stale: false }));
  if (kind === "live") requestLiveRefresh();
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
  return target instanceof Element && Boolean(target.closest("input, textarea:not([readonly]), select, [contenteditable]"));
}

function onKeyDown(event) {
  // ⌘D duplicates on the board. Everywhere else on this page, including the
  // gallery and text being typed, it must not reach Firefox's Bookmark Page.
  const accelD = (mac() ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "d";
  if (accelD) event.preventDefault();
  if (onDialogKey(event)) return;
  if (state.view === "gallery") {
    if (event.key === "Escape") closeMenu();
    return;
  }
  if (state.view !== "board" || state.gesture) return;
  const accel = mac() ? event.metaKey : event.ctrlKey;
  // Zoom belongs to the canvas, not the page; the toolbar keeps its size.
  if (accel && !event.altKey && ["=", "+", "-", "_", "0"].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "0") setZoom(1);
    else stepZoom(event.key === "-" || event.key === "_" ? -1 : 1);
    return;
  }
  if (event.key === "Escape") {
    if (!ui.contextMenu.hidden) {
      closeMenu();
      return;
    }
    if (state.editingId || state.titleEditing) {
      // Escape commits the text and lets go of it, as in Arc.
      document.activeElement?.blur();
      clearSelection();
      return;
    }
    closePopovers();
    if (state.tool !== "select") setTool("select");
    else clearSelection();
    return;
  }
  if (isTyping(event.target)) return;
  if (accel && !event.altKey) {
    const key = event.key.toLowerCase();
    const handled = {
      z: () => (event.shiftKey ? redo() : undo()),
      y: () => (mac() ? null : redo()),
      d: duplicateSelection,
      a: () => {
        state.selected = new Set(state.itemNodes.keys());
        state.titleSelected = false;
        applySelection();
      },
      c: () => (state.selected.size ? copySelection() : null),
      x: () => (state.selected.size ? cutSelection() : null),
    }[key];
    if (handled && (key !== "y" || !mac())) {
      if ((key === "c" || key === "x") && !state.selected.size) return;
      event.preventDefault();
      event.stopPropagation();
      guard(handled);
    }
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const tool = TOOL_KEYS[event.key.toLowerCase()];
  if (tool && !event.shiftKey) {
    event.preventDefault();
    setTool(tool);
    return;
  }
  if (state.titleSelected && event.key === "Enter") {
    event.preventDefault();
    startTitleEditing();
    return;
  }
  if (!state.selected.size) return;
  // Arrow keys nudge by one pixel, with or without Shift, as in Arc.
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    guard(deleteSelection);
  } else if (event.key === "Enter" && singleSelected()?.kind === "text") {
    event.preventDefault();
    startEditing(state.itemNodes.get(singleSelected().id));
  } else if (moves[event.key]) {
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    guard(() => nudgeSelection(dx, dy));
  }
}

async function nudgeSelection(dx, dy) {
  const items = selectedItems();
  const patches = [];
  for (const item of items) {
    const x = Math.max(0, item.x + dx);
    const y = Math.max(0, item.y + dy);
    if (x === item.x && y === item.y) continue;
    item.x = x;
    item.y = y;
    applyGeometry(state.itemNodes.get(item.id), item);
    patches.push({ id: item.id, x, y });
  }
  if (!patches.length) return;
  placeOverlays();
  await change(() => EaselStore.updateItems(state.easelId, patches));
}

// ---- Zoom ----

function setZoom(value, anchor = null) {
  const zoom = Math.min(ZOOMS[ZOOMS.length - 1], Math.max(ZOOMS[0], value));
  const scroll = ui.scroll;
  const rect = scroll.getBoundingClientRect();
  const at = anchor ?? { x: rect.left + scroll.clientWidth / 2, y: rect.top + scroll.clientHeight / 2 };
  const point = { x: (scroll.scrollLeft + at.x - rect.left) / state.zoom, y: (scroll.scrollTop + at.y - rect.top) / state.zoom };
  state.zoom = zoom;
  ui.surface.style.zoom = String(zoom);
  ui.board.classList.toggle("zoomed-out", zoom < 1);
  scroll.scrollLeft = point.x * zoom - (at.x - rect.left);
  scroll.scrollTop = point.y * zoom - (at.y - rect.top);
  syncViewWidth();
  placeOverlays();
}

function stepZoom(direction, anchor = null) {
  const index = ZOOMS.findIndex(value => value >= state.zoom - 0.001);
  const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (index < 0 ? ZOOMS.length - 1 : index) + direction))];
  setZoom(next, anchor);
}

// Pinch (a wheel event with Ctrl) zooms the canvas around the pointer.
function onWheel(event) {
  if (state.view !== "board" || !event.ctrlKey) return;
  event.preventDefault();
  const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.01));
  setZoom(state.zoom * factor, { x: event.clientX, y: event.clientY });
}

// ---- Adding items ----

// The centre of the visible part of the board, in surface coordinates.
function viewCenter() {
  const scroll = ui.scroll;
  return {
    x: (scroll.scrollLeft + scroll.clientWidth / 2) / state.zoom,
    y: (scroll.scrollTop + scroll.clientHeight / 2) / state.zoom,
  };
}

// New items go in free space near the given point, or near the middle of the view.
function freeSpot(w, h, at = null) {
  if (at) return { x: Math.max(0, Math.round(at.x - w / 2)), y: Math.max(0, Math.round(at.y - h / 2)) };
  return findFreeSpot(state.easel?.items ?? [], w, h, viewCenter());
}

async function addTextAt(x, y) {
  const item = await change(() => EaselStore.addItem(state.easelId, {
    kind: "text",
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y)),
    w: TEXT_SIZE.w,
    h: TEXT_SIZE.h,
    text: "",
    color: "ink",
    fontSize: TEXT_SIZES[0],
    fontFamily: "sans",
  }));
  setTool("select");
  selectOnly(item.id);
  await refreshBoard();
  const node = state.itemNodes.get(item.id);
  if (node) startEditing(node);
}

async function addTextItem(text, at = null) {
  const spot = freeSpot(TEXT_SIZE.w, TEXT_SIZE.h, at);
  const item = await change(() => EaselStore.addItem(state.easelId, {
    kind: "text", ...spot, w: TEXT_SIZE.w, h: TEXT_SIZE.h, text, color: "ink", fontSize: TEXT_SIZES[0], fontFamily: "sans",
  }));
  selectOnly(item.id);
  await refreshBoard();
  const node = state.itemNodes.get(item.id);
  if (node) {
    fitText(node);
    await saveTextHeight(item.id);
  }
}

function onSurfaceDoubleClick(event) {
  if (state.tool !== "select") return;
  if (event.target.closest("#title-box")) {
    startTitleEditing();
    return;
  }
  if (event.target !== ui.surface && event.target !== ui.scroll) return;
  const at = surfacePoint(event);
  guard(() => addTextAt(at.x - 6, at.y - TEXT_SIZE.h / 2));
}

function parseWebUrl(text) {
  const candidate = String(text ?? "").trim();
  if (!candidate || /\s/.test(candidate)) return "";
  try {
    const url = new URL(candidate);
    return /^https?:$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

// The page's title and preview image (og:image), fetched without cookies. Parsing never runs
// the page's scripts. Any failure leaves a plain card with the address.
async function linkPreview(url) {
  const response = await fetch(url, { credentials: "omit", redirect: "follow", signal: AbortSignal.timeout(LINK_FETCH_MS) });
  if (!response.ok || !/html/i.test(response.headers.get("content-type") || "")) return { title: "" };
  const text = (await response.text()).slice(0, LINK_MAX_BYTES);
  const doc = new DOMParser().parseFromString(text, "text/html");
  const meta = name => doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content")?.trim() || "";
  const title = meta("og:title") || meta("twitter:title") || doc.title?.trim() || "";
  const image = meta("og:image") || meta("og:image:url") || meta("twitter:image");
  let png = null;
  if (image) {
    try {
      const imageUrl = new URL(image, response.url).href;
      if (/^https?:/i.test(imageUrl)) {
        const blob = await (await fetch(imageUrl, { credentials: "omit", signal: AbortSignal.timeout(LINK_FETCH_MS) })).blob();
        const bitmap = await createImageBitmap(blob);
        try {
          png = { bytes: await encodePng(bitmap, LINK_THUMB_W), w: bitmap.width, h: bitmap.height };
        } finally {
          bitmap.close();
        }
      }
    } catch (error) {
      console.error("[Zennia] Could not load the link preview image", error);
    }
  }
  return { title, png };
}

async function addLinkItem(url, at = null) {
  let preview = { title: "", png: null };
  try {
    preview = await linkPreview(url);
  } catch (error) {
    console.error("[Zennia] Could not load the link preview", error);
  }
  const thumbH = preview.png ? Math.round(Math.min(LINK_THUMB_H * 1.4, Math.max(LINK_THUMB_H * 0.6, LINK_W * preview.png.h / preview.png.w))) : 0;
  const h = thumbH + LINK_BAR_H;
  const spot = freeSpot(LINK_W, h, at);
  const item = await change(() => EaselStore.addItem(state.easelId, {
    kind: "link",
    ...spot,
    w: LINK_W,
    h,
    sourceUrl: url,
    sourceTitle: preview.title || hostOf(url),
    region: null,
    text: "",
  }, preview.png?.bytes ?? null));
  selectOnly(item.id);
  await refreshBoard();
}

async function addImageFile(blob, { title = "", at = null, sourceUrl = "" } = {}) {
  if (!blob) throw new Error("The image could not be read.");
  const bitmap = await createImageBitmap(blob);
  try {
    const w = Math.min(bitmap.width, PASTE_MAX_W);
    const h = Math.round(w * bitmap.height / bitmap.width) + CAPTION_H;
    // PNG bytes are stored as they are; other formats are redrawn so the store only ever gets PNG.
    const png = blob.type === "image/png"
      ? new Uint8Array(await blob.arrayBuffer())
      : await encodePng(bitmap);
    const spot = freeSpot(w, h, at);
    const item = await change(() => EaselStore.addItem(state.easelId, {
      kind: "snapshot",
      ...spot,
      w,
      h,
      sourceUrl,
      sourceTitle: title,
      region: null,
      text: "",
    }, png));
    selectOnly(item.id);
    await refreshBoard();
  } finally {
    bitmap.close();
  }
}

function onImageChosen() {
  const file = ui.imageInput.files?.[0];
  if (file) guard(() => addImageFile(file, { title: file.name }));
}

function onPaste(event) {
  if (state.view !== "board" || isTyping(event.target) || !event.clipboardData) return;
  const data = event.clipboardData;
  const text = data.getData("text/plain");
  const clip = itemClipboard();
  if (clip?.items.length && text === clip.stamp) {
    event.preventDefault();
    guard(async () => {
      if (!(await pasteItems())) await addTextItem(text);
    });
    return;
  }
  const imageFile = [...data.items].find(item => item.kind === "file" && item.type.startsWith("image/"));
  if (imageFile) {
    event.preventDefault();
    guard(() => addImageFile(imageFile.getAsFile()));
    return;
  }
  const url = parseWebUrl(text);
  if (url) {
    event.preventDefault();
    guard(() => addLinkItem(url));
  }
}

// ---- Drag and drop: files, page images, links and tabs ----

const TAB_TYPE = "application/x-moz-tabbrowser-tab";

function onDragOver(event) {
  if (state.view !== "board") return;
  // Anything dropped on the board stays on the board; the tab never navigates away.
  event.preventDefault();
  event.dataTransfer.dropEffect = event.dataTransfer.types.includes(TAB_TYPE) ? "move" : "copy";
}

function droppedUrl(data) {
  const mozUrl = data.getData("text/x-moz-url").split("\n")[0];
  const list = data.getData("text/uri-list").split(/\r?\n/).find(line => line && !line.startsWith("#"));
  return parseWebUrl(mozUrl) || parseWebUrl(list) || parseWebUrl(data.getData("text/plain"));
}

// A dragged page image brings its address in text/html as an <img>.
function droppedImageUrl(data) {
  const html = data.getData("text/html");
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  const images = doc.querySelectorAll("img[src]");
  if (images.length !== 1 || doc.body.textContent.trim()) return "";
  return parseWebUrl(images[0].getAttribute("src"));
}

function onDrop(event) {
  if (state.view !== "board") return;
  event.preventDefault();
  event.stopPropagation();
  const data = event.dataTransfer;
  const at = surfacePoint(event);
  // A tab dropped on an easel opens beside it, as in Arc.
  if (data.types.includes(TAB_TYPE)) {
    const tab = data.mozGetDataAt(TAB_TYPE, 0);
    if (tab && tab !== ownTab()) easels()?.splitTabs(ownTab(), tab);
    return;
  }
  const files = [...(data.files ?? [])].filter(file => file.type.startsWith("image/"));
  if (files.length) {
    guard(async () => {
      for (const [index, file] of files.entries()) {
        await addImageFile(file, { title: file.name, at: { x: at.x + index * PASTE_OFFSET, y: at.y + index * PASTE_OFFSET } });
      }
    });
    return;
  }
  const imageUrl = droppedImageUrl(data);
  if (imageUrl) {
    guard(async () => {
      try {
        const blob = await (await fetch(imageUrl, { credentials: "omit", signal: AbortSignal.timeout(LINK_FETCH_MS) })).blob();
        await addImageFile(blob, { at, sourceUrl: droppedUrl(data) || imageUrl, title: "" });
      } catch (error) {
        console.error("[Zennia] Could not load the dropped image", error);
        await addLinkItem(droppedUrl(data) || imageUrl, at);
      }
    });
    return;
  }
  const url = droppedUrl(data);
  if (url) {
    guard(() => addLinkItem(url, at));
    return;
  }
  const text = data.getData("text/plain").trim();
  if (text) guard(() => addTextItem(text, at));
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
  picker.defaultString = `${safeName(state.easel?.title)}.png`;
  picker.defaultExtension = "png";
  const result = await new Promise(resolve => picker.open(resolve));
  if (result === Ci.nsIFilePicker.returnCancel || !picker.file) return;
  await IOUtils.write(picker.file.path, new Uint8Array(await blob.arrayBuffer()));
}

function openBeside() {
  const feature = easels();
  if (!feature?.splitEasel || !feature.splitEasel(ownTab())) showError("Open another tab to show this easel beside it.");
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
  Services.obs.removeObserver(commandObserver, COMMAND_TOPIC);
  clearInterval(state.tickTimer);
  clearTimeout(state.renderTimer);
  for (const itemId of [...state.noteTimers.keys()]) flushNoteSave(itemId);
  if (state.titleEditing) guard(saveTitle);
}

async function route() {
  const easelId = new URLSearchParams(window.location.search).get("id") || "";
  if (!easelId) return showGallery();
  return showBoard(easelId);
}

// The page runs in a tab as a chrome document, where a plain link click opens a new background
// tab. The page's own links (back to the gallery, a gallery card) navigate in place instead.
function onLinkClick(event) {
  // In a chrome document the right button also fires click, on release; the menu it just
  // opened must stay open, so only a primary click outside the menu closes it.
  if (event.button === 0 && !event.target.closest?.("#context-menu")) closeMenu();
  const link = event.target.closest?.("a[href]");
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!link.href.startsWith("chrome://zennia/content/easels/")) return;
  event.preventDefault();
  window.location.assign(link.href);
}

function boot() {
  Object.assign(ui, {
    gallery: byId("gallery"),
    gallerySearch: byId("gallery-search"),
    newEasel: byId("new-easel"),
    exportAll: byId("export-all"),
    cards: byId("cards"),
    empty: byId("empty"),
    board: byId("board"),
    title: byId("title"),
    titleBox: byId("title-box"),
    boardEmpty: byId("board-empty"),
    groupBox: byId("group-box"),
    marquee: byId("marquee"),
    guideX: byId("guide-x"),
    guideY: byId("guide-y"),
    tools: byId("tools"),
    splitButton: byId("split-button"),
    palette: byId("palette"),
    stepper: byId("stepper"),
    sizeUp: byId("size-up"),
    sizeDown: byId("size-down"),
    fontCycle: byId("font-cycle"),
    share: byId("share"),
    sharePop: byId("share-pop"),
    savePng: byId("save-png"),
    exportHtml: byId("export-html"),
    copyPng: byId("copy-png"),
    contextMenu: byId("context-menu"),
    imageInput: byId("image-input"),
    scroll: byId("scroll"),
    surface: byId("surface"),
    missing: byId("missing"),
    missingText: byId("missing-text"),
    dialogLayer: byId("dialog-layer"),
    dialogTitle: byId("dialog-title"),
    dialogText: byId("dialog-text"),
    dialogRibbon: byId("dialog-ribbon"),
    dialogOk: byId("dialog-ok"),
    dialogOkLabel: byId("dialog-ok-label"),
    dialogCancel: byId("dialog-cancel"),
    error: byId("error"),
  });
  try {
    const { PrivateBrowsingUtils } = ChromeUtils.importESModule("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
    if (PrivateBrowsingUtils.isWindowPrivate(window.browsingContext.topChromeWindow)) {
      showMessage("Easels are unavailable in private windows.");
      return;
    }
    ({ EaselStore, findFreeSpot } = ChromeUtils.importESModule(STORE_URL));
  } catch (error) {
    showMessage(`Easels could not load its store (${error.message}). Restart Zen after installing Zennia.`);
    return;
  }
  Services.obs.addObserver(changeObserver, CHANGED_TOPIC);
  Services.obs.addObserver(commandObserver, COMMAND_TOPIC);
  window.addEventListener("pagehide", onPageHide);
  ui.newEasel.addEventListener("click", () => guard(createEasel));
  ui.exportAll.addEventListener("click", () => guard(exportAll));
  ui.gallerySearch.addEventListener("input", () => {
    state.galleryQuery = ui.gallerySearch.value;
    guard(showGallery);
  });
  ui.title.readOnly = true;
  ui.title.addEventListener("keydown", onTitleKey);
  ui.title.addEventListener("input", fitTitle);
  ui.title.addEventListener("blur", stopTitleEditing);
  ui.titleBox.addEventListener("pointerdown", onTitlePointerDown);
  for (const node of ui.tools.querySelectorAll("[data-tool]")) {
    node.addEventListener("click", () => setTool(node.dataset.tool));
  }
  ui.splitButton.addEventListener("click", openBeside);
  ui.sizeUp.addEventListener("click", () => guard(() => stepSize(1)));
  ui.sizeDown.addEventListener("click", () => guard(() => stepSize(-1)));
  ui.fontCycle.addEventListener("click", () => guard(cycleFont));
  ui.share.addEventListener("click", () => togglePopover(ui.sharePop, ui.share));
  ui.copyPng.addEventListener("click", () => guard(copyImage));
  ui.savePng.addEventListener("click", () => guard(savePng));
  ui.exportHtml.addEventListener("click", () => guard(exportEasel));
  ui.dialogOk.addEventListener("click", () => closeDialog(true));
  ui.dialogCancel.addEventListener("click", () => closeDialog(false));
  ui.dialogLayer.addEventListener("pointerdown", event => {
    if (event.target === ui.dialogLayer) closeDialog(false);
  });
  ui.imageInput.addEventListener("change", onImageChosen);
  ui.groupBox.addEventListener("pointerdown", onGroupPointerDown);
  ui.scroll.addEventListener("pointerdown", onScrollPointerDown);
  ui.scroll.addEventListener("pointermove", onScrollPointerMove);
  ui.scroll.addEventListener("pointerup", event => onScrollPointerUp(event, false));
  ui.scroll.addEventListener("pointercancel", event => onScrollPointerUp(event, true));
  ui.scroll.addEventListener("dblclick", onSurfaceDoubleClick);
  ui.scroll.addEventListener("contextmenu", onCanvasContextMenu);
  ui.scroll.addEventListener("wheel", onWheel, { passive: false });
  ui.scroll.addEventListener("scroll", placeOverlays, { passive: true });
  new ResizeObserver(() => {
    syncViewWidth();
    placeOverlays();
  }).observe(ui.scroll);
  buildPalette();
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("paste", onPaste);
  document.addEventListener("dragover", onDragOver);
  document.addEventListener("drop", onDrop);
  document.addEventListener("click", onLinkClick);
  document.addEventListener("visibilitychange", refreshLiveIfShown);
  state.tickTimer = setInterval(updateLiveTimes, TICK_INTERVAL);
  guard(route);
}

if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", boot, { once: true });
else boot();
