import { GITHUB } from '@/lib/content';
import { ArrowRight } from './icons';

const toggles: [string, boolean][] = [
  ['Telemetry', false],
  ['Account required', false],
  ["Edits to Zen's own files", false],
  ['Default-browser changes', false],
  ['Install receipts', true],
  ['Checksum-verified updates', true],
  ['Reduced motion respected', true],
  ['Source on GitHub', true],
];

function Chip({ label, on }: { label: string; on: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-[12px] rounded-full bg-black/[0.04] py-[6px] pr-[8px] pl-[14px] text-[15px] whitespace-nowrap text-black/80">
      <span className={`size-[9px] rounded-full ${on ? 'bg-toggle-on' : 'bg-toggle-off'}`} />
      {label}
      <span className="rounded-[5px] bg-white px-[8px] py-[1px] text-[12px] text-black/70 shadow-[0_1px_0_rgb(0_0_0/0.06)]">{on ? 'On' : 'Off'}</span>
    </span>
  );
}

export function Local() {
  const row = toggles.map(([label, on]) => <Chip key={label} label={label} on={on} />);
  return (
    <section className="mx-auto my-[56px] w-full max-w-[1440px] px-[16px] md:my-[120px] md:px-[10px]">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col items-center overflow-hidden rounded-[12px] border border-dashed border-black/25 px-0 py-[56px] text-center md:py-[70px]">
        <h2 className="sr-only">Yours alone, in your profile</h2>
        <p aria-hidden className="h2-display">Yours alone</p>
        <div className="relative my-[22px] w-full overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
          <div className="flex w-max animate-marquee gap-[18px] hover:[animation-play-state:paused]">
            <div className="flex gap-[18px]">{row}</div>
            <div className="flex gap-[18px]" aria-hidden>
              {row}
            </div>
          </div>
        </div>
        <p aria-hidden className="h2-display">in your profile</p>
        <div className="mt-[34px] max-w-[700px] space-y-[18px] px-[20px] text-[17px] leading-[1.65] text-black/65 md:text-[20px]">
          <p>
            Zennia has no account, no analytics and no server. It installs into the Zen profile you choose and loads at startup; Zen&apos;s packaged
            source files are never modified.
          </p>
          <p>
            Every installed file is listed in a receipt. Removing the theme checks that nothing was edited since, then puts Zen back the way it was.
          </p>
        </div>
        <a href={`${GITHUB}#installation-details`} className="group mt-[36px] inline-flex items-center gap-2 rounded-full bg-black/[0.05] px-[20px] py-[7px] text-[16px] text-black/80 transition-colors hover:bg-black/[0.09]">
          How installation works
          <ArrowRight size={16} className="transition-transform duration-300 group-hover:translate-x-[6px]" />
        </a>
      </div>
    </section>
  );
}
