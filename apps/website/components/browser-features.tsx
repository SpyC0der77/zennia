import { GITHUB, type ZenVersion } from '@/lib/content';

const features = [
  ['Spaces and pinned tabs', 'Built in', 'From Zen', 'Built in'],
  ['Split view', 'Built in', 'From Zen', 'Built in'],
  ['Link previews', 'Glance', 'From Zen', 'Peek'],
  ['Small link windows', 'Little Zen', 'Styled by Zennia', 'Little Arc'],
  ['Link routing', 'Space Routing', 'From Zen', 'Air Traffic Control'],
  ['Website Boosts', 'Built in', 'From Zen', 'Built in'],
  ['Library panel', 'Built in', 'Styled by Zennia', 'Built in'],
  ['Auto-Archive controls', 'No', ['Added by Zennia', 'Controls in 0.2.1'], 'Per-profile controls'],
  ['Easels', 'No', ['Unreleased', 'Local boards'], 'Built in'],
  ['Favorites hover previews', 'No', ['Unreleased', 'Essentials thumbnails'], 'App-specific previews'],
  ['Full profiles per Space', ['No', 'Uses containers'], ['No', 'Uses containers'], 'Built in'],
] as const;

export function BrowserFeatures({ latest }: { latest: ZenVersion }) {
  return (
    <>
      <h3 id="browser-features" className="text-[19px] font-semibold text-ink">Browser feature comparison</h3>
      <p id="browser-features-note" className="max-w-[74ch] text-[14px] text-ink/75">
        Zen columns use {latest.version}, the newest Zen version supported here. Arc refers to the macOS browser before its sunset.
      </p>
      <table aria-labelledby="browser-features" aria-describedby="browser-features-note" className="w-full table-fixed text-left text-[12px] leading-[1.4] sm:text-[14px]">
        <thead>
          <tr className="border-b border-black/20 text-ink">
            <th scope="col" className="w-[27%] py-2 pr-1.5 font-semibold sm:pr-3">Feature</th>
            <th scope="col" className="w-[22%] px-1.5 py-2 font-semibold sm:px-3">Vanilla Zen</th>
            <th scope="col" className="w-[28%] border-x border-black/10 bg-black/3 px-1.5 py-2 font-semibold sm:px-3">Zen + Zennia</th>
            <th scope="col" className="w-[23%] py-2 pl-1.5 font-semibold sm:pl-3">Arc (Mac)</th>
          </tr>
        </thead>
        <tbody>
          {features.map(([name, ...cells]) => (
            <tr key={name} className="border-b border-black/10 last:border-0">
              <th scope="row" className="py-2.5 pr-1.5 align-top font-medium text-ink sm:pr-3">{name}</th>
              {cells.map((value, index) => {
                const [label, detail] = typeof value === 'string' ? [value] : value;
                return (
                  <td key={index} className={`py-2.5 align-top text-ink/80 ${index === 1
                    ? 'border-x border-black/10 bg-black/3 px-1.5 font-medium sm:px-3'
                    : index === 0 ? 'px-1.5 sm:px-3' : 'pl-1.5 sm:pl-3'}`}>
                    {label}
                    {detail && <span className="block text-ink/70">{detail}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[13px] text-ink/75">
        <a className="underline underline-offset-2" href={`${GITHUB}/releases`}>Zennia releases</a>
        {' · '}
        <a className="underline underline-offset-2" href="https://zen-browser.app/release-notes/">Zen release notes</a>
        {' · '}
        <a className="underline underline-offset-2" href="https://resources.arc.net/hc/en-us/articles/44413577819159-Arc-Sunset-Frequently-Asked-Questions">Arc feature reference</a>
        {' · '}
        <a className="underline underline-offset-2" href="https://start.arc.net/paint-the-internet">Arc Easels</a>
      </p>
    </>
  );
}
