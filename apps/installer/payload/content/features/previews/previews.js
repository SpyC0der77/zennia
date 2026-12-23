/* App previews. Hovering an Essentials tab for a moment shows a Zennia card beside the
   sidebar. Essentials with a Zen integration show its interactive content in the card;
   the rest show the tab's favicon, title, host, unread count and a live thumbnail. */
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
    const integrations = window.gZenIntegrationsUI;
    const originalHover = integrations?.on_TabHoverStart;
    const suppressNativeHover = () => {};
    // Zen still owns the integration data and actions. Zennia only renders the card.
    if (originalHover) integrations.on_TabHoverStart = suppressNativeHover;
    const XHTML = "http://www.w3.org/1999/xhtml";
    const HOUR_MS = 60 * 60 * 1000;
    const MEETING_PREF = zen.pref("zen.integrations.meeting-reminder.enabled");
    const FEEDBACK_URL = "https://links.zen-" + "browser.app/integration-feedback";
    const zClass = (name) => zen.name(`zen-${name}`);
    const zId = (name) => `zen-${name}`;
    const zVar = (name) => `--zen-${name}`;
    const Z = (name) => zClass(`integrations-${name}`);
    const L = (name) => zId(`integrations-${name}`);
    const listeners = [];
    const parts = {};
    const observer = { observe: () => sync() };
    let attached = false;
    let container = null;
    let session = null;
    let showTimer = 0;
    let hideTimer = 0;
    let refreshTimer = 0;
    let integrationMenu = null;
    let timeFormat = null;
    let hourFormat = null;

    const manager = () => integrations?.manager;
    const integrationFor = (tab) => {
      const service = manager();
      return service?.isAnchorTab?.(tab) ? service.integrationFor(tab) : null;
    };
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
    // Place a preview card beside the sidebar, centred on its Essential row.
    const nearest = (tab, width, height) => {
      const box = container.getBoundingClientRect();
      const row = tab.getBoundingClientRect();
      const sidebarOnRight =
        window.gZenCompactModeManager?.sidebarIsOnRight ?? (box.left > window.innerWidth / 2);
      const left = sidebarOnRight ? box.left - GAP - width : box.right + GAP;
      const top = row.top + row.height / 2 - height / 2;
      return {
        left: clamp(left, EDGE, window.innerWidth - width - EDGE),
        top: clamp(top, EDGE, window.innerHeight - height - EDGE),
      };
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
        if (integrationMenu) return;
        hide();
      }, HIDE_DELAY);
    };

    function closeIntegrationMenu() {
      if (!integrationMenu) return;
      const menu = integrationMenu;
      integrationMenu = null;
      try {
        menu.hidePopup?.();
      } catch {}
      menu.remove?.();
    }

    function hide() {
      cancelShow();
      cancelHide();
      motion.clear(refreshTimer);
      refreshTimer = 0;
      closeIntegrationMenu();
      if (session) session.alive = false;
      session = null;
      if (parts.card) parts.card.hidden = true;
    }

    function makeXul(tag, className) {
      const node = document.createXULElement ? document.createXULElement(tag) : document.createElement(tag);
      if (className) node.className = className;
      return node;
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
      const integration = make("div", "zennia-app-preview-integration");
      integration.hidden = true;
      const body = make("div", Z("body"));
      const actions = make("div", Z("actions"));
      const actionClass = `${Z("action")} ${zClass("raised-button")} ${zClass("squircle-before")}`;
      const settings = makeXul("toolbarbutton", `${actionClass} ${Z("settings")}`);
      settings.setAttribute("data-action", "menu");
      settings.setAttribute("image", zen.url("chrome://browser/skin/zen-icons/settings.svg"));
      setL10n(settings, L("settings"));
      const compose = makeXul("toolbarbutton", `${actionClass} ${Z("compose")}`);
      compose.setAttribute("data-action", "compose");
      compose.setAttribute("image", zen.url("chrome://browser/skin/zen-icons/plus.svg"));
      actions.append(settings, compose);
      integration.append(body, actions);
      text.append(title, host);
      head.append(icon, text, badge);
      card.append(head, thumb, integration);
      document.body.append(card);
      card.addEventListener("pointerenter", cancelHide);
      card.addEventListener("pointerleave", scheduleHide);
      card.addEventListener("click", choose);
      integration.addEventListener("click", onIntegrationClick);
      Object.assign(parts, {
        card, icon, title, host, badge, thumb, cold,
        integration, integrationBody: body, integrationActions: actions, settings, compose,
      });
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
      const { left, top } = nearest(tab, card.offsetWidth, card.offsetHeight);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    }

    // Firefox tab-preview thumbnails.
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

    function showThumbnail(tab) {
      ensureCard();
      const dpr = window.devicePixelRatio || 1;
      const current = { tab, alive: true, busy: false, mode: "thumbnail", canvas: document.createElement("canvas") };
      session = current;
      const aspect = fill(tab);
      current.canvas.width = Math.round(THUMB_WIDTH * dpr);
      current.canvas.height = Math.round((THUMB_WIDTH / aspect) * dpr);
      parts.thumb.replaceChildren(current.canvas, parts.cold);
      parts.thumb.hidden = false;
      parts.integration.hidden = true;
      parts.card.hidden = false;
      tooltip()?.hidePopup?.();
      place(tab);
      refresh(current);
    }

    function showIntegration(tab, integration) {
      ensureCard();
      const current = { tab, alive: true, integration, mode: "integration", showsItems: false };
      session = current;
      fill(tab);
      parts.thumb.replaceChildren();
      parts.thumb.hidden = true;
      parts.integration.hidden = false;
      parts.card.hidden = false;
      tooltip()?.hidePopup?.();
      renderIntegration(current);
      Promise.resolve(manager().refresh(integration)).catch((error) =>
        console.error("[Zennia] Integration refresh failed", error),
      );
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
      refreshTimer = 0;
      if (session) session.alive = false;
      const integration = integrationFor(tab);
      if (integration) showIntegration(tab, integration);
      else showThumbnail(tab);
    }

    // Swapping to another Essential re-renders in place. The card's fade runs only when
    // it goes from hidden to shown, so a swap does not fade again.
    function choose() {
      const tab = session?.tab;
      hide();
      if (tab) window.gBrowser.selectedTab = tab;
    }

    // Integration content
    // -------------------

    function setL10n(node, id, args) {
      if (document.l10n?.setAttributes) document.l10n.setAttributes(node, id, args);
    }

    const element = (tag, className, text) => {
      const node = document.createElementNS ? document.createElementNS(XHTML, tag) : document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    };

    function button(className, l10nId, action, index) {
      const node = makeXul("toolbarbutton", className);
      node.setAttribute("data-action", action);
      if (index !== undefined) node.setAttribute("data-index", String(index));
      setL10n(node, l10nId);
      return node;
    }

    function formatTime(ms) {
      const locale = Services.locale?.appLocaleAsBCP47;
      timeFormat ??= new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
      hourFormat ??= new Intl.DateTimeFormat(locale, { hour: "numeric" });
      const date = new Date(ms);
      return date.getMinutes() ? timeFormat.format(date) : hourFormat.format(date);
    }

    function pullStatusId(pr) {
      if (pr.isDraft) return L("pull-draft");
      if (pr.state === "MERGED" || pr.state === "CLOSED") return L(`pull-${pr.state.toLowerCase()}`);
      return L("pull-open");
    }

    function ageOf(time, now, long = false) {
      const suffix = long ? "-ago" : "";
      const minutes = Math.max(0, Math.round((now - time) / 60000));
      if (long && minutes < 1) return [L("age-just-now"), {}];
      if (minutes < 60) return [L(`age-minutes${suffix}`), { minutes }];
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return [L(`age-hours${suffix}`), { hours }];
      return [L(`age-days${suffix}`), { days: Math.floor(hours / 24) }];
    }

    function renderMessage(body, l10nId, args = {}, buttons = [], className = Z("message")) {
      const message = element("div", className);
      const text = element("p", Z("message-text"));
      setL10n(text, l10nId, args);
      message.appendChild(text);
      if (buttons.length) {
        const row = element("div", Z("message-buttons"));
        row.toggleAttribute("stacked", buttons.length > 1);
        for (const [buttonL10nId, action, style] of buttons) {
          row.appendChild(button(style || "", buttonL10nId, action));
        }
        message.appendChild(row);
      }
      body.appendChild(message);
    }

    function layoutColumns(blocks) {
      blocks.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
      let cluster = [];
      let clusterEnd = -1;
      const ends = [];
      const finish = () => {
        const columns = Math.max(1, ...cluster.map((block) => block.column + 1));
        for (const block of cluster) block.columns = columns;
        cluster = [];
        ends.length = 0;
      };
      for (const block of blocks) {
        if (cluster.length && block.top >= clusterEnd) finish();
        let column = ends.findIndex((end) => end <= block.top);
        if (column === -1) column = ends.length;
        ends[column] = block.bottom;
        block.column = column;
        cluster.push(block);
        clusterEnd = Math.max(clusterEnd, block.bottom);
      }
      if (cluster.length) finish();
    }

    function renderEvents(body, items, integration) {
      const now = Date.now();
      const { start, end, hours } = integration.eventsWindow;
      const liveIndex = items.findIndex(
        (item) =>
          !item.allDay &&
          item.meetUrl &&
          item.start - 10 * 60 * 1000 <= now &&
          item.end > now,
      );
      if (liveIndex !== -1) {
        const banner = button(
          `${zClass("raised-button")} ${zClass("squircle-before")} ${Z("join-meeting")}`,
          L("join-meeting"),
          "join",
          liveIndex,
        );
        setL10n(banner, L("join-meeting"), { title: items[liveIndex].title });
        banner.setAttribute("crop", "end");
        body.appendChild(banner);
      }
      const minutesFrom = (ms) => (ms - start) / 60000;
      const allDay = element("div", Z("all-day"));
      const timed = [];
      items.forEach((item, index) => {
        if (!item.allDay && (item.end <= start || item.start >= end)) return;
        if (item.allDay) {
          const chip = element("button", Z("chip"), item.title);
          chip.setAttribute("data-action", "open");
          chip.setAttribute("data-index", String(index));
          if (item.color) chip.style.setProperty(zVar("integrations-event-color"), item.color);
          allDay.appendChild(chip);
        } else {
          timed.push({ item, index });
        }
      });
      if (allDay.childElementCount) body.appendChild(allDay);

      const grid = element("div", Z("day-grid"));
      grid.style.setProperty(zVar("integrations-day-hours"), hours);
      for (let hour = 0; hour < hours; hour++) {
        const row = element("div", Z("hour"));
        row.style.setProperty(zVar("integrations-hour-index"), hour);
        row.appendChild(element("span", Z("hour-label"), formatTime(start + hour * HOUR_MS)));
        grid.appendChild(row);
      }
      const blocks = timed.map(({ item, index }) => {
        const top = minutesFrom(Math.max(item.start, start));
        const bottom = minutesFrom(Math.min(item.end, end));
        const minutes = Math.max(30, bottom - top);
        return { item, index, top, bottom: top + minutes, minutes };
      });
      layoutColumns(blocks);
      for (const block of blocks) {
        const { item } = block;
        const node = element("button", Z("event"));
        node.setAttribute("data-action", "open");
        node.setAttribute("data-index", String(block.index));
        node.style.setProperty(zVar("integrations-event-start"), block.top);
        node.style.setProperty(zVar("integrations-event-minutes"), block.minutes);
        node.style.setProperty(zVar("integrations-event-column"), block.column);
        node.style.setProperty(zVar("integrations-event-columns"), block.columns);
        if (item.color) node.style.setProperty(zVar("integrations-event-color"), item.color);
        node.appendChild(element("span", Z("event-title"), item.title));
        if (item.meetUrl) {
          const camera = element("img", Z("event-camera"));
          camera.setAttribute("src", zen.url("chrome://browser/skin/zen-icons/video.svg"));
          camera.setAttribute("alt", "");
          node.appendChild(camera);
        }
        grid.appendChild(node);
      }
      const line = element("div", Z("now"));
      line.style.setProperty(zVar("integrations-now-minutes"), minutesFrom(now));
      grid.appendChild(line);
      const view = element("div", Z("day-view"));
      view.appendChild(grid);
      body.appendChild(view);
    }

    function renderMessages(body, items) {
      const now = Date.now();
      const list = element("div", Z("messages"));
      items.forEach((item, index) => {
        const row = element("button", Z("mail"));
        row.setAttribute("data-action", "open");
        row.setAttribute("data-index", String(index));
        const header = element("div", Z("mail-header"));
        header.appendChild(element("span", Z("mail-sender"), item.sender || item.senderEmail));
        const age = element("span", Z("mail-age"));
        setL10n(age, ...ageOf(item.time, now));
        header.appendChild(age);
        row.appendChild(header);
        const subject = element("span", Z("mail-subject"), item.title);
        if (!item.title) setL10n(subject, L("mail-no-subject"));
        row.appendChild(subject);
        if (item.snippet) row.appendChild(element("span", Z("mail-snippet"), item.snippet));
        list.appendChild(row);
      });
      body.appendChild(list);
    }

    function renderPages(body, items) {
      const now = Date.now();
      const list = element("div", Z("messages"));
      items.forEach((item, index) => {
        const row = element("button", Z("page"));
        row.setAttribute("data-action", "open");
        row.setAttribute("data-index", String(index));
        if (item.icon !== null) {
          const icon = element("span", Z("page-icon"), item.icon);
          icon.toggleAttribute("empty", !item.icon);
          row.appendChild(icon);
        }
        const text = element("span", Z("page-text"));
        text.appendChild(element("span", Z("page-title"), item.title));
        const age = element("span", Z("page-age"));
        setL10n(age, ...ageOf(item.time, now, true));
        text.appendChild(age);
        row.appendChild(text);
        list.appendChild(row);
      });
      body.appendChild(list);
    }

    function renderPull(body, items) {
      const [pr] = items;
      const card = element("button", Z("pull"));
      card.setAttribute("data-action", "open");
      card.setAttribute("data-index", "0");
      card.appendChild(element("span", Z("pull-title"), pr.title));
      const meta = element("span", Z("pull-meta"));
      if (pr.avatarUrl) {
        const avatar = element("img", Z("pull-avatar"));
        avatar.setAttribute("src", pr.avatarUrl);
        avatar.setAttribute("alt", "");
        meta.appendChild(avatar);
      }
      if (pr.author) meta.appendChild(element("span", "", pr.author));
      const status = element("span", Z("pull-status"));
      status.setAttribute("data-state", pr.isDraft ? "draft" : pr.state.toLowerCase());
      setL10n(status, pullStatusId(pr));
      meta.appendChild(status);
      meta.appendChild(element("span", "", `#${pr.number}`));
      card.appendChild(meta);
      body.appendChild(card);
    }

    function renderIntegration(current) {
      const { integration, tab } = current;
      const service = manager();
      const status = service.status(integration.contextKey);
      const { kind } = integration;
      const provider = integration.displayName;
      const active = service.isActive(integration);
      current.showsItems = active && !!status.items.length;
      parts.compose.hidden = !integration.composeUrl || !active;
      parts.settings.hidden = !active || !!integration.constructor?.alwaysOn;
      if (integration.composeUrl) setL10n(parts.compose, L(`compose-${kind}`));
      const body = parts.integrationBody;
      body.toggleAttribute("with-actions", active && !integration.constructor?.alwaysOn);
      body.replaceChildren();
      const args = { provider };
      const raised = `${zClass("raised-button")} ${zClass("squircle-before")}`;
      if (!active) {
        if (integration.iconURL) {
          const icon = element("img", Z("message-icon"));
          icon.setAttribute("src", integration.iconURL);
          icon.setAttribute("alt", "");
          body.appendChild(icon);
        }
        renderMessage(body, L(`prompt-${kind}`), args, [
          [L("prompt-dismiss"), "dismiss", zClass("ghost-button")],
          [L("prompt-enable"), "enable", raised],
        ]);
      } else if (status.items.length) {
        if (kind === "events") renderEvents(body, status.items, integration);
        else if (kind === "messages") renderMessages(body, status.items);
        else if (kind === "pages" || kind === "files") renderPages(body, status.items);
        else if (kind === "pull") renderPull(body, status.items);
      } else if (!status.fetchedAt && !status.error) {
        renderMessage(body, L("loading"), args);
      } else if (status.error === "sign-in") {
        renderMessage(body, L(`sign-in-${kind}`), args, [
          [L("open-button"), "home", raised],
        ]);
      } else if (status.error) {
        renderMessage(body, L(`failed-${kind}`), args, [
          [L("retry"), "retry"],
        ]);
      } else if (kind === "events") {
        renderEvents(body, [], integration);
      } else {
        renderMessage(body, L(`empty-${kind}`), args);
      }
      if (session === current && parts.card && !parts.card.hidden) place(tab);
    }

    function performAction(action, target, current) {
      const { integration, tab } = current;
      const service = manager();
      const itemAt = () => {
        const index = Number(target?.getAttribute?.("data-index"));
        return service.status(integration.contextKey).items[index];
      };
      switch (action) {
        case "enable":
          service.optIn(integration.type);
          if (session === current) renderIntegration(current);
          break;
        case "dismiss":
          hide();
          service.optOut(integration.type);
          break;
        case "account":
          integration.useAccount?.(Number(target.getAttribute("data-slot")));
          break;
        case "retry":
          Promise.resolve(service.refresh(integration, { force: true })).catch((error) =>
            console.error("[Zennia] Integration refresh failed", error),
          );
          break;
        case "menu":
          openIntegrationMenu(target, current);
          break;
        case "home":
          hide();
          Promise.resolve(service.openItem(integration, { url: integration.homeUrl }, tab)).catch((error) =>
            console.error("[Zennia] Could not open integration", error),
          );
          break;
        case "disable":
          hide();
          service.optOut(integration.type);
          break;
        case "meetings":
          Services.prefs.setBoolPref(MEETING_PREF, target.hasAttribute("checked"));
          break;
        case "feedback":
          hide();
          window.openTrustedLinkIn(FEEDBACK_URL, "tab");
          break;
        case "compose":
          hide();
          Promise.resolve(service.openItem(integration, { url: integration.composeUrl }, tab)).catch((error) =>
            console.error("[Zennia] Could not compose", error),
          );
          break;
        case "open": {
          const item = itemAt();
          if (item) {
            hide();
            Promise.resolve(service.openItem(integration, item, tab)).catch((error) =>
              console.error("[Zennia] Could not open item", error),
            );
          }
          break;
        }
        case "join": {
          const item = itemAt();
          if (item?.meetUrl) {
            hide();
            window.openTrustedLinkIn(item.meetUrl, "tab");
          }
          break;
        }
      }
    }

    const onIntegrationClick = (event) => {
      if (!session || session.mode !== "integration") return;
      const target = event.target?.closest?.("[data-action]");
      if (!target) return;
      const action = target.getAttribute("data-action");
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      performAction(action, target, session);
    };

    function openIntegrationMenu(anchor, current) {
      closeIntegrationMenu();
      const { integration } = current;
      const service = manager();
      const status = service.status(integration.contextKey);
      const kind = integration.kind;
      const menu = makeXul("menupopup");
      menu.id = "zennia-integration-menu";
      const addItem = (l10nId, action, args) => {
        const item = makeXul("menuitem");
        if (action) item.setAttribute("data-action", action);
        setL10n(item, l10nId, args);
        menu.appendChild(item);
        return item;
      };
      const updated = makeXul("menuitem");
      updated.setAttribute("disabled", "true");
      menu.appendChild(updated);
      updated.hidden = !status.fetchedAt;
      if (status.fetchedAt) {
        const [id, args] = ageOf(status.fetchedAt, Date.now(), true);
        if (id === L("age-just-now")) {
          setL10n(updated, L("menu-updated-now"));
        } else if (document.l10n?.formatValue) {
          document.l10n.formatValue(id, args).then((age) => {
            setL10n(updated, L("menu-updated"), { age });
          }).catch(() => {});
        }
      }
      addItem(L("menu-refresh"), "retry");
      addItem(L("menu-open"), "home", { provider: integration.displayName });
      const accounts = integration.accounts || [];
      if (accounts.length >= 2) {
        const submenu = makeXul("menu");
        setL10n(submenu, L("menu-account"));
        const popup = makeXul("menupopup");
        for (const { slot, email } of accounts) {
          const account = makeXul("menuitem");
          account.setAttribute("type", "radio");
          account.setAttribute("label", email);
          account.setAttribute("data-action", "account");
          account.setAttribute("data-slot", String(slot));
          if (String(slot) === String(integration.slot)) account.setAttribute("checked", "true");
          popup.appendChild(account);
        }
        submenu.appendChild(popup);
        menu.appendChild(submenu);
      }
      if (kind === "events") {
        const meetings = addItem(L("menu-meetings"), "meetings");
        meetings.setAttribute("type", "checkbox");
        if (Services.prefs.getBoolPref(MEETING_PREF, true)) meetings.setAttribute("checked", "true");
      }
      menu.appendChild(makeXul("menuseparator"));
      addItem(L("menu-feedback"), "feedback");
      addItem(L(`menu-disable-${kind}`), "disable");
      menu.addEventListener("command", (event) => {
        const action = event.target?.getAttribute?.("data-action");
        if (action) performAction(action, event.target, current);
      });
      menu.addEventListener("popuphidden", () => {
        if (integrationMenu === menu) integrationMenu = null;
        menu.remove();
        if (session) scheduleHide();
      }, { once: true });
      document.body.appendChild(menu);
      integrationMenu = menu;
      menu.openPopup(anchor, "before_end", 0, -4);
    }

    const UPDATE_TOPIC = zId("integrations-updated");
    const updateObserver = {
      observe(_subject, topic, data) {
        if (topic !== UPDATE_TOPIC) return;
        if (!session || session.mode !== "integration" || session.integration.contextKey !== data) return;
        if (session.showsItems) return;
        renderIntegration(session);
      },
    };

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
      // Keep the open card while the pointer rests on another Essential for SWAP_DELAY.
      if (open) cancelHide();
      showTimer = motion.later(() => {
        showTimer = 0;
        show(tab);
      }, open ? SWAP_DELAY : SHOW_DELAY);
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
    Services.obs?.addObserver?.(updateObserver, UPDATE_TOPIC);
    return {
      destroy() {
        Services.prefs.removeObserver(ZenniaPreviews.PREF, observer);
        Services.obs?.removeObserver?.(updateObserver, UPDATE_TOPIC);
        if (originalHover && integrations.on_TabHoverStart === suppressNativeHover) {
          integrations.on_TabHoverStart = originalHover;
        }
        detach();
        motion.destroy();
      },
    };
  },
};
