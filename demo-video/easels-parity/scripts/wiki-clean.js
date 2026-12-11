// Runs in a Wikipedia page (Arc: AppleScript `execute javascript`; Zen: Marionette content
// context). Hides donation and maintenance banners so both browsers show the same layout,
// then scrolls to the top. Returns the infobox image and lead paragraph rectangles (viewport px).
(function () {
  if (!document.getElementById("parity-clean")) {
    const style = document.createElement("style");
    style.id = "parity-clean";
    style.textContent = "#siteNotice,#centralNotice,.cn-fundraising,.frb,.mw-dismissable-notice,.ambox,.box-More_citations_needed{display:none!important}";
    document.head.append(style);
  }
  scrollTo(0, 0);
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
  const lead = [...document.querySelectorAll("#mw-content-text p")].find((p) => p.textContent.trim().length > 80);
  const img = [...document.querySelectorAll("#mw-content-text figure img, #mw-content-text .infobox img")].find((i) => i.getBoundingClientRect().width > 50);
  return JSON.stringify({ img: r(img), figure: r(img && img.closest("figure")), lead: r(lead), vw: innerWidth, vh: innerHeight });
})();
