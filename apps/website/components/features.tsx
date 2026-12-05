import Image from 'next/image';
import { GITHUB } from '@/lib/content';
import { ArrowRight } from './icons';

// Screenshots from a development Zen with Zennia in light mode and SF Pro
// (artifacts/website/capture-features.py). Only the part each card is about stays opaque;
// the rest of the window is transparent, so every image keeps its own shape.
// bleed: shown at real size and running off the card's top or bottom edge, for tall sidebar-shaped images.
type Card = { label: string; text: string; image: readonly [string, number, number]; alt: string; wide?: boolean; bleed?: 'top' | 'bottom' };

const cards: Card[] = [
  { label: 'Spaces', text: 'Create clean lines between work, side projects and reading. Each Zen space keeps its own pinned tabs, folders and colour, in a sidebar that starts at 264px.', image: ['cut-spaces-v2', 1406, 1543], alt: "The library's Spaces view, with Work and Personal spaces side by side", wide: true, bleed: 'top' },
  { label: 'Hover peek', text: "Hide the sidebar with Ctrl+B or ⌘B. Touch the window's edge and it slides back as a rounded overlay.", image: ['cut-peek', 1121, 1524], alt: 'The hidden sidebar sliding back over the page as a rounded overlay', bleed: 'top' },
  { label: 'Command bar', text: 'Run Archive, Downloads, Split View, Unsplit or Toggle Sidebar from the address bar, right beside your search results.', image: ['cut-commands', 1280, 349], alt: 'The command bar with "archive" typed, offering a Google search and the Open Archive command' },
  { label: 'Little Zen', text: 'Links from other apps open in a small window over whatever you were doing. Read it and close it, or press Ctrl+O to move it into a space. Needs Zen 1.25b or later.', image: ['cut-little-v3', 1424, 1032], alt: 'A GitHub page in a small Little Zen window, with the Work container, the address and an Open in Space button in a lavender top bar', wide: true, bleed: 'top' },
  { label: 'Library', text: "The gift button opens Zen's library over the sidebar, with downloads, history and archived tabs in one place.", image: ['cut-library-v2', 836, 1543], alt: "Zen's library open over the sidebar on its Downloads section", wide: true, bleed: 'top' },
  { label: 'Auto-Archive', text: "Tabs you haven't touched in 12 hours close into the Archive. Restore one and its history comes back with it.", image: ['cut-archive-v2', 836, 1543], alt: 'The Archive in the library, listing tabs archived in the last few minutes', bleed: 'top' },
  { label: 'GitHub', text: "Live Folders list your open issues and pull requests, plus review requests, using the GitHub session you're already signed in to.", image: ['cut-github-v2', 528, 1076], alt: 'Pull Requests and Issues live folders in the sidebar, each listing GitHub items', bleed: 'top' },
  { label: 'Presets', text: "Tune the colours and light or dark mode, then save the look as a preset. Export it as JSON to share, or import someone else's and preview it first.", image: ['cut-presets', 1280, 1280], alt: 'Zennia settings on the Presets tab, with Lavender, Ocean, Forest and Sunset previews', wide: true, bleed: 'top' },
  { label: 'Address bar', text: "A centered address bar with Zen's native suggestions, 16px corners and a 180ms entrance. Back, forward and reload sit in the top row.", image: ['cut-address', 1280, 643], alt: 'The centered address bar with "zen browser" typed and Google suggestions below', wide: true },
  { label: 'Updates', text: 'Zennia checks GitHub every six hours, verifies each update and applies it in place. Choose the Beta or Stable track.', image: ['cut-updates', 1280, 622], alt: 'Zennia settings on the Updates tab, with the Stable release track selected' },
];

export function Features() {
  return (
    <section id="features" className="mx-auto my-[56px] w-full max-w-[1440px] scroll-mt-24 px-[16px] md:my-[120px] md:px-[10px]">
      <div className="mx-auto w-full max-w-[1200px]">
        <h2 className="h2-display mx-auto max-w-[14ch] text-center">Built for how you actually browse</h2>
        <div className="mt-[40px] grid gap-[18px] md:mt-[80px] md:grid-cols-12">
          {cards.map(card => (
            <article
              key={card.label}
              className={`flex flex-col overflow-hidden rounded-[12px] border border-black/20 bg-white/30 ${card.wide ? 'md:col-span-7' : 'md:col-span-5'}`}
            >
              <div className="p-[22px] pb-[28px] md:p-[26px] md:pb-[36px]">
                <span className="inline-block rounded-full bg-white px-[12px] py-[5px] font-mono text-[11.5px] tracking-[0.08em] text-black/60 uppercase shadow-nav">
                  {card.label}
                </span>
                <h3 className="mt-[20px] text-[18px] leading-[1.45] text-pretty text-black/70 md:text-[20px]">{card.text}</h3>
              </div>
              {card.bleed ? (
                <div className={`mt-auto flex h-[300px] justify-center overflow-hidden px-[22px] md:h-[360px] md:px-[26px] ${card.bleed === 'bottom' ? 'items-end' : 'items-start'}`}>
                  <Image
                    src={`/product/${card.image[0]}.png`}
                    width={card.image[1]}
                    height={card.image[2]}
                    sizes="(min-width: 768px) 700px, 100vw"
                    alt={card.alt}
                    style={{ width: card.image[1] / 2 }}
                    className="h-auto max-w-full shrink-0 drop-shadow-[0_14px_28px_rgb(20_20_60/0.16)]"
                  />
                </div>
              ) : (
                <div className="mt-auto flex h-[260px] items-center justify-center px-[22px] pb-[26px] md:h-[340px] md:px-[26px] md:pb-[32px]">
                  <Image
                    src={`/product/${card.image[0]}.png`}
                    width={card.image[1]}
                    height={card.image[2]}
                    sizes="(min-width: 768px) 640px, 100vw"
                    alt={card.alt}
                    className="max-h-full w-auto max-w-full object-contain drop-shadow-[0_14px_28px_rgb(20_20_60/0.16)]"
                  />
                </div>
              )}
            </article>
          ))}
        </div>
        <div className="mt-[28px] flex justify-center">
          <a href={`${GITHUB}#features`} className="group inline-flex items-center gap-2 rounded-full bg-black/[0.05] px-[20px] py-[7px] text-[16px] text-black/80 transition-colors hover:bg-black/[0.09]">
            See everything Zennia does
            <ArrowRight size={16} className="transition-transform duration-300 group-hover:translate-x-[6px]" />
          </a>
        </div>
      </div>
    </section>
  );
}

