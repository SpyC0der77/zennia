#!/usr/bin/env node
// Resets the development Zen (Marionette :2828) to the starting state of one parity scene.
//   node demo-video/easels-parity/scripts/zennia-setup.cjs <NN> [--port 2828] [--before]
//
// --before seeds the board the way phase 1 did for the before build (e6152cc): in an unpinned
// tab and with the default rectangle colour. record.sh passes it for the zennia-before label.
//
// Every scene: light appearance, window at (0,25) sized 1440x900, every easel removed,
// unpinned ordinary tabs closed, one https://en.wikipedia.org/wiki/Easel tab with its banners
// hidden and scrolled to the top, toasts and popups dismissed.
// Every scene also has "Parity Board" seeded with two captures (infobox image, lead paragraph)
// and a rectangle, laid out like the seeded Arc board and open in a pinned tab (as Arc keeps it
// above the sidebar divider). Bookmarks of easel pages (Cmd+D opens Add Bookmark in the before build) are removed.
// It also sets the development profile's default search engine to Wikipedia (a Google search from
// the Command Bar can show a CAPTCHA page with the machine's IP address) and removes Wikipedia
// search-result pages from history so they do not appear in Command Bar suggestions.
//   01-03        the Easel article is selected
//   04-08,10-12  the board is selected
//   09           the board is selected, split with https://en.wikipedia.org/wiki/Painting
// Prints a JSON summary with window coordinates of the seeded items (window coordinates equal
// pixels in the 1440x900 clip, and the coordinates used in the step files).
//
// Do not run this while the driver runs: starting a Marionette session closes the command bar.
const path = require('path');
const fs = require('fs');
const root = path.resolve(__dirname, '../../..');
const { Marionette } = require(path.join(root, 'apps/installer/scripts/marionette.cjs'));

