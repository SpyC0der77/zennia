/* App previews. Hovering an Essentials tab for a moment shows a card with the tab's
   favicon, title, host, unread count and a thumbnail. The card is a Zennia-owned element
   on the browser document rather than a XUL popup, so it needs no popup marking. */
var ZenniaPreviews = {
  PREF: "zennia.previews",
  SHOW_DELAY: 450,
  HIDE_DELAY: 150,
  // With a card open, another Essential takes over only after the pointer rests on it, so
  // crossing an Essential on the way to the card does not swap the card under the pointer.
  SWAP_DELAY: 120,
  REFRESH_DELAY: 2000,
  THUMB_WIDTH: 320,
  GAP: 10,
  EDGE: 8,

  // Reads an unread count from a tab title: "(3) Inbox", "Inbox (12) - Gmail", "(99+) Feed".
  // Four-digit numbers such as years are not counts, and a count of zero shows no badge.
  unreadCount(title) {
    const text = String(title ?? "");
    const match = text.match(/^\s*\((\d{1,3})\+?\)/) || text.match(/\((\d{1,3})\+?\)/);
    if (!match) return null;
    const count = Number(match[1]);
    return count > 0 ? count : null;
  },

  install(window, { zen, Services, createMotion, PageThumbs }) {
    const { SHOW_DELAY, HIDE_DELAY, SWAP_DELAY, REFRESH_DELAY, THUMB_WIDTH, GAP, EDGE } = ZenniaPreviews;
    const { document } = window;
    const motion = createMotion(window);
    const listeners = [];
    const parts = {};
    const observer = { observe: () => sync() };
    let attached = false;
    let container = null;
    let session = null;
    let showTimer = 0;
    let hideTimer = 0;
    let refreshTimer = 0;

    // Firefox's own loader for the same module the tab hover preview uses.
    const thumbnails = () =>
      PageThumbs ?? ChromeUtils.importESModule("resource://gre/modules/PageThumbs.sys.mjs").PageThumbs;
    const listen = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      listeners.push([target, type, handler, options]);
    };
    const essential = (tab) => tab.getAttribute(zen.name("zen-essential")) === "true";
    const candidate = (tab) =>
      !!tab && essential(tab) && tab !== window.gBrowser.selectedTab && !!container?.contains(tab);
    const tabAt = (node) => node?.closest?.(".tabbrowser-tab") ?? null;
    const loaded = (tab) => !tab.hasAttribute("pending") && !!tab.linkedPanel;
    const hostOf = (tab) => {
      const spec = tab.linkedBrowser?.currentURI?.spec ?? "";
      return URL.parse(spec)?.hostname ?? "";
    };
    const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));
    // The content area's shape, so the thumbnail matches what the tab shows.
    const previewAspect = () => {
      const box = window.gBrowser.selectedBrowser?.getBoundingClientRect?.();
      const ratio = box?.width && box?.height ? box.width / box.height : 1.6;
      return clamp(ratio, 1.2, 2.2);
    };

    const cancelShow = () => {
      motion.clear(showTimer);
      showTimer = 0;
    };
    const cancelHide = () => {
      motion.clear(hideTimer);
      hideTimer = 0;
    };
    const scheduleHide = () => {
      cancelHide();
      hideTimer = motion.later(() => {
        hideTimer = 0;
        hide();
      }, HIDE_DELAY);
    };

    function hide() {
      cancelShow();
      cancelHide();
      motion.clear(refreshTimer);
      refreshTimer = 0;
      if (session) session.alive = false;
      session = null;
      if (parts.card) parts.card.hidden = true;
    }

    function ensureCard() {
      if (parts.card) return;
      const make = (tag, className) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        return node;
      };
      const card = make("div");
      card.id = "zennia-app-preview";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", "Tab preview");
      card.hidden = true;
      const head = make("div", "zennia-app-preview-head");
      const icon = make("img", "zennia-app-preview-icon");
      icon.alt = "";
      const text = make("div", "zennia-app-preview-text");
      const title = make("div", "zennia-app-preview-title");
      const host = make("div", "zennia-app-preview-host");
      const badge = make("span", "zennia-app-preview-badge");
      const thumb = make("div", "zennia-app-preview-thumb");
      const cold = make("div", "zennia-app-preview-cold");
      cold.textContent = "Not loaded. Click to open.";
      text.append(title, host);
      head.append(icon, text, badge);
      card.append(head, thumb);
      document.body.append(card);
      card.addEventListener("pointerenter", cancelHide);
      card.addEventListener("pointerleave", scheduleHide);
      card.addEventListener("click", choose);
      Object.assign(parts, { card, icon, title, host, badge, thumb, cold });
    }

    function fill(tab) {
      const title = tab.label || "";
      const count = ZenniaPreviews.unreadCount(title);
      const icon = tab.getAttribute("image") || window.gBrowser.getIcon?.(tab) || "";
      parts.icon.hidden = !icon;
      if (icon) parts.icon.src = icon;
      parts.title.textContent = title;
      parts.host.textContent = hostOf(tab);
      parts.host.hidden = !parts.host.textContent;
      parts.badge.hidden = count === null;
      parts.badge.textContent = count > 99 ? "99+" : String(count ?? "");
      const aspect = previewAspect();
      parts.card.style.setProperty("--zennia-preview-aspect", String(aspect));
      return aspect;
    }

    function place(tab) {
      const { card } = parts;
      const box = container.getBoundingClientRect();
      const row = tab.getBoundingClientRect();
      // The card goes on the content side of the sidebar, so it sits left of a right-hand sidebar.
      const sidebarOnRight =
        window.gZenCompactModeManager?.sidebarIsOnRight ?? (box.left > window.innerWidth / 2);
      const left = sidebarOnRight ? box.left - GAP - card.offsetWidth : box.right + GAP;
      const top = row.top + row.height / 2 - card.offsetHeight / 2;
      card.style.left = `${clamp(left, EDGE, window.innerWidth - card.offsetWidth - EDGE)}px`;
      card.style.top = `${clamp(top, EDGE, window.innerHeight - card.offsetHeight - EDGE)}px`;
    }

    // A capture draws into this session's own canvas. When the card has closed or moved to
    // another tab, the canvas is detached, so a late result cannot reach the visible card.
    function capture(current) {
      current.busy = true;
      thumbnails()
        .captureTabPreviewThumbnail(current.tab.linkedBrowser, current.canvas)
        .catch((error) => console.error("[Zennia] Tab preview capture failed", error))
        .then(() => {
          current.busy = false;
        });
    }

    function refresh(current) {
      refreshTimer = 0;
      if (!current.alive || session !== current) return;
      const ready = loaded(current.tab);
      current.canvas.hidden = !ready;
      parts.cold.hidden = ready;
      if (ready && !current.busy) capture(current);
      refreshTimer = motion.later(() => refresh(current), REFRESH_DELAY);
    }

    function show(tab) {
      if (!candidate(tab)) return;
      // Zen marks the anchor before opening its interactive panel.
      if (tab.hasAttribute(zen.name("zen-integrations-open"))) {
        hide();
        return;
      }
      cancelShow();
      cancelHide();
      motion.clear(refreshTimer);
      if (session) session.alive = false;
      ensureCard();
      const dpr = window.devicePixelRatio || 1;
      const current = { tab, alive: true, busy: false, canvas: document.createElement("canvas") };
      session = current;
      const aspect = fill(tab);
      current.canvas.width = Math.round(THUMB_WIDTH * dpr);
      current.canvas.height = Math.round((THUMB_WIDTH / aspect) * dpr);
      parts.thumb.replaceChildren(current.canvas, parts.cold);
      parts.card.hidden = false;
      tooltip()?.hidePopup?.();
      place(tab);
      refresh(current);
    }

    // Swapping to another Essential re-renders in place. The card's fade runs only when
    // it goes from hidden to shown, so a swap does not fade again.
    function choose() {
      const tab = session?.tab;
      hide();
      if (tab) window.gBrowser.selectedTab = tab;
    }

    const onOver = (event) => {
      const tab = tabAt(event.target);
      if (!tab) return;
      if (session && session.tab === tab) {
        cancelHide();
        return;
      }
      cancelShow();
      if (!candidate(tab)) return;
      const open = parts.card && !parts.card.hidden;
      const nativeAnchor = window.gZenIntegrationsUI?.manager.isAnchorTab(tab);
      if (nativeAnchor) hide();
      // Keep the open card while the pointer rests on another Essential for SWAP_DELAY.
      else if (open) cancelHide();
      // Give Zen its full hover delay before falling back if it has no panel to show.
      const delay = nativeAnchor
        ? Math.max(SHOW_DELAY, Services.prefs.getIntPref(zen.pref("zen.integrations.hover-delay"), 400) + 50)
        : open ? SWAP_DELAY : SHOW_DELAY;
      showTimer = motion.later(() => {
        showTimer = 0;
        show(tab);
      }, delay);
    };
    // The pointer may be moving to another Essential, which pointerover will handle, or to the card.
    const onOut = () => {
      cancelShow();
      if (parts.card && !parts.card.hidden) scheduleHide();
    };
    const onScroll = (event) => {
      const target = event.target;
      if (target?.nodeType === 1 && target.contains(container)) hide();
    };
    const onKey = (event) => {
      if (event.key === "Escape") hide();
    };
    // The card already names the tab, so the tab's own tooltip would only cover it.
    const tooltip = () => document.getElementById("tabbrowser-tab-tooltip");
    const onTooltip = (event) => {
      if (session || showTimer) event.preventDefault();
    };
    const onNativePreview = (event) => {
      if (event.target === event.currentTarget) hide();
    };

    function attach() {
      if (attached) return;
      container = document.getElementById(zen.name("zen-essentials"));
      if (!container) return;
      attached = true;
      listen(container, "pointerover", onOver);
      listen(container, "pointerout", onOut);
      listen(window, "TabSelect", hide, true);
      listen(window, "TabClose", hide, true);
      listen(window, "blur", hide);
      listen(window, "dragstart", hide, true);
      listen(window, "ZenCompactMode:Toggled", hide);
      listen(window, "scroll", onScroll, true);
      listen(window, "keydown", onKey);
      const tip = tooltip();
      if (tip) listen(tip, "popupshowing", onTooltip);
      const nativePanel = document.getElementById(zen.name("zen-integrations-panel"));
      if (nativePanel) listen(nativePanel, "popupshowing", onNativePreview);
    }

    function detach() {
      hide();
      for (const [target, type, handler, options] of listeners.splice(0)) {
        target.removeEventListener(type, handler, options);
      }
      attached = false;
      container = null;
      parts.card?.remove();
      for (const key of Object.keys(parts)) delete parts[key];
    }

    function sync() {
      if (Services.prefs.getBoolPref(ZenniaPreviews.PREF, true)) attach();
      else detach();
    }

    sync();
    Services.prefs.addObserver(ZenniaPreviews.PREF, observer);
    return {
      destroy() {
        Services.prefs.removeObserver(ZenniaPreviews.PREF, observer);
        detach();
        motion.destroy();
      },
    };
  },
};
