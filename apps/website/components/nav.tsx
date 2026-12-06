import { DOWNLOAD, GITHUB } from '@/lib/content';
import { DownloadIcon, GitHubIcon, Mark } from './icons';

const links = [
  { href: '#compare', label: 'Before & after' },
  { href: '#features', label: 'Features' },
  { href: '#versions', label: 'Zen versions' },
  { href: '#install', label: 'Install' },
];

export function Nav({ stars }: { stars: number | null }) {
  return (
    <header className="fixed inset-x-[10px] top-[14px] z-50 flex flex-col items-center md:top-[28px]">
      <nav aria-label="Primary" className="hidden h-[52px] w-max items-center gap-[20px] rounded-[30px] border border-black/8 bg-white/95 px-[16px] shadow-nav backdrop-blur-xl md:flex">
        <a className="flex items-center" href="#top" aria-label="Zennia home">
          <Mark size={30} />
        </a>
        <ul className="flex items-center gap-[20px]">
          {links.map(link => (
            <li key={link.href}>
              <a className="text-[16px] text-black/85 transition-opacity hover:opacity-60" href={link.href}>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
        <span className="h-[20px] w-px bg-black/10" />
        <a href={GITHUB} target="_blank" rel="noreferrer" className="flex items-center gap-[7px] text-[15px] text-black/85 transition-opacity hover:opacity-60">
          <GitHubIcon size={19} />
          <span className="sr-only">Zennia on GitHub</span>
          {stars !== null && (
            <span className="tabular-nums">
              <span className="text-black/45">★ </span>
              {stars}
              <span className="sr-only"> stars</span>
            </span>
          )}
        </a>
        <a className="-mr-[9px] flex h-[36px] items-center gap-[7px] rounded-full bg-[#2848e0] px-[16px] text-[15px] text-white transition-colors hover:bg-[#1f3bc4]" href={DOWNLOAD}>
          <DownloadIcon size={16} strokeWidth={2.2} />
          Download
        </a>
      </nav>

      {/* Phone layout: name on the left, a disclosure menu on the right. */}
      <details className="group w-full md:hidden">
        <summary className="flex h-[52px] w-full cursor-pointer list-none items-center justify-between rounded-[30px] border border-black/8 bg-white/95 px-[20px] shadow-nav backdrop-blur-xl [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <Mark size={26} />
            <span className="font-serif text-[26px] leading-none tracking-[-0.02em]">Zennia</span>
          </span>
          <span className="flex size-9 flex-col items-center justify-center gap-[5px]" aria-label="Menu">
            <span className="h-[1.5px] w-[18px] bg-black transition-transform group-open:translate-y-[3.25px] group-open:rotate-45" />
            <span className="h-[1.5px] w-[18px] bg-black transition-transform group-open:-translate-y-[3.25px] group-open:-rotate-45" />
          </span>
        </summary>
        <div className="mt-2 flex flex-col gap-1 rounded-[24px] border border-black/8 bg-white/95 p-3 shadow-nav backdrop-blur-xl">
          {links.map(link => (
            <a key={link.href} href={link.href} className="rounded-[14px] px-4 py-3 text-[17px] text-black/85 hover:bg-black/5">
              {link.label}
            </a>
          ))}
          <a href={GITHUB} className="rounded-[14px] px-4 py-3 text-[17px] text-black/85 hover:bg-black/5">GitHub</a>
          <a href={DOWNLOAD} className="mt-1 flex h-[46px] items-center justify-center gap-2 rounded-full bg-[#2848e0] text-[16px] text-white">
            <DownloadIcon size={16} /> Download
          </a>
        </div>
      </details>
    </header>
  );
}
