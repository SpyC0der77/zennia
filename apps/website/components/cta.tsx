import { DOWNLOAD } from '@/lib/content';
import { StickyDrop } from './sticky-drop';

export function DownloadButton({ className = '', label = 'Download Zennia for free' }: { className?: string; label?: string }) {
  return (
    <a
      href={DOWNLOAD}
      className={`pointer-events-auto inline-flex h-[50px] w-full max-w-[443px] items-center justify-center gap-3 rounded-full bg-black px-6 text-[18px] text-white transition-colors hover:bg-[#424242] active:translate-y-px ${className}`}
    >
      {label}
    </a>
  );
}

/** On narrow screens the download button and note sit under the hero. */
export function StickyCta({ note }: { note: string }) {
  return (
    <div className="pointer-events-none relative z-40 h-[160px] lg:hidden">
      <div className="flex flex-col items-center gap-[18px] px-6 pt-[8px]">
        <DownloadButton className="shadow-[0_10px_30px_-10px_rgb(0_0_0/0.45)]" />
        <p className="text-center text-[14px] leading-[1.2] text-black/50">{note}</p>
      </div>
    </div>
  );
}

/**
 * Follows the reader down the page on wide screens. It is placed at the end of the page,
 * inside the closing arc, and sticks 24px above the bottom edge of the screen until it
 * reaches that spot. Sticking by `bottom` keeps it on the real bottom edge in browsers
 * whose toolbars grow and shrink while scrolling (iPad Safari); viewport units lag there.
 * StickyDrop lifts it at the very top, beside the hero. The negative top margin and the
 * bottom margin keep its resting spot 140px above the end of the page.
 */
export function FloatingCta() {
  return (
    <div className="pointer-events-none sticky bottom-[24px] z-40 -mt-[140px] mb-[90px] hidden h-[50px] lg:block">
      <StickyDrop>
        <div className="flex justify-center px-6">
          <DownloadButton className="shadow-[0_10px_30px_-10px_rgb(0_0_0/0.45)]" />
        </div>
      </StickyDrop>
    </div>
  );
}

export function ClosingCta({ note }: { note: string }) {
  return (
    <section className="relative">
      <h2 className="h2-display mx-auto mt-[64px] mb-[24px] max-w-[760px] px-[20px] text-center text-black md:px-0 lg:mt-[150px] lg:mb-[100px]">
        Ready for a calmer sidebar?
      </h2>
      <div className="relative h-[320px] overflow-hidden lg:h-[300px]">
        <p className="absolute inset-x-0 top-[228px] z-10 hidden text-center text-[14px] leading-[1.2] text-black/50 lg:block">{note}</p>
        <div className="absolute top-[60px] left-1/2 aspect-[2034/978] w-[220vw] -translate-x-1/2 rounded-[50%] bg-gradient-to-b from-[#eef1ff] via-[#dde3ff] to-[#b4c0ff] shadow-[0_0_70px_24px_#dfe5ff] blur-[2px] md:w-[max(154vw,1800px)] lg:top-[160px] lg:w-[max(141vw,1400px)]" />
        <div className="absolute inset-x-0 top-[116px] flex justify-center lg:hidden">
          <div className="flex w-full flex-col items-center gap-[18px] px-6">
            <DownloadButton />
            <p className="text-center text-[14px] leading-[1.2] text-black/50">{note}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
