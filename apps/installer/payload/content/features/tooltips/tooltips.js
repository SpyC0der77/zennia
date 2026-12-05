/* Optionally keeps the browser's own tooltips (tabs, toolbar and sidebar buttons)
   from opening. The installer and Zennia settings set zennia.tooltips; it is read
   live, so a change applies to the next hover. Tooltips that web pages show for
   their own title text are left alone. */
var ZenniaTooltips = {
  PREF: "zennia.tooltips",
  // Shows the hovered page's title text; it belongs to the page, not the browser.
  PAGE_TOOLTIP: "remoteBrowserTooltip",
  install(window) {
    const shown = () => Services.prefs.getBoolPref(ZenniaTooltips.PREF, true);
    // Cancelling popupshowing stops a tooltip before it is drawn. Buttons with plain
    // tooltiptext use the document's built-in default tooltip, which is anonymous
    // content: its event is retargeted to the root, so read the original target.
    function block(event) {
      const popup = event.originalTarget ?? event.target;
      if (popup.localName !== "tooltip" || popup.id === ZenniaTooltips.PAGE_TOOLTIP || shown()) return;
      event.preventDefault();
    }
    window.addEventListener("popupshowing", block, true);
    return {
      destroy() {
        window.removeEventListener("popupshowing", block, true);
      },
    };
  },
};
