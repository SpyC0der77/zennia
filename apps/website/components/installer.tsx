import { DOWNLOAD, GITHUB } from '@/lib/content';
import Image from 'next/image';
import { ArrowRight } from './icons';

// Real installer windows (artifacts/website/capture-installer.cjs), 1100x821 at 2x.
const screens = [
  { file: 'installer-browser', alt: 'Installer step 1 of 3: choose your browser, with the detected Zen installation selected', className: 'hidden lg:block' },
  { file: 'installer-review', alt: 'Installer step 3 of 3: ready to install, listing the browser and profile', className: '' },
  { file: 'installer-done', alt: 'Installer finished: You are all set, with an Open Zen button', className: 'hidden md:block' },
];

export function Installer() {
  return (
    <section id="install" className="mx-auto my-[56px] w-full max-w-[1440px] scroll-mt-24 px-[16px] md:my-[120px] md:px-[10px]">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col items-center text-center">
        <p className="caption text-black/50">The installer</p>
        <h2 className="h2-display mt-[16px] max-w-[16ch]">Three steps, and nothing else touched</h2>
        <p className="mt-[20px] max-w-[760px] text-[17px] leading-[1.65] text-black/65 md:text-[20px]">
          Pick your Zen folder and profile, close Zen and click Install. Every file is recorded in a receipt, so Remove puts Zen back exactly as it
          was. Zennia never closes your browser, imports private data or changes your default browser.
        </p>
        <div className="mt-[28px] flex flex-wrap items-center justify-center gap-[18px]">
          <a href={DOWNLOAD} className="inline-flex h-[50px] items-center rounded-full bg-black px-[26px] text-[17px] text-white transition-colors hover:bg-[#424242]">
            Download the installer
          </a>
          <a href={`${GITHUB}#command-line`} className="group inline-flex items-center gap-2 rounded-full bg-black/[0.05] px-[20px] py-[7px] text-[16px] text-black/80 transition-colors hover:bg-black/[0.09]">
            Use the command line
            <ArrowRight size={16} className="transition-transform duration-300 group-hover:translate-x-[6px]" />
          </a>
        </div>

        <div className="mt-[56px] grid w-full gap-[20px] md:grid-cols-2 lg:grid-cols-3">
          {screens.map(screen => (
            <Image
              key={screen.file}
              src={`/product/${screen.file}.png`}
              width={2200}
              height={1642}
              sizes="(min-width: 1024px) 390px, (min-width: 768px) 50vw, 100vw"
              alt={screen.alt}
              className={`h-auto w-full rounded-[12px] border border-black/10 shadow-[0_24px_50px_-24px_rgb(10_20_60/0.35)] ${screen.className}`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
