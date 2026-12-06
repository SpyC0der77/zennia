'use client';

import { useState } from 'react';
import { ArrowRight, Mark } from './icons';

const GITHUB = 'https://github.com/SpyC0der77/zennia';

const modes = {
  Report: {
    links: [
      ['Report a bug', `${GITHUB}/issues/new`],
      ['Request a Zen version', `${GITHUB}/issues?q=label%3Azen-version`],
      ['Suggest a feature', `${GITHUB}/issues/new`],
      ['Star on GitHub', GITHUB],
      ['Try the beta', `${GITHUB}/releases`],
    ],
    note: ['Testers.', 'Beta builds ship first. Choose the Beta track in Settings → Updates to get them as they land.'],
  },
  Build: {
    links: [
      ['Read the code', GITHUB],
      ['Code structure', `${GITHUB}/blob/main/apps/installer/dev/CODE-STRUCTURE.md`],
      ['Zen versions guide', `${GITHUB}/blob/main/apps/installer/dev/ZEN-VERSIONS.md`],
      ['Open a pull request', `${GITHUB}/pulls`],
      ['Fork', `${GITHUB}/fork`],
    ],
    note: ['Builders.', 'Clone the repository, run pnpm install, then pnpm test. The installer and this website live side by side in one workspace.'],
  },
} as const;

type Mode = keyof typeof modes;

export function Contribute({ release, highlights }: { release: string; highlights: string[] }) {
  const [mode, setMode] = useState<Mode>('Report');
  const current = modes[mode];

  return (
    <section className="mx-auto my-[56px] w-full max-w-[1440px] px-[10px] md:my-[120px]">
      <div className="bg-grain relative overflow-hidden rounded-[28px] bg-[#1a2fa8] text-white md:rounded-[40px]">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute top-[-20%] right-[-10%] h-[90%] w-[60%] rounded-[50%] bg-[#4c6dff]/60 blur-[90px]" />
          <div className="absolute bottom-[-30%] left-[-10%] h-[70%] w-[55%] rounded-[50%] bg-[#0d1d86]/80 blur-[80px]" />
          <div className="absolute top-[30%] right-[20%] h-[40%] w-[30%] rounded-[50%] bg-[#6f8cff]/40 blur-[70px]" />
        </div>

        <div className="relative grid gap-[56px] px-[24px] py-[56px] md:px-[80px] md:py-[104px] lg:grid-cols-[1fr_520px] lg:gap-[40px]">
          <div>
            <p className="caption flex items-center gap-[10px] text-white/85">
              <span className="h-[8px] w-[16px] rounded-full bg-sun" /> Contribute
            </p>
            <h2 className="mt-[20px] font-serif text-[52px] leading-[0.98] tracking-[-0.035em] md:text-[84px]">Help shape the next release.</h2>
            <p className="mt-[24px] max-w-[470px] text-[17px] leading-[1.55] text-white/80 md:text-[18px]">
              Zennia is built in the open, one Zen release at a time. Every issue, beta test and pull request decides what the next version fixes.
            </p>

            <div role="group" aria-label="How to help" className="mt-[44px] inline-flex rounded-full border border-white/20 bg-white/[0.06] p-[4px]">
              {(Object.keys(modes) as Mode[]).map(m => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded-full px-[12px] py-[7px] text-[15px] transition-colors ${mode === m ? 'bg-white text-[#1a2fa8]' : 'text-white/85 hover:text-white'}`}
                >
                  {m}
                </button>
              ))}
            </div>

            <ul className="mt-[16px] flex flex-wrap gap-[10px]">
              {current.links.map(([label, href], i) => (
                <li key={label}>
                  <a
                    href={href}
                    className={`flex h-[48px] items-center rounded-full border px-[18px] text-[16px] transition-colors ${i === 1 ? 'border-transparent bg-sun font-medium text-[#1b1a14] shadow-[0_10px_24px_-10px_rgb(245_197_66/0.9)]' : 'border-white/20 bg-white/[0.06] text-white hover:bg-white/[0.12]'}`}
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>

            <p className="mt-[24px] max-w-[470px] text-[15px] leading-[1.5] text-white/80">
              <strong className="font-semibold text-white">{current.note[0]}</strong> {current.note[1]}
            </p>
            <a href={`${GITHUB}/blob/main/CHANGES.md`} className="group mt-[24px] inline-flex items-center gap-2 text-[16px] text-white/85 hover:text-white">
              What changed recently
              <ArrowRight size={16} className="transition-transform duration-300 group-hover:translate-x-[6px]" />
            </a>
          </div>

          <div className="relative mx-auto w-full max-w-[460px] self-center lg:mt-[60px]">
            <div className="relative rotate-[3deg] rounded-[22px] bg-[#fbfaf7] px-[28px] pt-[30px] pb-[34px] text-[#1b1a14] shadow-[0_40px_80px_-24px_rgb(5_10_60/0.65)] md:px-[40px]">
              <div className="flex items-start justify-between pl-[54px]">
                <span className="font-mono text-[11px] tracking-[0.12em] text-black/55 uppercase">Release notes</span>
                <span className="font-mono text-[11px] text-black/55">Zennia {release}</span>
              </div>
              <div className="mt-[20px] flex flex-col gap-[9px]">
                <span className="h-[10px] w-[88%] rounded-full bg-black/[0.06]" />
                <span className="h-[10px] w-[60%] rounded-full bg-black/[0.06]" />
              </div>
              <ul className="mt-[22px] space-y-[10px] text-[14px] leading-[1.45] text-black/75">
                {highlights.map(h => (
                  <li key={h} className="flex gap-[8px]">
                    <span className="mt-[7px] size-[6px] shrink-0 rounded-full bg-hero" />
                    {h}
                  </li>
                ))}
              </ul>
              <p className="mt-[22px] text-center text-[16px] leading-[1.45] text-black/80">
                Thanks to everyone who filed issues and tested betas, and{' '}
                <mark className="rounded-[6px] bg-sun px-[5px] text-[#1b1a14]">you</mark>.
              </p>
              <div className="mt-[22px] flex flex-col gap-[9px]">
                <span className="h-[10px] w-full rounded-full bg-black/[0.06]" />
                <span className="h-[10px] w-[64%] rounded-full bg-black/[0.06]" />
              </div>
            </div>
            <span className="absolute top-[-30px] left-[-18px] flex size-[78px] rotate-[-12deg] items-center justify-center rounded-[22px] bg-white shadow-[0_14px_30px_-10px_rgb(6_14_70/0.6)] ring-[5px] ring-white/40">
              <Mark size={54} />
            </span>
            <span className="absolute -right-[8px] -bottom-[40px] flex size-[116px] rotate-[-8deg] animate-stamp flex-col items-center justify-center rounded-full border-[3px] border-dashed border-white/50 bg-night text-center text-white shadow-[0_14px_30px_-10px_rgb(6_14_70/0.6)] md:-right-[30px] md:size-[132px]">
              <span className="font-serif text-[24px] leading-none tracking-[-0.02em] md:text-[27px]">Beta</span>
              <span className="mt-[6px] max-w-[78%] font-mono text-[10px] leading-[13px] tracking-[0.06em] text-white/70 uppercase">ships first</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
