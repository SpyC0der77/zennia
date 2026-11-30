import { zen } from "chrome://zennia/content/zen.sys.mjs";

const pref = zen.pref("zen.urlbar.replace-newtab");
const behavior = zen.pref("zen.urlbar.behavior");
const defaults = Services.prefs.getDefaultBranch("");
const nativeBehavior = defaults.getStringPref(behavior);

export const NewTabPage = {
  pref,
  get enabled() {
    return !Services.prefs.getBoolPref(pref, true);
  },
  set enabled(enabled) {
    Services.prefs.setBoolPref(pref, !enabled);
  },
  install(window) {
    const update = () => {
      const enabled = this.enabled;
      window.document.documentElement.toggleAttribute("data-zennia-native-urlbar", enabled);
      // A user's explicit Zen setting takes precedence over Zennia's default.
      defaults.setStringPref(behavior, enabled ? nativeBehavior : "float");
    };
    update();
    Services.prefs.addObserver(pref, update);
    return () => Services.prefs.removeObserver(pref, update);
  },
};
