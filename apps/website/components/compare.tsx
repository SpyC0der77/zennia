'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';

const WIDTH = 2464;
const HEIGHT = 1544;

// Each view is a pair captured from the same development Zen with and without Zennia
// (artifacts/website/capture-site.py), with the same tabs, page and window size.
const VIEWS = [
  {
    label: 'Window',
    before: '/product/stock-zen-v2.png',
    after: '/product/zennia-v2.png',
    beforeAlt: 'Stock Zen in the Windows system font, with GitHub, Gmail, Calendar, Figma, MDN, Wikipedia, Spotify and YouTube tabs and Settings open',
    afterAlt: 'Zen with Zennia: the same tabs and Settings page in a lavender sidebar, all in SF Pro',
  },
  {
    label: 'Dark mode',
    before: '/product/compare-dark-before.png',
    after: '/product/compare-dark-after.png',
    beforeAlt: 'Stock Zen in dark mode, with a grey sidebar beside the dark Settings page',
    afterAlt: 'Zen with Zennia in dark mode, with a deep purple sidebar beside the dark Settings page',
  },
  {
    label: 'Address bar',
    before: '/product/compare-address-before.png',
    after: '/product/compare-address-after.png',
    beforeAlt: 'Stock Zen with "zen browser" typed into its dark floating address bar and search suggestions below',
    afterAlt: 'Zen with Zennia with "zen browser" typed into a light, centered address bar with the same search suggestions',
  },
  {
    label: 'Library',
    before: '/product/compare-library-before.png',
    after: '/product/compare-library-after.png',
    beforeAlt: "Stock Zen's library open on Spaces, listing the space's tabs on a grey panel",
    afterAlt: "Zen's library with Zennia, open on Spaces, listing the same tabs on a lavender panel",
  },
] as const;

/** Stock Zen and Zen with Zennia, same tabs and page, split by a draggable handle. Tabs below switch the view. */
export function Compare() {
  const [split, setSplit] = useState(50);
  const [view, setView] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const moveTo = (clientX: number) => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    setSplit(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  };

  return (
    <section id="compare" className="mx-auto my-[56px] w-full max-w-[1440px] scroll-mt-24 px-[16px] md:my-[120px] md:px-[10px]">
      <div className="mx-auto w-full max-w-[1200px]">
        <div className="flex flex-col items-center text-center">
          <p className="caption text-black/50">Before and after</p>
          <h2 className="h2-display mt-[16px] max-w-[20ch]">Same Zen, same tabs</h2>
          <p className="mt-[16px] max-w-[52ch] text-[16px] leading-[1.55] text-black/60 md:text-[17px]">
            Drag the handle. On the left is Zen as it ships; on the right, the same window with Zennia installed. Your tabs, spaces and
            settings stay where they are.
          </p>
        </div>

        <div
          ref={frame}
          className="relative mx-auto mt-[32px] max-w-[1100px] cursor-ew-resize touch-pan-y overflow-hidden rounded-[14px] bg-[#dfdcf7] shadow-mock select-none md:mt-[56px]"
          onPointerDown={event => {
            dragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            moveTo(event.clientX);
          }}
          onPointerMove={event => dragging.current && moveTo(event.clientX)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          {/* Every view's pair is stacked and loaded up front, so switching tabs never shows a half-loaded image. */}
          <div className="grid">
            {VIEWS.map((item, i) => (
              <Image
                key={item.after}
                src={item.after}
                width={WIDTH}
                height={HEIGHT}
                sizes="(min-width: 1120px) 1100px, 100vw"
                alt={view === i ? item.afterAlt : ''}
                aria-hidden={view !== i}
                loading="eager"
                className={`pointer-events-none col-start-1 row-start-1 block h-auto w-full ${view === i ? '' : 'invisible'}`}
                draggable={false}
              />
            ))}
          </div>
          <div className="absolute inset-0 grid" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
            {VIEWS.map((item, i) => (
              <Image
                key={item.before}
                src={item.before}
                width={WIDTH}
                height={HEIGHT}
                sizes="(min-width: 1120px) 1100px, 100vw"
                alt={view === i ? item.beforeAlt : ''}
                aria-hidden={view !== i}
                loading="eager"
                className={`pointer-events-none col-start-1 row-start-1 block h-auto w-full ${view === i ? '' : 'invisible'}`}
                draggable={false}
              />
            ))}
          </div>

          <span className="pointer-events-none absolute top-[14px] left-[14px] rounded-full bg-black/70 px-[12px] py-[5px] text-[13px] text-white backdrop-blur">
            Zen
          </span>
          <span className="pointer-events-none absolute top-[14px] right-[14px] rounded-full bg-hero px-[12px] py-[5px] text-[13px] text-white">
            Zen + Zennia
          </span>

          <div className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.08)]" style={{ left: `${split}%` }}>
            <span className="absolute top-1/2 left-1/2 flex size-[40px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black/70 shadow-nav">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />
              </svg>
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(split)}
            onChange={event => setSplit(Number(event.target.value))}
            aria-label="Compare stock Zen with Zennia"
            className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            onPointerDown={event => event.preventDefault()}
          />
        </div>

        <div className="mt-[20px] flex justify-center">
          <div role="tablist" aria-label="Compare view" className="flex max-w-full gap-[4px] overflow-x-auto rounded-full bg-black/[0.05] p-[4px]">
            {VIEWS.map((item, i) => (
              <button
                key={item.label}
                type="button"
                role="tab"
                aria-selected={view === i}
                onClick={() => setView(i)}
                className={`shrink-0 rounded-full px-[16px] py-[7px] text-[14px] whitespace-nowrap transition-colors ${
                  view === i ? 'bg-white text-black shadow-[0_1px_3px_rgb(0_0_0/0.12)]' : 'text-black/55 hover:text-black'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
