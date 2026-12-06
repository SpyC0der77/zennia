/* Replacement navigation row; commands and loading state still come from Zen. */
var ZenniaNavigation = {
  install(window, dependencies = {}) {
    const { document, gBrowser, BrowserCommands, ResizeObserver } = window;
    const { el, button, icon, rememberAddress, toggleDock } = dependencies;
    const toolbox = document.getElementById("navigator-toolbox");
    const compactMode = window.gZenCompactModeManager;
    const controls = el("div", { id: "zennia-top-controls", class: "zennia" });
    const toggle = button("Hide sidebar (Ctrl+B)", "panel", () => toggleDock());
    controls.append(toggle);
    toggle.id = "zennia-sidebar-toggle";
    const nav = el("div", { id: "zennia-navigation-controls" });
    const back = button("Back", "back", () => BrowserCommands.back());
    const forward = button("Forward", "forward", () =>
      BrowserCommands.forward(),
    );
    const reload = button("Reload", "reload", () =>
      gBrowser.selectedBrowser.isLoadingDocument
        ? BrowserCommands.stop()
        : BrowserCommands.reload(),
    );
    const appMenu = document.getElementById("PanelUI-menu-button");
    const appMenuParent = appMenu?.parentNode;
    const appMenuNext = appMenu?.nextSibling;
    const appMenuAttributes = appMenu
      ? ["aria-label", "label"].map((name) => [
          name,
          appMenu.getAttribute(name),
        ])
      : [];
    const previousHeight = toolbox.style.getPropertyValue(
      "--zennia-top-controls-height",
    );
    nav.append(back, forward, reload);
    if (appMenu) {
      appMenu.setAttribute(
        "aria-label",
        appMenu.getAttribute("aria-label") || "Open menu",
      );
      appMenu.setAttribute("label", "");
      nav.append(appMenu);
    }
    controls.append(nav);
    toolbox.prepend(controls);
    const syncControlsHeight = () =>
      toolbox.style.setProperty(
        "--zennia-top-controls-height",
        `${controls.getBoundingClientRect().height}px`,
      );
    syncControlsHeight();
    const controlsResizeObserver = new ResizeObserver(syncControlsHeight);
    controlsResizeObserver.observe(controls);
    let shownLoading = null;
    function updateNav() {
      rememberAddress();
      back.disabled = !gBrowser.canGoBack;
      forward.disabled = !gBrowser.canGoForward;
      const loading = gBrowser.selectedBrowser.isLoadingDocument;
      if (loading !== shownLoading) {
        shownLoading = loading;
        reload.replaceChildren(icon(loading ? "stop" : "reload"));
        reload.setAttribute("aria-label", loading ? "Stop loading" : "Reload");
        reload.title = reload.getAttribute("aria-label");
      }
      toggle.setAttribute(
        "aria-label",
        `${compactMode.preference ? "Dock" : "Hide"} sidebar (Ctrl+B)`,
      );
      toggle.title = toggle.getAttribute("aria-label");
    }
    // A tab switch sends TabSelect, a location change and several state
    // changes. updateNav measures the address bar, which forces a layout, so
    // run it once per frame instead of in the middle of Zen's own switch.
    let navFrame = 0;
    function scheduleNav() {
      navFrame ||= window.requestAnimationFrame(() => {
        navFrame = 0;
        updateNav();
      });
    }
    const navObserver = {
      onLocationChange: scheduleNav,
      onStateChange: scheduleNav,
    };
    gBrowser.addProgressListener(navObserver);
    gBrowser.tabContainer.addEventListener("TabSelect", scheduleNav);

    return {
      updateNav,
      destroy() {
        controlsResizeObserver.disconnect();
        gBrowser.removeProgressListener(navObserver);
        gBrowser.tabContainer.removeEventListener("TabSelect", scheduleNav);
        if (navFrame) window.cancelAnimationFrame(navFrame);
        if (appMenuParent) {
          appMenuParent.insertBefore(
            appMenu,
            appMenuNext?.parentNode === appMenuParent ? appMenuNext : null,
          );
          for (const [name, value] of appMenuAttributes) {
            if (value === null) appMenu.removeAttribute(name);
            else appMenu.setAttribute(name, value);
          }
        }
        if (previousHeight)
          toolbox.style.setProperty(
            "--zennia-top-controls-height",
            previousHeight,
          );
        else toolbox.style.removeProperty("--zennia-top-controls-height");
        controls.remove();
      },
    };
  },
};