const args = process.argv.slice(2);
const scene = parseInt(args.find((a) => /^\d+$/.test(a)) ?? '1', 10);
const portIndex = args.indexOf('--port');
const port = portIndex >= 0 ? Number(args[portIndex + 1]) : 2828;
const before = args.includes('--before');
const EASEL_URL = 'https://en.wikipedia.org/wiki/Easel';
const PAINTING_URL = 'https://en.wikipedia.org/wiki/Painting';
const BOARD_TITLE = 'Parity Board';
// Seeded items in window coordinates, measured from the seeded Arc board (README, "Seeded board").
const LAYOUT = {
  image: { x: 422, y: 197, w: 107, h: 223 },
  lead: { x: 720, y: 197, w: 259, h: 223 },
  rect: { x: 1049, y: 519, w: 202, h: 132 },
};
const cleanJs = fs.readFileSync(path.join(__dirname, 'wiki-clean.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function chrome(script, scriptArgs = []) {
  const m = await Marionette.connect(port);
  try { return await m.execute(script, scriptArgs, 120000); } finally { await m.close(); }
}

// A new session's content context is the selected tab, so select the tab first.
async function content(script) {
  const m = await Marionette.connect(port);
  try {
    await m.send('Marionette:SetContext', { value: 'content' });
    return await m.execute(script, [], 60000);
  } finally { await m.close(); }
}

const RESET = String.raw`
const [EASEL_URL] = arguments;
return (async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  Services.prefs.setIntPref("ui.systemUsesDarkTheme", 0);
  // Scene 3 presses Enter on "capture" in the Command Bar. In the before build that runs a web
  // search; Google answers automated profiles with a CAPTCHA page that shows the network's IP
  // address, so the development profile searches Wikipedia instead.
  let search = null;
  for (const url of ["moz-src:///toolkit/components/search/SearchService.sys.mjs", "resource://gre/modules/SearchService.sys.mjs"]) {
    try { search = ChromeUtils.importESModule(url).SearchService; break; } catch {}
  }
  if (search) {
    await search.init();
    const wiki = (await search.getVisibleEngines()).find((e) => /^Wikipedia/.test(e.name));
    if (wiki && (await search.getDefault()).name !== wiki.name) await search.setDefault(wiki, 0);
  }
  // Dismiss open popups, the capture overlay and the toast.
  for (const p of document.querySelectorAll("panel, menupopup")) { try { if (p.state === "open") p.hidePopup(); } catch {} }
  // Escape closes the after build's capture overlay through its own handler; remove what is left.
  if (document.querySelector(".zennia-easel-capture")) {
    for (const target of [document.querySelector(".zennia-easel-capture"), window]) target?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await wait(200);
  }
  document.querySelector(".zennia-easel-capture, .zennia-easel-overlay")?.remove?.();
  // Scene 3 leaves the board open in a Glance.
  for (let i = 0; i < 3 && window.gZenGlanceManager && document.querySelector("[zen-glance-uuid]"); i++) {
    try { gZenGlanceManager.closeGlance({ noAnimation: true }); } catch {}
    await wait(400);
  }
  document.querySelector(".zennia-easel-toast")?.remove?.();
  gURLBar.view?.close?.(); gURLBar.handleRevert?.();
  if (gZenViewSplitter?.splitViewActive) { try { gZenViewSplitter.unsplitCurrentView(); } catch {} }
  const S = ChromeUtils.importESModule("chrome://zennia/content/easels/store.sys.mjs").EaselStore;
  // Easel tabs are pinned in the after build (Arc keeps easels above the sidebar divider), so close
  // them, pinned or not, before removing the easels.
  for (const t of [...gBrowser.tabs].filter((t) => t.linkedBrowser?.currentURI?.spec.startsWith("chrome://zennia/content/easels/"))) {
    if (t.pinned) gBrowser.unpinTab(t);
    gBrowser.removeTab(t, { animate: false, skipPermitUnload: true });
  }
  for (const e of await S.list()) await S.remove(e.id);
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const db = await PlacesUtils.promiseDBConnection();
  const rows = await db.execute("SELECT b.guid FROM moz_bookmarks b JOIN moz_places h ON b.fk = h.id WHERE h.url LIKE :prefix", { prefix: "chrome://zennia/content/easels/%" });
  for (const row of rows) await PlacesUtils.bookmarks.remove(row.getResultByName("guid"));
  // Search-result pages from earlier runs would otherwise show up in the Command Bar suggestions.
  const searches = await db.execute("SELECT url FROM moz_places WHERE url LIKE :search", { search: "https://en.wikipedia.org/w/index.php?%search=%" });
  const urls = searches.map((row) => row.getResultByName("url"));
  const special = await db.execute("SELECT url FROM moz_places WHERE url LIKE :search", { search: "https://en.wikipedia.org/wiki/Special:Search%" });
  urls.push(...special.map((row) => row.getResultByName("url")));
  if (urls.length) await PlacesUtils.history.remove(urls);
  const sys = Services.scriptSecurityManager.getSystemPrincipal();
  const ordinary = (t) => !t.pinned && !t.hasAttribute("zen-essential") && !t.hasAttribute("zen-empty-tab") && !t.hidden;
  let easel = [...gBrowser.tabs].find((t) => ordinary(t) && t.linkedBrowser?.currentURI?.spec.split("#")[0] === EASEL_URL);
  if (!easel) easel = gBrowser.addTrustedTab(EASEL_URL);
  gBrowser.selectedTab = easel;
  gBrowser.removeTabs([...gBrowser.tabs].filter((t) => ordinary(t) && t !== easel), { animate: false, skipPermitUnload: true });
  easel.linkedBrowser.loadURI(Services.io.newURI(EASEL_URL), { triggeringPrincipal: sys });
  window.resizeTo(1440, 900); window.moveTo(0, 25);
  for (let i = 0; i < 60; i++) { await wait(250); if (!easel.linkedBrowser.webProgress?.isLoadingDocument && easel.linkedBrowser.currentURI.spec.startsWith(EASEL_URL)) break; }
  await wait(800);
  if (gBrowser.selectedBrowser.fullZoom !== 1) FullZoom.reset();
  return [screenX, screenY, outerWidth, outerHeight];
})();`;

const SEED = String.raw`
const [BOARD_TITLE, LAYOUT, rects, scene, PAINTING_URL, before] = arguments;
return (async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const S = ChromeUtils.importESModule("chrome://zennia/content/easels/store.sys.mjs").EaselStore;
  const easel = await S.create(BOARD_TITLE);
  await S.setLastUsed(easel.id);
  const out = { easelId: easel.id };
  const article = gBrowser.selectedBrowser;
  const view = article.getBoundingClientRect();
  // Same pixels Zennia's capture reads: a viewport snapshot cropped to the region.
  async function capture(rect) {
    const ctx = article.browsingContext.currentWindowGlobal;
    const bitmap = await ctx.drawSnapshot(null, window.devicePixelRatio * article.fullZoom, "white");
    const sx = bitmap.width / view.width, sy = bitmap.height / view.height;
    const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = Math.round(rect.w * sx); canvas.height = Math.round(rect.h * sy);
    canvas.getContext("2d").drawImage(bitmap, rect.x * sx, rect.y * sy, rect.w * sx, rect.h * sy, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    return new Uint8Array(await blob.arrayBuffer());
  }
  const source = { sourceUrl: article.currentURI.spec, sourceTitle: article.contentTitle };
  const region = (r) => ({ ...r, viewportW: view.width, viewportH: view.height });
  // Open the board first to learn where its surface sits in the window.
  const url = "chrome://zennia/content/easels/easel.xhtml?id=" + encodeURIComponent(easel.id);
  const tab = gBrowser.addTrustedTab(url);
  gBrowser.selectedTab = tab;
  // Pinned, like the seeded Arc board above the sidebar divider (and new easels in the after build).
  // Scene 9 splits the board with a page, and Zen cannot split a pinned tab with an unpinned one.
  if (scene !== 9 && !before) gBrowser.pinTab(tab);
  for (let i = 0; i < 40; i++) { await wait(150); if (tab.linkedBrowser.contentDocument?.getElementById("surface")) break; }
  const surface = tab.linkedBrowser.contentDocument.getElementById("surface").getBoundingClientRect();
  const board = tab.linkedBrowser.getBoundingClientRect();
  const ox = board.x + surface.x, oy = board.y + surface.y;
  const at = (l) => ({ x: Math.round(l.x - ox), y: Math.round(l.y - oy), w: l.w, h: l.h });
  await S.addItem(easel.id, { kind: "snapshot", ...at(LAYOUT.image), ...source, region: region(rects.image) }, await capture(rects.image));
  await S.addItem(easel.id, { kind: "snapshot", ...at(LAYOUT.lead), ...source, region: region(rects.lead) }, await capture(rects.lead));
  // Mint, like the seeded Arc rectangle (the after build has Arc's palette).
  await S.addItem(easel.id, { kind: "rect", ...at(LAYOUT.rect), ...(before ? {} : { color: "mint" }) });
  await wait(600);
  if (scene === 9) {
    const sys = Services.scriptSecurityManager.getSystemPrincipal();
    const painting = gBrowser.addTrustedTab(PAINTING_URL);
    for (let i = 0; i < 60; i++) { await wait(250); if (!painting.linkedBrowser.webProgress?.isLoadingDocument && painting.linkedBrowser.currentURI.spec.startsWith(PAINTING_URL)) break; }
    gBrowser.selectedTab = painting;
    await wait(300);
    gZenViewSplitter.splitTabs([painting, tab], "vsep", 1);
    await wait(1200);
    gBrowser.selectedTab = tab;
    out.painting = true;
  }
  const articleTab = gBrowser.getTabForBrowser(article);
  if (scene <= 3) { gBrowser.selectedTab = articleTab; article.focus(); }
  else { gBrowser.selectedTab = tab; tab.linkedBrowser.focus(); }
  out.origin = [Math.round(ox), Math.round(oy)];
  return out;
})();`;

(async () => {
  const win = await chrome(RESET, [EASEL_URL]);
  await sleep(300);
  // The article in the window is 0,0 at the browser's top-left; capture rects are viewport px.
  const raw = JSON.parse(await content(`const result = ${cleanJs}\nreturn result;`));
  await sleep(400);
  const pad = (r, p) => ({ x: r[0] - p, y: r[1] - p, w: r[2] + 2 * p, h: r[3] + 2 * p });
  // The lead paragraph's box runs under the floated infobox, so stop it at the figure.
  const lead = [...raw.lead]; if (raw.figure && raw.figure[0] > lead[0]) lead[2] = Math.min(lead[2], raw.figure[0] - lead[0] - 12);
  const rects = { image: pad(raw.figure ?? raw.img, 2), lead: pad(lead, 6) };
  const result = { scene, window: win, page: raw };
  Object.assign(result, await chrome(SEED, [BOARD_TITLE, LAYOUT, rects, scene, PAINTING_URL, before]));
  if (scene === 9) {
    // Hide the banners on the Painting page too (it is the left split pane).
    await chrome(`gBrowser.selectedTab=[...gBrowser.tabs].find(t=>t.linkedBrowser.currentURI.spec.startsWith(arguments[0]));`, [PAINTING_URL]);
    await content(`const result = ${cleanJs}\nreturn result;`);
    await chrome(`const t=[...gBrowser.tabs].find(t=>t.linkedBrowser.currentURI.spec.startsWith("chrome://zennia/content/easels/easel.xhtml")); gBrowser.selectedTab=t; t.linkedBrowser.focus();`);
  }
  console.log(JSON.stringify(result));
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
