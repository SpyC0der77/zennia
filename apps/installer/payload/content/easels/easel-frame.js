/* Content side of Capture to Easel, loaded as a frame script into the page's browser. The
   browser window asks it three things a page alone knows: which block sits under the pointer
   (Arc captures it on click), where the page is scrolled and how big it is (so a capture is
   stored in document coordinates and a live capture keeps showing the same region however the
   tab is scrolled), and, for a page loaded in the background to refresh a live capture, to
   scroll there first. It reads layout only: it adds nothing to the page and changes no style.

   A frame script rather than a JSWindowActor: Firefox refuses actors registered after startup
   in web content processes ("doesn't match remote type"), so a theme cannot add one. */

"use strict";

(() => {
  // A block worth capturing: big enough to read, smaller than most of the viewport.
  const MIN_W = 48;
  const MIN_H = 24;
  const MAX_SHARE = 0.85;
  const INLINE = new Set(["inline", "contents", "none"]);

  function scrollState(win) {
    const root = win.document.documentElement;
    return {
      x: win.scrollX,
      y: win.scrollY,
      w: win.innerWidth,
      h: win.innerHeight,
      docW: Math.max(root?.scrollWidth ?? 0, win.innerWidth),
      docH: Math.max(root?.scrollHeight ?? 0, win.innerHeight),
    };
  }

  // The nearest block-level ancestor of the element under the point that is a sensible
  // capture, as a viewport rectangle clipped to the viewport.
  function elementAt(win, x, y) {
    const doc = win.document;
    let node = doc.elementFromPoint(x, y);
    const maxArea = win.innerWidth * win.innerHeight * MAX_SHARE;
    while (node && node !== doc.body && node !== doc.documentElement) {
      const rect = node.getBoundingClientRect();
      const display = win.getComputedStyle(node).display;
      if (!INLINE.has(display) && rect.width >= MIN_W && rect.height >= MIN_H) {
        if (rect.width * rect.height > maxArea) return null;
        const left = Math.max(0, rect.left);
        const top = Math.max(0, rect.top);
        const right = Math.min(win.innerWidth, rect.right);
        const bottom = Math.min(win.innerHeight, rect.bottom);
        if (right - left < MIN_W || bottom - top < MIN_H) return null;
        return { x: left, y: top, w: right - left, h: bottom - top };
      }
      node = node.parentElement;
    }
    return null;
  }

  function answer(name, data) {
    const win = content;
    if (!win?.document) return null;
    if (name === "Easel:elementAt") return elementAt(win, data.x, data.y);
    if (name === "Easel:scroll") return scrollState(win);
    if (name === "Easel:scrollTo") {
      win.scrollTo(data.x, data.y);
      return new Promise((resolve) => win.requestAnimationFrame(() =>
        win.requestAnimationFrame(() => resolve(scrollState(win)))));
    }
    return null;
  }

  addMessageListener("Zennia:Easel:ask", async ({ data: { id, name, data } }) => {
    let result = null;
    let error = null;
    try {
      result = await answer(name, data ?? {});
    } catch (caught) {
      error = String(caught?.message ?? caught);
    }
    sendAsyncMessage("Zennia:Easel:answer", { id, result, error });
  });
})();
