/* Zennia toasts in the bottom corner of a browser window (styles in toast.css).
   Uses only plain DOM and the popover top layer, so it also works while the rest
   of Zennia is paused on an untested Zen version. A toast with the same id is
   updated in place instead of stacking a second one. A toast can be swiped away,
   with the drag motion of T3 Pet's notifications (wireDrag). */
var ZenniaToast = {
  show(window, { id, kind = "info", title, description = "", action = null, onDismiss = null }) {
    const { document } = window;
    const container = this.container(window);
    // A toast that is already closing is left to finish; a new one takes its place.
    let toast = container.querySelector(`.zennia-toast[data-id="${id}"]:not([data-ending])`);
    const entering = !toast;
    if (!toast) {
      toast = this.element(document, "div", { class: "zennia-toast", role: "status", "data-id": id });
      toast.toggleAttribute("data-entering", true);
      container.append(toast);
      this.wireDrag(window, toast, id);
    }
    // Read when the toast is swiped away, which counts as dismissing it.
    toast.zenniaOnDismiss = onDismiss;
    toast.setAttribute("data-kind", kind);
    const html = (tag, attributes, text) => { const node = this.element(document, tag, attributes); if (text) node.textContent = text; return node; };
    const message = html("div", { class: "zennia-toast-message" });
    message.append(this.icon(document, kind, "zennia-toast-icon"), html("p", { class: "zennia-toast-title" }, title));
    const content = html("div", { class: "zennia-toast-content" });
    content.append(message);
    if (description) content.append(html("p", { class: "zennia-toast-description" }, description));
    const body = html("div", { class: "zennia-toast-body" });
    body.append(content);
    if (action) {
      const button = html("button", { class: "zennia-toast-action", type: "button" }, action.label);
      button.addEventListener("click", () => action.run());
      body.append(button);
    }
    const dismiss = html("button", { class: "zennia-toast-dismiss", type: "button", "aria-label": "Dismiss notification" });
    dismiss.append(this.icon(document, "close"));
    dismiss.addEventListener("click", () => { this.close(window, id); onDismiss?.(); });
    toast.replaceChildren(body, dismiss);
    if (entering) window.requestAnimationFrame(() => window.requestAnimationFrame(() => toast.removeAttribute("data-entering")));
    return { close: () => this.close(window, id) };
  },

  close(window, id) {
    const container = window.document.getElementById("zennia-toasts");
    const toast = container?.querySelector(`.zennia-toast[data-id="${id}"]:not([data-ending])`);
    if (!toast) return;
    toast.toggleAttribute("data-ending", true);
    // A swiped toast keeps going the way it was thrown and fades on the way out.
    const { dx = 0, dy = 0 } = toast.zenniaDrag ?? {};
    const thrown = dx !== 0 || dy !== 0;
    if (thrown) {
      toast.style.transitionDuration = "500ms";
      toast.style.transform = dy
        ? `translateY(${dy + Math.sign(dy) * (toast.offsetHeight + 48)}px)`
        : `translateX(${dx + Math.sign(dx) * (toast.offsetWidth + 48)}px)`;
      toast.style.opacity = "0";
    }
    const remove = () => {
      toast.remove();
      if (!container.childElementCount) { try { container.hidePopover(); } catch {} container.remove(); }
    };
    const reduced = window.document.documentElement.hasAttribute("data-zennia-reduced-motion") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) remove(); else window.setTimeout(remove, thrown ? 500 : 220);
  },

  // Swipe to dismiss. After 4px the drag locks to one axis. Outward (right, or
  // down, away from the window) the card follows the pointer and fades; inward it
  // moves a fifth as far. Releasing 40px out, or flicking outward, dismisses it;
  // otherwise it springs back with the card's transition.
  wireDrag(window, toast, id) {
    let drag = null;
    const OUTWARD = 1; // The toasts sit in the bottom-right corner.
    const place = (dx, dy) => {
      toast.zenniaDrag = { dx, dy };
      toast.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : "";
      const travel = dx ? toast.offsetWidth : toast.offsetHeight;
      toast.style.opacity = dx || dy ? String(Math.max(0, 1 - Math.abs(dx || dy) / travel)) : "";
    };
    toast.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag || toast.hasAttribute("data-ending") || event.target.closest("button")) return;
      drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, axis: null, last: 0, lastTime: window.performance.now(), velocity: 0 };
      toast.toggleAttribute("data-dragging", true);
      toast.setPointerCapture(event.pointerId);
    });
    toast.addEventListener("pointermove", event => {
      if (!drag || drag.pointer !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 4) drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      if (!drag.axis) return;
      const distance = drag.axis === "x" ? dx : dy;
      const resisted = distance * OUTWARD < 0 ? distance * 0.2 : distance;
      const now = window.performance.now();
      drag.velocity = (resisted - drag.last) / Math.max(1, now - drag.lastTime);
      drag.last = resisted;
      drag.lastTime = now;
      place(drag.axis === "x" ? resisted : 0, drag.axis === "y" ? resisted : 0);
    });
    const finish = (event, cancel) => {
      if (!drag || drag.pointer !== event.pointerId) return;
      const distance = drag.last;
      const flick = window.performance.now() - drag.lastTime < 100 && drag.velocity * OUTWARD > 0.5 && distance * OUTWARD > 10;
      const dismiss = !cancel && (distance * OUTWARD >= 40 || flick);
      drag = null;
      toast.removeAttribute("data-dragging");
      if (toast.hasPointerCapture(event.pointerId)) toast.releasePointerCapture(event.pointerId);
      if (dismiss) {
        this.close(window, id);
        toast.zenniaOnDismiss?.();
      } else place(0, 0);
    };
    toast.addEventListener("pointerup", event => finish(event, false));
    toast.addEventListener("pointercancel", event => finish(event, true));
    toast.addEventListener("lostpointercapture", event => finish(event, true));
  },

  container(window) {
    const { document } = window;
    let container = document.getElementById("zennia-toasts");
    if (container) return container;
    if (!window.zenniaToastStyles) {
      window.windowUtils.loadSheetUsingURIString("chrome://zennia/content/shared/toast.css", window.windowUtils.AUTHOR_SHEET);
      window.zenniaToastStyles = true;
    }
    container = this.element(document, "section", { id: "zennia-toasts", popover: "manual", "aria-label": "Zennia notifications", "aria-live": "polite" });
    (document.body ?? document.documentElement).append(container);
    container.showPopover();
    return container;
  },

  element(document, tag, attributes) {
    const node = document.createElementNS("http://www.w3.org/1999/xhtml", tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  },

  // Lucide shapes, as in T3 Code's toasts.
  ICONS: {
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>',
    success: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    error: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
  },
  icon(document, name, className) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    if (className) svg.setAttribute("class", className);
    const shapes = new document.defaultView.DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${this.ICONS[name] ?? this.ICONS.info}</svg>`, "image/svg+xml").documentElement;
    svg.append(...shapes.childNodes);
    return svg;
  },
};
