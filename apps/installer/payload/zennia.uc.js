/* Zennia for supported Zen releases. Startup wiring only; UI changes live in content/features/. */
(() => {
  "use strict";
  if (window.Zennia || !window.gBrowser) return;

  const { Downloads } = ChromeUtils.importESModule(
    "resource://gre/modules/Downloads.sys.mjs",
  );
  const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  );
  // Everything that differs between Zen versions comes from zen-versions/.
  const { zen } = ChromeUtils.importESModule(
    "chrome://zennia/content/zen.sys.mjs",
  );
  zen.attach(window);
  const root = document.documentElement;
  if (root.hasAttribute(zen.name("zen-little-window"))) {
    window.windowUtils.loadSheetUsingURIString(
      zen.stylesheet("chrome://zennia/content/features/little-window/little-window.css"),
      window.windowUtils.USER_SHEET,
    );
    load("features/little-window/little-window", "ZenniaLittleWindow").install(window, zen);
    return;
  }

  // Before any feature reads its settings.
  load("shared/legacy-prefs", "ZenniaLegacyPrefs").migrate(Services.prefs);

  if (
    !document.getElementById("navigator-toolbox") ||
    !document.getElementById(zen.name("zen-tabbox-wrapper")) ||
    !window.gZenCompactModeManager
  ) {
    throw new Error("Unsupported Zen window layout");
  }

  window.windowUtils.loadSheetUsingURIString(
    zen.stylesheet("chrome://zennia-runtime/content/zennia.css"),
    window.windowUtils.USER_SHEET,
  );
  root.setAttribute("data-zennia", "0.1.0");
  try {
    const customFont = Services.dirsvc.get("ProfD", Ci.nsIFile);
    for (const part of ["chrome", "zennia", "content", "custom-font", "style.css"]) customFont.append(part);
    if (customFont.exists()) {
      // The installer writes only the @font-face rules; the matching rules ship in the payload so updates reach them.
      const base = Services.io.newURI("chrome://zennia/content/custom-font/style.css");
      const read = (uri) => Cu.readUTF8URI(uri);
      const faces = (read(base).match(/@font-face\s*\{[^}]*\}/g) || []).map((rule) =>
        rule.replace(/url\("([^"]*)"\)/g, (_, rel) => `url("${Services.io.newURI(rel, null, base).spec}")`),
      ).join("\n  ");
      if (faces) {
        const text = read(Services.io.newURI("chrome://zennia/content/shared/custom-font.css")).replaceAll("/* zennia:faces */", faces);
        const uri = Services.io.newURI("data:text/css;charset=utf-8," + encodeURIComponent(text));
        const sheets = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
        if (!sheets.sheetRegistered(uri, sheets.USER_SHEET)) sheets.loadAndRegisterSheet(uri, sheets.USER_SHEET);
        // Startup already uses 400-600. Zen's own bold text would otherwise load its
        // multi-megabyte face, and relayout, the first time some appears.
        window.requestIdleCallback(() => void document.fonts.load('700 1em "Zennia Custom"').catch(() => {}));
      }
    }
  } catch (error) {
    console.error("[Zennia] Could not load the custom browser font", error);
  }

  // Each subscript gets a separate scope. Pass browser objects explicitly so
  // feature state stays local to this window, including private windows.
  function load(path, name) {
    const scope = {};
    Services.scriptloader.loadSubScript(
      `chrome://zennia/content/${path}.js`,
      scope,
      "UTF-8",
    );
    return scope[name];
  }
  const cleanups = [];
  // A feature that fails to install is skipped; the others still load. Wiring
  // below tolerates a missing feature, so one Zen change cannot take down the rest.
  function install(path, name, dependencies = {}) {
    try {
      const feature = load(path, name).install(window, { zen, ...dependencies });
      if (feature) cleanups.push(() => feature.destroy());
      return feature;
    } catch (error) {
      console.error(`[Zennia] ${name} unavailable on Zen ${zen.version}`, error);
      return null;
    }
  }

  const createMotion = (browserWindow) =>
    load("shared/motion", "ZenniaMotion").install(browserWindow);
  const ui = install("shared/ui", "ZenniaUI", { createMotion });
  const { el, icon, nudge, button, downloadButton } = ui;
  install('features/updates/updates', 'ZenniaUpdates', { el, icon, PrivateBrowsingUtils });
  install('features/updates/browser-updates', 'ZenniaBrowserUpdateNotice', { PrivateBrowsingUtils });
  const status = el("div", {
    id: "zennia-live-status",
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "true",
  });
  document.body.append(status);
  function report(error) {
    console.error("[Zennia]", error);
    status.textContent = error.message || String(error);
  }

  install("features/tooltips/tooltips", "ZenniaTooltips");
  install("features/menus/create-menu", "ZenniaMenus");
  install("features/tabs/hover-sync", "ZenniaTabHoverSync");
  install("features/sidebar/width", "ZenniaSidebarWidth", { Services });
  install("features/sidebar/scrollbar-lane", "ZenniaSidebarScrollbarLane");
  install("features/sidebar/elastic-scroll", "ZenniaSidebarElasticScroll");
  const { NewTabPage } = ChromeUtils.importESModule(
    "chrome://zennia/content/features/address-bar/new-tab-page.sys.mjs",
  );
  cleanups.push(NewTabPage.install(window));
  const address = install(
    "features/address-bar/address-label",
    "ZenniaAddressLabel",
    { el },
  );

  // These callbacks are invoked by user events after startup has finished.
  // The library owns the shared trigger; downloads owns its hover popup.
  let sidebar, downloads;
  const navigation = install("features/navigation/controls", "ZenniaNavigation", {
    el,
    icon,
    button,
    rememberAddress: (...args) => address?.rememberAddress(...args),
    toggleDock: () => sidebar?.toggleDock(),
  });
  const archive = install("features/archive/auto-archive", "ZenniaAutoArchive", {
    Services,
    PrivateBrowsingUtils,
    createMotion,
  });
  const library = install("features/library/library", "ZenniaLibrary", {
    archiveSettings: archive?.settings,
    newTabPage: NewTabPage,
    // Optional: without it the settings sliders keep their CSS look.
    liquidGlass: (() => {
      try {
        return load("features/library/liquid-glass", "ZenniaLiquidGlass");
      } catch (error) {
        console.error("[Zennia] Liquid Glass unavailable", error);
        return null;
      }
    })(),
    icon,
    nudge,
    report,
    hideDownloads: () => downloads?.hideDownloads(),
  });
  downloads = install("features/downloads/downloads", "ZenniaDownloads", {
    Downloads,
    PrivateBrowsingUtils,
    PathUtils,
    el,
    icon,
    nudge,
    downloadButton,
    createMotion,
    status,
    report,
    createRows: load("features/downloads/rows", "ZenniaDownloadRows").install,
    gift: library?.gift,
    isLibraryOpen: () => !!library?.isOpen(),
  });
  sidebar = install("features/sidebar/compact-mode", "ZenniaCompactSidebar", {
    el,
    createMotion,
    hideDownloads: () => downloads?.hideDownloads(),
    updateNav: () => navigation?.updateNav(),
  });

  // Keep the public interface stable for commands, debug mode, and runtime tests.
  window.Zennia = {
    version: "0.1.0",
    previewDownload: (...args) => downloads?.flight(...args),
    toggleDock: (...args) => sidebar?.toggleDock(...args),
    canOpenLibrary: () => !!library?.canOpen(),
    setRail: async (...args) => library?.setRail(...args),
    openDownloads: (...args) => downloads?.openDownloads(...args),
    hideDownloads: (...args) => downloads?.hideDownloads(...args),
    diagnostics: () => ({
      version: "0.1.0",
      browser: Services.appinfo.version,
      compact: window.gZenCompactModeManager.preference,
      sidebarHoverBlocked: !!sidebar?.isHoverBlocked(),
      ...downloads?.diagnostics(),
      debug: !!window.Zennia.debug?.enabled,
      private: PrivateBrowsingUtils.isWindowPrivate(window),
      rail: !!library?.isOpen(),
      archiveHours: archive ? archive.hours() : null,
    }),
  };
  navigation?.updateNav();
  downloads?.renderDownloads();

  // These existing modules already own their behavior and return cleanup.
  try {
    cleanups.push(load("native-actions", "ZenniaNativeActions").install({
      document,
      zen,
      contextTabs: () => {
        const tab = window.TabContextMenu.contextTab;
        return tab?.multiselected ? [...gBrowser.selectedTabs] : [tab];
      },
    }));
  } catch (error) {
    console.error("[Zennia] Native action limits unavailable", error);
  }
  try {
    cleanups.push(load("split-actions", "ZenniaSplitActions").install(window));
  } catch (error) {
    console.error("[Zennia] Split actions unavailable", error);
  }
  try {
    const debug = ChromeUtils.importESModule(
      "chrome://zennia/content/debug.sys.mjs",
    );
    const { html } = ChromeUtils.importESModule(
      "chrome://global/content/vendor/lit.all.mjs",
      { global: "current" },
    );
    window.Zennia.debug = debug.install(window, {
      html,
      isPrivate: PrivateBrowsingUtils.isWindowPrivate(window),
      setDownloads: (...args) => downloads?.setDebugDownloads(...args),
      announce: (message) => {
        status.textContent = message;
      },
    });
    cleanups.push(() => window.Zennia.debug.destroy());
  } catch (error) {
    console.error("[Zennia] Debug mode unavailable", error);
  }
  try {
    const commands = ChromeUtils.importESModule(
      "chrome://zennia/content/commands.sys.mjs",
    );
    cleanups.push(commands.install(window));
  } catch (error) {
    console.error("[Zennia] Command bar actions unavailable", error);
  }
  install("features/github/live-folders", "ZenniaGitHubFolders", {
    Services,
    PrivateBrowsingUtils,
    createMotion,
  });
  const easels = install("features/easels/easels", "ZenniaEasels", {
    Services,
    PrivateBrowsingUtils,
    createMotion,
  });
  // The list of easels is a Library section, as in Arc; Zen 1.22 lists them in the Library menu.
  const easelsLibrary = easels && install("features/easels/library-section", "ZenniaEaselsLibrary", {
    Services,
    PrivateBrowsingUtils,
    easels,
  });
  if (easels) {
    window.Zennia.easels = {
      ...easels,
      showEasels: async () => (easelsLibrary?.show ? easelsLibrary.show() : library?.setRail(true)),
      fillMenu: easelsLibrary?.fillMenu ?? null,
    };
  }
  install("features/previews/previews", "ZenniaPreviews", {
    Services,
    createMotion,
  });
  install("features/onboarding/demo", "ZenniaDemo", {
    Services,
    PrivateBrowsingUtils,
    createMotion,
  });

  window.addEventListener(
    "unload",
    () => {
      // Consumers stop before the controls and helpers they use.
      for (const cleanup of cleanups.reverse()) {
        try {
          cleanup();
        } catch (error) {
          console.error("[Zennia] Cleanup failed", error);
        }
      }
      status.remove();
    },
    { once: true },
  );
})();
