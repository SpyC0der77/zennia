/* Open the bundled demo once, after Zen has completed its own onboarding. */
var ZenniaDemo = {
  install(window, dependencies = {}) {
    const { Services, PrivateBrowsingUtils, createMotion, zen } = dependencies;
    const motion = createMotion(window);
    const { later } = motion;
    // Only open the demo once, after the browser's own onboarding has completed.
    if (
      !PrivateBrowsingUtils.isWindowPrivate(window) &&
      !Services.prefs.getBoolPref("zennia.demo-seen", false) &&
      Services.prefs.getBoolPref(zen.pref("zen.welcome-screen.seen"), false)
    ) {
      // Mark it seen only once the tab opens: a window closed first must not lose the demo.
      later(() => {
        if (Services.prefs.getBoolPref("zennia.demo-seen", false)) return;
        Services.prefs.setBoolPref("zennia.demo-seen", true);
        window.openTrustedLinkIn("chrome://zennia/content/home.xhtml", "tab");
      }, 500);
    }

    return { destroy: motion.destroy };
  },
};
