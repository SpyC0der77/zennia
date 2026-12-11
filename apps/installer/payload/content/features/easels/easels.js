/* Easels in the browser window: Capture to Easel, its shortcuts, the easel's sidebar item and
   live captures. The boards themselves run in easel.xhtml.
   The capture flow follows Arc's (dev/references/arc/easels/NOTES.md, section 5, and the
   side-by-side test in demo-video/easels-parity): the window washes out to grey, a pill asks
   for a click or a drag, the block under the pointer is offered in colour, and a menu beside
   the selection sends it to an easel, copies it or saves it. Choosing an easel opens it in a
   Glance with the new capture selected. */
var ZenniaEasels = {
  install(window, { Services, PrivateBrowsingUtils, createMotion, zen }) {
    // Easels need Zen's native Library, the second sidebar that lists them; versions without
    // it (features.library "menu") have no Easels.
    if (zen.features.library !== "native" || PrivateBrowsingUtils.isWindowPrivate(window)) return null;
    const { document, gBrowser } = window;
    const motion = createMotion(window);
    const HTML = "http://www.w3.org/1999/xhtml";
    const EASEL_PAGE = "chrome://zennia/content/easels/easel.xhtml";
    const REFRESH_TOPIC = "zennia-easels-refresh";
    const COMMAND_TOPIC = "zennia-easels-command";
    const FRAME_SCRIPT = "chrome://zennia/content/easels/easel-frame.js";
    const QUESTION = "Zennia:Easel:ask";
    const ANSWER = "Zennia:Easel:answer";
    const REFRESH_MS = 30000;
    // A live capture whose tab is closed reloads its page in the background, less often.
    const BACKGROUND_REFRESH_MS = 120000;
    const BACKGROUND_SETTLE_MS = 1500;
    const TOAST_MS = 6000;
    const MIN_SELECTION = 16;
    const CLICK_SLOP = 4;
    const HOLD_MS = 350;
    // Captures land at half size, as in Arc, but stay readable and never wider than a column.
    const ITEM_SCALE = 0.5;
    const MIN_ITEM_WIDTH = 160;
    const MAX_ITEM_WIDTH = 480;
    const MENU_EASELS = 5;
    const SELECTION_RADIUS = 6;
    const MAX_TILE = 4096;
    const MAX_PAGE_HEIGHT = 20000;
    // New captures are placed in free space near the top left of the board, below the title.
    const PLACE_ANCHOR = { x: 360, y: 300 };
    const mac = window.navigator.platform.startsWith("Mac");
    const SHORTCUTS = mac
      ? { capture: "⇧⌘2", newEasel: "⌃⇧E", hold: "⇧⌘" }
      : { capture: "Ctrl+Shift+2", newEasel: "Ctrl+Shift+E", hold: "Ctrl+Shift" };
    // The store module loads on first use, so a window without captures never reads the index.
    const storeModule = () => ChromeUtils.importESModule("chrome://zennia/content/easels/store.sys.mjs");
    const store = () => storeModule().EaselStore;

    let overlay = null;
    let stage = null;
    let veil = null;
    let hint = null;
    let tip = null;
    let bar = null;
    let box = null;
    let hover = null;
    let toast = null;
    let toastTimer = 0;
    let toastUrl = "";
    let holdTimer = 0;
    let holdMode = false;
    let holdBlocked = false;
    let busy = false;
    let start = null;
    let selection = null;
    let hoverRect = null;
    let hoverQuery = 0;
    let fullPage = null;
    let showOlder = false;
    let filter = "";
    let active = 0;
    let menuEasels = [];
    const backgroundRefreshed = new Map();

    const logError = (message) => (error) => console.error(`[Zennia] ${message}`, error);
    const host = () => document.body ?? document.documentElement;
    const element = (tag, className = "", text = undefined) => {
      const node = document.createElementNS(HTML, tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const icon = (name) => {
      const node = element("span", `zennia-easel-icon zennia-easel-icon-${name}`);
      node.setAttribute("aria-hidden", "true");
      return node;
    };
    const clamp = (value, max) => Math.min(Math.max(value, 0), Math.max(max, 0));
    const stripHash = (url) => url.split("#")[0];
    const easelUrl = (easelId, extra = "") => `${EASEL_PAGE}?id=${encodeURIComponent(easelId)}${extra}`;
    const isEaselTab = (tab) => (tab?.linkedBrowser?.currentURI?.spec ?? "").startsWith(EASEL_PAGE);
    const easelIdOf = (tab) => {
      if (!isEaselTab(tab)) return "";
      return new window.URL(tab.linkedBrowser.currentURI.spec).searchParams.get("id") || "";
    };

    // A frame script in the page's browser answers layout questions (element under the pointer,
    // scroll, page size). Firefox refuses JSWindowActors registered after startup in web content
    // processes, so this cannot be an actor. The script is loaded once per frame loader: a
    // navigation to another site swaps the frame loader, and the next question loads it again.
    const framed = new WeakSet();
    let questions = 0;

    function ask(browser, name, data = {}) {
      const mm = browser?.messageManager;
      const loader = browser?.frameLoader;
      if (!mm || !loader) return Promise.reject(new Error("The page cannot be asked"));
      if (!framed.has(loader)) {
        mm.loadFrameScript(FRAME_SCRIPT, false);
        framed.add(loader);
      }
      const id = ++questions;
      return new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => finish(null, "The page did not answer"), 4000);
        const listener = { receiveMessage: ({ data: reply }) => {
          if (reply?.id === id) finish(reply.result, reply.error);
        } };
        function finish(result, error) {
          window.clearTimeout(timer);
          mm.removeMessageListener(ANSWER, listener);
          if (error) reject(new Error(error));
          else resolve(result);
        }
        mm.addMessageListener(ANSWER, listener);
        mm.sendAsyncMessage(QUESTION, { id, name, data });
      });
    }

    function canCapture() {
      if (window.closed) return false;
      const uri = gBrowser.selectedBrowser?.currentURI;
      return !!uri && ["http", "https", "file"].includes(uri.scheme);
    }

    // A pill centred at the bottom of the page: what happened, and Open when there is somewhere to go.
    function showToast(message, easelId = null, png = null) {
      if (window.closed) return;
      hideToast();
      toast = element("div");
      toast.id = "zennia-easel-toast";
      toast.setAttribute("role", "status");
      if (png) {
        toastUrl = URL.createObjectURL(new window.Blob([png], { type: "image/png" }));
        const thumb = element("img", "zennia-easel-toast-thumb");
        thumb.alt = "";
        thumb.src = toastUrl;
        toast.append(thumb);
      } else {
        toast.append(icon("easel"));
      }
      toast.append(element("span", "zennia-easel-toast-text", message));
      if (easelId) {
        const open = element("button", "zennia-easel-toast-open", "Open");
        open.type = "button";
        open.addEventListener("click", () => {
          hideToast();
          openEasel(easelId).catch(logError("Could not open the easel"));
        });
        toast.append(open);
      }
      const frame = gBrowser.selectedBrowser.getBoundingClientRect();
      Object.assign(toast.style, {
        left: `${frame.left + frame.width / 2}px`,
        bottom: `${Math.max(16, window.innerHeight - frame.bottom + 20)}px`,
      });
      // The toast stays while the pointer is on it, so Open is still there when the pointer arrives.
      const hold = () => {
        motion.clear(toastTimer);
        toastTimer = 0;
      };
      const release = () => {
        hold();
        toastTimer = motion.later(hideToast, TOAST_MS);
      };
      toast.addEventListener("pointerenter", hold);
      toast.addEventListener("pointerleave", release);
      host().append(toast);
      release();
    }

    function hideToast() {
      motion.clear(toastTimer);
      toastTimer = 0;
      toast?.remove();
      toast = null;
      if (toastUrl) URL.revokeObjectURL(toastUrl);
      toastUrl = "";
    }

    // ---- Easel tabs ----

    function easelTabs() {
      return [...gBrowser.tabs].filter(isEaselTab);
    }

    function openEaselIds() {
      return easelTabs().map(easelIdOf).filter(Boolean);
    }

    // The list of easels lives in the Library (library-section.js); this opens one board.
    async function openEasel(easelId, { fresh = false, pin = false } = {}) {
      if (!easelId) throw new Error("openEasel needs an easel id");
      const url = easelUrl(easelId);
      // The capture toast would otherwise sit over the board it offers to open.
      hideToast();
      const existing = easelTabs().find((tab) => easelIdOf(tab) === easelId);
      if (existing) {
        gBrowser.selectedTab = existing;
        return existing;
      }
      // A new easel opens with its title selected; the page drops the flag at once.
      const tab = gBrowser.addTrustedTab(fresh ? `${url}&new=1` : url);
      gBrowser.selectedTab = tab;
      // Arc keeps an easel as a sidebar item above the divider, like a pinned tab. Zen remembers
      // a pinned tab's address and marks the tab as moved away when it changes, so pin only
      // once the page has dropped the &new=1 flag from its address.
      if (pin) {
        if (fresh) pinWhenSettled(tab, url);
        else gBrowser.pinTab(tab);
      }
      return tab;
    }

    function pinWhenSettled(tab, url) {
      const pin = () => {
        gBrowser.removeTabsProgressListener(listener);
        window.clearTimeout(timer);
        if (!tab.closing && tab.isConnected && !tab.pinned) gBrowser.pinTab(tab);
      };
      const listener = {
        onLocationChange(browser, _progress, _request, location) {
          if (browser === tab.linkedBrowser && location.spec === url) pin();
        },
      };
      gBrowser.addTabsProgressListener(listener);
      // Pin anyway if the page never reports the change.
      const timer = window.setTimeout(pin, 5000);
    }

    async function newEasel() {
      const easel = await store().create();
      await openEasel(easel.id, { fresh: true, pin: true });
      return easel;
    }

    // Shows a page in a Glance over the current tab when Zen offers one, as Arc's Peek does.
    // Otherwise it opens in a tab. Returns true when a Glance opened.
    function glance(url, from = null) {
      const manager = window.gZenGlanceManager;
      if (manager?.openGlance) {
        try {
          const frame = gBrowser.selectedBrowser.getBoundingClientRect();
          const origin = from ?? { x: frame.left + frame.width / 2 - 1, y: frame.top + frame.height / 2 - 1, w: 2, h: 2 };
          manager.openGlance({
            url,
            clientX: origin.x,
            clientY: origin.y,
            width: origin.w,
            height: origin.h,
            triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          });
          return true;
        } catch (error) {
          console.error("[Zennia] Could not open a Glance", error);
        }
      }
      window.openTrustedLinkIn(url, "tab");
      return false;
    }

    // Opens a web page from an easel: its open tab when there is one, a Glance otherwise.
    function openSource(url) {
      if (!/^https?:/i.test(url)) return;
      const tab = tabFor(url);
      if (tab) {
        gBrowser.selectedTab = tab;
        return;
      }
      glance(url);
    }

    // Puts two tabs side by side with Zen's split view; false when it is not available.
    function splitTabs(first, second) {
      const splitter = window.gZenViewSplitter;
      if (!splitter?.splitTabs || !first || !second || first === second) return false;
      splitter.splitTabs([first, second], "vsep", 1);
      return true;
    }

    // Opens an easel beside the tab used before it, as Arc's toolbar button and sidebar menu do.
    function splitEasel(easelTab, other = null) {
      const partner = other ?? [...gBrowser.tabs]
        .filter((tab) => tab !== easelTab && !tab.hidden && !tab.closing)
        .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
      return splitTabs(partner, easelTab);
    }

    function tabForEasel(easelId) {
      return easelTabs().find((tab) => easelIdOf(tab) === easelId) ?? null;
    }

    function confirmDelete() {
      const flags = Services.prompt.BUTTON_POS_0 * Services.prompt.BUTTON_TITLE_IS_STRING
        + Services.prompt.BUTTON_POS_1 * Services.prompt.BUTTON_TITLE_CANCEL
        + Services.prompt.BUTTON_POS_1_DEFAULT;
      return Services.prompt.confirmEx(window, "Delete Easel",
        "Are you sure you want to delete this Easel? Doing so will delete the Easel permanently.",
        flags, "Delete", null, null, null, {}) === 0;
    }

    // Export All Easels, from the Command Bar. Writing an easel as a web page needs the board's
    // drawing code, so an easel page does the export: the selected one, another open one, or
    // the most recently used easel, opened beside the Library.
    async function exportAll() {
      let tab = easelIdOf(gBrowser.selectedTab) ? gBrowser.selectedTab : easelTabs().find(easelIdOf);
      if (!tab) {
        const [latest] = await store().list();
        if (!latest) return;
        tab = await openEasel(latest.id);
      }
      const browser = tab.linkedBrowser;
      for (let waited = 0; browser.contentDocument?.readyState !== "complete" && waited < 10000; waited += 100) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
      Services.obs.notifyObservers(null, COMMAND_TOPIC, JSON.stringify({ id: easelIdOf(tab), action: "export-all" }));
    }

    async function deleteEasel(easelId, { confirm = true } = {}) {
      if (confirm && !confirmDelete()) return false;
      for (const tab of easelTabs().filter((candidate) => easelIdOf(candidate) === easelId)) {
        if (tab.pinned) gBrowser.unpinTab(tab);
        gBrowser.removeTab(tab);
      }
      await store().remove(easelId);
      return true;
    }

    // ---- The easel's sidebar item: tab menu and address bar ----

    const tabMenu = document.getElementById("tabContextMenu");
    const menuItems = [];
    function menuItem(id, label, onCommand) {
      const item = document.createXULElement("menuitem");
      item.id = id;
      item.setAttribute("label", label);
      item.addEventListener("command", onCommand);
      menuItems.push(item);
      return item;
    }
    const contextEasel = () => {
      const tab = window.TabContextMenu?.contextTab;
      return isEaselTab(tab) ? { tab, id: easelIdOf(tab) } : null;
    };
    const tabMenuNodes = tabMenu ? [
      menuItem("zennia-easel-rename", "Rename…", () => {
        const target = contextEasel();
        if (!target) return;
        gBrowser.selectedTab = target.tab;
        Services.obs.notifyObservers(null, COMMAND_TOPIC, JSON.stringify({ id: target.id, action: "rename" }));
      }),
      menuItem("zennia-easel-split", "Open in Split View", () => {
        const target = contextEasel();
        if (target) splitEasel(target.tab, gBrowser.selectedTab === target.tab ? null : gBrowser.selectedTab);
      }),
      document.createXULElement("menuseparator"),
      menuItem("zennia-easel-remove", "Remove Easel from Sidebar", () => {
        const target = contextEasel();
        if (!target) return;
        if (target.tab.pinned) gBrowser.unpinTab(target.tab);
        gBrowser.removeTab(target.tab);
      }),
      menuItem("zennia-easel-delete", "Delete Easel", () => {
        const target = contextEasel();
        if (target?.id) deleteEasel(target.id).catch(logError("Could not delete the easel"));
      }),
      document.createXULElement("menuseparator"),
    ] : [];
    for (const node of tabMenuNodes) node.classList.add("zennia-easel-tab-item");
    tabMenu?.prepend(...tabMenuNodes);
    function onTabMenu(event) {
      if (event.target !== tabMenu) return;
      const target = contextEasel();
      for (const node of tabMenuNodes) node.hidden = !target?.id;
    }
    tabMenu?.addEventListener("popupshowing", onTabMenu);

    // Arc's address bar shows a Share button for an easel instead of its address.
    const urlbar = document.getElementById("urlbar");
    const shareButton = element("button", "", "Share");
    shareButton.id = "zennia-easel-urlbar-share";
    shareButton.type = "button";
    shareButton.prepend(icon("lock"));
    shareButton.addEventListener("click", (event) => {
      event.stopPropagation();
      const id = easelIdOf(gBrowser.selectedTab);
      if (id) Services.obs.notifyObservers(null, COMMAND_TOPIC, JSON.stringify({ id, action: "share" }));
    });
    shareButton.addEventListener("mousedown", (event) => event.stopPropagation());
    const urlbarBox = urlbar?.querySelector(".urlbar-input-container");
    urlbarBox?.append(shareButton);
    function syncUrlbar() {
      urlbar?.toggleAttribute("zennia-easel", isEaselTab(gBrowser.selectedTab) && !!easelIdOf(gBrowser.selectedTab));
    }
    const progress = { onLocationChange: (browser) => { if (browser === gBrowser.selectedBrowser) syncUrlbar(); } };
    gBrowser.addTabsProgressListener(progress);
    gBrowser.tabContainer.addEventListener("TabSelect", syncUrlbar);
    syncUrlbar();

    // ---- Capture: pixels ----

    // Draws a document rectangle (CSS pixels of the page) into PNG bytes, in tiles the size
    // the compositor allows. Page zoom is part of the pixel density.
    async function snapshotDoc(browser, docRect) {
      const browsingContext = browser.browsingContext;
      const context = browsingContext?.currentWindowGlobal;
      if (!context) throw new Error("The page is not loaded");
      const scale = window.devicePixelRatio * (browser.fullZoom || 1);
      const rect = { ...docRect, h: Math.min(docRect.h, MAX_PAGE_HEIGHT) };
      const canvas = element("canvas");
      canvas.width = Math.max(1, Math.round(rect.w * scale));
      canvas.height = Math.max(1, Math.round(rect.h * scale));
      const draw = canvas.getContext("2d");
      for (let left = 0; left < rect.w; left += MAX_TILE) {
        for (let top = 0; top < rect.h; top += MAX_TILE) {
          const w = Math.min(MAX_TILE, rect.w - left);
          const h = Math.min(MAX_TILE, rect.h - top);
          const bitmap = await context.drawSnapshot(new window.DOMRect(rect.x + left, rect.y + top, w, h), scale, "white");
          try {
            draw.drawImage(bitmap, Math.floor(left * scale), Math.floor(top * scale));
          } finally {
            bitmap.close?.();
          }
        }
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("The capture could not be encoded as PNG");
      const png = new Uint8Array(await blob.arrayBuffer());
      if (browsingContext.currentWindowGlobal !== context) throw new Error("The tab navigated during capture");
      return png;
    }

    // Older live captures stored only a viewport region; they are cropped from what is on screen.
    async function snapshotViewport(browser, crop) {
      const context = browser.browsingContext?.currentWindowGlobal;
      if (!context) throw new Error("The page is not loaded");
      const rect = browser.getBoundingClientRect();
      const bitmap = await context.drawSnapshot(null, window.devicePixelRatio * browser.fullZoom, "white");
      try {
        const scaleX = bitmap.width / rect.width;
        const scaleY = bitmap.height / rect.height;
        const sx = Math.round(clamp(crop.x * scaleX, bitmap.width - 1));
        const sy = Math.round(clamp(crop.y * scaleY, bitmap.height - 1));
        const sw = Math.min(Math.max(1, Math.round(crop.w * scaleX)), bitmap.width - sx);
        const sh = Math.min(Math.max(1, Math.round(crop.h * scaleY)), bitmap.height - sy);
        const canvas = element("canvas");
        canvas.width = sw;
        canvas.height = sh;
        canvas.getContext("2d").drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        return new Uint8Array(await blob.arrayBuffer());
      } finally {
        bitmap.close?.();
      }
    }

    // The selection, in the page's own CSS pixels and document coordinates.
    async function selectionDocRect(browser, rect) {
      const zoom = browser.fullZoom || 1;
      let scroll = { x: 0, y: 0 };
      try {
        scroll = await ask(browser, "Easel:scroll");
      } catch (error) {
        console.error("[Zennia] Could not read the page scroll; capturing at the top", error);
      }
      return {
        x: Math.round(rect.x / zoom + scroll.x),
        y: Math.round(rect.y / zoom + scroll.y),
        w: Math.max(1, Math.round(rect.w / zoom)),
        h: Math.max(1, Math.round(rect.h / zoom)),
      };
    }

    async function defaultEasel() {
      const last = await store().lastUsedId();
      if (last) return last;
      const [first] = await store().list();
      if (first) return first.id;
      return (await store().create("My Easel")).id;
    }

    // ---- Capture: overlay ----

    const frameRect = () => gBrowser.selectedBrowser.getBoundingClientRect();
    const toWindow = (rect) => {
      const frame = frameRect();
      return { x: rect.x + frame.left, y: rect.y + frame.top, w: rect.w, h: rect.h };
    };

    // The veil washes the whole window except a rounded hole over the selection, or over the
    // block under the pointer, which stays in colour.
    function holePath(width, height, rect) {
      const outer = `M0 0H${width}V${height}H0Z`;
      if (!rect) return `path(evenodd, "${outer}")`;
      const r = Math.min(SELECTION_RADIUS, rect.w / 2, rect.h / 2);
      const { x, y, w, h } = rect;
      const inner = `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}`
        + `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}`
        + `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
      return `path(evenodd, "${outer} ${inner}")`;
    }

    function place(node, rect) {
      Object.assign(node.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    }

    function drawSelection() {
      if (!overlay) return;
      const shown = selection ?? (start ? null : hoverRect);
      overlay.toggleAttribute("data-selected", !!selection);
      box.hidden = !selection;
      hover.hidden = !!selection || !!start || !hoverRect;
      hint.hidden = !!selection;
      hint.textContent = hoverRect && !start
        ? "Click or drag to capture a portion of this page"
        : "Drag to capture a portion of this page";
      veil.style.clipPath = holePath(overlay.clientWidth, overlay.clientHeight, shown ? toWindow(shown) : null);
      if (selection) place(box, toWindow(selection));
      if (hoverRect && !hover.hidden) place(hover, toWindow(hoverRect));
    }

    function pointInStage(event) {
      const frame = frameRect();
      return {
        x: clamp(event.clientX - frame.left, frame.width),
        y: clamp(event.clientY - frame.top, frame.height),
      };
    }

    // Asks the page which block is under the pointer. One query at a time; the latest wins.
    function queryHover(event) {
      const point = pointInStage(event);
      const browser = gBrowser.selectedBrowser;
      const zoom = browser.fullZoom || 1;
      const token = ++hoverQuery;
      ask(browser, "Easel:elementAt", { x: point.x / zoom, y: point.y / zoom }).then((rect) => {
        if (token !== hoverQuery || !overlay || start || selection) return;
        hoverRect = rect ? { x: rect.x * zoom, y: rect.y * zoom, w: rect.w * zoom, h: rect.h * zoom } : null;
        drawSelection();
      }, () => {});
    }

    function onPointerDown(event) {
      if (event.button !== 0 || bar.contains(event.target)) return;
      // A press outside the page (on the washed-out sidebar) ends capture mode.
      if (!stage.contains(event.target)) {
        if (!bar.contains(event.target) && !tip?.contains(event.target)) closeCapture();
        return;
      }
      if (selection) {
        // A press beside an open menu starts a new selection.
        selection = null;
        bar.hidden = true;
      }
      start = pointInStage(event);
      try {
        stage.setPointerCapture(event.pointerId);
      } catch {
        // A synthetic pointer cannot be captured; the drag still works inside the overlay.
      }
      drawSelection();
    }

    function onPointerMove(event) {
      if (!overlay) return;
      if (!start) {
        if (!selection && stage.contains(event.target)) queryHover(event);
        return;
      }
      const point = pointInStage(event);
      if (Math.hypot(point.x - start.x, point.y - start.y) < CLICK_SLOP && !selection) return;
      selection = {
        x: Math.min(start.x, point.x),
        y: Math.min(start.y, point.y),
        w: Math.abs(point.x - start.x),
        h: Math.abs(point.y - start.y),
      };
      drawSelection();
    }

    function onPointerUp(event) {
      if (!start) return;
      start = null;
      if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      // A click captures the block under the pointer, as in Arc.
      if (!selection && hoverRect) selection = { ...hoverRect };
      if (!selection || selection.w < MIN_SELECTION || selection.h < MIN_SELECTION) {
        selection = null;
        drawSelection();
        return;
      }
      holdMode = false;
      drawSelection();
      showMenu().catch(logError("Could not open the capture menu"));
    }

    // Escape cancels. The menu handles its own keys while it is open.
    function onKey(event) {
      if (!overlay) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeCapture();
      }
    }

    const onWindowChange = () => closeCapture();

    // ---- Capture: menu ----

    async function showMenu() {
      const session = overlay;
      filter = "";
      showOlder = false;
      active = 0;
      if (!session || overlay !== session) return;
      await renderMenu({ focus: true });
    }

    function menuRow(className, iconName, label, onClick, shortcut = "") {
      const row = element("button", `zennia-easel-row ${className}`.trim());
      row.type = "button";
      row.tabIndex = -1;
      row.append(icon(iconName), element("span", "zennia-easel-row-label", label));
      if (shortcut) row.append(element("span", "zennia-easel-row-key", shortcut));
      row.addEventListener("click", onClick);
      return row;
    }

    // Easels in the order Arc lists them: the last one used first, then the most recent.
    async function orderedEasels() {
      const all = await store().list();
      const last = await store().lastUsedId();
      const first = all.find((easel) => easel.id === last);
      return first ? [first, ...all.filter((easel) => easel.id !== last)] : all;
    }

    async function renderMenu({ focus = false } = {}) {
      if (!overlay) return;
      const session = overlay;
      const all = await orderedEasels();
      if (overlay !== session) return;
      const query = filter.trim().toLowerCase();
      const matching = query ? all.filter((easel) => easel.title.toLowerCase().includes(query)) : all;
      menuEasels = query || showOlder ? matching : matching.slice(0, MENU_EASELS);
      active = Math.min(active, Math.max(0, menuEasels.length - (query ? 1 : 0)));

      let search = bar.querySelector(".zennia-easel-search input");
      if (!search) {
        const field = element("label", "zennia-easel-search");
        search = element("input");
        search.type = "text";
        search.placeholder = "Send To…";
        search.setAttribute("aria-label", "Send to an easel");
        search.addEventListener("input", () => {
          filter = search.value;
          active = 0;
          renderMenu().catch(logError("Could not filter the easels"));
        });
        search.addEventListener("keydown", onMenuKey);
        field.append(icon("search"), search);
        bar.replaceChildren(field, element("div", "zennia-easel-body"));
      }
      const body = bar.querySelector(".zennia-easel-body");
      const rows = [];
      if (!query) {
        rows.push(
          menuRow("zennia-easel-copy", "copy", "Copy", () => copySelection().catch(logError("Could not copy the capture"))),
          menuRow("zennia-easel-save", "download", "Save…", () => saveSelection().catch(logError("Could not save the capture"))),
          menuRow("zennia-easel-retake", "retake", "Retake", retake),
          element("div", "zennia-easel-separator"),
        );
      }
      const newRow = menuRow("zennia-easel-new", "plus", query ? `New Easel “${filter.trim()}”` : "New Easel", () => addToNew().catch(logError("Could not create an easel")));
      const easelRows = menuEasels.map((easel, index) => {
        const row = menuRow("zennia-easel-target", "easel", easel.title,
          () => addSelection(easel.id).catch(logError("Could not add the capture")));
        row.dataset.easelId = easel.id;
        row.dataset.index = String(index);
        return row;
      });
      // With a search, matching easels come first and New Easel last, as Enter takes the first.
      if (query) rows.push(...easelRows, newRow);
      else rows.push(newRow, ...easelRows);
      if (!query && !showOlder && all.length > MENU_EASELS) {
        rows.push(menuRow("zennia-easel-older", "more", "See Older Easels", () => {
          showOlder = true;
          renderMenu().catch(logError("Could not list older easels"));
        }));
      }
      for (const row of rows) if (row.tagName === "button") row.disabled = busy;
      body.replaceChildren(...rows);
      highlight();
      bar.hidden = false;
      placeMenu();
      if (focus) search.focus();
    }

    // The highlighted row is what Enter picks: the first easel, or New Easel when none matches.
    function targetRows() {
      return [...bar.querySelectorAll(".zennia-easel-target, .zennia-easel-new")]
        .sort((a, b) => Number(a.classList.contains("zennia-easel-new")) - Number(b.classList.contains("zennia-easel-new")));
    }

    function highlight() {
      const rows = targetRows();
      for (const [index, row] of rows.entries()) row.toggleAttribute("data-active", index === active);
    }

    function onMenuKey(event) {
      const rows = targetRows();
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        active = (active + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % Math.max(1, rows.length);
        highlight();
      } else if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        rows[active]?.click();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeCapture();
      }
    }

    function retake() {
      selection = null;
      hoverRect = null;
      fullPage = null;
      bar.hidden = true;
      drawSelection();
    }

    // Beside the selection, top-aligned, on whichever side has room; it may cover the sidebar,
    // as in Arc. Below or inside the selection when neither side has room.
    function placeMenu() {
      const width = overlay.clientWidth;
      const height = overlay.clientHeight;
      const menuW = bar.offsetWidth;
      const menuH = bar.offsetHeight;
      const gap = 12;
      const rect = toWindow(selection);
      let left;
      let top = clamp(rect.y, height - menuH - 8);
      if (rect.x + rect.w + gap + menuW <= width - 8) left = rect.x + rect.w + gap;
      else if (rect.x - gap - menuW >= 8) left = rect.x - gap - menuW;
      else {
        left = clamp(rect.x + rect.w - menuW - 8, width - menuW - 8);
        const below = rect.y + rect.h + gap;
        top = below + menuH <= height - 8 ? below : Math.max(8, rect.y + 8);
      }
      bar.style.transformOrigin = left > rect.x ? "left top" : "right top";
      Object.assign(bar.style, { left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` });
    }

    // Reads the selected pixels once; Copy, Save and Add share this.
    async function takeSelection() {
      const browser = gBrowser.selectedBrowser;
      const sourceUrl = browser.currentURI.spec;
      const sourceTitle = browser.contentTitle || sourceUrl;
      const view = browser.getBoundingClientRect();
      const docRect = fullPage ?? await selectionDocRect(browser, selection);
      const region = fullPage ? null : {
        x: selection.x, y: selection.y, w: selection.w, h: selection.h, viewportW: view.width, viewportH: view.height,
      };
      // Choosing an action ends capture mode at once, as in Arc; the snapshot reads the page itself.
      const from = selection ? toWindow(selection) : null;
      closeCapture();
      const png = await snapshotDoc(browser, docRect);
      return { png, sourceUrl, sourceTitle, docRect, region, from };
    }

    async function copySelection() {
      if (busy || !selection) return;
      busy = true;
      try {
        const { png } = await takeSelection();
        const blob = new window.Blob([png], { type: "image/png" });
        await window.navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]);
        showToast("Copied capture", null, png);
      } catch (error) {
        console.error("[Zennia] Could not copy the capture", error);
        showToast("Could not copy the capture. Try again.");
      } finally {
        busy = false;
      }
    }

    async function saveSelection() {
      if (busy || !selection) return;
      busy = true;
      try {
        const { png, sourceTitle } = await takeSelection();
        const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
        picker.init(window.browsingContext, "Save Capture", Ci.nsIFilePicker.modeSave);
        picker.appendFilter("PNG image", "*.png");
        picker.defaultString = `${sourceTitle.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "Capture"}.png`;
        picker.defaultExtension = "png";
        const result = await new Promise((resolve) => picker.open(resolve));
        if (result === Ci.nsIFilePicker.returnCancel || !picker.file) return;
        await IOUtils.write(picker.file.path, png);
        showToast("Saved capture", null, png);
      } catch (error) {
        console.error("[Zennia] Could not save the capture", error);
        showToast("Could not save the capture. Try again.");
      } finally {
        busy = false;
      }
    }

    async function addToNew() {
      const title = filter.trim();
      const created = await store().create(title || undefined);
      await addSelection(created.id);
    }

    async function addSelection(easelId) {
      if (busy || !selection || !easelId) return;
      busy = true;
      for (const row of bar?.querySelectorAll(".zennia-easel-row") ?? []) row.disabled = true;
      try {
        const capture = await takeSelection();
        const easel = await store().get(easelId);
        const scaleW = capture.docRect.w * ITEM_SCALE;
        const width = Math.round(Math.min(MAX_ITEM_WIDTH, Math.max(Math.min(MIN_ITEM_WIDTH, capture.docRect.w), scaleW)));
        const height = Math.round((width * Math.min(capture.docRect.h, MAX_PAGE_HEIGHT)) / capture.docRect.w);
        const spot = storeModule().findFreeSpot(easel?.items ?? [], width, height, PLACE_ANCHOR);
        const item = await store().addItem(easelId, {
          kind: "snapshot",
          x: spot.x,
          y: spot.y,
          w: width,
          h: height,
          sourceUrl: capture.sourceUrl,
          sourceTitle: capture.sourceTitle,
          region: capture.region,
          docRect: capture.docRect,
        }, capture.png);
        await store().setLastUsed(easelId);
        // Arc shows the easel in a Peek with the new capture selected.
        if (!glance(easelUrl(easelId, `&focus=${encodeURIComponent(item.id)}`), capture.from)) {
          showToast(`Added to ${easel?.title ?? "Easel"}`, easelId, capture.png);
        }
      } catch (error) {
        console.error("[Zennia] Could not add the capture to the easel", error);
        showToast("Could not add the capture. Try again.");
      } finally {
        busy = false;
      }
    }

    function startCapture({ hold = false } = {}) {
      if (overlay || busy) return;
      if (!canCapture()) {
        if (!hold) showToast("Open a web page to capture it");
        return;
      }
      hideToast();
      holdMode = hold;
      overlay = element("div");
      overlay.id = "zennia-easel-capture";
      overlay.toggleAttribute("data-hold", hold);
      veil = element("div", "zennia-easel-veil");
      stage = element("div", "zennia-easel-stage");
      const frame = frameRect();
      place(stage, { x: frame.left, y: frame.top, w: frame.width, h: frame.height });
      box = element("div", "zennia-easel-selection");
      box.hidden = true;
      hover = element("div", "zennia-easel-hover");
      hover.append(icon("camera"));
      hover.hidden = true;
      hint = element("div", "zennia-easel-hint", "Drag to capture a portion of this page");
      hint.style.left = `${frame.left + frame.width / 2}px`;
      hint.style.bottom = `${Math.max(16, window.innerHeight - frame.bottom + 28)}px`;
      overlay.append(veil, stage, box, hover, hint);
      if (!hold) {
        tip = element("div", "zennia-easel-tip", `Next time, hold ${SHORTCUTS.hold} and drag your mouse to capture any time.`);
        tip.style.top = `${frame.top + 14}px`;
        tip.style.right = `${Math.max(14, window.innerWidth - frame.right + 14)}px`;
        overlay.append(tip);
      }
      bar = element("div", "zennia-easel-toolbar zennia-easel-menu");
      bar.setAttribute("role", "dialog");
      bar.setAttribute("aria-label", "Add capture to an easel");
      bar.hidden = true;
      overlay.append(bar);
      overlay.addEventListener("pointerdown", onPointerDown);
      overlay.addEventListener("pointermove", onPointerMove);
      overlay.addEventListener("pointerup", onPointerUp);
      host().append(overlay);
      drawSelection();
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("resize", onWindowChange);
      gBrowser.tabContainer.addEventListener("TabSelect", onWindowChange);
    }

    // Capture Full Page: the whole document, straight to the menu.
    async function captureFullPage() {
      if (overlay || busy) return;
      if (!canCapture()) {
        showToast("Open a web page to capture it");
        return;
      }
      const browser = gBrowser.selectedBrowser;
      const page = await ask(browser, "Easel:scroll");
      startCapture();
      if (!overlay) return;
      tip?.remove();
      tip = null;
      fullPage = { x: 0, y: 0, w: page.docW, h: Math.min(page.docH, MAX_PAGE_HEIGHT) };
      const frame = frameRect();
      selection = { x: 0, y: 0, w: frame.width, h: frame.height };
      drawSelection();
      await showMenu();
    }

    function closeCapture() {
      if (!overlay) return;
      overlay.remove();
      overlay = null;
      stage = null;
      veil = null;
      hint = null;
      tip = null;
      bar = null;
      box = null;
      hover = null;
      start = null;
      selection = null;
      hoverRect = null;
      fullPage = null;
      holdMode = false;
      hoverQuery++;
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onWindowChange);
      gBrowser.tabContainer.removeEventListener("TabSelect", onWindowChange);
    }

    // ---- Shortcuts: Arc's ⇧⌘2 and ⌃⇧E, and holding ⇧⌘ to drag a capture at any time ----

    const accel = (event) => (mac ? event.metaKey : event.ctrlKey);
    function onShortcut(event) {
      if (event.defaultPrevented || event.repeat) return;
      const modifierKey = ["Shift", "Meta", "Control", "OS"].includes(event.key);
      if (!modifierKey) {
        motion.clear(holdTimer);
        holdTimer = 0;
        holdBlocked = true;
      }
      if (accel(event) && event.shiftKey && !event.altKey && event.code === "Digit2" && !(mac && event.ctrlKey)) {
        event.preventDefault();
        event.stopPropagation();
        if (overlay) closeCapture();
        else startCapture();
        return;
      }
      if (event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && event.code === "KeyE") {
        event.preventDefault();
        event.stopPropagation();
        newEasel().catch(logError("Could not create an easel"));
        return;
      }
      // Holding the accelerator and Shift, and nothing else, opens capture mode until released.
      if (modifierKey && accel(event) && event.shiftKey && !event.altKey && !holdBlocked && !overlay && !holdTimer) {
        holdTimer = motion.later(() => {
          holdTimer = 0;
          startCapture({ hold: true });
        }, HOLD_MS);
      }
    }

    function onShortcutUp(event) {
      if (accel(event) && event.shiftKey) return;
      motion.clear(holdTimer);
      holdTimer = 0;
      if (!accel(event) && !event.shiftKey) holdBlocked = false;
      // Letting go without a selection leaves hold-to-capture.
      if (overlay && holdMode && !start && !selection) closeCapture();
    }

    const onBlur = () => {
      motion.clear(holdTimer);
      holdTimer = 0;
      holdBlocked = false;
      if (overlay && holdMode && !selection) closeCapture();
    };
    window.addEventListener("keydown", onShortcut, true);
    window.addEventListener("keyup", onShortcutUp, true);
    window.addEventListener("blur", onBlur);

    // ---- Live captures ----

    // A live capture shows its document region from an open tab of its page; with none open it
    // loads the page in the background every couple of minutes. A tab still loading waits.
    function tabFor(url) {
      const wanted = stripHash(url);
      return [...gBrowser.tabs].find((tab) =>
        stripHash(tab.linkedBrowser?.currentURI?.spec ?? "") === wanted) ?? null;
    }

    async function backgroundSnapshot(item) {
      const { HiddenBrowserManager } = ChromeUtils.importESModule("resource://gre/modules/HiddenFrame.sys.mjs");
      return HiddenBrowserManager.withHiddenBrowser(async (browser) => {
        const width = Math.round(item.region?.viewportW || Math.max(1024, item.docRect.x + item.docRect.w));
        const height = Math.round(item.region?.viewportH || 800);
        Object.assign(browser.style, { width: `${width}px`, minWidth: `${width}px`, height: `${height}px`, minHeight: `${height}px` });
        const loaded = new Promise((resolve) => {
          const listener = {
            QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
            onStateChange(webProgress, request, flags) {
              if (!(flags & Ci.nsIWebProgressListener.STATE_STOP) || !(flags & Ci.nsIWebProgressListener.STATE_IS_NETWORK)) return;
              browser.removeProgressListener(listener);
              resolve();
            },
          };
          browser.addProgressListener(listener, Ci.nsIWebProgress.NOTIFY_STATE_NETWORK);
        });
        browser.loadURI(Services.io.newURI(item.sourceUrl), {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        await loaded;
        await new Promise((resolve) => motion.later(resolve, BACKGROUND_SETTLE_MS));
        // Lazy pages paint what is scrolled into view; scroll the region in before drawing it.
        await ask(browser, "Easel:scrollTo", { x: item.docRect.x, y: Math.max(0, item.docRect.y - 40) }).catch(() => {});
        await new Promise((resolve) => motion.later(resolve, 300));
        const context = browser.browsingContext?.currentWindowGlobal;
        if (!context) throw new Error("The background page did not load");
        const scale = window.devicePixelRatio;
        const bitmap = await context.drawSnapshot(new window.DOMRect(item.docRect.x, item.docRect.y, item.docRect.w, item.docRect.h), scale, "white");
        try {
          const canvas = element("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext("2d").drawImage(bitmap, 0, 0);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
          return new Uint8Array(await blob.arrayBuffer());
        } finally {
          bitmap.close?.();
        }
      }, { messageManagerGroup: "zennia-easels" });
    }

    async function refreshItem(easelId, item, { force = false } = {}) {
      const tab = tabFor(item.sourceUrl);
      if (tab) {
        if (tab.hasAttribute("pending") || !tab.linkedPanel || tab.hasAttribute("busy")) return;
        const browser = tab.linkedBrowser;
        let png;
        if (item.docRect) {
          png = await snapshotDoc(browser, item.docRect);
        } else {
          const view = browser.getBoundingClientRect();
          const r = item.region;
          png = await snapshotViewport(browser, {
            x: (r.x * view.width) / r.viewportW,
            y: (r.y * view.height) / r.viewportH,
            w: (r.w * view.width) / r.viewportW,
            h: (r.h * view.height) / r.viewportH,
          });
        }
        await store().setImage(easelId, item.id, png, { requireLive: true });
        return;
      }
      if (!item.docRect || !/^https?:/i.test(item.sourceUrl)) {
        if (!item.stale) await store().updateItem(easelId, item.id, { stale: true }, { requireLive: true });
        return;
      }
      const last = backgroundRefreshed.get(item.id) ?? 0;
      if (!force && Date.now() - last < BACKGROUND_REFRESH_MS) return;
      backgroundRefreshed.set(item.id, Date.now());
      try {
        const png = await backgroundSnapshot(item);
        await store().setImage(easelId, item.id, png, { requireLive: true });
      } catch (error) {
        console.error("[Zennia] Could not refresh a live capture in the background", error);
        if (!item.stale) await store().updateItem(easelId, item.id, { stale: true }, { requireLive: true });
      }
    }

    async function refreshEasel(easelId, options = {}) {
      const easel = await store().get(easelId);
      if (!easel) return;
      for (const item of easel.items) {
        if (item.kind !== "live" || (!item.region && !item.docRect)) continue;
        try {
          await refreshItem(easelId, item, options);
        } catch (error) {
          console.error("[Zennia] Could not refresh a live capture", error);
        }
      }
    }

    async function refreshOpenEasels(onlyId = null, options = {}) {
      for (const id of openEaselIds()) {
        if (onlyId && id !== onlyId) continue;
        try {
          await refreshEasel(id, options);
        } catch (error) {
          console.error("[Zennia] Could not refresh the easel", error);
        }
      }
    }

    function scheduleRefresh() {
      motion.later(() => {
        refreshOpenEasels().catch(logError("Live captures failed to refresh")).finally(scheduleRefresh);
      }, REFRESH_MS);
    }

    const refreshObserver = {
      observe(subject, topic, data) {
        // A board that just made an item live refreshes at once, even from the background.
        refreshOpenEasels(data || null, { force: !!data }).catch(logError("Live captures failed to refresh"));
      },
    };
    Services.obs.addObserver(refreshObserver, REFRESH_TOPIC);
    scheduleRefresh();

    return {
      startCapture,
      captureFullPage,
      openEasel,
      newEasel,
      deleteEasel,
      exportAll,
      canCapture,
      openSource,
      glance,
      splitEasel,
      splitTabs,
      tabForEasel,
      shortcuts: SHORTCUTS,
      // View Easels…: the Library section replaces this (library-section.js); without it,
      // the Library opens.
      showEasels: () => window.Zennia.setRail(true),
      destroy() {
        closeCapture();
        hideToast();
        motion.clear(holdTimer);
        window.removeEventListener("keydown", onShortcut, true);
        window.removeEventListener("keyup", onShortcutUp, true);
        window.removeEventListener("blur", onBlur);
        tabMenu?.removeEventListener("popupshowing", onTabMenu);
        for (const node of tabMenuNodes) node.remove();
        shareButton.remove();
        urlbar?.removeAttribute("zennia-easel");
        gBrowser.removeTabsProgressListener(progress);
        gBrowser.tabContainer.removeEventListener("TabSelect", syncUrlbar);
        Services.obs.removeObserver(refreshObserver, REFRESH_TOPIC);
        motion.destroy();
      },
    };
  },
};
