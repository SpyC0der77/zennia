/* Library trigger, native opening position, and footer links. Downloads only supply a hide callback. */
var ZenniaLibrary = {
  colors: [
    ["background", "Background", "--zennia-surface", "#cec7d4", "#23202a"],
    ["gradient-end", "Gradient end", "--zennia-gradient-end", "#e8dff0", "#493b56"],
    ["foreground", "Foreground text", "--zennia-text", "#141414", "#f0edf3"],
    ["accent", "Accent text", "--zennia-muted", "#65556f", "#e4d2f5"],
    ["popup", "Menu background", "--zennia-popup-surface", "#f6f4f3", "#302c35"],
    ["folder", "Folder icons", "--zennia-folder", "#b86ba6", "#d9a3cb"],
    ["tab-active", "Active tab", "--zennia-tab-active", "#ffffff", "#655c70"],
    ["tab-hover", "Hover tab", "--zennia-tab-hover", "#bcb6c2", "#4c4752"],
    ["hover", "Hover background", "--zennia-popup-hover", "#e8e3df", "#413b48"],
    ["pressed", "Pressed background", "--zennia-popup-active", "#ded7d2", "#514858"],
  ],
  /** The browser font recorded in the install receipt, named as the installer names it. */
  fontLabel(receipt) {
    if (receipt?.fontPreset === "geist") return "Geist";
    if (receipt?.fontPreset === "sf-pro") return "SF Pro";
    if (receipt?.fontPreset === "sf-pro-family") return "SF Pro family";
    if (typeof receipt?.customFont === "string" && receipt.customFont)
      return receipt.customFont.replace(/\.(otf|ttf|woff2)$/i, "");
    return "Default";
  },
  schema() {
    const fields = [
      { key: "mode", type: "string", fallback: "system", choices: ["light", "dark", "system"] },
      { key: "reduce-motion", type: "boolean", fallback: false },
      { key: "elastic-scroll", type: "boolean", fallback: true },
      { key: "liquid-glass", type: "boolean", fallback: true },
      { key: "content-radius", type: "number", fallback: 10, min: 0, max: 16 },
    ];
    for (const mode of ["light", "dark"]) {
      for (const [key, , , light, dark] of this.colors)
        fields.push({ key: mode + "." + key, type: "string", color: true, fallback: mode === "dark" ? dark : light });
      fields.push(
        { key: mode + ".gradient", type: "boolean", fallback: false },
        { key: mode + ".gradient-angle", type: "number", fallback: 135, min: 0, max: 360 },
        { key: mode + ".opacity", type: "number", fallback: mode === "dark" ? 88 : 70, min: 0, max: 100 },
      );
    }
    return fields;
  },
  validSetting(field, value) {
    return typeof value === field.type &&
      (!field.color || /^#[0-9a-f]{6}$/i.test(value)) &&
      (!field.choices || field.choices.includes(value)) &&
      (field.type !== "number" || (Number.isInteger(value) && value >= field.min && value <= field.max));
  },
  snapshot(prefs) {
    const values = {};
    for (const field of this.schema()) {
      const read = { string: "getStringPref", boolean: "getBoolPref", number: "getIntPref" }[field.type];
      const value = prefs[read]("zennia.appearance." + field.key, field.fallback);
      values[field.key] = this.validSetting(field, value) ? value : field.fallback;
    }
    return values;
  },
  presets(prefs) {
    try {
      const saved = JSON.parse(prefs.getStringPref("zennia.appearance.presets", "[]"));
      if (!Array.isArray(saved)) return [];
      const seen = new Set();
      return saved.filter(preset => {
        if (!preset || typeof preset.name !== "string" || !preset.name.trim() || preset.name.length > 60 ||
            !preset.values || typeof preset.values !== "object" || Array.isArray(preset.values)) return false;
        const name = preset.name.trim().toLowerCase();
        if (seen.has(name)) return false;
        seen.add(name);
        return true;
      }).slice(0, 20).map(preset => ({ name: preset.name.trim(), values: Object.fromEntries(this.schema().map(field =>
        [field.key, this.validSetting(field, preset.values[field.key]) ? preset.values[field.key] : field.fallback])) }));
    } catch { return []; }
  },
  applyPreset(prefs, values) {
    for (const field of this.schema()) {
      const write = { string: "setStringPref", boolean: "setBoolPref", number: "setIntPref" }[field.type];
      prefs[write]("zennia.appearance." + field.key,
        this.validSetting(field, values[field.key]) ? values[field.key] : field.fallback);
    }
  },
  parsePreset(text) {
    if (typeof text !== "string" || text.length > 65536)
      throw new Error("Choose a preset JSON file smaller than 64 KB.");
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error("This file is not valid JSON. Choose an exported Zennia preset."); }
    // Presets exported before the rename to Zennia used the "arc-ui-preset" format name.
    if (!data || !["zennia-preset", "arc-ui-preset"].includes(data.format) || data.version !== 1)
      throw new Error("Unsupported preset format or version. Choose a version 1 Zennia preset.");
    if (typeof data.name !== "string" || !data.name.trim() || data.name.length > 60 || /[\u0000-\u001f\u007f]/.test(data.name))
      throw new Error("The preset needs a name of 1 to 60 characters without control characters.");
    const fields = this.schema();
    if (!data.values || typeof data.values !== "object" || Array.isArray(data.values) ||
        Object.keys(data.values).some(key => !fields.some(field => field.key === key)))
      throw new Error("The preset contains unsupported appearance settings.");
    // Presets saved before these settings existed omit them, so the fallback applies.
    const added = ["elastic-scroll"];
    for (const field of fields) {
      if (added.includes(field.key) && !Object.hasOwn(data.values, field.key)) continue;
      if (!Object.hasOwn(data.values, field.key) || !this.validSetting(field, data.values[field.key]))
        throw new Error(`The preset has a missing or invalid setting: ${field.key}.`);
    }
    return { name: data.name.trim(), values: Object.fromEntries(fields.map(field =>
      [field.key, Object.hasOwn(data.values, field.key) ? data.values[field.key] : field.fallback])) };
  },
  exportPreset(preset) {
    const text = JSON.stringify({ format: "zennia-preset", version: 1, name: preset.name, values: preset.values }, null, 2) + "\n";
    this.parsePreset(text);
    return text;
  },
  importPreset(prefs, text) {
    const preset = this.parsePreset(text);
    const presets = this.presets(prefs);
    if (presets.length >= 20) throw new Error("You can save up to 20 presets. Delete one to make room.");
    const original = preset.name;
    for (let suffix = 2; presets.some(item => item.name.toLowerCase() === preset.name.toLowerCase()); suffix++) {
      const ending = ` (${suffix})`;
      preset.name = original.slice(0, 60 - ending.length).trimEnd() + ending;
    }
    presets.push(preset);
    prefs.setStringPref("zennia.appearance.presets", JSON.stringify(presets));
    return preset;
  },
  background(prefs, mode) {
    const branch = "zennia.appearance." + mode + ".";
    const readColor = (key, fallback) => {
      const value = prefs.getStringPref(branch + key, fallback);
      return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    };
    const start = readColor("background", mode === "dark" ? "#23202a" : "#cec7d4");
    const end = readColor("gradient-end", mode === "dark" ? "#493b56" : "#e8dff0");
    const angle = Math.max(0, Math.min(360, prefs.getIntPref(branch + "gradient-angle", 135)));
    return { start, end, angle, enabled: prefs.getBoolPref(branch + "gradient", false) };
  },
  install(window, dependencies = {}) {
    const { document, MutationObserver } = window;
    const { icon, nudge, hideDownloads, report, zen, liquidGlass, archiveSettings, newTabPage } = dependencies;
    const toolbox = document.getElementById("navigator-toolbox");
    const library = document.querySelector(zen.name("zen-library"));
    // Zen versions without the native library (features.library "menu") get a menu
    // instead of the library panel. Settings and appearance work on every version.
    const legacy = zen.features.library !== "native" || !library;
    const footerButtons = new Set();
    const { Services } = window;
    const prefBranch = "zennia.appearance.";
    const appearanceInputs = [];
    let editorWindow = null;
    let settingsWindow = null;
    const modeInputs = [];
    const gradientInputs = [];
    const rangeInputs = [];
    let refreshPresets = () => {};
    let updateColorReset = () => {};
    let syncModeThumb = () => {};
    let resetEditMode = () => {};
    let motionInput = null;
    let elasticInput = null;
    let glassInput = null;
    let applyGlass = () => {};
    const systemScheme = window.matchMedia("(prefers-color-scheme: dark)");
    const appearance = ZenniaLibrary.colors;
    // Preserve existing custom colors in both palettes on upgrade.
    for (const [key] of appearance) {
      if (!Services.prefs.prefHasUserValue(prefBranch + key)) continue;
      const value = Services.prefs.getStringPref(prefBranch + key);
      for (const mode of ["light", "dark"]) {
        if (!Services.prefs.prefHasUserValue(prefBranch + mode + "." + key))
          Services.prefs.setStringPref(prefBranch + mode + "." + key, value);
      }
      Services.prefs.clearUserPref(prefBranch + key);
    }
    function applyAppearance() {
      const savedMode = Services.prefs.getStringPref(prefBranch + "mode", "system");
      const mode = ["light", "dark"].includes(savedMode) ? savedMode : "system";
      const resolved = mode === "system" ? (systemScheme.matches ? "dark" : "light") : mode;
      document.documentElement.setAttribute("data-zennia-color-mode", resolved);
      const background = ZenniaLibrary.background(Services.prefs, resolved);
      document.documentElement.toggleAttribute("data-zennia-gradient", background.enabled);
      const { start, end, angle } = background;
      const values = ZenniaLibrary.snapshot(Services.prefs);
      const opacity = values[resolved + ".opacity"] + "%";
      document.documentElement.style.setProperty("--zennia-window-opacity", opacity);
      document.documentElement.style.setProperty("--zennia-content-radius", values["content-radius"] + "px");
      for (const { key, input, output, suffix } of rangeInputs) {
        input.value = values[key];
        output.value = values[key] + suffix;
      }
      document.documentElement.style.setProperty("--zennia-shell-gradient", `linear-gradient(${angle}deg, ${start}, ${end})`);
      document.documentElement.style.setProperty("--zennia-shell-gradient-tint", `linear-gradient(${angle}deg, color-mix(in srgb, ${start} ${opacity}, transparent), color-mix(in srgb, ${end} ${opacity}, transparent))`);
      for (const entry of gradientInputs) {
        const config = ZenniaLibrary.background(Services.prefs, entry.mode);
        if (entry.key === "gradient") entry.input.checked = config.enabled;
        else {
          entry.input.value = config.angle;
          entry.input.disabled = !config.enabled;
        }
      }
      for (const entry of appearanceInputs) {
        if (entry.key === "gradient-end")
          entry.input.disabled = !ZenniaLibrary.background(Services.prefs, entry.mode).enabled;
      }
      for (const input of modeInputs) input.checked = input.value === mode;
      syncModeThumb();
      if (editorWindow && !editorWindow.closed)
        editorWindow.document.documentElement.style.setProperty("color-scheme", resolved, "important");
      if (settingsWindow && !settingsWindow.closed)
        settingsWindow.document.documentElement.style.setProperty("color-scheme", resolved, "important");
      for (const [key, , variable, lightDefault, darkDefault] of appearance) {
        const values = ["light", "dark"].map((mode, index) => {
          const fallback = index ? darkDefault : lightDefault;
          const value = Services.prefs.getStringPref(prefBranch + mode + "." + key, fallback);
          return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
        });
        document.documentElement.style.setProperty(variable, `light-dark(${values[0]}, ${values[1]})`);
        if (editorWindow && !editorWindow.closed)
          editorWindow.document.documentElement.style.setProperty(variable, `light-dark(${values[0]}, ${values[1]})`);
      }
      const reduceMotion = Services.prefs.getBoolPref(prefBranch + "reduce-motion", false);
      document.documentElement.toggleAttribute("data-zennia-reduced-motion", reduceMotion);
      settingsWindow?.document?.getElementById("zennia-settings-dialog")?.toggleAttribute("data-zennia-reduced-motion", reduceMotion);
      if (editorWindow && !editorWindow.closed)
        editorWindow.document.documentElement.toggleAttribute("data-zennia-reduced-motion", reduceMotion);
      if (motionInput) motionInput.checked = reduceMotion;
      if (elasticInput) elasticInput.checked = Services.prefs.getBoolPref(prefBranch + "elastic-scroll", true);
      const glass = Services.prefs.getBoolPref(prefBranch + "liquid-glass", true);
      if (glassInput) glassInput.checked = glass;
      applyGlass(glass, resolved);
      refreshColorInputs();
      refreshPresets();
      updateColorReset();
    }
    const appearanceObserver = { observe: applyAppearance };
    Services.prefs.addObserver(prefBranch, appearanceObserver);
    systemScheme.addEventListener("change", applyAppearance);
    applyAppearance();
    const projectMenu = document.createXULElement("menupopup");
    projectMenu.id = "zennia-project-menu";
    projectMenu.setAttribute("nonnative", "true");
    document.getElementById("mainPopupSet").append(projectMenu);
    const settings = document.createElementNS("http://www.w3.org/1999/xhtml", "dialog");
    settings.id = "zennia-settings-dialog";
    settings.setAttribute("aria-labelledby", "zennia-settings-title");
    function html(tag, text) {
      const node = document.createElementNS("http://www.w3.org/1999/xhtml", tag);
      node.textContent = text;
      return node;
    }
    const title = html("h2", "Zennia settings");
    title.id = "zennia-settings-title";
    // Settings live in a real OS window (settings.xhtml), so the system draws
    // the title bar, close button and dragging. Closing means closing it.
    function closeSettings() {
      if (settingsWindow && !settingsWindow.closed) settingsWindow.close();
    }
    settings.addEventListener("cancel", event => {
      event.preventDefault();
      closeSettings();
    });
    settings.append(title);
    const modeRow = html("div", "");
    modeRow.className = "zennia-settings-row";
    const modeLabel = html("span", "Theme mode");
    modeLabel.id = "zennia-appearance-label";
    const modeGroup = html("div", "");
    modeGroup.id = "zennia-appearance-mode";
    modeGroup.className = "zennia-segmented";
    modeGroup.setAttribute("role", "radiogroup");
    modeGroup.setAttribute("aria-labelledby", modeLabel.id);
    const modeThumb = html("div", "");
    modeThumb.className = "zennia-segment-thumb";
    modeGroup.append(modeThumb);
    function addSegment(group, name, value, label, onSelect) {
      const segment = html("label", "");
      const input = html("input", "");
      input.type = "radio";
      input.name = name;
      input.value = value;
      input.addEventListener("change", () => {
        if (input.checked) onSelect(value);
      });
      const content = html("span", label);
      content.prepend(icon({ light: "sun", dark: "moon", system: "automatic" }[value]));
      segment.append(input, content);
      group.append(segment);
      return input;
    }
    for (const [value, label] of [["light", "Light"], ["dark", "Dark"], ["system", "System"]]) {
      const input = addSegment(modeGroup, modeGroup.id, value, label,
        next => Services.prefs.setStringPref(prefBranch + "mode", next));
      input.id = "zennia-appearance-" + value;
      modeInputs.push(input);
    }
    // Measure the selected segment when the dialog is open; hidden dialogs
    // report zero sizes, so opening re-syncs through the Settings action.
    syncModeThumb = () => {
      if (!settings.open) return;
      const label = modeGroup.querySelector("input:checked")?.closest("label");
      if (!label?.offsetWidth) return;
      modeThumb.style.width = `${label.offsetWidth}px`;
      modeThumb.style.transform = `translateX(${label.offsetLeft}px)`;
    };
    syncModeThumb();
    modeRow.append(modeLabel, modeGroup);
    settings.append(modeRow);
    applyAppearance();
    function rangeControl(key, label, min, max, suffix) {
      const row = html("label", "");
      row.className = "zennia-settings-row";
      row.dataset.appearanceKey = key;
      row.append(html("span", label));
      const controls = html("div", "");
      controls.className = "zennia-range-control";
      const input = html("input", "");
      input.type = "range";
      input.id = "zennia-" + key.replaceAll(".", "-");
      input.min = String(min);
      input.max = String(max);
      input.step = "1";
      const output = html("output", "");
      output.setAttribute("for", input.id);
      input.addEventListener("input", () => Services.prefs.setIntPref(prefBranch + key, Number(input.value)));
      rangeInputs.push({ key, input, output, suffix });
      controls.append(input, output);
      row.append(controls);
      return row;
    }
    settings.append(rangeControl("content-radius", "Content corners", 0, 16, " px"));
    const presetDetails = html("section", "");
    presetDetails.id = "zennia-theme-presets";
    const presetLabel = html("fieldset", "");
    presetLabel.className = "zennia-preset-field";
    const presetLegend = html("legend", "Saved presets");
    const presetGallery = html("div", "");
    presetGallery.id = "zennia-preset-gallery";
    const presetEmpty = html("p", "Save your current appearance to create a preset.");
    presetEmpty.id = "zennia-preset-empty";
    presetLabel.append(presetLegend, presetGallery, presetEmpty);
    let selectedPresetName = "";
    let renderedPresets = "";
    const presetActions = html("div", "");
    presetActions.className = "zennia-preset-actions";
    const apply = html("button", "Apply");
    apply.type = "button";
    apply.id = "zennia-preset-apply";
    const remove = html("button", "Delete");
    remove.type = "button";
    remove.id = "zennia-preset-delete";
    const exportButton = html("button", "Export…");
    exportButton.type = "button";
    exportButton.id = "zennia-preset-export";
    const importButton = html("button", "Import…");
    importButton.type = "button";
    importButton.id = "zennia-preset-import";
    presetActions.append(apply, remove, exportButton, importButton);
    const nameLabel = html("label", "Preset name");
    nameLabel.className = "zennia-preset-field";
    const presetName = html("input", "");
    presetName.id = "zennia-preset-name";
    presetName.type = "text";
    presetName.maxLength = 60;
    nameLabel.append(presetName);
    const save = html("button", "Save current appearance");
    save.type = "button";
    save.id = "zennia-preset-save";
    const presetStatus = html("p", "");
    presetStatus.id = "zennia-preset-status";
    presetStatus.setAttribute("role", "status");
    const previewLabel = html("p", "Current theme");
    previewLabel.id = "zennia-preset-preview-label";
    const preview = html("div", "");
    preview.id = "zennia-preset-preview";
    preview.className = "zennia-theme-preview";
    preview.setAttribute("role", "img");
    const previewRail = html("div", "");
    previewRail.className = "zennia-preview-rail";
    const previewToolbar = html("div", "");
    previewToolbar.className = "zennia-preview-toolbar";
    for (const name of ["panel"]) previewToolbar.append(icon(name));
    const previewAddress = html("div", "Search...");
    previewAddress.className = "zennia-preview-address";
    previewRail.append(previewToolbar, previewAddress);
    for (const [image, title, active] of [["folder", "Space", false], ["folder", "Pull Requests", false], ["folder", "Issues", false], ["file", "New Tab", false], ["file", "New Tab", true]]) {
      const tab = html("div", "");
      tab.className = "zennia-preview-tab";
      if (active) tab.classList.add("zennia-preview-active");
      if (image === "folder") tab.classList.add("zennia-preview-folder");
      tab.append(icon(image), html("span", title));
      previewRail.append(tab);
    }
    const previewPage = html("div", "");
    previewPage.className = "zennia-preview-page";
    const previewFooter = html("div", "");
    previewFooter.className = "zennia-preview-footer";
    previewFooter.append(icon("gift"), html("span", "+"));
    previewRail.append(previewFooter);
    preview.append(previewRail, previewPage);
    function paintPreview(target, values) {
      const mode = values.mode === "system" ? (systemScheme.matches ? "dark" : "light") : values.mode;
      const color = key => values[mode + "." + key];
      target.style.setProperty("--preview-background", values[mode + ".gradient"]
        ? `linear-gradient(${values[mode + ".gradient-angle"]}deg, ${color("background")}, ${color("gradient-end")})` : color("background"));
      for (const key of ["foreground", "accent", "folder", "tab-active"])
        target.style.setProperty("--preview-" + key, color(key));
      target.style.setProperty("--preview-radius", (values["content-radius"] / 10.4) + "cqw");
      target.dataset.mode = mode;
      target.style.setProperty("--preview-opacity", values[mode + ".opacity"] + "%");

      return mode;
    }
    function selectionChanged() {
      apply.disabled = remove.disabled = exportButton.disabled = !selectedPresetName;
    }
    refreshPresets = () => {
      const presets = ZenniaLibrary.presets(Services.prefs);
      if (!presets.some(item => item.name === selectedPresetName)) selectedPresetName = "";
      const signature = JSON.stringify([presets, systemScheme.matches]);
      if (signature !== renderedPresets) {
        const active = settings.ownerDocument.activeElement;
        const focusedName = presetGallery.contains(active) ? active.value : null;
        presetGallery.replaceChildren();
        for (const preset of presets) {
          const choice = html("label", "");
          choice.className = "zennia-preset-choice";
          const radio = html("input", "");
          radio.type = "radio";
          radio.name = "zennia-saved-preset";
          radio.value = preset.name;
          radio.checked = preset.name === selectedPresetName;
          const thumbnail = preview.cloneNode(true);
          thumbnail.removeAttribute("id");
          thumbnail.removeAttribute("role");
          thumbnail.removeAttribute("aria-label");
          thumbnail.hidden = false;
          thumbnail.classList.add("zennia-preset-mini");
          thumbnail.setAttribute("aria-hidden", "true");
          paintPreview(thumbnail, preset.values);
          const caption = html("span", preset.name);
          caption.className = "zennia-preset-caption";
          radio.addEventListener("change", () => {
            selectedPresetName = radio.value;
            selectionChanged();
          });
          choice.append(radio, thumbnail, caption);
          presetGallery.append(choice);
          if (focusedName === preset.name) radio.focus({ preventScroll: true });
        }
        renderedPresets = signature;
      }
      for (const radio of presetGallery.querySelectorAll("input")) radio.checked = radio.value === selectedPresetName;
      preview.hidden = previewLabel.hidden = presets.length > 0;
      presetEmpty.hidden = presets.length > 0;
      presetGallery.hidden = !presets.length;
      const mode = paintPreview(preview, ZenniaLibrary.snapshot(Services.prefs));
      preview.setAttribute("aria-label", `Current theme, ${mode} appearance. Sample browser sidebar and content.`);
      selectionChanged();
    };
    refreshPresets();
    save.addEventListener("click", () => {
      const name = presetName.value.trim();
      const presets = ZenniaLibrary.presets(Services.prefs);
      if (!name) { presetStatus.textContent = "Enter a name for this preset."; presetName.focus(); return; }
      if (presets.some(preset => preset.name.toLowerCase() === name.toLowerCase())) {
        presetStatus.textContent = "That name is already saved. Choose another name."; return;
      }
      if (presets.length >= 20) { presetStatus.textContent = "You can save up to 20 presets. Delete one to make room."; return; }
      presets.push({ name, values: ZenniaLibrary.snapshot(Services.prefs) });
      Services.prefs.setStringPref(prefBranch + "presets", JSON.stringify(presets));
      selectedPresetName = name;
      refreshPresets();
      selectionChanged();
      presetName.value = "";
      presetStatus.textContent = `Saved ${name}.`;
    });
    apply.addEventListener("click", () => {
      const preset = ZenniaLibrary.presets(Services.prefs).find(preset => preset.name === selectedPresetName);
      if (!preset) return;
      ZenniaLibrary.applyPreset(Services.prefs, preset.values);
      presetStatus.textContent = `Applied ${preset.name}.`;
    });
    remove.addEventListener("click", () => {
      const name = selectedPresetName;
      if (!name) return;
      const presets = ZenniaLibrary.presets(Services.prefs).filter(preset => preset.name !== name);
      Services.prefs.setStringPref(prefBranch + "presets", JSON.stringify(presets));
      presetStatus.textContent = `Deleted ${name}.`;
    });
    let fileBusy = false;
    async function transferPreset(exporting) {
      if (fileBusy) return;
      const preset = ZenniaLibrary.presets(Services.prefs).find(item => item.name === selectedPresetName);
      if (exporting && !preset) return;
      fileBusy = true;
      importButton.disabled = exportButton.disabled = true;
      presetStatus.textContent = "";
      try {
        const { Cc, Ci, IOUtils } = window;
        const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
        picker.init(settings.ownerDocument.defaultView.browsingContext, exporting ? "Export preset" : "Import preset",
          exporting ? Ci.nsIFilePicker.modeSave : Ci.nsIFilePicker.modeOpen);
        picker.appendFilter("Zennia preset (*.json)", "*.json");
        picker.defaultExtension = "json";
        if (exporting) picker.defaultString = (preset.name.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "zennia-preset") + ".json";
        const result = await new Promise(resolve => picker.open(resolve));
        if (result === Ci.nsIFilePicker.returnCancel || !picker.file) return;
        if (exporting) {
          await IOUtils.writeUTF8(picker.file.path, ZenniaLibrary.exportPreset(preset));
          presetStatus.textContent = `Exported ${preset.name}.`;
        } else {
          if ((await IOUtils.stat(picker.file.path)).size > 65536)
            throw new Error("Choose a preset JSON file smaller than 64 KB.");
          const imported = ZenniaLibrary.importPreset(Services.prefs, await IOUtils.readUTF8(picker.file.path));
          selectedPresetName = imported.name;
          refreshPresets();
          presetStatus.textContent = `Imported ${imported.name}. Preview it above, then choose Apply to use it.`;
          presetGallery.querySelector("input:checked")?.focus({ preventScroll: true });
          presetActions.scrollIntoView({ block: "nearest" });
        }
      } catch (error) {
        presetStatus.textContent = `${exporting ? "Export" : "Import"} failed. ${error.message}`;
      } finally {
        fileBusy = false;
        importButton.disabled = false;
        selectionChanged();
      }
    }
    exportButton.addEventListener("click", () => void transferPreset(true));
    importButton.addEventListener("click", () => void transferPreset(false));
    presetDetails.append(previewLabel, preview, presetLabel, presetActions, nameLabel, save, presetStatus);
    settings.append(presetDetails);
    const heading = html("div", "");
    heading.className = "zennia-palette-heading";
    heading.append(html("span", "Color"), html("span", "Light"), html("span", "Dark"));
    settings.append(heading);
    let activeColor = null;
    function refreshColorInputs() {
      for (const entry of appearanceInputs) {
        const { input, key, mode, fallback } = entry;
        entry.value = Services.prefs.getStringPref(prefBranch + mode + "." + key, fallback);
        const background = ZenniaLibrary.background(Services.prefs, mode);
        const preview = key === "background" && background.enabled
          ? `linear-gradient(${background.angle}deg, ${background.start}, ${background.end})` : entry.value;
        input.style.setProperty("--swatch", preview);
        input.title = `${entry.label} · ${mode} · ${entry.value}`;
        input.textContent = "";
      }
    }
    function appendGradientRow(key, label) {
      const row = html("div", "");
      row.className = "zennia-settings-row";
      row.dataset.appearanceKey = key;
      row.append(html("span", label));
      const pair = html("div", "");
      pair.className = "zennia-gradient-pair";
      for (const mode of ["light", "dark"]) {
        const input = html("input", "");
        input.type = key === "gradient" ? "checkbox" : "number";
        input.id = "zennia-" + key + "-" + mode;
        input.setAttribute("aria-label", `${label}, ${mode} mode`);
        if (key !== "gradient") {
          input.min = "0";
          input.max = "360";
          input.step = "1";
          input.title = "Gradient angle in degrees";
        }
        input.addEventListener("change", () => {
          if (key === "gradient") Services.prefs.setBoolPref(prefBranch + mode + "." + key, input.checked);
          else {
            const angle = input.valueAsNumber;
            if (Number.isInteger(angle) && angle >= 0 && angle <= 360)
              Services.prefs.setIntPref(prefBranch + mode + "." + key, angle);
            else input.value = ZenniaLibrary.background(Services.prefs, mode).angle;
          }
        });
        gradientInputs.push({ input, mode, key });
        if (key === "gradient") pair.append(input);
        else {
          const cell = html("div", "");
          cell.className = "zennia-angle-control";
          const slider = html("input", "");
          slider.type = "range";
          slider.id = "zennia-gradient-slider-" + mode;
          slider.min = "0";
          slider.max = "360";
          slider.step = "1";
          slider.setAttribute("aria-label", `Gradient angle slider, ${mode} mode`);
          slider.addEventListener("input", () => Services.prefs.setIntPref(prefBranch + mode + ".gradient-angle", Number(slider.value)));
          gradientInputs.push({ input: slider, mode, key });
          cell.append(slider, input);
          pair.append(cell);
        }
      }
      row.append(pair);
      settings.append(row);
    }
    for (const [key, label, , fallback, darkDefault] of appearance) {
      const row = html("div", "");
      row.className = "zennia-settings-row zennia-color-row";
      row.dataset.appearanceKey = key;
      row.append(html("span", label));
      const pair = html("div", "");
      pair.className = "zennia-color-pair";
      for (const mode of ["light", "dark"]) {
        const input = html("button", "");
        input.type = "button";
        input.className = "zennia-color-swatch";
        input.setAttribute("aria-label", `${label}, ${mode} mode`);
        input.setAttribute("aria-expanded", "false");
        const entry = { input, key, mode, label, fallback: mode === "dark" ? darkDefault : fallback };
        input.addEventListener("click", () => openColorEditor(entry));
        appearanceInputs.push(entry);
        pair.append(input);
      }
      row.append(pair);
      settings.append(row);
      if (key === "background") appendGradientRow("gradient", "Use gradient");
      if (key === "gradient-end") appendGradientRow("gradient-angle", "Gradient angle (°)");
    }
    applyAppearance();
    settings.append(rangeControl("light.opacity", "Light window opacity", 0, 100, "%"));
    settings.append(rangeControl("dark.opacity", "Dark window opacity", 0, 100, "%"));
    applyAppearance();
    refreshColorInputs();
    const editor = html("section", "");
    editor.id = "zennia-color-editor";
    editor.hidden = true;
    const editorTitle = html("h3", "");
    editorTitle.title = "Drag to move";
    let editorDrag = null;
    editorTitle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      const floating = editorTitle.ownerDocument.defaultView;
      editorDrag = { x: event.screenX, y: event.screenY, left: floating.screenX, top: floating.screenY };
      editorTitle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    editorTitle.addEventListener("pointermove", event => {
      if (!editorDrag || !editorTitle.hasPointerCapture(event.pointerId)) return;
      editorTitle.ownerDocument.defaultView.moveTo(
        editorDrag.left + event.screenX - editorDrag.x,
        editorDrag.top + event.screenY - editorDrag.y);
    });
    editorTitle.addEventListener("lostpointercapture", () => { editorDrag = null; });
    editorTitle.addEventListener("pointerup", event => {
      if (editorTitle.hasPointerCapture(event.pointerId)) editorTitle.releasePointerCapture(event.pointerId);
      editorDrag = null;
    });
    // Saturation runs left to right and brightness bottom to top for the
    // current hue, which the slider below sets. Every shade of a light color
    // is then a short drag away, unlike a hue wheel with a separate brightness.
    const field = html("div", "");
    field.className = "zennia-sv";
    field.tabIndex = 0;
    field.setAttribute("role", "slider");
    field.setAttribute("aria-label", "Saturation and brightness");
    const dot = html("div", "");
    dot.className = "zennia-sv-dot";
    field.append(dot);
    let hue = 0, saturation = 0, value = 1;
    const hueSlider = html("input", "");
    hueSlider.type = "range";
    hueSlider.className = "zennia-hue";
    hueSlider.min = "0";
    hueSlider.max = "360";
    hueSlider.setAttribute("aria-label", "Hue");
    const hexLabel = html("label", "Hex");
    const hex = html("input", "");
    hex.type = "text";
    hex.className = "monospace";
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.setAttribute("aria-label", "Hex color");
    const swatchPreview = html("span", "");
    swatchPreview.className = "zennia-color-preview";
    hexLabel.prepend(swatchPreview);
    hexLabel.append(hex);
    const toHex = rgb => "#" + rgb.map(v => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
    function hsvToRgb(h, s, v) {
      const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
      return [f(5), f(3), f(1)];
    }
    function rgbToHsv(r, g, b) {
      const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
      const h = d === 0 ? null : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return [h === null ? null : h * 60, max === 0 ? 0 : d / max, max];
    }
    function positionDot() {
      field.style.setProperty("--hue", hue);
      dot.style.left = `${saturation * 100}%`;
      dot.style.top = `${(1 - value) * 100}%`;
      dot.style.background = hex.value;
      swatchPreview.style.background = hex.value;
      hueSlider.value = hue;
      field.setAttribute("aria-valuetext", `Saturation ${Math.round(saturation * 100)}%, brightness ${Math.round(value * 100)}%`);
    }
    function saveColor(value) {
      value = "#" + value.trim().replace(/^#/, "");
      if (!activeColor || !/^#[0-9a-f]{6}$/i.test(value)) return;
      Services.prefs.setStringPref(prefBranch + activeColor.mode + "." + activeColor.key, value);
      hex.value = value;
      refreshColorInputs();
      positionDot();
    }
    function saveFieldColor() {
      saveColor(toHex(hsvToRgb(hue, saturation, value)));
    }
    function loadColor(color) {
      const [h, s, v] = rgbToHsv(...color.slice(1).match(/../g).map(c => parseInt(c, 16) / 255));
      // Greys have no hue; keep the last one so the square does not jump to red.
      if (h !== null) hue = Math.round(h);
      saturation = s;
      value = v;
      hex.value = color;
      positionDot();
    }
    function openColorEditor(entry) {
      if (activeColor) activeColor.input.setAttribute("aria-expanded", "false");
      activeColor = entry;
      updateColorReset();
      entry.input.setAttribute("aria-expanded", "true");
      editorTitle.textContent = `${entry.label} · ${entry.mode === "light" ? "Light" : "Dark"} mode`;
      editor.hidden = false;
      loadColor(entry.value);
      if (editorWindow && !editorWindow.closed) {
        editorWindow.document.title = editorTitle.textContent;
        applyAppearance();
        editorWindow.focus();
        return;
      }
      const host = settings.ownerDocument.defaultView;
      const bounds = settings.getBoundingClientRect();
      const left = Math.max(host.screen.availLeft, Math.min(
        host.mozInnerScreenX + bounds.right + 18,
        host.screen.availLeft + host.screen.availWidth - 300));
      const top = Math.max(host.screen.availTop, Math.min(
        host.mozInnerScreenY + bounds.top + 50,
        host.screen.availTop + host.screen.availHeight - 440));
      editorWindow = Services.ww.openWindow(host,
        "chrome://zennia/content/features/library/color-editor.xhtml", null,
        `chrome,titlebar=no,dependent,dialog=yes,resizable=no,minimizable=no,width=236,height=360,left=${Math.round(left)},top=${Math.round(top)}`, null);
      const floating = editorWindow;
      floating.addEventListener("load", () => {
        floating.document.title = editorTitle.textContent;
        floating.document.querySelector("body").append(editor);
        applyAppearance();
        floating.sizeToContent();
        floating.focus();
        // Register after navigation: the initial about:blank unload is not a close.
        floating.addEventListener("unload", () => {
          if (activeColor) activeColor.input.setAttribute("aria-expanded", "false");
          if (editorWindow === floating) editorWindow = null;
        }, { once: true });
      }, { once: true });
    }
    function pick(event) {
      const rect = field.getBoundingClientRect();
      saturation = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      value = 1 - Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      saveFieldColor();
    }
    field.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      field.focus();
      pick(event);
      field.setPointerCapture(event.pointerId);
    });
    field.addEventListener("pointermove", event => { if (field.hasPointerCapture(event.pointerId)) pick(event); });
    field.addEventListener("keydown", event => {
      const step = event.shiftKey ? 0.1 : 0.01;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (!moves[event.key]) return;
      event.preventDefault();
      saturation = Math.min(1, Math.max(0, saturation + moves[event.key][0]));
      value = Math.min(1, Math.max(0, value + moves[event.key][1]));
      saveFieldColor();
    });
    hueSlider.addEventListener("input", () => { hue = Number(hueSlider.value); saveFieldColor(); });
    hex.addEventListener("input", () => { if (/^#?[0-9a-f]{6}$/i.test(hex.value.trim())) { saveColor(hex.value); loadColor(hex.value); } });
    const pickerDone = html("button", "Done");
    pickerDone.type = "button";
    pickerDone.className = "zennia-primary";
    pickerDone.addEventListener("click", () => pickerDone.ownerDocument.defaultView.close());
    const colorReset = html("button", "Reset color");
    colorReset.id = "zennia-reset-color";
    colorReset.type = "button";
    updateColorReset = () => {
      colorReset.disabled = !activeColor || !Services.prefs.prefHasUserValue(prefBranch + activeColor.mode + "." + activeColor.key);
    };
    colorReset.addEventListener("click", () => {
      if (!activeColor) return;
      Services.prefs.clearUserPref(prefBranch + activeColor.mode + "." + activeColor.key);
      refreshColorInputs();
      loadColor(activeColor.value);
      updateColorReset();
    });
    const pickerActions = html("div", "");
    pickerActions.className = "zennia-picker-actions";
    pickerActions.append(colorReset, pickerDone);
    editor.append(editorTitle, field, hueSlider, hexLabel, pickerActions);
    settings.addEventListener("close", () => editorWindow?.close());
    const motionRow = html("label", "");
    motionRow.className = "zennia-settings-row";
    motionRow.append(html("span", "Reduce animations"));
    const motion = html("input", "");
    motionInput = motion;
    motion.type = "checkbox";
    motion.checked = Services.prefs.getBoolPref(prefBranch + "reduce-motion", false);
    motion.addEventListener("change", () => Services.prefs.setBoolPref(prefBranch + "reduce-motion", motion.checked));
    motionRow.append(motion);
    // Rubber-band overscroll of the sidebar tab list (elastic-scroll.js reads this pref live).
    const elasticRow = html("label", "");
    elasticRow.className = "zennia-settings-row";
    elasticRow.append(html("span", "Elastic scrolling"));
    const elastic = html("input", "");
    elasticInput = elastic;
    elastic.type = "checkbox";
    elastic.checked = Services.prefs.getBoolPref(prefBranch + "elastic-scroll", true);
    elastic.addEventListener("change", () => Services.prefs.setBoolPref(prefBranch + "elastic-scroll", elastic.checked));
    elasticRow.append(elastic);
    // Liquid Glass controls in this window, on by default (settings.css).
    const glassRow = html("label", "");
    glassRow.className = "zennia-settings-row";
    glassRow.append(html("span", "Liquid Glass"));
    const glassToggle = html("input", "");
    glassInput = glassToggle;
    glassToggle.type = "checkbox";
    glassToggle.checked = Services.prefs.getBoolPref(prefBranch + "liquid-glass", true);
    glassToggle.addEventListener("change", () => Services.prefs.setBoolPref(prefBranch + "liquid-glass", glassToggle.checked));
    glassRow.append(glassToggle);
    // The browser font is chosen in the installer; its receipt in the profile records it.
    const fontRow = html("div", "");
    fontRow.className = "zennia-settings-row";
    const fontValue = html("output", "Default");
    fontValue.id = "zennia-browser-font";
    fontRow.append(html("span", "Browser font"), fontValue);
    async function refreshFont() {
      try {
        const receipt = await window.IOUtils.readJSON(window.PathUtils.join(window.PathUtils.profileDir, "chrome", "zennia.install.json"));
        fontValue.textContent = ZenniaLibrary.fontLabel(receipt);
      } catch {
        fontValue.textContent = ZenniaLibrary.fontLabel(null);
      }
    }
    // The native controls keep their CSS appearance when the glass renderer is unavailable.
    const reducedMotion = () => document.documentElement.hasAttribute("data-zennia-reduced-motion") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reducedTransparency = window.matchMedia("(prefers-reduced-transparency: reduce)");
    let glassKit = null;
    try {
      glassKit = liquidGlass?.install(window, { reduced: reducedMotion }) ?? null;
    } catch (error) {
      report?.(error);
    }
    const glassOn = () => settings.hasAttribute("data-zennia-glass") && !reducedTransparency.matches;
    applyGlass = (enabled, mode) => {
      settings.toggleAttribute("data-zennia-glass", enabled);
      glassKit?.sync(glassOn(), mode);
    };
    const onTransparencyChange = () => {
      glassKit?.sync(glassOn());
    };
    reducedTransparency.addEventListener("change", onTransparencyChange);
    const reset = html("button", "Reset appearance");
    reset.type = "button";
    reset.addEventListener("click", () => {
      for (const { key } of ZenniaLibrary.schema()) Services.prefs.clearUserPref(prefBranch + key);
      refreshColorInputs();
      if (activeColor) loadColor(activeColor.value);
      Services.prefs.clearUserPref(prefBranch + "reduce-motion");
      motion.checked = false;
      elastic.checked = true;
    });
    const header = html("header", "");
    header.className = "zennia-settings-header";
    header.append(title);
    const navigation = html("div", "");
    navigation.className = "zennia-settings-tabs";
    navigation.setAttribute("role", "tablist");
    navigation.setAttribute("aria-label", "Settings sections");
    const body = html("div", "");
    body.className = "zennia-settings-body";
    const panels = new Map();
    const tabs = [];
    const selectMenus = [];
    const syncSelects = new Map();
    function closeSelectMenus(immediate = false) {
      for (const { menu, hide } of selectMenus) if (menu.matches(":popover-open")) hide(immediate);
    }
    function selectSection(tab, focus = false) {
      closeSelectMenus(true);
      for (const item of tabs) {
        const selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
        // Opening the window focuses the current section.
        item.toggleAttribute("autofocus", selected);
        panels.get(item.dataset.section).hidden = !selected;
      }
      settings.dataset.section = tab.dataset.section;
      title.textContent = tab.dataset.label;
      if (settingsWindow && !settingsWindow.closed) settingsWindow.document.title = tab.dataset.label;
      reset.hidden = ["tabs", "updates"].includes(tab.dataset.section);
      body.scrollTop = 0;
      // A hidden panel reports zero sizes; re-measure when it shows again.
      syncModeThumb();
      editorWindow?.close();
      if (focus) tab.focus();
    }
    const sections = [
      ["appearance", "Appearance", "sliders"], ["colors", "Colors", "palette"],
      ["presets", "Presets", "layers"], ["tabs", "Tabs", "new-tab"], ["updates", "Updates", "download"],
    ];
    for (const [key, label, image] of sections) {
      const tab = html("button", "");
      tab.append(icon(image), html("span", label));
      tab.type = "button";
      tab.id = "zennia-settings-tab-" + key;
      tab.dataset.section = key;
      tab.dataset.label = label;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", "zennia-settings-panel-" + key);
      tab.addEventListener("click", () => selectSection(tab));
      tab.addEventListener("keydown", event => {
        let index = tabs.indexOf(tab);
        if (event.key === "ArrowRight") index = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft") index = (index + tabs.length - 1) % tabs.length;
        else if (event.key === "Home") index = 0;
        else if (event.key === "End") index = tabs.length - 1;
        else return;
        event.preventDefault();
        selectSection(tabs[index], true);
      });
      const panel = html("section", "");
      panel.id = "zennia-settings-panel-" + key;
      panel.className = "zennia-settings-panel";
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      panel.tabIndex = 0;
      panels.set(key, panel);
      tabs.push(tab);
      navigation.append(tab);
      body.append(panel);
    }
    // Rows read like Arc's settings list: a title with a quieter description.
    function describe(row, text) {
      const label = row.firstElementChild;
      const copy = html("div", "");
      copy.className = "zennia-row-text";
      const note = html("small", text);
      label.before(copy);
      copy.append(label, note);
      return row;
    }
    // Arc groups related rows into one bordered list; headings stay outside.
    function group(...rows) {
      const card = html("div", "");
      card.className = "zennia-settings-group";
      card.append(...rows);
      return card;
    }
    const newTabRow = html("label", "");
    newTabRow.className = "zennia-settings-row";
    const newTabInput = html("input", "");
    newTabInput.id = "zennia-new-tab-page";
    newTabInput.type = "checkbox";
    newTabRow.append(html("span", "Enable New Tab Page"), newTabInput);
    describe(newTabRow, "Use Zen’s new-tab page and address bar.");
    newTabRow.querySelector("small").id = "zennia-new-tab-description";
    newTabInput.setAttribute("aria-describedby", "zennia-new-tab-description");
    const syncNewTab = () => { newTabInput.checked = newTabPage.enabled; };
    syncNewTab();
    Services.prefs.addObserver(newTabPage.pref, syncNewTab);
    newTabInput.addEventListener("change", () => { newTabPage.enabled = newTabInput.checked; });
    // tooltips.js reads this pref on every hover; the installer can set it too.
    const tooltipsPref = "zennia.tooltips";
    const tooltipsRow = html("label", "");
    tooltipsRow.className = "zennia-settings-row";
    const tooltipsInput = html("input", "");
    tooltipsInput.id = "zennia-tooltips";
    tooltipsInput.type = "checkbox";
    tooltipsRow.append(html("span", "Tooltips"), tooltipsInput);
    describe(tooltipsRow, "Show names and shortcuts when hovering tabs and buttons.");
    const syncTooltips = () => { tooltipsInput.checked = Services.prefs.getBoolPref(tooltipsPref, true); };
    syncTooltips();
    Services.prefs.addObserver(tooltipsPref, syncTooltips);
    tooltipsInput.addEventListener("change", () => Services.prefs.setBoolPref(tooltipsPref, tooltipsInput.checked));
    const tabSettings = group(newTabRow, tooltipsRow);
    panels.get("tabs").append(tabSettings);
    let archiveObserver;
    if (archiveSettings) {
      const row = html("label", "");
      row.className = "zennia-settings-row";
      const archiveHours = html("select", "");
      archiveHours.id = "zennia-archive-hours";
      row.append(html("span", "Auto-Archive"), archiveHours);
      describe(row, "Move idle, unpinned tabs to the Archive after this long.");
      row.querySelector("small").id = "zennia-archive-description";
      archiveHours.setAttribute("aria-describedby", "zennia-archive-description");
      const choices = [[0, "Off"], [12, "12 hours"], [24, "24 hours"], [168, "7 days"], [720, "30 days"]];
      archiveObserver = () => {
        const hours = archiveSettings.hours();
        const values = choices.some(([value]) => value === hours) ? choices : [...choices, [hours, `${hours} hours`]];
        if (values.length !== archiveHours.options.length || ![...archiveHours.options].some(option => Number(option.value) === hours)) {
          archiveHours.replaceChildren(...values.map(([value, label]) => {
            const option = html("option", label);
            option.value = value;
            return option;
          }));
        }
        archiveHours.value = hours;
        syncSelects.get(archiveHours)?.();
      };
      archiveObserver();
      Services.prefs.addObserver(archiveSettings.pref, archiveObserver);
      archiveHours.addEventListener("change", () => Services.prefs.setIntPref(archiveSettings.pref, Number(archiveHours.value)));
      tabSettings.prepend(row);
    }
    const appearancePanel = panels.get("appearance");
    const generalGroup = group(
      describe(modeRow, "Follow your system, or keep Zen light or dark."),
      describe(settings.querySelector('[data-appearance-key="content-radius"]'), "Rounding of the frame around web pages."),
      describe(motionRow, "Skip motion in the sidebar, menus and dialogs."),
      describe(elasticRow, "Bounce the sidebar tab list when scrolled past its ends."),
      describe(glassRow, "Glass switches, sliders and segmented controls in this window."),
      describe(fontRow, "Chosen in the Zennia installer. Install again to change it."),
    );
    // Edit one appearance at a time: each list heading carries a Light/Dark
    // switch, and the rows show only that mode's control.
    const editSwitches = [];
    function setEditMode(mode) {
      settings.dataset.editMode = mode;
      for (const input of editSwitches) input.checked = input.value === mode;
      glassKit?.sync();
    }
    function editHeading(text) {
      const row = html("div", "");
      row.className = "zennia-palette-heading";
      const switcher = html("div", "");
      switcher.className = "zennia-segmented zennia-edit-mode";
      switcher.setAttribute("role", "radiogroup");
      switcher.setAttribute("aria-label", `${text}: appearance to edit`);
      const name = "zennia-edit-" + text.toLowerCase();
      for (const [value, label] of [["light", "Light"], ["dark", "Dark"]]) {
        editSwitches.push(addSegment(switcher, name, value, label, setEditMode));
      }
      row.append(html("span", text), switcher);
      return row;
    }
    resetEditMode = () => {
      const mode = Services.prefs.getStringPref(prefBranch + "mode", "system");
      setEditMode(mode === "system" ? (systemScheme.matches ? "dark" : "light") : mode);
    };
    const backgroundHeading = editHeading("Background");
    const backgroundRows = [];
    for (const key of ["background", "gradient", "gradient-end", "gradient-angle"]) {
      const row = settings.querySelector(`[data-appearance-key="${key}"]`);
      if (key === "background") row.firstChild.textContent = "Start color";
      if (key === "gradient-end") row.firstChild.textContent = "End color";
      if (key === "gradient") describe(row, "Blend the window from the start color to the end color.");
      backgroundRows.push(row);
    }
    const opacityRow = html("div", "");
    opacityRow.className = "zennia-settings-row";
    opacityRow.append(html("span", "Window opacity"));
    const opacityPair = html("div", "");
    opacityPair.className = "zennia-gradient-pair";
    for (const mode of ["light", "dark"]) {
      const controls = settings.querySelector(`[data-appearance-key="${mode}.opacity"] .zennia-range-control`);
      controls.querySelector("input").setAttribute("aria-label", `Window opacity, ${mode} mode`);
      opacityPair.append(controls);
    }
    opacityRow.append(opacityPair);
    describe(opacityRow, "Let your desktop show through the window.");
    const backgroundGroup = group(...backgroundRows, opacityRow);
    appearancePanel.append(generalGroup, backgroundHeading, backgroundGroup);
    const colorsPanel = panels.get("colors");
    colorsPanel.append(editHeading("Colors"));
    resetEditMode();
    const colorRows = [];
    const colorNotes = {
      foreground: "Tab titles, labels and menu text.",
      accent: "Secondary labels and highlights.",
      popup: "Menus, popups and this window's lists.",
      folder: "Folder icons in the sidebar.",
      "tab-active": "The selected tab.",
      "tab-hover": "Tabs under the pointer.",
      hover: "Menu rows under the pointer.",
      pressed: "Menu rows while pressed.",
    };
    for (const [key] of appearance) {
      if (key !== "background" && key !== "gradient-end")
        colorRows.push(describe(settings.querySelector(`[data-appearance-key="${key}"]`), colorNotes[key] || ""));
    }
    colorsPanel.append(group(...colorRows));
    // Presets read as two cards: the gallery with its actions, then saving.
    const presetSaveHeading = html("h4", "Save current appearance");
    presetSaveHeading.className = "zennia-settings-section";
    const presetSaveRow = html("div", "");
    presetSaveRow.className = "zennia-preset-save-row";
    save.textContent = "Save";
    presetName.placeholder = "Preset name";
    presetName.setAttribute("aria-label", "Preset name");
    presetSaveRow.append(presetName, save);
    presetDetails.replaceChildren(
      group(previewLabel, preview, presetLabel, presetActions),
      presetSaveHeading,
      group(presetSaveRow),
      presetStatus,
    );
    panels.get("presets").append(presetDetails);
    const { ZenniaUpdater: updater } = window.ChromeUtils.importESModule('chrome://zennia/content/updater.sys.mjs');
    const trackRow = html('label', '');
    trackRow.className = 'zennia-settings-row';
    trackRow.append(html('span', 'Release track'));
    const track = html('select', '');
    track.id = 'zennia-update-track';
    track.disabled = true;
    for (const [value, label] of [['stable', 'Stable'], ['beta', 'Beta']]) {
      const option = html('option', label); option.value = value; track.append(option);
    }
    trackRow.append(track);
    const trackDescription = html('p', 'Stable receives stable releases only. Beta also receives prereleases.');
    trackDescription.id = 'zennia-update-track-description';
    track.setAttribute('aria-describedby', trackDescription.id);
    trackDescription.remove();
    const trackNote = html("small", trackDescription.textContent);
    trackNote.id = trackDescription.id;
    const trackCopy = html("div", "");
    trackCopy.className = "zennia-row-text";
    trackCopy.append(trackRow.firstElementChild, trackNote);
    trackRow.prepend(trackCopy);
    // Reinstall and Uninstall ask first, then hand Zen to the updater, which closes or restarts it.
    const removals = [];
    function removalRow(title, note, label, question, failure, run) {
      const copy = html("div", "");
      copy.className = "zennia-row-text";
      copy.append(html("span", title), html("small", note));
      const button = html("button", label);
      button.type = "button";
      button.addEventListener("click", async () => {
        const view = settings.ownerDocument.defaultView;
        if (!Services.prompt.confirm(view, `${title}?`, question)) return;
        try {
          await run();
        } catch (error) {
          Services.prompt.alert(view, failure, error.message);
        }
      });
      const row = html("div", "");
      row.className = "zennia-settings-row";
      row.append(copy, button);
      removals.push({ button, label });
      return row;
    }
    const reinstallRow = removalRow("Reinstall Zennia",
      "Remove the theme and open its installer to install it again. Zen closes.",
      "Reinstall",
      "Zennia's installer will be downloaded, Zennia will be removed, and Zen will close so the installer can install it again. Your tabs, bookmarks and history stay.",
      "Could not reinstall Zennia", () => updater.reinstall());
    const uninstallRow = removalRow("Uninstall Zennia",
      "Remove the theme and restart Zen. Your tabs, bookmarks and history stay.",
      "Uninstall",
      "Zennia will be removed from this Zen installation, and Zen will restart. Your tabs, bookmarks and history stay.",
      "Could not uninstall Zennia", () => updater.uninstall());
    const syncRemoval = () => {
      const busy = updater.state === "removing";
      for (const { button, label } of removals) button.disabled = busy;
      const [reinstall] = removals;
      reinstall.button.textContent = busy && updater.progress !== null ? `Downloading ${Math.round(updater.progress)}%` : reinstall.label;
    };
    updater.listeners.add(syncRemoval);
    syncRemoval();
    // The installed version, what the updater is doing, and the one action that fits.
    const statusRow = html("div", "");
    statusRow.className = "zennia-settings-row";
    const statusCopy = html("div", "");
    statusCopy.className = "zennia-row-text";
    const statusTitle = html("span", "Zennia"), statusNote = html("small", "");
    statusNote.setAttribute("role", "status");
    statusCopy.append(statusTitle, statusNote);
    const statusAction = html("button", "Check for updates");
    statusAction.type = "button";
    statusAction.id = "zennia-update-status-action";
    statusRow.append(statusCopy, statusAction);
    let runStatusAction = null;
    statusAction.addEventListener("click", () => runStatusAction?.());
    const ago = (time) => {
      const minutes = Math.round((Date.now() - time) / 60000);
      const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
      return minutes < 1 ? "just now" : minutes < 60 ? format.format(-minutes, "minute")
        : minutes < 1440 ? format.format(-Math.round(minutes / 60), "hour") : format.format(-Math.round(minutes / 1440), "day");
    };
    const updateStatus = ({ checked }) => {
      const next = updater.release?.tag_name.replace(/^v/, "");
      const percent = updater.progress === null ? "" : ` ${Math.round(updater.progress)}%`;
      const check = () => void updater.check({ force: true });
      const download = () => void updater.download();
      switch (updater.state) {
        case "available": return [`Zennia ${next} is available.`, "Update", download];
        case "downloading": return [`Downloading Zennia ${next}…${percent}`, "Updating"];
        case "applying": return [`Installing Zennia ${next}…`, "Updating"];
        case "ready": return [`Zennia ${next} is installed. Restart Zen to finish.`, "Restart Zen", () => void updater.restart()];
        case "restarting": return ["Restarting Zen…", "Restart Zen"];
        case "error": return [updater.problem, "Try again", download];
        case "removing": return ["Zennia is being removed.", "Check for updates"];
      }
      if (updater.checking) return ["Checking for updates…", "Checking"];
      if (updater.checkProblem) return [updater.checkProblem, "Try again", check];
      if (updater.unsupported) return [`Zennia ${updater.unsupported.replace(/^v/, "")} is out, but it doesn’t support Zen ${Services.appinfo.version}.`, "Check again", check];
      return [checked ? `Up to date. Checked ${ago(checked)}.` : "Zennia checks for updates every six hours.", "Check for updates", check];
    };
    const syncStatus = () => void updater.details().then(details => {
      const [note, label, run] = updateStatus(details);
      statusTitle.textContent = `Zennia ${details.version}`;
      if (statusNote.textContent !== note) statusNote.textContent = note;
      statusAction.textContent = label;
      statusAction.disabled = !run;
      runStatusAction = run;
    }).catch(report);
    updater.listeners.add(syncStatus);
    syncStatus();
    panels.get("updates").append(group(statusRow, trackRow), group(reinstallRow, uninstallRow));
    const syncTrack = () => {
      void updater.getTrack().then(value => {
        track.value = value;
        track.disabled = ['downloading', 'opening'].includes(updater.state);
        syncSelects.get(track)?.();
      }).catch(report);
    };
    track.addEventListener('change', () => {
      try {
        const { PrivateBrowsingUtils } = window.ChromeUtils.importESModule('resource://gre/modules/PrivateBrowsingUtils.sys.mjs');
        updater.setTrack(track.value, { check: !PrivateBrowsingUtils.isWindowPrivate(window) });
      } catch (error) { report(error); syncTrack(); }
    });
    updater.listeners.add(syncTrack);
    syncTrack();
    const footer = html("footer", "");
    footer.className = "zennia-settings-footer";
    reset.id = "zennia-settings-reset";
    footer.append(reset);
    // Reset scrolls with the settings list, as the last item under it.
    body.append(footer);
    settings.replaceChildren(header, navigation, body);
    selectSection(tabs[0]);
    document.documentElement.append(settings);
    for (const input of settings.querySelectorAll('input[type="range"]')) glassKit?.slider(input);
    for (const group of settings.querySelectorAll(".zennia-segmented")) glassKit?.segment(group);
    glassKit?.sync(glassOn(), document.documentElement.getAttribute("data-zennia-color-mode"));
    for (const select of settings.querySelectorAll("select")) {
      const trigger = html("button", "");
      trigger.type = "button";
      trigger.className = "zennia-select-trigger";
      trigger.setAttribute("aria-haspopup", "menu");
      trigger.setAttribute("aria-expanded", "false");
      const label = select.closest("label")?.querySelector("span")?.textContent || "Choose option";
      const description = select.getAttribute("aria-describedby");
      if (description) trigger.setAttribute("aria-describedby", description);
      const menu = html("div", "");
      menu.className = "zennia-select-menu";
      menu.id = select.id + "-menu";
      // Manual, so closing can play its motion before the list leaves the top layer.
      menu.setAttribute("popover", "manual");
      menu.setAttribute("role", "menu");
      menu.setAttribute("aria-label", label);
      trigger.setAttribute("aria-controls", menu.id);
      const triggerLabel = html("span", "");
      trigger.append(triggerLabel, icon("chevrons-up-down"));
      const options = () => [...menu.children];
      let animation;
      const sync = () => {
        triggerLabel.textContent = select.selectedOptions[0]?.textContent || "Choose";
        trigger.setAttribute("aria-label", `${label}: ${triggerLabel.textContent}`);
        trigger.disabled = select.disabled;
        const items = options();
        if (items.length !== select.options.length || items.some((item, i) => item.dataset.value !== select.options[i].value)) {
          menu.replaceChildren(...[...select.options].map(option => {
            const item = html("button", "");
            item.append(icon("check"), html("span", option.textContent));
            item.type = "button";
            item.tabIndex = -1;
            item.dataset.value = option.value;
            item.setAttribute("role", "menuitemradio");
            return item;
          }));
        }
        for (const item of options()) {
          item.setAttribute("aria-checked", String(item.dataset.value === select.value));
        }
        if (trigger.disabled) hide(true);
      };
      const isOpen = () => trigger.getAttribute("aria-expanded") === "true";
      const opacity = () => Number(menu.ownerDocument.defaultView.getComputedStyle(menu).opacity);
      const finishClose = () => {
        menu.hidePopover();
        animation?.cancel();
        animation = null;
      };
      const hide = (immediate = false) => {
        if (!menu.matches(":popover-open")) return;
        if (!isOpen() && !immediate) return;
        trigger.setAttribute("aria-expanded", "false");
        menu.inert = true;
        if (immediate || reducedMotion()) {
          finishClose();
          return;
        }
        const from = opacity();
        animation?.cancel();
        animation = menu.animate([{ opacity: from }, { opacity: 0 }], {
          duration: 160, easing: "ease-in-out", fill: "forwards",
        });
        animation.onfinish = finishClose;
      };
      const show = (edge) => {
        sync();
        if (trigger.disabled) return;
        closeSelectMenus(true);
        menu.inert = false;
        if (!menu.matches(":popover-open")) {
          menu.showPopover();
          const view = menu.ownerDocument.defaultView;
          const r = trigger.getBoundingClientRect();
          menu.style.width = `${r.width}px`;
          menu.style.maxHeight = "";
          const below = view.innerHeight - r.bottom - 12;
          const above = r.top - 12;
          const opensBelow = menu.offsetHeight <= below || below >= above;
          menu.style.maxHeight = `${Math.max(0, opensBelow ? below : above)}px`;
          menu.style.left = `${Math.max(8, Math.min(r.right - menu.offsetWidth, view.innerWidth - menu.offsetWidth - 8))}px`;
          menu.style.top = `${opensBelow ? r.bottom + 4 : r.top - 4 - menu.offsetHeight}px`;
        }
        trigger.setAttribute("aria-expanded", "true");
        if (!reducedMotion()) {
          animation = menu.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: "ease-out" });
          animation.onfinish = () => { animation = null; };
        }
        const items = options();
        (edge === "first" ? items[0] : edge === "last" ? items.at(-1) :
          menu.querySelector('[aria-checked="true"]') || items[0])?.focus();
      };
      selectMenus.push({ menu, hide });
      menu.addEventListener("click", event => {
        const item = event.target.closest('button[role="menuitemradio"]');
        if (!item || !isOpen()) return;
        hide();
        trigger.focus();
        select.value = item.dataset.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      trigger.addEventListener("click", () => (isOpen() ? hide() : show()));
      trigger.addEventListener("keydown", event => {
        if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        show(event.key === "ArrowDown" ? "first" : "last");
      });
      menu.addEventListener("keydown", event => {
        const items = options(), index = items.indexOf(settings.ownerDocument.activeElement);
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
          event.preventDefault();
          items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
        }
        if (event.key === "Escape") {
          event.stopPropagation();
          hide(); trigger.focus();
        }
      });
      settings.addEventListener("pointerdown", event => {
        if (isOpen() && !menu.contains(event.target) && !trigger.contains(event.target)) hide();
      }, true);
      menu.addEventListener("focusout", event => {
        if (isOpen() && event.relatedTarget && !menu.contains(event.relatedTarget) && event.relatedTarget !== trigger) hide();
      });
      select.hidden = true;
      select.after(trigger, menu);
      select.addEventListener("change", sync);
      syncSelects.set(select, sync);
      sync();
    }
    body.addEventListener("scroll", () => closeSelectMenus(true));
    function openSettings() {
      if (settingsWindow && !settingsWindow.closed) {
        settingsWindow.focus();
        return;
      }
      // The shared window name would navigate another browser window's settings
      // window to this one's UI; focus it instead and never own or close it.
      const other = Services.ww.getWindowByName("zennia-settings", window);
      if (other && !other.closed) {
        other.focus();
        return;
      }
      resetEditMode();
      // The window opens far off screen and is centred only once its content is
      // painted. Otherwise the user sees the blank about:blank frame, then the
      // page restyling itself, which reads as two flashes.
      const host = Services.ww.openWindow(window,
        "chrome://zennia/content/features/library/settings.xhtml", "zennia-settings",
        "chrome,titlebar,close,minimizable,resizable,dependent,width=640,height=640,left=-32000,top=-32000", null);
      settingsWindow = host;
      function revealSettings() {
        if (host.closed || !host.screen) return;
        const { availLeft, availTop, availWidth, availHeight } = host.screen;
        host.moveTo(availLeft + (availWidth - host.outerWidth) / 2,
          availTop + (availHeight - host.outerHeight) / 2);
      }
      host.addEventListener("load", () => {
        // XUL window documents have no document.body; find the HTML body.
        // Opening styles are suppressed until the first reveal, so nothing animates in.
        settings.setAttribute("data-zennia-opening", "");
        host.document.querySelector("body").append(settings);
        // Firefox's own window buttons (see settings.xhtml) need their actions.
        const control = (name, action) => host.document.querySelector(`.titlebar-${name}`)
          ?.addEventListener("command", action);
        control("min", () => host.minimize());
        control("max", () => host.maximize());
        control("restore", () => host.restore());
        control("close", () => host.close());
        // The browser skin swaps Maximize for Restore by the root's sizemode.
        const syncSizeMode = () => host.document.documentElement.setAttribute("sizemode",
          host.windowState === host.STATE_MAXIMIZED ? "maximized" : "normal");
        host.addEventListener("sizemodechange", syncSizeMode);
        syncSizeMode();
        settings.show();
        host.document.title = title.textContent;
        applyAppearance();
        void refreshFont();
        host.addEventListener("blur", () => closeSelectMenus());
        host.addEventListener("resize", () => closeSelectMenus(true));
        syncModeThumb();
        let revealed = false;
        const reveal = () => {
          if (revealed) return;
          revealed = true;
          syncModeThumb();
          revealSettings();
          settings.removeAttribute("data-zennia-opening");
        };
        // Two frames: the first lays out the final styles, the second paints them.
        host.requestAnimationFrame(() => host.requestAnimationFrame(reveal));
        // Fallback in case frames are not delivered while the window is off screen.
        host.setTimeout(reveal, 250);
        host.addEventListener("keydown", event => {
          if (event.key === "Escape" && !settings.querySelector(":popover-open")) host.close();
        });
        // Register after navigation: the initial about:blank unload is not a close.
        host.addEventListener("unload", () => {
          closeSelectMenus(true);
          glassKit?.sync(false);
          if (settings.open) settings.close();
          document.documentElement.append(settings);
          if (settingsWindow === host) settingsWindow = null;
        }, { once: true });
      }, { once: true });
    }
    for (const [label, image, action] of [
      ["GitHub", "github", () => {
        window.openTrustedLinkIn("https://github.com/SpyC0der77/zennia", "tab");
        void setRail(false).catch(report);
      }],
      ["Settings", "settings", () => openSettings()],
    ]) {
      const item = document.createXULElement("menuitem");
      item.setAttribute("label", label);
      item.classList.add("menuitem-iconic");
      item.setAttribute("image", `chrome://zennia/content/menu-icons/${image}.svg`);
      item.addEventListener("command", action);
      projectMenu.append(item);
    }
    // Everything above (appearance, settings, the Zennia menu) works without the native library.
    function destroySettings() {
      editorWindow?.close();
      settingsWindow?.close();
      Services.prefs.removeObserver(prefBranch, appearanceObserver);
      Services.prefs.removeObserver(newTabPage.pref, syncNewTab);
      Services.prefs.removeObserver(tooltipsPref, syncTooltips);
      if (archiveObserver) Services.prefs.removeObserver(archiveSettings.pref, archiveObserver);
      systemScheme.removeEventListener("change", applyAppearance);
      reducedTransparency.removeEventListener("change", onTransparencyChange);
      closeSelectMenus(true);
      document.documentElement.removeAttribute("data-zennia-color-mode");
      document.documentElement.removeAttribute("data-zennia-gradient");
      document.documentElement.style.removeProperty("--zennia-shell-gradient");
      document.documentElement.style.removeProperty("--zennia-shell-gradient-tint");
      document.documentElement.style.removeProperty("--zennia-window-opacity");
      document.documentElement.style.removeProperty("--zennia-content-radius");
      for (const [, , variable] of appearance) document.documentElement.style.removeProperty(variable);
      document.documentElement.removeAttribute("data-zennia-reduced-motion");
      projectMenu.remove();
      glassKit?.destroy();
      settings.remove();
      updater.listeners.delete(syncTrack);
      updater.listeners.delete(syncRemoval);
      updater.listeners.delete(syncStatus);
    }
    if (legacy) {
      const menu = this.installLegacy(window, { ...dependencies, openSettings });
      return { ...menu, destroy() { menu.destroy(); destroySettings(); } };
    }
    const donateImages = new Map();
    function syncLibraryFooter() {
      const footer = library.querySelector(zen.name("#zen-library-footer"));
      const donate = footer?.querySelector(
        '[data-l10n-id="library-footer-donate-button"]',
      );
      if (!donate) return;
      if (!donateImages.has(donate))
        donateImages.set(donate, donate.getAttribute("image"));
      const heart = "chrome://zennia/content/menu-icons/heart.svg";
      if (donate.getAttribute("image") !== heart)
        donate.setAttribute("image", heart);
      if (footer.querySelector("#zennia-project-github-button")) return;
      const github = document.createXULElement("toolbarbutton");
      github.id = "zennia-project-github-button";
      github.className = "toolbarbutton-1";
      github.setAttribute(
        "image",
        "chrome://zennia/content/menu-icons/menu.svg",
      );
      github.setAttribute("tooltiptext", "Zennia menu");
      github.setAttribute("aria-label", "Zennia menu");
      github.setAttribute("aria-haspopup", "menu");
      github.addEventListener("command", () => {
        projectMenu.openPopup(github, "before_end", 0, 0);
      });
      donate.after(github);
      footerButtons.add(github);
    }
    const footerObserver = new MutationObserver(syncLibraryFooter);
    footerObserver.observe(library, { childList: true, subtree: true });
    syncLibraryFooter();
    const NativeLibrary = library.constructor;
    // Arc slides the Library in over about 220ms with no bounce, and moves the page aside
    // without resizing it. Zen runs the same slide on a spring that overshoots; give the
    // progress animation Zen starts for the Library Arc's curve instead. Other animations
    // through the same helper keep their own settings.
    const springs = window.gZenUIManager?.motion;
    const originalMotionAnimate = springs?.animate;
    const ARC_OPEN = { duration: 0.22, ease: [0.16, 1, 0.3, 1] };
    const ARC_CLOSE = { duration: 0.2, ease: [0.3, 0, 0.2, 1] };
    let pendingTarget = null;
    function animateOnArcCurve(from, to, options, ...rest) {
      if (pendingTarget !== null && to === pendingTarget && typeof from === "number"
          && options?.type === "spring" && typeof options.onUpdate === "function") {
        pendingTarget = null;
        const { type, stiffness, damping, mass, velocity, ...callbacks } = options;
        return originalMotionAnimate.call(this, from, to,
          { ...callbacks, ...(to === 1 ? ARC_OPEN : ARC_CLOSE) }, ...rest);
      }
      return originalMotionAnimate.call(this, from, to, options, ...rest);
    }
    if (typeof originalMotionAnimate === "function") springs.animate = animateOnArcCurve;
    const originalLibraryAnimate = NativeLibrary.animateProgress;
    function animateLibrary(target) {
      // Zen unhides the library before its spring's first progress update. Give
      // that first painted frame the same offscreen position as the slide.
      if (target === 1 && library.openProgress === 0) {
        library.style.transform = `translateX(${NativeLibrary.libraryOnRight ? 100 : -100}%)`;
      }
      pendingTarget = target;
      return Promise.resolve(originalLibraryAnimate.call(this, target))
        .finally(() => { if (pendingTarget === target) pendingTarget = null; });
    }
    NativeLibrary.animateProgress = animateLibrary;
    // Zen draws the library's icons (large animated SVG sprite sheets for the
    // sections, plus the footer and search icons) as images that load only when
    // the hidden library is first displayed. On the first open they popped in
    // mid-slide. Load and decode every image it would paint while the browser
    // is idle, so the first open paints them from its first frame.
    function preloadLibraryImages() {
      if (window.closed) return;
      const urls = new Set();
      const addUrls = value => {
        for (const [, url] of value.matchAll(/url\("?([^")]+)"?\)/g)) urls.add(url);
      };
      // Section contents (search box, filter button, ...) are rendered only on
      // open, so their icons are read from the templates in Zen's element classes.
      const classes = [library.localName,
        ...[...library.querySelectorAll("[data-section]")].map(tab => `${library.localName}-${tab.dataset.section}-section`)];
      for (const name of new Set(classes)) {
        for (let type = window.customElements.get(name); typeof type === "function" && type !== window.HTMLElement; type = Object.getPrototypeOf(type)) {
          for (const [url] of Function.prototype.toString.call(type).matchAll(/chrome:\/\/[^"'`\s)]+\.(?:svg|png)/g)) urls.add(url);
        }
      }
      for (const node of library.querySelectorAll("*")) {
        for (const pseudo of [null, "::before", "::after"]) {
          const style = window.getComputedStyle(node, pseudo);
          addUrls(style.backgroundImage);
          addUrls(style.listStyleImage);
          addUrls(style.maskImage);
        }
        const source = node.getAttribute("image") || node.getAttribute("src");
        if (source) urls.add(source);
      }
      for (const url of urls) {
        if (!/^(chrome|resource|moz-extension|data):/.test(url)) continue;
        const image = new window.Image();
        image.src = url;
        image.decode().then(() => {
          if (/\.svg(?:[?#]|$)/.test(url)) drawLater(image);
        }, () => {});
      }
    }
    // Decoding an SVG does not parse its document; the first draw does. The
    // section sprites are 260 KB documents each, which made the first open drop
    // frames. Draw each one offscreen once, one per idle slice.
    const pendingDraws = [];
    let preloadIdle = window.requestIdleCallback(preloadLibraryImages, { timeout: 4000 });
    function drawLater(image) {
      if (window.closed || preloadIdle === null) return;
      pendingDraws.push(image);
      if (pendingDraws.length === 1) preloadIdle = window.requestIdleCallback(drawNext);
    }
    function drawNext() {
      const image = pendingDraws.shift();
      const scale = window.devicePixelRatio;
      const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = Math.max(1, Math.ceil(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.ceil(image.naturalHeight * scale));
      try {
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      } catch (error) {}
      canvas.width = canvas.height = 0;
      if (pendingDraws.length) preloadIdle = window.requestIdleCallback(drawNext);
    }
    const canOpen = () => NativeLibrary.isAvailable !== false;
    async function setRail(open) {
      if (open && !canOpen()) return;
      if (open) hideDownloads();
      gift.setAttribute("aria-pressed", String(open));
      return NativeLibrary.animateProgress(open ? 1 : 0);
    }
    const gift = document.createXULElement("toolbarbutton");
    gift.id = "zennia-gift-button";
    gift.className =
      zen.name("toolbarbutton-1 zen-sidebar-action-button zennia-icon-button zennia");
    gift.setAttribute("aria-label", "Library (hover for downloads)");
    gift.append(icon("gift"));
    gift.addEventListener("command", () => {
      hideDownloads();
      void setRail(!NativeLibrary.isLibrarySlightlyOpen).catch(report);
    });
    gift.addEventListener("pointerdown", (e) => {
      if (e.button === 0) nudge(gift, "gift");
    });
    gift.setAttribute("aria-pressed", "false");
    gift.setAttribute("aria-expanded", "false");
    gift.setAttribute("aria-controls", "zennia-download-popup");
    const libraryObserver = new MutationObserver(() =>
      gift.setAttribute(
        "aria-pressed",
        String(NativeLibrary.isLibrarySlightlyOpen),
      ),
    );
    libraryObserver.observe(library, {
      attributes: true,
      attributeFilter: ["open", "hidden", "transitioning"],
    });
    (document.getElementById(zen.name("zen-sidebar-foot-buttons")) || toolbox).prepend(
      gift,
    );

    return {
      gift,
      canOpen,
      setRail,
      isOpen: () => NativeLibrary.isLibrarySlightlyOpen,
      destroy() {
        if (springs?.animate === animateOnArcCurve) springs.animate = originalMotionAnimate;
        if (NativeLibrary.animateProgress === animateLibrary)
          NativeLibrary.animateProgress = originalLibraryAnimate;
        window.cancelIdleCallback(preloadIdle);
        preloadIdle = null;
        pendingDraws.length = 0;
        libraryObserver.disconnect();
        footerObserver.disconnect();
        destroySettings();
        gift.remove();
        for (const button of footerButtons) button.remove();
        for (const [donate, image] of donateImages) {
          if (image === null) donate.removeAttribute("image");
          else donate.setAttribute("image", image);
        }
        footerButtons.clear();
        donateImages.clear();
      },
    };
  },
  installLegacy(window, { icon, nudge, hideDownloads, report, zen, newTabPage, openSettings }) {
    const { document } = window;
    const gift = document.createXULElement("toolbarbutton");
    gift.id = "zennia-gift-button";
    gift.className = zen.name("toolbarbutton-1 zen-sidebar-action-button zennia-icon-button zennia");
    gift.setAttribute("aria-label", "Library (hover for downloads)");
    gift.setAttribute("aria-haspopup", "menu");
    gift.setAttribute("aria-expanded", "false");
    gift.setAttribute("aria-pressed", "false");
    gift.append(icon("gift"));
    const popup = document.createXULElement("menupopup");
    popup.id = "zennia-legacy-library";
    function addItem(label, action) {
      const item = document.createXULElement("menuitem");
      item.setAttribute("label", label);
      item.addEventListener("command", action);
      popup.append(item);
      return item;
    }
    function populate() {
      popup.replaceChildren();
      addItem("Downloads", () => window.BrowserCommands.downloadsUI());
      addItem("Bookmarks", () => window.PlacesCommandHook.showPlacesOrganizer("AllBookmarks"));
      addItem("History", () => window.PlacesCommandHook.showPlacesOrganizer("History"));
      const newTabItem = addItem("Enable New Tab Page", () => { newTabPage.enabled = !newTabPage.enabled; });
      newTabItem.setAttribute("type", "checkbox");
      newTabItem.setAttribute("checked", String(newTabPage.enabled));
      if (openSettings) addItem("Zennia Settings", () => openSettings());
      popup.append(document.createXULElement("menuseparator"));
      const label = document.createXULElement("menuitem");
      label.setAttribute("label", "Recently closed tabs");
      label.setAttribute("disabled", "true");
      popup.append(label);
      try {
        // Zen 1.22b and 1.22.1b still ship this module under resource:///modules/.
        const load = url => window.ChromeUtils.importESModule(url);
        let utils;
        try { utils = load("moz-src:///browser/components/sessionstore/RecentlyClosedTabsAndWindowsMenuUtils.sys.mjs"); }
        catch { utils = load("resource:///modules/sessionstore/RecentlyClosedTabsAndWindowsMenuUtils.sys.mjs"); }
        const { RecentlyClosedTabsAndWindowsMenuUtils } = utils;
        const entries = RecentlyClosedTabsAndWindowsMenuUtils.getTabsFragment(window, "menuitem");
        if (entries.childNodes.length) popup.append(entries);
        else label.setAttribute("label", "No recently closed tabs");
      } catch (error) { report(error); }
    }
    const isOpen = () => popup.state === "open" || popup.state === "showing";
    async function setRail(open) {
      if (open) {
        hideDownloads();
        if (!isOpen()) { populate(); popup.openPopup(gift, "before_start", 0, 0); }
      } else popup.hidePopup();
    }
    popup.addEventListener("popupshown", () => {
      gift.setAttribute("aria-expanded", "true");
      gift.setAttribute("aria-pressed", "true");
    });
    popup.addEventListener("popuphidden", () => {
      gift.setAttribute("aria-expanded", "false");
      gift.setAttribute("aria-pressed", "false");
    });
    gift.addEventListener("command", () => { void setRail(!isOpen()).catch(report); });
    gift.addEventListener("pointerdown", event => { if (event.button === 0) nudge(gift, "gift"); });
    document.getElementById("mainPopupSet").append(popup);
    (document.getElementById(zen.name("zen-sidebar-foot-buttons")) || document.getElementById("navigator-toolbox")).prepend(gift);
    return { gift, canOpen: () => true, setRail, isOpen, destroy() { popup.hidePopup(); popup.remove(); gift.remove(); } };
  },
};
