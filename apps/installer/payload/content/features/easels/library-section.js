/* Easels in Zen's Library, where Arc lists them (dev/references/arc/easels/NOTES.md and the
   Library reference captured for demo-video/easels-parity): a rail item after Downloads, a
   search field, the "yours to keep" export card and a two-column grid of square cards with the
   title drawn on the card. A click opens the easel in a Glance over the Library, as Arc's Peek
   (its expand button, which Zen leaves out of a detached Glance, opens it as a tab), and a right click offers Delete.
   Zen versions without the native Library (1.22) list easels in the Library menu instead. */
var ZenniaEaselsLibrary = {
  install(window, { Services, PrivateBrowsingUtils, zen, easels }) {
    if (!easels || PrivateBrowsingUtils.isWindowPrivate(window)) return null;
    const { document, gBrowser } = window;
    const SECTION = "easels";
    const ELEMENT = "zennia-library-easels-section";
    const CHANGED_TOPIC = "zennia-easels-changed";
    const EASEL_PAGE = "chrome://zennia/content/easels/easel.xhtml";
    const logError = (message) => (error) => console.error(`[Zennia] ${message}`, error);
    const store = () => ChromeUtils.importESModule("chrome://zennia/content/easels/store.sys.mjs").EaselStore;
    const easelUrl = (id) => `${EASEL_PAGE}?id=${encodeURIComponent(id)}`;
    const easelIdOf = (tab) => {
      const spec = tab?.linkedBrowser?.currentURI?.spec ?? "";
      return spec.startsWith(EASEL_PAGE) ? new window.URL(spec).searchParams.get("id") || "" : "";
    };

    // The cards, for the Library section and the 1.22 menu: newest first. Like Arc's, the
    // cards show the title only.
    async function listEasels() {
      const summaries = await store().list();
      return summaries.map((summary) => ({ id: summary.id, title: summary.title || "Untitled Easel" }));
    }

    // A click opens the easel in a Glance over the Library, as Arc's Peek does. Zen's detached
    // Glance is the one its Library uses (Boosts); it grows out of the card.
    function peek(id, card) {
      const manager = window.gZenGlanceManager;
      if (typeof manager?.openDetachedGlance !== "function") {
        const open = () => easels.glance(easelUrl(id));
        if (typeof library.keepOpenWhile === "function") library.keepOpenWhile(open);
        else open();
        return;
      }
      const rect = card.getBoundingClientRect();
      const opening = manager.openDetachedGlance({
        url: easelUrl(id),
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        userContextId: window.gZenWorkspaces?.getActiveWorkspace()?.containerTabId,
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      });
      // The detached Glance sets up its browser and buttons before its first await.
      addExpandButton(manager, id);
      Promise.resolve(opening).catch(logError("Could not open the easel in a Glance"));
    }

    // Zen's detached Glance has no tab behind it, so Zen removes the expand button that
    // turns a Glance into a tab. Arc's Peek has one: this puts it back and opens the easel
    // as a tab, closing the Peek and the Library.
    function addExpandButton(manager, id) {
      const container = manager.detachedBrowser
        ?.closest(".browserContainer")
        ?.querySelector(zen.name(".zen-glance-sidebar-container"));
      if (!container) return;
      const button = document.createXULElement("toolbarbutton");
      button.className = `no-squircles ${zen.name("zen-glance-sidebar-open")} toolbarbutton-1`;
      button.setAttribute("tooltiptext", "Open as Tab");
      button.addEventListener("command", () => {
        Promise.resolve(manager.closeDetachedGlance())
          .then(() => {
            library.constructor.close?.();
            return easels.openEasel(id);
          })
          .catch(logError("Could not open the easel as a tab"));
      });
      const close = container.querySelector(zen.name(".zen-glance-sidebar-close"));
      if (close) close.after(button);
      else container.append(button);
    }

    // ---- Zen 1.22: a submenu of the Library menu ----

    const library = document.querySelector(zen.name("zen-library"));
    // The Library element's table of sections, by this Zen's member name.
    const SECTIONS = zen.member("zen-library", "zenLibrarySections");
    if (zen.features.library !== "native" || !library) {
      async function fillMenu(popup) {
        const list = await listEasels();
        const item = (label, onCommand) => {
          const node = document.createXULElement("menuitem");
          node.setAttribute("label", label);
          node.addEventListener("command", onCommand);
          return node;
        };
        popup.replaceChildren(
          item("New Easel", () => easels.newEasel().catch(logError("Could not create an easel"))),
          ...(list.length ? [document.createXULElement("menuseparator")] : []),
          ...list.map((easel) => item(easel.title, () => easels.openEasel(easel.id).catch(logError("Could not open the easel")))),
        );
      }
      return { show: null, fillMenu, destroy() {} };
    }

    // ---- The Library section ----

    // Templates only: Zen's Lit renders them, so no directives from this copy of Lit.
    const { html } = ChromeUtils.importESModule("chrome://global/content/vendor/lit.all.mjs", { global: "current" });

    // The rail label and search placeholder are Fluent ids, as for Zen's own sections.
    const L10N_RESOURCE = "zennia-easels.ftl";
    const registry = L10nRegistry.getInstance();
    if (!registry.hasSource("zennia")) {
      registry.registerSources([
        new L10nFileSource("zennia", "app", ["en-US"], "chrome://zennia/content/locales/{locale}/"),
      ]);
    }
    document.l10n.addResourceIds([L10N_RESOURCE]);

    let menu = null;
    let menuEasel = null;
    let menuCard = null;
    function openMenu(easel, card, event) {
      if (!menu) {
        menu = document.createXULElement("menupopup");
        menu.id = "zennia-library-easel-menu";
        const remove = document.createXULElement("menuitem");
        remove.setAttribute("label", "Delete");
        remove.addEventListener("command", () => {
          if (menuEasel) easels.deleteEasel(menuEasel.id).catch(logError("Could not delete the easel"));
        });
        menu.append(remove);
        menu.addEventListener("popuphidden", () => {
          menuCard?.removeAttribute("menu-open");
          menuCard = null;
          menuEasel = null;
        });
        document.getElementById("mainPopupSet").append(menu);
      }
      menuCard?.removeAttribute("menu-open");
      menuEasel = easel;
      menuCard = card;
      card.setAttribute("menu-open", "true");
      menu.openPopupAtScreen(event.screenX, event.screenY, true, event);
    }

    // Zen creates its Library element before defining the element's class, and the sections
    // exist only once the element is upgraded.
    function register() {
      const sections = library[SECTIONS];
      if (!sections) throw new Error("Zen's Library has no sections");
      // Zen's own search section (search field, results list) is the base of every list section.
      const Base = Object.values(sections)
        .map((Section) => Object.getPrototypeOf(Section))
        .find((Candidate) => Candidate?.prototype && "renderItems" in Candidate.prototype && "focusSearch" in Candidate.prototype);
      if (!Base) throw new Error("Zen's Library has no search section to build on");

      class EaselsSection extends Base {
        static properties = {
          easels: { state: true },
          selectedId: { state: true },
        };

        #observer = { observe: () => this.#load() };
        #onTabSelect = () => { this.selectedId = easelIdOf(gBrowser.selectedTab); };
        #progress = {
          onLocationChange: (browser) => {
            if (browser === gBrowser.selectedBrowser) this.#onTabSelect();
          },
        };
        #loads = 0;

        constructor() {
          super();
          this.easels = null;
          this.selectedId = easelIdOf(gBrowser.selectedTab);
        }

        static render(owner) {
          return html`
            <zennia-library-easels-section
              class=${zen.name("zen-library-section")}
              data-section="easels"
              .library=${owner}
            ></zennia-library-easels-section>
          `;
        }

        connectedCallback() {
          super.connectedCallback();
          Services.obs.addObserver(this.#observer, CHANGED_TOPIC);
          gBrowser.tabContainer.addEventListener("TabSelect", this.#onTabSelect);
          gBrowser.addTabsProgressListener(this.#progress);
          this.#load();
        }

        disconnectedCallback() {
          super.disconnectedCallback();
          Services.obs.removeObserver(this.#observer, CHANGED_TOPIC);
          gBrowser.tabContainer.removeEventListener("TabSelect", this.#onTabSelect);
          gBrowser.removeTabsProgressListener(this.#progress);
          menu?.hidePopup();
        }

        get searchPlaceholderL10nId() {
          return "zennia-library-easels-search";
        }

        onSearchChanged() {
          this.requestUpdate();
        }

        #load() {
          const load = ++this.#loads;
          listEasels().then((list) => {
            if (load === this.#loads) this.easels = list;
          }).catch(logError("Could not list easels"));
        }

        #exportAll() {
          easels.exportAll().catch(logError("Could not export easels"));
        }

        #renderCard(easel) {
          return html`
            <div
              class="zennia-easels-card"
              role="button"
              tabindex="0"
              title=${easel.title}
              ?selected=${easel.id === this.selectedId}
              @click=${(event) => {
                // The second click of a double click would open a second Glance.
                if (event.detail <= 1) peek(easel.id, event.currentTarget);
              }}
              @keydown=${(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  peek(easel.id, event.currentTarget);
                }
              }}
              @contextmenu=${(event) => {
                event.preventDefault();
                event.stopPropagation();
                openMenu(easel, event.currentTarget, event);
              }}
            >
              <div class="zennia-easels-frame">
                <div class="zennia-easels-label">
                  <span class="zennia-easels-squiggle" aria-hidden="true"></span>
                  <span class="zennia-easels-title">${easel.title}</span>
                </div>
              </div>
            </div>
          `;
        }

        renderItems() {
          const all = this.easels ?? [];
          const query = this.searchQuery.trim().toLowerCase();
          const shown = query ? all.filter((easel) => easel.title.toLowerCase().includes(query)) : all;
          return html`
            <div class="zennia-easels-notice">
              <div class="zennia-easels-notice-title">
                <span class="zennia-easels-notice-icon" aria-hidden="true"></span>
                <span>Your Easels are yours to keep</span>
              </div>
              <p>Save all your Easels as web pages you can open anywhere, share, or host yourself.</p>
              <button class="zennia-easels-export" ?disabled=${!all.length} @click=${() => this.#exportAll()}>
                Export All Easels <span aria-hidden="true">→</span>
              </button>
            </div>
            ${this.easels && !all.length
              ? html`<div class=${zen.name("zen-library-empty")}>No Easels yet. Capture part of a page with Capture…, or start a New Easel.</div>`
              : html`<div class="zennia-easels-grid">${shown.map((easel) => this.#renderCard(easel))}</div>`}
          `;
        }
      }
      EaselsSection.id = SECTION;
      EaselsSection.label = "zennia-library-easels-section-title";
      if (!window.customElements.get(ELEMENT)) window.customElements.define(ELEMENT, EaselsSection);

      // Arc lists Easels after Media and Downloads.
      const before = Object.keys(sections);
      const anchor = before.includes("downloads") ? "downloads" : before.includes("media") ? "media" : null;
      const ordered = {};
      for (const [id, Section] of Object.entries(sections)) {
        if (id === SECTION) continue;
        ordered[id] = Section;
        if (id === anchor) ordered[SECTION] = EaselsSection;
      }
      if (!(SECTION in ordered)) ordered[SECTION] = EaselsSection;
      library[SECTIONS] = ordered;
      library.requestUpdate();
    }

    let Library = null;
    const ready = (library[SECTIONS] ? Promise.resolve() : window.customElements.whenDefined(library.localName))
      .then(() => {
        register();
        Library = library.constructor;
      });
    ready.catch(logError("Could not add Easels to the Library"));

    async function show() {
      await ready;
      if (Library.isLibraryOpen && library.activeTab === SECTION) return;
      Library.toggle(SECTION);
    }

    return {
      show,
      fillMenu: null,
      destroy() {
        menu?.remove();
        if (!Library) return;
        if (library.activeTab === SECTION && Library.isLibraryOpen) Library.animateProgress(0);
        const restored = { ...library[SECTIONS] };
        delete restored[SECTION];
        library[SECTIONS] = restored;
        if (library.activeTab === SECTION) library.activeTab = Object.keys(restored).at(-1);
        library.requestUpdate();
      },
    };
  },
};
