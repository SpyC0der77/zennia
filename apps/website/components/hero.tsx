import Image from 'next/image';

export function Hero({ note }: { note: string }) {
  return (
    <section
      id="top"
      className="relative z-[1] -mb-[160px] flex flex-col items-center overflow-hidden bg-hero px-4 pt-[104px] pb-[190px] text-white md:pt-[128px] lg:mb-0 lg:block lg:h-[100svh] lg:min-h-[640px] lg:p-0"
    >
      <div className="bg-grain pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-[-10%] animate-dapple">
          <div className="absolute top-[-10%] left-[-5%] h-[70%] w-[55%] rounded-[45%_55%_50%_50%] bg-hero-deep/70 blur-[70px]" />
          <div className="absolute top-[30%] left-[35%] h-[55%] w-[45%] rounded-[55%_45%_60%_40%] bg-hero-deep/55 blur-[80px]" />
          <div className="absolute top-[-5%] right-[-10%] h-[60%] w-[50%] rounded-[50%_50%_40%_60%] bg-[#6d8bff]/45 blur-[70px]" />
          <div className="absolute bottom-[-10%] left-[10%] h-[50%] w-[60%] rounded-[60%_40%_50%_50%] bg-hero-deep/50 blur-[90px]" />
          <div className="absolute top-[8%] right-[6%] h-[38%] w-[22%] rounded-full bg-[#a9bbff]/40 blur-[60px]" />
        </div>
      </div>

      <h1 className="relative max-w-[22ch] text-center font-sans text-[28px] leading-[1.1] font-medium tracking-[-0.035em] text-balance md:text-[max(28px,2.7vw)] lg:absolute lg:inset-x-0 lg:top-[max(96px,7.8vw)] lg:max-w-none">
        The Arc look for Zen. Free, local and reversible.
      </h1>

      <div className="relative mt-[36px] w-full max-w-[568px] md:mt-[48px] md:max-w-[680px] lg:absolute lg:top-[max(150px,14vw)] lg:left-1/2 lg:mt-0 lg:w-[77.4vw] lg:max-w-none lg:-translate-x-1/2">
        <div className="overflow-hidden rounded-[12px] shadow-window">
          <Image
            src="/product/hero-v3.png"
            width={2464}
            height={1544}
            sizes="(min-width: 1024px) 78vw, (min-width: 768px) 680px, 100vw"
            alt="Zen with Zennia: the lavender sidebar with Gmail, Calendar and GitHub favorites, a Project folder and open tabs, beside Zen's Settings, all in SF Pro"
            className="block h-auto w-full"
            preload
          />
        </div>
      </div>

      {/* Sits under the sticky download button while the page is at the top. */}
      <p className="absolute inset-x-0 bottom-[55px] z-[2] hidden text-center text-[14px] leading-[1.2] text-black/50 lg:block">{note}</p>

      {/* The page's paper colour rises over the bottom of the hero as a wide arc. */}
      <div className="pointer-events-none absolute bottom-[-1px] left-1/2 z-[1] aspect-[2034/978] w-[220vw] translate-y-[78%] -translate-x-1/2 rounded-[50%] bg-background md:w-[max(154vw,1800px)] md:translate-y-[86%] lg:w-[max(141vw,1400px)] lg:translate-y-[83%]" />
    </section>
  );
}
