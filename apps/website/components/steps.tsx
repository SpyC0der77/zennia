'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

const steps = [
  {
    title: 'Give every project its own space',
    body: "Work, side projects and reading each keep their own pinned tabs, folders and colour. Zennia keeps Zen's native spaces and dresses them in a lavender sidebar that starts at 264px and resizes by dragging.",
    image: '/product/spaces-v2.png',
    size: [2464, 1544],
    alt: "Zen's library open on Spaces, showing the Work space's Project folder and tabs beside a Personal space",
  },
  {
    title: 'Type where you want to go',
    body: "The address bar opens in the middle of the window with Zen's own suggestions. Type Archive, Downloads, Split View or Toggle Sidebar and run the command with Enter.",
    image: '/product/commands-v2.png',
    size: [2464, 1544],
    alt: 'The centered command bar with "archive" typed, offering a Google search and the Open Archive command',
  },
  {
    title: 'Keep downloads within reach',
    body: 'Open the downloads menu from the sidebar to open a file, reveal it in its folder, or pause and cancel a transfer. Private windows keep their own download list.',
    // A skinny menu, so it shows three sidebars side by side, each in its own appearance with its own files.
    panels: [
      { image: '/product/sidebar-downloads-light.png', alt: 'The downloads menu in the light lavender sidebar of a Work space, with a paused zip, a failed invoice and recent images' },
      { image: '/product/sidebar-downloads-dark.png', alt: 'The downloads menu in the dark sidebar of a Personal space, with a paused trip video and cancelled ferry tickets' },
      { image: '/product/sidebar-downloads-forest.png', alt: 'The downloads menu in a green sidebar of a Band space, with an album zip downloading and a paused rehearsal video' },
    ],
    size: [516, 1191],
  },
] as const;

export function Steps() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries)
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    refs.current.forEach(el => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <section className="mx-auto my-[56px] w-full max-w-[1440px] px-[16px] md:my-[120px] md:px-[10px]">
      <div className="mx-auto w-full max-w-[1200px]">
        <h2 className="h2-display mx-auto max-w-[20ch] text-center">Zennia keeps your tabs in their place</h2>

        <div className="mt-[48px] grid gap-[48px] md:mt-[110px] lg:grid-cols-[340px_1fr] lg:gap-[30px]">
          <ol className="hidden self-start lg:sticky lg:top-[calc(50svh-170px)] lg:flex lg:flex-col lg:gap-[40px]">
            {steps.map((step, i) => (
              <li key={step.title} className={`border-l-2 pl-[22px] transition-colors duration-500 ${active === i ? 'border-black' : 'border-transparent'}`}>
                <button type="button" onClick={() => refs.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className="text-left">
                  <span className="font-mono text-[11px] tracking-[0.08em] text-black/50">{String(i + 1).padStart(2, '0')}</span>
                  <span className={`mt-[6px] block font-serif text-[22px] leading-[1.2] tracking-[-0.02em] transition-colors duration-500 ${active === i ? 'text-black' : 'text-black/30'}`}>
                    {step.title}
                  </span>
                </button>
                <div className={`grid transition-[grid-template-rows,opacity] duration-500 ${active === i ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                  <p className="overflow-hidden pt-[10px] text-[16px] leading-[1.6] text-black/70">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="flex flex-col gap-[56px] lg:gap-[140px] lg:pl-[40px]">
            {steps.map((step, i) => (
              <div key={step.title} ref={el => { refs.current[i] = el; }} data-index={i}>
                <div className="mb-[18px] lg:hidden">
                  <span className="font-mono text-[11px] tracking-[0.08em] text-black/50">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="mt-[4px] font-serif text-[24px] leading-[1.2] tracking-[-0.02em]">{step.title}</h3>
                  <p className="mt-[8px] text-[16px] leading-[1.6] text-black/70">{step.body}</p>
                </div>
                {'panels' in step ? (
                  <div className="flex aspect-[2464/1544] items-center justify-center gap-[3%] px-[4%]">
                    {step.panels.map((panel, p) => (
                      <div key={panel.image} className={`w-[30%] overflow-hidden rounded-[14px] border-[0.5px] border-black/15 shadow-mock ${p === 1 ? '-translate-y-[5%]' : 'translate-y-[3%]'}`}>
                        <Image src={panel.image} width={step.size[0]} height={step.size[1]} alt={panel.alt} sizes="(min-width: 1024px) 230px, 30vw" className="h-auto w-full" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-[16px] border-[0.5px] border-black/15 bg-white shadow-mock">
                    <Image src={step.image} width={step.size[0]} height={step.size[1]} alt={step.alt} sizes="(min-width: 1024px) 760px, 100vw" className="h-auto w-full" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
