/* Easels in the browser window: drag-select a region of the selected page, add it to an
   easel, and keep live captures current. The boards themselves run in easel.xhtml.
   The capture flow follows Arc's: the page washes out to grey, a hint pill asks for a drag,
   the selection stays in colour inside a white frame, and a menu beside it lists the easels
   to add to (dev/references/arc/easels/NOTES.md, section 5). */
var ZenniaEasels = {
  install(window, { Services, PrivateBrowsingUtils, createMotion }) {
    if (PrivateBrowsingUtils.isWindowPrivate(window)) return null;
    const { document, gBrowser } = window;
    const motion = createMotion(window);
    const HTML = "http://www.w3.org/1999/xhtml";
    const EASEL_PAGE = "chrome://zennia/content/easels/easel.xhtml";
    const REFRESH_TOPIC = "zennia-easels-refresh";
    const REFRESH_MS = 30000;
    const TOAST_MS = 6000;
    const MIN_SELECTION = 16;
    const MAX_ITEM_WIDTH = 480;
    const MENU_EASELS = 5;
    const SELECTION_RADIUS = 6;
    // Captions float inside the card on the board, so an item is exactly the image's height.
    const CAPTION_H = 0;
    // New captures land below the easel title, cascading so a run of them does not stack exactly.
    const FIRST_ITEM = { x: 80, y: 120 };
    // The store module loads on first use, so a window without captures never reads the index.
    const store = () => ChromeUtils.importESModule("chrome://zennia/content/easels/store.sys.mjs").EaselStore;

    let overlay = null;
    let veil = null;
    let hint = null;
    let bar = null;
    let box = null;
    let toast = null;
    let toastTimer = 0;
    let toastUrl = "";
    let target = null;
    let mode = "snapshot";
    let busy = false;
    let start = null;
    let selection = null;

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
    const viewportOf = (browser) => {
      const rect = browser.getBoundingClientRect();
      return { w: rect.width, h: rect.height };
    };

    function canCapture() {
      if (window.closed) return false;
      const uri = gBrowser.selectedBrowser?.currentURI;
      return !!uri && ["http", "https", "file"].includes(uri.scheme);
    }

    // A pill centred at the bottom of the page: what was captured, where it went, and Open.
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

    // Tabs in this window showing an easel board, with the easel id from the URL.
    function openEaselIds() {
      const ids = [];
      for (const tab of gBrowser.tabs) {
        const spec = tab.linkedBrowser?.currentURI?.spec ?? "";
        if (!spec.startsWith(EASEL_PAGE)) continue;
        const id = new window.URL(spec).searchParams.get("id");
        if (id) ids.push(id);
      }
      return ids;
    }

    async function openEasel(easelId = null, { fresh = false } = {}) {
      const url = easelId ? `${EASEL_PAGE}?id=${encodeURIComponent(easelId)}` : EASEL_PAGE;
      // The capture toast would otherwise sit over the board it offers to open.
      hideToast();
      const existing = [...gBrowser.tabs].find((tab) => tab.linkedBrowser?.currentURI?.spec === url);
      if (existing) {
        gBrowser.selectedTab = existing;
        return existing;
      }
      // A new easel opens with its title selected for naming; the page drops the flag at once.
      window.openTrustedLinkIn(fresh ? `${url}&new=1` : url, "tab");
      return null;
    }

    async function newEasel() {
      const easel = await store().create();
      await openEasel(easel.id, { fresh: true });
      return easel;
    }

    // Ask Gecko for the visible viewport, then map the browser-chrome selection into
    // bitmap pixels. Page zoom is part of the bitmap's pixel density.
    async function capturePng(browser, rect) {
      const browsingContext = browser.browsingContext;
      const context = browsingContext?.currentWindowGlobal;
      if (!context) throw new Error("The page is not loaded");
      const view = viewportOf(browser);
      const sourceUrl = browser.currentURI.spec;
      const sourceTitle = browser.contentTitle || sourceUrl;
      const bitmap = await context.drawSnapshot(null, window.devicePixelRatio * browser.fullZoom, "white");
      try {
        const scaleX = bitmap.width / view.w;
        const scaleY = bitmap.height / view.h;
        const sx = Math.round(clamp(rect.x * scaleX, bitmap.width - 1));
        const sy = Math.round(clamp(rect.y * scaleY, bitmap.height - 1));
        const sw = Math.min(Math.max(1, Math.round(rect.w * scaleX)), bitmap.width - sx);
        const sh = Math.min(Math.max(1, Math.round(rect.h * scaleY)), bitmap.height - sy);
        const canvas = element("canvas");
        canvas.width = sw;
        canvas.height = sh;
        canvas.getContext("2d").drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("The capture could not be encoded as PNG");
        const png = new Uint8Array(await blob.arrayBuffer());
        if (browsingContext.currentWindowGlobal !== context) {
          throw new Error("The tab navigated during capture");
        }
        return { png, sourceUrl, sourceTitle };
      } finally {
        bitmap.close?.();
      }
    }

    async function defaultEasel() {
      const last = await store().lastUsedId();
      if (last) return last;
      const [first] = await store().list();
      if (first) return first.id;
      return (await store().create("My Easel")).id;
    }

    // The veil covers the page except a rounded hole over the selection, which stays in colour.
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

    function drawSelection() {
      if (!overlay) return;
      overlay.toggleAttribute("data-selected", !!selection);
      box.hidden = !selection;
      hint.hidden = !!selection;
      veil.style.clipPath = holePath(overlay.clientWidth, overlay.clientHeight, selection);
      if (!selection) return;
      Object.assign(box.style, {
        left: `${selection.x}px`,
        top: `${selection.y}px`,
        width: `${selection.w}px`,
        height: `${selection.h}px`,
      });
    }

    function pointInOverlay(event) {
      const frame = overlay.getBoundingClientRect();
      return {
        x: clamp(event.clientX - frame.left, frame.width),
        y: clamp(event.clientY - frame.top, frame.height),
      };
    }

    function onPointerDown(event) {
      if (event.button !== 0 || bar.contains(event.target)) return;
      start = pointInOverlay(event);
      try {
        overlay.setPointerCapture(event.pointerId);
      } catch {
        // A synthetic pointer cannot be captured; the drag still works inside the overlay.
      }
      selection = { x: start.x, y: start.y, w: 0, h: 0 };
      bar.hidden = true;
      drawSelection();
    }

    function onPointerMove(event) {
      if (!start) return;
      const point = pointInOverlay(event);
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
      if (overlay.hasPointerCapture(event.pointerId)) overlay.releasePointerCapture(event.pointerId);
      // A stray click or tiny drag leaves the overlay open for another selection.
      if (!selection || selection.w < MIN_SELECTION || selection.h < MIN_SELECTION) {
        selection = null;
        drawSelection();
        return;
      }
      showMenu().catch(logError("Could not open the capture menu"));
    }

    // Escape cancels; Enter adds to the first easel in the menu.
    function onKey(event) {
      if (!overlay) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeCapture();
      } else if (event.key === "Enter" && selection && !bar.hidden && target) {
        const fromControl = event.composedPath().some(node =>
          node === bar || node.matches?.("input, textarea, [contenteditable]:not([contenteditable='false'])"));
        if (fromControl) return;
        event.preventDefault();
        event.stopPropagation();
        addSelection(target).catch(logError("Could not add the capture"));
      }
    }

    const onWindowChange = () => closeCapture();

    async function showMenu() {
      const session = overlay;
      if (!target) target = await defaultEasel();
      if (!session || overlay !== session) return;
      await renderMenu();
    }

    function menuRow(className, iconName, label, onClick, shortcut = "") {
      const row = element("button", `zennia-easel-row ${className}`.trim());
      row.type = "button";
      row.append(icon(iconName), element("span", "zennia-easel-row-label", label));
      if (shortcut) row.append(element("span", "zennia-easel-row-key", shortcut));
      row.addEventListener("click", onClick);
      return row;
    }

    // The most recent easel comes first, so a capture lands where the last one went.
    async function menuEasels() {
      const all = await store().list();
      const first = all.find((easel) => easel.id === target);
      const rest = all.filter((easel) => easel.id !== target);
      return (first ? [first, ...rest] : rest).slice(0, MENU_EASELS);
    }

    async function renderMenu() {
      if (!overlay) return;
      const session = overlay;
      if (!target || !(await store().get(target))) target = await defaultEasel();
      const easels = await menuEasels();
      if (overlay !== session) return;

      const modes = element("div", "zennia-easel-modes");
      modes.setAttribute("role", "radiogroup");
      modes.setAttribute("aria-label", "Capture type");
      const heading = element("div", "zennia-easel-heading", mode === "live" ? "Add live capture to" : "Add to");
      for (const [value, label] of [["snapshot", "Snapshot"], ["live", "Live"]]) {
        const option = element("button", "zennia-easel-mode", label);
        option.type = "button";
        option.setAttribute("role", "radio");
        option.setAttribute("aria-checked", String(mode === value));
        option.addEventListener("click", () => {
          mode = value;
          for (const button of modes.children) button.setAttribute("aria-checked", String(button === option));
          heading.textContent = mode === "live" ? "Add live capture to" : "Add to";
        });
        modes.append(option);
      }

      const list = element("div", "zennia-easel-list");
      list.setAttribute("role", "group");
      list.setAttribute("aria-label", "Add to Easel");
      list.append(heading);
      for (const [index, easel] of easels.entries()) {
        const row = menuRow(index === 0 ? "zennia-easel-add" : "", "easel", easel.title,
          () => addSelection(easel.id).catch(logError("Could not add the capture")), index === 0 ? "↩" : "");
        row.dataset.easelId = easel.id;
        row.disabled = busy;
        list.append(row);
      }
      list.append(menuRow("zennia-easel-new", "plus", "New Easel", async () => {
        try {
          const created = await store().create();
          await addSelection(created.id);
        } catch (error) {
          console.error("[Zennia] Could not create an easel", error);
        }
      }));

      const footer = element("div", "zennia-easel-footer");
      footer.append(
        menuRow("zennia-easel-retake", "retake", "Retake", () => {
          selection = null;
          bar.hidden = true;
          drawSelection();
        }),
        menuRow("zennia-easel-cancel", "close", "Cancel", closeCapture, "esc"),
      );

      bar.replaceChildren(modes, list, footer);
      bar.hidden = false;
      placeMenu();
    }

    // Beside the selection, top-aligned, on whichever side has room; below or inside otherwise.
    function placeMenu() {
      const width = overlay.clientWidth;
      const height = overlay.clientHeight;
      const menuW = bar.offsetWidth;
      const menuH = bar.offsetHeight;
      const gap = 10;
      let left;
      let top = clamp(selection.y, height - menuH - 8);
      if (selection.x + selection.w + gap + menuW <= width - 8) left = selection.x + selection.w + gap;
      else if (selection.x - gap - menuW >= 8) left = selection.x - gap - menuW;
      else {
        left = clamp(selection.x + selection.w - menuW, width - menuW - 8);
        const below = selection.y + selection.h + gap;
        top = below + menuH <= height - 8 ? below : Math.max(8, selection.y + 8);
      }
      bar.style.transformOrigin = left > selection.x ? "left top" : "right top";
      Object.assign(bar.style, { left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` });
    }

    async function addSelection(easelId) {
      if (busy || !selection || !easelId) return;
      busy = true;
      const kind = mode;
      for (const row of bar?.querySelectorAll(".zennia-easel-row") ?? []) row.disabled = true;
      const session = overlay;
      try {
        const browser = gBrowser.selectedBrowser;
        const view = viewportOf(browser);
        const region = {
          x: selection.x, y: selection.y, w: selection.w, h: selection.h,
          viewportW: view.w, viewportH: view.h,
        };
        // Choosing an easel ends capture mode at once, as in Arc; the snapshot reads the page itself.
        if (overlay === session) closeCapture();
        const { png, sourceUrl, sourceTitle } = await capturePng(browser, region);
        const easel = await store().get(easelId);
        const step = 24 * ((easel?.items.length ?? 0) % 10);
        const width = Math.min(MAX_ITEM_WIDTH, region.w);
        await store().addItem(easelId, {
          kind,
          x: FIRST_ITEM.x + step,
          y: FIRST_ITEM.y + step,
          w: width,
          h: Math.round((width * region.h) / region.w) + CAPTION_H,
          sourceUrl,
          sourceTitle,
          region,
        }, png);
        await store().setLastUsed(easelId);
        target = easelId;
        showToast(`Added to ${easel?.title ?? "Easel"}`, easelId, png);
      } catch (error) {
        console.error("[Zennia] Could not add the capture to the easel", error);
        showToast("Could not add the capture. Try again.");
      } finally {
        busy = false;
      }
    }

    function startCapture() {
      if (overlay || busy) return;
      if (!canCapture()) {
        showToast("Open a web page to capture it");
        return;
      }
      hideToast();
      // Every capture starts as a snapshot. Live is a per-capture choice, so a live capture
      // earlier in this window must not silently make the next one live too.
      mode = "snapshot";
      const frame = gBrowser.selectedBrowser.getBoundingClientRect();
      overlay = element("div");
      overlay.id = "zennia-easel-capture";
      Object.assign(overlay.style, {
        left: `${frame.left}px`,
        top: `${frame.top}px`,
        width: `${frame.width}px`,
        height: `${frame.height}px`,
      });
      // Zen rounds the page's corners; the veil follows them instead of washing out the gaps.
      const panel = gBrowser.selectedBrowser.closest(".browserSidebarContainer");
      if (panel) overlay.style.borderRadius = window.getComputedStyle(panel).borderRadius;
      veil = element("div", "zennia-easel-veil");
      box = element("div", "zennia-easel-selection");
      box.hidden = true;
      hint = element("div", "zennia-easel-hint", "Drag to capture a portion of this page");
      bar = element("div", "zennia-easel-toolbar zennia-easel-menu");
      bar.setAttribute("role", "dialog");
      bar.setAttribute("aria-label", "Add capture to an easel");
      bar.hidden = true;
      overlay.append(veil, box, hint, bar);
      overlay.addEventListener("pointerdown", onPointerDown);
      overlay.addEventListener("pointermove", onPointerMove);
      overlay.addEventListener("pointerup", onPointerUp);
      host().append(overlay);
      drawSelection();
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("resize", onWindowChange);
      gBrowser.tabContainer.addEventListener("TabSelect", onWindowChange);
    }

    function closeCapture() {
      if (!overlay) return;
      overlay.remove();
      overlay = null;
      veil = null;
      hint = null;
      bar = null;
      box = null;
      start = null;
      selection = null;
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onWindowChange);
      gBrowser.tabContainer.removeEventListener("TabSelect", onWindowChange);
    }

    // Live captures: recapture each live item from its open tab, or mark it stale when the
    // tab is gone. A tab still loading is skipped until the next pass.
    function tabFor(url) {
      const wanted = stripHash(url);
      return [...gBrowser.tabs].find((tab) =>
        stripHash(tab.linkedBrowser?.currentURI?.spec ?? "") === wanted) ?? null;
    }

    async function refreshEasel(easelId) {
      const easel = await store().get(easelId);
      if (!easel) return;
      for (const item of easel.items) {
        if (item.kind !== "live" || !item.region) continue;
        try {
          const tab = tabFor(item.sourceUrl);
          if (!tab) {
            if (!item.stale) await store().updateItem(easelId, item.id, { stale: true }, { requireLive: true });
            continue;
          }
          if (tab.hasAttribute("pending") || !tab.linkedPanel) continue;
          const browser = tab.linkedBrowser;
          const view = viewportOf(browser);
          const r = item.region;
          const crop = {
            x: (r.x * view.w) / r.viewportW,
            y: (r.y * view.h) / r.viewportH,
            w: (r.w * view.w) / r.viewportW,
            h: (r.h * view.h) / r.viewportH,
          };
          const capture = await capturePng(browser, crop);
          await store().setImage(easelId, item.id, capture.png, { requireLive: true });
        } catch (error) {
          console.error("[Zennia] Could not refresh a live capture", error);
        }
      }
    }

    async function refreshOpenEasels(onlyId = null) {
      for (const id of openEaselIds()) {
        if (onlyId && id !== onlyId) continue;
        try {
          await refreshEasel(id);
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
        refreshOpenEasels(data || null).catch(logError("Live captures failed to refresh"));
      },
    };
    Services.obs.addObserver(refreshObserver, REFRESH_TOPIC);
    scheduleRefresh();

    return {
      startCapture,
      openEasel,
      newEasel,
      canCapture,
      destroy() {
        closeCapture();
        hideToast();
        Services.obs.removeObserver(refreshObserver, REFRESH_TOPIC);
        motion.destroy();
      },
    };
  },
};
