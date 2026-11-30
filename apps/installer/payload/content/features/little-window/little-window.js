/* Zennia adapts the native Little Zen controls without replacing their commands. */
var ZenniaLittleWindow = {
  install(window, zen) {
    const { document, Services } = window;
    const root = document.documentElement;
    const action = document.getElementById(zen.name("zen-little-window-open-in-space"));
    if (action) {
      // Match keyboard traversal to the toolbar's visual order.
      document.getElementById("nav-bar-customization-target").after(action);
      const menuButton = action.querySelector('toolbarbutton[type="menu"]');
      action.append(menuButton);
      menuButton.querySelector("menupopup").setAttribute("position", "bottomright topright");
    }

    const modePref = "zennia.appearance.mode";
    const syncMode = () => root.setAttribute(
      "data-zennia-little-mode", Services.prefs.getStringPref(modePref, "system"),
    );
    syncMode();
    Services.prefs.addObserver(modePref, syncMode);
    window.addEventListener("unload", () => Services.prefs.removeObserver(modePref, syncMode), { once: true });
  },
};
