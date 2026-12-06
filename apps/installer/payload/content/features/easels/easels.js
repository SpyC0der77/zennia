/* Easels in the browser window: drag-select a region of the selected page, add it to an
   easel, and keep live captures current. The boards themselves run in easel.xhtml. */
var ZenniaEasels = {
  install(window, { Services, PrivateBrowsingUtils, createMotion }) {
    const { document, gBrowser } = window;
    const motion = createMotion(window);
    const HTML = "http://www.w3.org/1999/xhtml";
    const EASEL_PAGE = "chrome://zennia/content/easels/easel.xhtml";
    const REFRESH_TOPIC = "zennia-easels-refresh";
    const REFRESH_MS = 30000;
    const TOAST_MS = 6000;
    const MIN_SELECTION = 16;
    const MAX_ITEM_WIDTH = 480;
    // The board shows a 30px caption under each capture, so item heights include it.
    const CAPTION_H = 30;
    const isPrivate = PrivateBrowsingUtils.isWindowPrivate(window);
    // The store module loads on first use, so a window without captures never reads the index.
    const store = () => ChromeUtils.importESModule("chrome://zennia/content/easels/store.sys.mjs").EaselStore;

    let overlay = null;
    let bar = null;
    let box = null;
    let addButton = null;
    let popup = null;
    let toast = null;
    let toastTimer = 0;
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
    const clamp = (value, max) => Math.min(Math.max(value, 0), Math.max(max, 0));
    const stripHash = (url) => url.split("#")[0];
    const viewportOf = (browser) => {
      const rect = browser.getBoundingClientRect();
      return { w: rect.width, h: rect.height };
    };

    function canCapture() {
      if (isPrivate || window.closed) return false;
      const uri = gBrowser.selectedBrowser?.currentURI;
      return !!uri && ["http", "https", "file"].includes(uri.scheme);
    }

    function showToast(message, easelId = null) {
      if (window.closed) return;
      hideToast();
      toast = element("div", "", null);
      toast.id = "zennia-easel-toast";
      toast.setAttribute("role", "status");
      toast.append(element("span", "", message));
      if (easelId) {
        const open = element("button", "zennia-easel-toast-open", "Open");
        open.type = "button";
        open.addEventListener("click", () => {
          hideToast();
          openEasel(easelId).catch(logError("Could not open the easel"));
        });
        toast.append(open);
      }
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

    async function openEasel(easelId = null) {
      const url = easelId ? `${EASEL_PAGE}?id=${encodeURIComponent(easelId)}` : EASEL_PAGE;
      // The capture toast would otherwise sit over the board it offers to open.
      hideToast();
      const existing = [...gBrowser.tabs].find((tab) => tab.linkedBrowser?.currentURI?.spec === url);
      if (existing) {
        gBrowser.selectedTab = existing;
        return existing;
      }
      window.openTrustedLinkIn(url, "tab");
      return null;
    }

    async function newEasel() {
      const easel = await store().create();
      await openEasel(easel.id);
      return easel;
    }

    // Snapshots the viewport as PNG bytes and crops the rectangle (CSS px, relative to the
    // browser element). drawSnapshot takes a rect in viewport CSS px and a device scale, as
    // ScreenshotsUtils and PageThumbs call it in Zen's omni.ja.
    async function capturePng(browser, rect) {
      const context = browser.browsingContext?.currentWindowGlobal;
      if (!context) throw new Error("The page is not loaded");
      const view = viewportOf(browser);
      const bitmap = await context.drawSnapshot(
        new window.DOMRect(0, 0, view.w, view.h),
        window.devicePixelRatio,
        "white",
      );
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
        return new Uint8Array(await blob.arrayBuffer());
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

    function drawSelection() {
      if (!overlay) return;
      overlay.toggleAttribute("data-selected", !!selection);
      box.hidden = !selection;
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
      overlay.setPointerCapture(event.pointerId);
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
      showToolbar().catch(logError("Could not open the capture toolbar"));
    }

    // Escape cancels, but first it closes an open easel picker.
    function onKey(event) {
      if (event.key !== "Escape" || !overlay) return;
      if (popup?.state === "open") return;
      event.preventDefault();
      event.stopPropagation();
      closeCapture();
    }

    const onWindowChange = () => closeCapture();

    async function showToolbar() {
      const session = overlay;
      if (!target) target = await defaultEasel();
      if (!session || overlay !== session) return;
      await renderToolbar();
    }

    async function renderToolbar() {
      if (!overlay) return;
      const session = overlay;
      let easel = target ? await store().get(target) : null;
      if (!easel) {
        target = await defaultEasel();
        easel = await store().get(target);
      }
      if (overlay !== session) return;
      bar.replaceChildren();

      const modes = element("div", "zennia-easel-modes");
      modes.setAttribute("role", "radiogroup");
      for (const [value, label] of [["snapshot", "Snapshot"], ["live", "Live"]]) {
        const option = element("button", "zennia-easel-mode", label);
        option.type = "button";
        option.setAttribute("role", "radio");
        option.setAttribute("aria-checked", String(mode === value));
        option.addEventListener("click", () => {
          mode = value;
          renderToolbar().catch(logError("Could not update the capture toolbar"));
        });
        modes.append(option);
      }

      const picker = element("button", "zennia-easel-target", easel?.title ?? "Easel");
      picker.type = "button";
      picker.setAttribute("aria-haspopup", "menu");
      picker.addEventListener("click", () => {
        openPicker(picker).catch(logError("Could not open the easel list"));
      });

      addButton = element("button", "zennia-easel-add", "Add to Easel");
      addButton.type = "button";
      addButton.disabled = busy;
      addButton.addEventListener("click", () => {
        addSelection().catch(logError("Could not add the capture"));
      });

      const cancel = element("button", "zennia-easel-cancel", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", closeCapture);

      bar.replaceChildren(modes, picker, addButton, cancel);
      bar.hidden = false;
      placeToolbar();
    }

    // Below the selection when there is room, otherwise above it, and kept inside the page.
    function placeToolbar() {
      const width = overlay.clientWidth;
      const height = overlay.clientHeight;
      const left = clamp(selection.x, width - bar.offsetWidth - 8);
      const below = selection.y + selection.h + 8;
      const top = below + bar.offsetHeight + 8 <= height
        ? below
        : Math.max(8, selection.y - bar.offsetHeight - 8);
      Object.assign(bar.style, { left: `${Math.max(8, left)}px`, top: `${top}px` });
    }

    async function openPicker(anchor) {
      const session = overlay;
      const easels = await store().list();
      if (!session || overlay !== session) return;
      popup?.remove();
      const menu = document.createXULElement("menupopup");
      menu.id = "zennia-easel-picker";
      menu.setAttribute("zennia-menu", "");
      for (const easel of easels) {
        const option = document.createXULElement("menuitem");
        option.setAttribute("type", "radio");
        option.setAttribute("name", "zennia-easel-target");
        option.setAttribute("label", easel.title);
        if (easel.id === target) option.setAttribute("checked", "true");
        option.addEventListener("command", () => {
          target = easel.id;
          renderToolbar().catch(logError("Could not update the capture toolbar"));
        });
        menu.append(option);
      }
      menu.append(document.createXULElement("menuseparator"));
      const created = document.createXULElement("menuitem");
      created.setAttribute("label", "New Easel");
      created.addEventListener("command", async () => {
        try {
          target = (await store().create()).id;
          await renderToolbar();
        } catch (error) {
          console.error("[Zennia] Could not create an easel", error);
        }
      });
      menu.append(created);
      popup = menu;
      menu.addEventListener("popuphidden", () => menu.remove(), { once: true });
      (document.getElementById("mainPopupSet") ?? host()).append(menu);
      menu.openPopup(anchor, "after_start", 0, 0, false, false);
    }

    async function addSelection() {
      if (busy || !selection || !target) return;
      busy = true;
      if (addButton) addButton.disabled = true;
      const session = overlay;
      try {
        const browser = gBrowser.selectedBrowser;
        const view = viewportOf(browser);
        const region = {
          x: selection.x, y: selection.y, w: selection.w, h: selection.h,
          viewportW: view.w, viewportH: view.h,
        };
        const png = await capturePng(browser, region);
        const easel = await store().get(target);
        // Items cascade so a run of captures does not stack exactly on top of each other.
        const offset = 40 + 24 * ((easel?.items.length ?? 0) % 10);
        const width = Math.min(MAX_ITEM_WIDTH, region.w);
        const uri = browser.currentURI.spec;
        await store().addItem(target, {
          kind: mode,
          x: offset,
          y: offset,
          w: width,
          h: Math.round((width * region.h) / region.w) + CAPTION_H,
          sourceUrl: uri,
          sourceTitle: browser.contentTitle || uri,
          region,
        }, png);
        await store().setLastUsed(target);
        if (overlay === session) closeCapture();
        showToast(`Added to ${easel?.title ?? "Easel"}`, target);
      } catch (error) {
        console.error("[Zennia] Could not add the capture to the easel", error);
        showToast("Could not add the capture. Try again.");
      } finally {
        busy = false;
        if (addButton) addButton.disabled = false;
      }
    }

    function startCapture() {
      if (overlay) return;
      if (!canCapture()) {
        showToast(isPrivate ? "Captures are not saved from private windows" : "Open a web page to capture it");
        return;
      }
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
      // Zen rounds the page's corners; the dimming follows them instead of darkening the gaps.
      const panel = gBrowser.selectedBrowser.closest(".browserSidebarContainer");
      if (panel) overlay.style.borderRadius = window.getComputedStyle(panel).borderRadius;
      box = element("div", "zennia-easel-selection");
      box.hidden = true;
      bar = element("div", "zennia-easel-toolbar");
      bar.hidden = true;
      overlay.append(box, bar);
      overlay.addEventListener("pointerdown", onPointerDown);
      overlay.addEventListener("pointermove", onPointerMove);
      overlay.addEventListener("pointerup", onPointerUp);
      host().append(overlay);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("resize", onWindowChange);
      gBrowser.tabContainer.addEventListener("TabSelect", onWindowChange);
    }

    function closeCapture() {
      if (!overlay) return;
      overlay.remove();
      overlay = null;
      bar = null;
      box = null;
      addButton = null;
      start = null;
      selection = null;
      popup?.remove();
      popup = null;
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
            if (!item.stale) await store().updateItem(easelId, item.id, { stale: true });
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
          await store().setImage(easelId, item.id, await capturePng(browser, crop));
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
