/* Create-menu labels and commands, plus styles inside native popup shadow roots. */
var ZenniaMenus = {
  // Popups the browser draws for a web page: a select's dropdown, form autocomplete, the date
  // picker, form-validation bubbles, the paste prompt for a site's clipboard read and the
  // tooltip for a page's title text. Zennia never themes them: they get [zennia-page-popup]
  // instead, which keeps Zennia's font out too. Firefox copies a page's color scheme onto such
  // a popup inline, which also catches page popups this list does not name yet.
  PAGE_POPUPS: [
    "ContentSelectDropdownPopup", "PopupAutoComplete", "DateTimePickerPanel",
    "invalid-form-popup", "clipboardReadPasteMenuPopup", "remoteBrowserTooltip",
  ],
  belongsToPage(popup) {
    return ZenniaMenus.PAGE_POPUPS.includes(popup.id) ||
      // The shared HTML tooltip shows a page's title text when it carries contenttooltip.
      (popup.id === "aHTMLTooltip" && !!popup.hasAttribute?.("contenttooltip")) ||
      !!popup.closest?.("#ContentSelectDropdown") ||
      !!popup.style?.colorScheme;
  },
  install(window, dependencies = {}) {
    const { document, gBrowser } = window;
    const { zen } = dependencies;
    const HTML = "http://www.w3.org/1999/xhtml";
    const cleanups = [];
    const styledPopups = new Set();
    const markedPopups = new Set();
    const mark = (popup, name, on) => {
      if (popup.hasAttribute(name) === on) return;
      popup.toggleAttribute(name, on);
      if (on) markedPopups.add(popup);
    };
    const appMenu = document.getElementById("appMenu-popup");
    const insetAppMenu = () => {
      const rect = appMenu.getBoundingClientRect();
      const screen = window.screen;
      const left = window.mozInnerScreenX + rect.left;
      const top = window.mozInnerScreenY + rect.top;
      const x = Math.max(screen.availLeft + 8,
        Math.min(left, screen.availLeft + screen.availWidth - rect.width - 8));
      const y = Math.max(screen.availTop + 8,
        Math.min(top + 8, screen.availTop + screen.availHeight - rect.height - 8));
      appMenu.moveTo(x, y);
    };
    if (appMenu) {
      appMenu.addEventListener("popupshown", insetAppMenu);
      cleanups.push(() => appMenu.removeEventListener("popupshown", insetAppMenu));
    }
    const createMenu = document.getElementById(zen.name("zenCreateNewPopup"));
    if (createMenu) {
      // Cocoa menus bypass our popup styles. Render this menu in Gecko on all
      // platforms so macOS uses the same custom surface as Windows.
      const originalNative = createMenu.getAttribute("nonnative");
      createMenu.setAttribute("nonnative", "true");
      cleanups.push(() => {
        if (originalNative === null) createMenu.removeAttribute("nonnative");
        else createMenu.setAttribute("nonnative", originalNative);
      });
      const gZenBoostsManager = zen.features.boosts
        ? zen.import("resource:///modules/zen/boosts/ZenBoostsManager.sys.mjs", "gZenBoostsManager")
        : null;
      const items = [
        [zen.name("cmd_zenOpenWorkspaceCreation"), "New Space", "new-space"],
        [zen.name("cmd_zenOpenFolderCreation"), "New Folder", "new-folder"],
        [zen.name("cmd_zenNewEmptySplit"), "New Split", "new-split"],
        ["cmd_newNavigatorTab", "New Tab", "new-tab"],
      ];
      for (const [command, label, image] of items) {
        const item = createMenu.querySelector(`[command="${command}"]`);
        if (!item) continue;
        const originalAttributes = [
          "data-l10n-id",
          "label",
          "image",
          "class",
          "key",
          "disabled",
        ].map((name) => [name, item.getAttribute(name)]);
        cleanups.push(() => {
          for (const [name, value] of originalAttributes) {
            if (value === null) item.removeAttribute(name);
            else item.setAttribute(name, value);
          }
        });
        item.removeAttribute("data-l10n-id");
        item.setAttribute("label", label);
        item.setAttribute(
          "image",
          `chrome://zennia/content/menu-icons/${image}.svg`,
        );
        item.classList.add("menuitem-iconic");
        if (command === "cmd_newNavigatorTab")
          item.setAttribute("key", "key_newNavigatorTab");
      }
      const split = createMenu.querySelector(
        zen.name('[command="cmd_zenNewEmptySplit"]'),
      );
      const tab = createMenu.querySelector('[command="cmd_newNavigatorTab"]');
      if (split) {
        // A command broadcaster would overwrite this item's disabled state.
        split.removeAttribute("command");
        const runSplit = () => {
          if (!split.disabled)
            document.getElementById(zen.name("cmd_zenNewEmptySplit"))?.dispatchEvent(
              new window.Event("command", { bubbles: true }),
            );
        };
        split.addEventListener("command", runSplit);
        cleanups.push(() => {
          split.removeEventListener("command", runSplit);
          split.setAttribute("command", zen.name("cmd_zenNewEmptySplit"));
        });
      }
      const boost = document.createXULElement("menuitem");
      boost.id = "zennia-new-boost";
      boost.classList.add("menuitem-iconic");
      boost.setAttribute("label", "New Boost");
      boost.hidden = !gZenBoostsManager;
      boost.setAttribute(
        "image",
        "chrome://zennia/content/menu-icons/new-boost.svg",
      );
      function createBoost() {
        const uri = gBrowser.currentURI;
        if (!gZenBoostsManager?.canBoostSite(uri)) return;
        const entry = gZenBoostsManager.createNewBoost(uri.host);
        gZenBoostsManager.openBoostWindow(window, entry, uri);
      }
      boost.addEventListener("command", createBoost);
      cleanups.push(() => {
        boost.removeEventListener("command", createBoost);
        boost.remove();
      });
      if (split) createMenu.insertBefore(boost, split);
      // Easels exist only when the Easels feature loaded, which can happen after this menu
      // is built, so the item's visibility is also refreshed each time the menu opens.
      const easel = document.createXULElement("menuitem");
      easel.id = "zennia-new-easel";
      easel.classList.add("menuitem-iconic");
      easel.setAttribute("label", "New Easel");
      easel.setAttribute(
        "image",
        "chrome://zennia/content/menu-icons/new-easel.svg",
      );
      const createEasel = () => {
        window.Zennia?.easels?.newEasel().catch((error) => {
          console.error("[Zennia] Could not create Easel", error);
        });
      };
      easel.addEventListener("command", createEasel);
      // Arc lists New Easel, with its shortcut, just before New Boost.
      createMenu.insertBefore(easel, split ? boost : tab);
      // Arc separates Easel and Boost from Split and Tab.
      if (split) {
        const splitSeparator = document.createXULElement("menuseparator");
        createMenu.insertBefore(splitSeparator, split);
        cleanups.push(() => splitSeparator.remove());
      }
      cleanups.push(() => {
        easel.removeEventListener("command", createEasel);
        easel.remove();
      });
      if (tab) {
        const separator = document.createXULElement("menuseparator");
        createMenu.insertBefore(separator, tab);
        cleanups.push(() => separator.remove());
      }
      function updateCreateAvailability() {
        easel.hidden = !window.Zennia?.easels;
        const shortcut = window.Zennia?.easels?.shortcuts?.newEasel;
        if (shortcut) easel.setAttribute("acceltext", shortcut);
        const uri = gBrowser.currentURI;
        const hasPage = !!gBrowser.selectedTab && !!uri &&
          !["about:blank", "about:newtab", "about:home"].includes(uri.spec) &&
          !document.getElementById("navigator-toolbox")?.hasAttribute(zen.name("zen-has-empty-tab"));
        boost.disabled = !hasPage || !gZenBoostsManager?.canBoostSite(uri);
        if (split) {
          const command = document.getElementById(zen.name("cmd_zenNewEmptySplit"));
          split.disabled = !hasPage || command?.getAttribute("disabled") === "true";
        }
      }
      createMenu.addEventListener("popupshowing", updateCreateAvailability);
      cleanups.push(() =>
        createMenu.removeEventListener("popupshowing", updateCreateAvailability),
      );
    }
    // Zennia themes a popup only after marking it [zennia-menu] here. It marks the browser's
    // own menus and panels as they open. A popup the browser draws for a web page gets
    // [zennia-page-popup] instead, checked on every opening because a tooltip can serve both.
    // It runs again after the popup's own handlers: the shared tooltip learns it shows page text
    // (contenttooltip) only there.
    function styleNativePopup(event) {
      const popup = event.target;
      if (!popup.matches?.("panel, menupopup, tooltip")) return;
      const page = ZenniaMenus.belongsToPage(popup);
      mark(popup, "zennia-page-popup", page);
      // Zen's split-pane controls are a floating pill inside a transparent panel, not a menu.
      const menu = !page && popup.matches("panel, menupopup") && popup.id !== zen.name("zen-split-view-actions");
      mark(popup, "zennia-menu", menu);
      if (!menu) return;
      // Native menu internals have their own stylesheet and override ::part rules.
      if (!popup.shadowRoot || popup.shadowRoot.querySelector("[data-zennia-menu-style]")) return;
      const link = document.createElementNS(HTML, "link");
      link.rel = "stylesheet";
      link.href = "chrome://zennia/content/menu-popup.css";
      link.setAttribute("data-zennia-menu-style", "");
      popup.shadowRoot.append(link);
      styledPopups.add(link);
    }
    document.addEventListener("popupshowing", styleNativePopup, true);
    document.addEventListener("popupshowing", styleNativePopup);

    return {
      destroy() {
        document.removeEventListener("popupshowing", styleNativePopup, true);
        document.removeEventListener("popupshowing", styleNativePopup);
        for (const popup of markedPopups) {
          popup.removeAttribute("zennia-menu");
          popup.removeAttribute("zennia-page-popup");
        }
        markedPopups.clear();
        for (const cleanup of cleanups.reverse()) cleanup();
        for (const link of styledPopups) link.remove();
        styledPopups.clear();
      },
    };
  },
};
