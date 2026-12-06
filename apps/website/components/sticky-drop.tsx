'use client';

import { useEffect, useRef, type ReactNode } from 'react';

// How much higher the button sits at the very top of the page, where it belongs to the hero.
const LIFT = 66;
// Scroll distance over which it settles to its lower reading position.
const RAMP = 240;

/**
 * The sticky download button sits low in the viewport (StickyCta's sticky offset) for the
 * whole page. Only at the very top is it lifted to line up with the hero; it settles as soon
 * as the reader scrolls. At the very bottom the closing arc ends the sticky box, so the
 * button comes to rest there on its own.
 */
export function StickyDrop({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const inner = ref.current;
    if (!inner) return;
    const wide = window.matchMedia('(min-width: 1024px)');
    let frame = 0;
    const update = () => {
      frame = 0;
      const lift = wide.matches ? LIFT * Math.max(0, 1 - window.scrollY / RAMP) : 0;
      inner.style.transform = lift ? `translateY(-${lift.toFixed(1)}px)` : '';
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // Capture, so a scroll on any scroller updates the button.
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    wide.addEventListener('change', schedule);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      wide.removeEventListener('change', schedule);
    };
  }, []);

  return <div ref={ref}>{children}</div>;
}
