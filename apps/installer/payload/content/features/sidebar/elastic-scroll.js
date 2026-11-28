/* Rubber-band overscroll for the sidebar tab list. Gecko does not stretch chrome
   scroll boxes past their edges, so input pushing past the top or bottom moves
   the tabs with growing resistance and springs them back once input stops.
   Wheel input is followed to its destination. When a gesture would run off the
   end, the page takes over from Gecko's smooth scroll and glides the list to the
   end and on into the stretch as one motion, so it never stops and restarts.
   Dragging the scrollbar thumb works the same way. Gecko runs its own thumb
   drag and does not report mousemove to the page during it, so while the press
   lasts the page reads the pointer each frame and stretches the list by any
   overshoot past the track. The scrollbar thumb shrinks toward the edge being
   pulled, as on macOS. */
var ZenniaSidebarElasticScroll = {
  install(window) {
    const { document, InspectorUtils } = window;
    const toolbox = document.getElementById("navigator-toolbox");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const PREF = "zennia.appearance.elastic-scroll";
    const REDUCE_PREF = "zennia.appearance.reduce-motion";
    const ATTR = "zennia-overscroll";
    const VAR = "--zennia-overscroll-y";
    const SPRING_MS = 400;
    // Wheel events closer together than this belong to one gesture.
    const GESTURE_MS = 150;
    // Gecko scrolls 16px per wheel line here.
    const LINE_PX = 16;
    // The glide that carries a wheel gesture to the end and past it closes this
    // share of its remaining distance every 16ms, close to Gecko's own smooth
    // wheel scroll. A new event moves the destination without resetting the speed.
    const GLIDE_RATE = 0.16;
    const STRETCH_CAP = 120;

    const children = node => InspectorUtils.getChildrenForNode(node, true, false);

    // Gecko shows the scrollbar only after the list itself scrolls, so a pull at
    // the edge needs it shown by hand. Returns the vertical scrollbar and its thumb.
    function barOf(arrows) {
      const box = arrows.shadowRoot?.querySelector("scrollbox");
      if (!box) return {};
      const bar = children(box).find(node => node.localName === "scrollbar" && node.hasAttribute("vertical"));
      const slider = bar && children(bar).find(node => node.localName === "slider");
      return { bar, slider, thumb: slider && children(slider).find(node => node.localName === "thumb") };
    }

    // The stretch is off when the feature pref is off, or reduced motion is on
    // either in Zennia or in the operating system.
    const enabled = () => Services.prefs.getBoolPref(PREF, true) &&
      !Services.prefs.getBoolPref(REDUCE_PREF, false) && !reducedMotion.matches;

    // `raw` is the input distance taken past the edge. The displayed stretch
    // grows more slowly as raw grows, and never passes `max`.
    let pull = null; // { arrows, box, side, raw, max, bar, thumb, addedActive, settleFrom, t0 }
    let frame = null;
    // Where the list is heading for the current wheel gesture. Gecko scrolls
    // smoothly, so scrollTop lags behind it while events keep arriving.
    let gesture = null; // { box, target, last }
    // The page's own scroll for a wheel gesture that runs past the end. `p` is a
    // position that may lie beyond the list: the part past the end is the stretch.
    let glide = null; // { arrows, box, max, p, to, last }
    let glideFrame = null;
    // A press on the thumb that the page follows. See onThumbDown.
    let drag = null; // { arrows, box, bar, thumb, startY, startTop, scrollable, ratio, addedActive, thumbActive }
    let dragFrame = null;

    const stretch = state => state.max * (1 - 1 / ((state.raw * 0.55) / state.max + 1));

    function clear(arrows, thumb, bar, addedActive) {
      arrows.removeAttribute(ATTR);
      arrows.style.removeProperty(VAR);
      if (thumb) {
        thumb.style.transform = "";
        thumb.style.transformOrigin = "";
      }
      // Only drop `active` if this feature set it, so Gecko keeps its own state.
      if (addedActive && bar) bar.removeAttribute("active");
    }

    function render(state) {
      const offset = stretch(state);
      if (offset <= 0) {
        clear(state.arrows, state.thumb, state.bar, state.addedActive);
        state.thumb = state.bar = state.addedActive = null;
        return;
      }
      state.arrows.setAttribute(ATTR, "");
      state.arrows.style.setProperty(VAR, `${state.side === "top" ? offset : -offset}px`);
      if (!state.bar) Object.assign(state, barOf(state.arrows));
      if (state.bar && !state.bar.hasAttribute("active")) {
        state.bar.setAttribute("active", "");
        state.addedActive = true;
      }
      // The thumb keeps its end pinned to the edge being pulled, so it shrinks toward that edge.
      if (state.thumb) {
        state.thumb.style.transformOrigin = state.side;
        state.thumb.style.transform = `scaleY(${1 - (0.6 * offset) / state.max})`;
      }
    }

    // A glide goes no further past an end than three times the largest stretch,
    // so a long push still springs back promptly.
    function reach(state) {
      const limit = 3 * Math.min(STRETCH_CAP, state.box.clientHeight / 3);
      return Math.min(state.max + limit, Math.max(-limit, state.to));
    }

    function stopGlide() {
      if (glideFrame !== null) window.cancelAnimationFrame(glideFrame);
      glideFrame = null;
      glide = null;
    }

    // Show a glide position: inside the list it scrolls, past an end it stretches.
    function place(state) {
      const { arrows, box, max, p } = state;
      const side = p < 0 ? "top" : "bottom";
      const beyond = p < 0 ? -p : Math.max(0, p - max);
      // Zen gives the scrollbox `scroll-behavior: smooth`, which would turn each
      // write into its own animation lagging behind the glide.
      box.scrollTo({ top: Math.min(max, Math.max(0, p)), behavior: "instant" });
      if (beyond > 0) {
        pull ??= makePull(arrows, box, side);
        pull.side = side;
      }
      if (pull) {
        pull.settleFrom = null;
        pull.raw = beyond;
        render(pull);
      }
    }

    function stepGlide(time) {
      glideFrame = null;
      const state = glide;
      if (!state) return;
      const dt = Math.min(64, time - (state.last ?? time - 16));
      state.last = time;
      const left = state.to - state.p;
      // Past the end the last pixel of the approach is too slow to see, so the
      // spring takes over a little earlier there.
      const done = Math.abs(left) < (state.p < 0 || state.p > state.max ? 1.5 : 0.5);
      state.p = done ? state.to : state.p + left * (1 - Math.pow(1 - GLIDE_RATE, dt / 16));
      place(state);
      if (state.p !== state.to) {
        glideFrame = window.requestAnimationFrame(stepGlide);
        return;
      }
      glide = null;
      if (pull?.raw > 0) springBack();
      else if (pull) finish();
    }

    function finish() {
      stopGlide();
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (pull) clear(pull.arrows, pull.thumb, pull.bar, pull.addedActive);
      pull = null;
    }

    function tick(time) {
      frame = null;
      const state = pull;
      if (!state || state.settleFrom === null) return;
      state.t0 ??= time;
      // A critically damped spring released from rest: it eases away from the
      // stretch instead of snapping into motion, and settles without overshoot.
      const w = (7 * (time - state.t0)) / SPRING_MS;
      state.raw = state.settleFrom * (1 + w) * Math.exp(-w);
      if (w >= 7) {
        finish();
        return;
      }
      render(state);
      frame = window.requestAnimationFrame(tick);
    }

    // Input has stopped, so glide the stretch back to the resting position.
    function springBack() {
      const state = pull;
      if (!state) return;
      state.settleFrom = state.raw;
      state.t0 = null;
      frame ??= window.requestAnimationFrame(tick);
    }

    function makePull(arrows, box, side) {
      return {
        arrows,
        box,
        side,
        raw: 0,
        max: Math.min(STRETCH_CAP, box.clientHeight / 3),
        bar: null,
        thumb: null,
        addedActive: false,
        settleFrom: null,
        t0: null,
      };
    }

    function pixelsOf(event, box) {
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * LINE_PX;
      if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * box.clientHeight;
      return event.deltaY;
    }

    function onWheel(event) {
      if (!enabled() || event.ctrlKey || toolbox.hasAttribute("movingtab")) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const arrows = event.target.closest?.(".workspace-arrowscrollbox");
      const box = arrows?.shadowRoot?.querySelector("scrollbox");
      if (!box) return;
      const dy = pixelsOf(event, box);
      if (!dy) return;
      const max = box.scrollHeight - box.clientHeight;
      if (max <= 1) return;
      if (pull && pull.arrows !== arrows) finish();

      const now = window.performance.now();
      if (!gesture || gesture.box !== box || now - gesture.last > GESTURE_MS) {
        gesture = { box, target: box.scrollTop, last: now };
      }
      gesture.last = now;
      // A glide is running: every further event moves its destination, either way.
      if (glide && glide.box === box) {
        event.preventDefault();
        glide.to += dy;
        gesture.target = Math.min(glide.max, Math.max(0, glide.to));
        glide.to = reach(glide);
        return;
      }

      // The destination is an estimate: Gecko can scroll further than the event
      // distance, so the list may already be at the edge before the estimate gets there.
      const next = gesture.target + dy;
      const atEdge = dy < 0 ? box.scrollTop <= 0 : box.scrollTop >= max - 1;
      const crosses = dy < 0 ? next < 0 : next > max;
      const stretched = pull?.arrows === arrows && pull.raw > 0;
      if (!atEdge && !crosses && !stretched) {
        // The destination is still inside the list, so Gecko scrolls there.
        gesture.target = next;
        return;
      }

      // The gesture runs past the end, pushes on from it, or pulls back from a
      // stretch. Glide from where the list is shown now (the stretch counts as a
      // position past the end), so scrolling and stretching are one motion.
      event.preventDefault();
      const from = stretched
        ? (pull.side === "top" ? -pull.raw : max + pull.raw)
        : box.scrollTop;
      // Stop Gecko's smooth scroll and any spring-back where they are.
      if (!stretched && !atEdge) box.scrollTo({ top: from, behavior: "instant" });
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      const ahead = stretched || atEdge ? from
        : dy > 0 ? Math.max(gesture.target, from) : Math.min(gesture.target, from);
      glide = { arrows, box, max, p: from, to: ahead + dy, last: null };
      glide.to = reach(glide);
      gesture.target = Math.min(max, Math.max(0, glide.to));
      glideFrame ??= window.requestAnimationFrame(stepGlide);
    }

    // The pointer's height in CSS pixels, from the last pointer position the window
    // saw. Unlike mousemove, this keeps updating during a native thumb drag.
    function pointerY() {
      const x = {};
      const y = {};
      window.windowUtils.getLastOverWindowPointerLocationInCSSPixels(x, y);
      return y.value;
    }

    // A press on a tab list's thumb. Gecko still runs the native drag, so the list
    // scrolls as usual, and the page adds the stretch while the press lasts.
    // Track clicks and presses on other parts of the scrollbar stay native.
    function onThumbDown(event) {
      if (event.button !== 0 || !enabled() || event.originalTarget == null) return;
      let found = null;
      for (const arrows of toolbox.querySelectorAll(".workspace-arrowscrollbox")) {
        const parts = barOf(arrows);
        if (parts.thumb && parts.thumb === event.originalTarget) {
          found = { arrows, ...parts };
          break;
        }
      }
      if (!found) return;
      const box = found.arrows.shadowRoot?.querySelector("scrollbox");
      const scrollable = box ? box.scrollHeight - box.clientHeight : 0;
      if (scrollable <= 1) return;
      // Measure with no stretch applied, so the thumb's own scale does not change the travel.
      finish();
      const travel = found.slider.getBoundingClientRect().height - found.thumb.getBoundingClientRect().height;
      if (travel <= 0) return;

      gesture = null;
      drag = {
        arrows: found.arrows,
        box,
        bar: found.bar,
        thumb: found.thumb,
        startY: pointerY(),
        startTop: box.scrollTop,
        scrollable,
        ratio: scrollable / travel,
        addedActive: false,
        thumbActive: false,
      };
      // Gecko shows the scrollbar for the drag, so keep it shown until the press ends.
      if (!found.bar.hasAttribute("active")) {
        found.bar.setAttribute("active", "");
        drag.addedActive = true;
      }
      if (!found.thumb.hasAttribute("active")) {
        found.thumb.setAttribute("active", "");
        drag.thumbActive = true;
      }
      window.addEventListener("mouseup", endDrag, true);
      window.addEventListener("blur", endDrag);
      dragFrame = window.requestAnimationFrame(trackDrag);
    }

    // Each frame, read the pointer and follow it. Whatever the pointer goes past
    // the end of the track is the stretch, measured in pointer pixels so it tracks the hand.
    function trackDrag() {
      dragFrame = null;
      if (!drag) return;
      if (!window.windowUtils.isMouseDown) {
        endDrag();
        return;
      }
      const { arrows, box, scrollable, ratio } = drag;
      // Gecko's own drag scrolls the list, so only the part past the end is measured
      // here, and only once the list has actually reached that end.
      const wanted = drag.startTop + (pointerY() - drag.startY) * ratio;
      const side = wanted < 0 ? "top" : "bottom";
      const atEdge = side === "top" ? box.scrollTop <= 0 : box.scrollTop >= scrollable - 1;
      const beyond = !atEdge ? 0 : wanted < 0 ? -wanted : Math.max(0, wanted - scrollable);
      if (beyond > 0) {
        pull ??= makePull(arrows, box, side);
        pull.side = side;
        pull.raw = beyond / ratio;
      } else if (pull) {
        pull.raw = 0;
      }
      if (pull) {
        pull.settleFrom = null;
        render(pull);
      }
      dragFrame = window.requestAnimationFrame(trackDrag);
    }

    // The press ended, or the window lost focus: drop the drag and spring any stretch back.
    function endDrag() {
      if (!drag) return;
      if (dragFrame !== null) window.cancelAnimationFrame(dragFrame);
      dragFrame = null;
      window.removeEventListener("mouseup", endDrag, true);
      window.removeEventListener("blur", endDrag);
      if (drag.addedActive) drag.bar.removeAttribute("active");
      if (drag.thumbActive) drag.thumb.removeAttribute("active");
      drag = null;
      springBack();
    }

    // Wheel events are cancelled while stretching, so the listener must not be passive.
    toolbox.addEventListener("wheel", onWheel, { capture: true });
    toolbox.addEventListener("mousedown", onThumbDown, { capture: true });

    // Turning the setting off, or reduced motion on, drops any stretch at once.
    const prefObserver = {
      observe() {
        if (!enabled()) {
          endDrag();
          finish();
        }
      },
    };
    Services.prefs.addObserver(PREF, prefObserver);
    Services.prefs.addObserver(REDUCE_PREF, prefObserver);

    return {
      destroy() {
        toolbox.removeEventListener("wheel", onWheel, { capture: true });
        toolbox.removeEventListener("mousedown", onThumbDown, { capture: true });
        Services.prefs.removeObserver(PREF, prefObserver);
        Services.prefs.removeObserver(REDUCE_PREF, prefObserver);
        endDrag();
        finish();
        gesture = null;
        for (const arrows of toolbox.querySelectorAll(".workspace-arrowscrollbox")) clear(arrows, null, null, false);
      },
    };
  },
};
