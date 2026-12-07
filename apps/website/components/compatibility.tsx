import { GITHUB, type ZenVersion } from '@/lib/content';
import { BrowserFeatures } from './browser-features';
import { ArrowRight, Check } from './icons';

function Card({ title, badge, children, className = '', titleId }: { title: string; badge?: string; children: React.ReactNode; className?: string; titleId?: string }) {
  return (
    <article className={`flex flex-col gap-[14px] rounded-[12px] border border-black/25 bg-paper p-[18px] shadow-[0_1px_0_rgb(0_0_0/0.08)] md:p-[20px] ${className}`}>
      <header className="flex items-start justify-between gap-[12px]">
        <h3 id={titleId} className={titleId ? 'text-[19px] font-semibold text-ink' : 'max-w-[22ch] text-[13px] leading-[1.2] font-bold tracking-[-0.01em] text-ink uppercase'}>{title}</h3>
        {badge ? (
          <span className="shrink-0 rounded-[4px] border border-black/25 px-[6px] py-[2px] font-mono text-[10px] tracking-[0.08em] text-black/55 uppercase">{badge}</span>
        ) : (
          <Check size={18} className="shrink-0 text-ink" />
        )}
      </header>
      {children}
    </article>
  );
}

function Headline({ value, label, sub, kicker }: { value: string; label: string; sub?: string; kicker?: string }) {
  return (
    <div className="flex flex-col">
      {kicker && <p className="mb-[4px] font-mono text-[11px] tracking-[0.08em] text-black/50 uppercase">{kicker}</p>}
      <p className="font-display text-[68px] leading-[0.92] text-ink">{value}</p>
      <p className="mt-[6px] text-[16px] leading-[1.25] text-ink">{label}</p>
      {sub && <p className="mt-[2px] text-[13px] text-black/55">{sub}</p>}
    </div>
  );
}

function Bar({ label, value, share, lead = false }: { label: string; value: string; share: number; lead?: boolean }) {
  return (
    <li className="flex flex-col gap-[4px]">
      <div className="flex items-baseline justify-between">
        <span className={`font-mono text-[11px] font-semibold tracking-[0.08em] uppercase ${lead ? 'text-hero' : 'text-black/55'}`}>{label}</span>
        <span className={`font-mono text-[12.5px] ${lead ? 'font-semibold text-ink' : 'text-black/60'}`}>{value}</span>
      </div>
      <span className="block h-[7px] overflow-hidden rounded-full">
        <span className={`hatch block h-full rounded-full ${lead ? 'text-hero' : 'text-[#9b8f7d]'}`} style={{ width: `${Math.max(6, share * 100)}%` }} />
      </span>
    </li>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-auto border-l-2 border-hero pl-[10px] text-[12.5px] text-black/70">{children}</p>;
}

type Support = 'yes' | 'zen' | 'zennia';

/**
 * One row per feature that differs between Zen releases, read from the version files.
 * `zen` lists the version file's "unavailable" areas (Zen internals a release lacks)
 * that the feature needs. A missing feature is Zen's gap when that release lacks one
 * of them, and Zennia's otherwise.
 */
const FEATURES: { label: string; supported: (v: ZenVersion) => boolean; zen: string[] }[] = [
  { label: 'Library panel', supported: v => v.library === 'native', zen: ['native library'] },
  { label: 'Auto-Archive controls', supported: v => v.archive, zen: ['native library', 'archive'] },
  { label: 'Debug Mode', supported: v => v.debugMode, zen: ['native library', 'debug mode fixtures'] },
  { label: 'Library space backgrounds', supported: v => v.library === 'native', zen: ['native library', 'library space background'] },
  { label: 'Sidebar gutter resizing', supported: () => true, zen: ['sidebar resize state'] },
  { label: 'Accent button colors', supported: () => true, zen: ['accent button colors'] },
  { label: 'Color editor window', supported: () => true, zen: ['color editor window'] },
  { label: 'Scroll-to-tab button', supported: () => true, zen: ['scroll-to-selected-tab control'] },
  { label: 'Split view spacing', supported: () => true, zen: ['Split view spacing'] },
  { label: 'Little Zen', supported: () => true, zen: ['Little Zen'] },
];

function support(feature: (typeof FEATURES)[number], v: ZenVersion): Support {
  if (feature.zen.some(area => v.unavailable.includes(area))) return 'zen';
  return feature.supported(v) ? 'yes' : 'zennia';
}

/** Consecutive releases with the same support for every feature share a column. */
function featureGroups(versions: ZenVersion[]) {
  const groups: { versions: ZenVersion[]; support: Support[] }[] = [];
  for (const v of versions) {
    const cells = FEATURES.map(feature => support(feature, v));
    const last = groups[groups.length - 1];
    if (last && last.support.every((value, i) => value === cells[i])) last.versions.push(v);
    else groups.push({ versions: [v], support: cells });
  }
  return groups;
}

/** Marks a feature the Zen release itself does not have. */
function ZenGap() {
  return (
    <span className="inline-block rounded-[4px] border border-black/25 px-[5px] py-[1px] font-mono text-[10px] leading-[1.3] tracking-[0.06em] text-black/55 uppercase">
      Zen
    </span>
  );
}

function Cell({ value }: { value: Support }) {
  if (value === 'yes')
    return (
      <>
        <Check size={16} strokeWidth={2.5} className="inline-block text-ink" />
        <span className="sr-only">Supported</span>
      </>
    );
  if (value === 'zen')
    return (
      <span title="This Zen release does not have it">
        <ZenGap />
        <span className="sr-only">Not in this Zen release</span>
      </span>
    );
  return (
    <span title="Zennia does not support it on this release">
      <span className="font-mono text-[12.5px] text-black/35" aria-hidden>
        —
      </span>
      <span className="sr-only">Not supported by Zennia</span>
    </span>
  );
}

function FeatureTable({ versions }: { versions: ZenVersion[] }) {
  const groups = featureGroups(versions);
  return (
    <div tabIndex={0} role="region" aria-labelledby="version-support-title" className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
      <table aria-labelledby="version-support-title" aria-describedby="version-support-note" className="w-full min-w-[720px] text-left text-[14px]">
        <thead>
          <tr className="border-b border-black/15 font-mono text-[11px] tracking-[0.08em] text-black/55 uppercase">
            <th scope="col" className="sticky left-0 z-10 w-[145px] bg-paper py-[10px] pr-[12px] font-normal md:w-auto">Feature</th>
            {groups.map(({ versions: list }) => {
              const first = list[0].version;
              const last = list[list.length - 1].version;
              return (
                <th scope="col" key={first} className="px-[8px] py-[10px] text-center align-bottom font-normal">
                  <span className="block font-semibold text-ink normal-case">{first === last ? first : `${first} – ${last}`}</span>
                  <span className="mt-[2px] block text-[10px] text-black/45">
                    {list.length} release{list.length === 1 ? '' : 's'}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {FEATURES.map(({ label }, row) => (
            <tr key={label} className="border-b border-black/10 last:border-0">
              <th scope="row" className="sticky left-0 z-10 bg-paper py-[10px] pr-[12px] font-medium text-ink">{label}</th>
              {groups.map(group => (
                <td key={group.versions[0].version} className="px-[8px] py-[10px] text-center">
                  <Cell value={group.support[row]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Compatibility({ versions }: { versions: ZenVersion[] }) {
  const series = Object.entries(
    versions.reduce<Record<string, ZenVersion[]>>((acc, v) => {
      const key = v.version.split('.').slice(0, 2).join('.').replace(/b$/, '');
      (acc[key] ??= []).push(v);
      return acc;
    }, {}),
  );
  const archiveVersions = versions.filter(v => v.archive);
  const first = versions[0];
  const last = versions[versions.length - 1];
  const sample = JSON.stringify({ version: first.version, features: { library: first.library, archive: first.archive, debugMode: first.debugMode } }, null, 2);

  return (
    <section id="versions" className="mx-auto my-[56px] w-full max-w-[1440px] scroll-mt-24 px-[16px] md:my-[120px] md:px-[10px]">
      <div className="mx-auto w-full max-w-[1200px]">
        <div className="flex flex-col items-center text-center">
          <p className="caption text-black/50">Zen versions</p>
          <h2 className="h2-display mt-[16px] max-w-[14ch]">Tested on every Zen it supports</h2>
          <p className="mt-[20px] max-w-[760px] text-[17px] leading-[1.65] text-black/65 md:text-[20px]">
            Each Zen release from {first.version} to {last.version} has its own version file, and CI runs the full browser test suite against a pinned
            build of every one.
          </p>
        </div>

        <div className="mt-[40px] grid gap-[12px] md:mt-[56px] md:grid-cols-2 lg:grid-cols-4">
          <Card title="Supported releases" className="lg:col-span-2">
            <div className="flex flex-col gap-[24px] sm:flex-row">
              <div className="sm:w-[40%]">
                <Headline kicker="Zen" value={String(versions.length)} label="releases, all tested" sub={`${first.version} → ${last.version}`} />
              </div>
              <table className="flex-1 text-left text-[14px]">
                <thead>
                  <tr className="border-b border-black/15 font-mono text-[11px] tracking-[0.08em] text-black/55 uppercase">
                    <th className="py-[10px] font-normal">Series</th>
                    <th className="py-[10px] text-right font-normal">Releases</th>
                    <th className="py-[10px] text-right font-normal">Library</th>
                    <th className="py-[10px] text-right font-normal">Archive</th>
                  </tr>
                </thead>
                <tbody>
                  {series.map(([name, list]) => {
                    const natives = list.filter(v => v.library === 'native').length;
                    const archive = list.filter(v => v.archive).length;
                    return (
                      <tr key={name} className="border-b border-black/10 last:border-0">
                        <td className="py-[11px] text-black/80">{name}</td>
                        <td className="py-[11px] text-right font-mono text-[12.5px] font-semibold text-ink">{list.length}</td>
                        <td className="py-[11px] text-right font-mono text-[12.5px] text-black/60">{natives === list.length ? 'Native' : natives ? `${natives} native` : 'Menu'}</td>
                        <td className="py-[11px] text-right font-mono text-[12.5px] text-black/60">{archive === list.length ? 'Yes' : archive ? `${archive} of ${list.length}` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Note>Releases before Zen&apos;s native library get a menu with Downloads, Bookmarks, History, Zennia Settings and recently closed tabs instead.</Note>
          </Card>

          <Card title="Library and Archive">
            <Headline value={String(archiveVersions.length)} label={`of ${versions.length} releases support Auto-Archive`} sub="Requires Zen’s native Library with closed tabs" />
            <ul className="mt-auto flex flex-col gap-[8px]">
              {series
                .slice()
                .reverse()
                .map(([name, list], i) => {
                  const full = list.filter(v => v.archive).length;
                  return <Bar key={name} label={`Zen ${name}`} value={`${full} / ${list.length}`} share={full / list.length} lead={i === 0} />;
                })}
            </ul>
          </Card>

          <Card title="Checked daily">
            <Headline value="Daily" label="check for new Zen releases" sub="Each one gets an issue saying whether it works" />
            <ul className="mt-auto flex flex-col gap-[9px] text-[13.5px] text-black/75">
              {['Draft a version file', 'Check Zen names it uses', 'Run the browser test suite', 'Test pointer interactions'].map(item => (
                <li key={item} className="flex items-center gap-[8px] border-b border-black/10 pb-[8px] last:border-0">
                  <span className="flex size-[16px] items-center justify-center rounded-full bg-ink text-paper">
                    <Check size={10} strokeWidth={3} />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="One file per release" badge="Data" className="lg:col-span-2">
            <div className="flex flex-col gap-[24px] sm:flex-row">
              <div className="sm:w-[40%]">
                <Headline value="JSON" label="describes each Zen release" sub="Names, preferences and feature switches" />
              </div>
              <pre className="flex-1 overflow-x-auto rounded-[8px] bg-ink p-[14px] font-mono text-[12px] leading-[1.6] text-[#dfe7ff]">
                <span className="text-white/45">{`// zen-versions/${first.version}.json\n`}</span>
                {sample}
              </pre>
            </div>
            <Note>Feature code never compares version numbers; it reads the switches for the Zen it is running in.</Note>
          </Card>

          <Card title="Platforms" badge="3 builds">
            <Headline value="3" label="installer platforms" sub="One installer per operating system" />
            <ul className="mt-auto flex flex-col gap-[8px]">
              <Bar label="Windows" value="Runtime tested" share={1} lead />
              <Bar label="macOS" value="Filesystem tests" share={0.55} />
              <Bar label="Linux" value="Filesystem tests" share={0.55} />
            </ul>
          </Card>

          <Card title="Release files">
            <Headline value="4" label="files in every release" sub="Each with a SHA-256 checksum" />
            <ul className="mt-auto flex flex-col gap-[6px] font-mono text-[12px] text-black/65">
              {['Windows portable .exe', 'macOS .dmg', 'macOS .zip', 'Linux .AppImage'].map(file => (
                <li key={file} className="flex items-center justify-between border-b border-black/10 pb-[6px] last:border-0">
                  {file}
                  <Check size={13} className="text-ink" />
                </li>
              ))}
            </ul>
          </Card>

          <article className="flex flex-col gap-[14px] rounded-[12px] border border-black/25 bg-paper p-[18px] md:col-span-2 md:p-[20px] lg:col-span-4">
            <BrowserFeatures latest={last} />
          </article>

          <Card title="Support by Zen version" titleId="version-support-title" className="min-w-0 md:col-span-2 lg:col-span-4">
            <p id="version-support-note" className="max-w-[74ch] text-[14px] text-ink/75">
              These Zennia features vary with the Zen version you install it on. Consecutive Zen versions with the same support share a column.
              See the <a className="underline underline-offset-2" href={`${GITHUB}/releases`}>Zennia release notes</a> for what changed in each installer release.
            </p>
            <p className="text-[13px] text-ink/75 md:hidden">Scroll the table for more Zen versions.</p>
            <FeatureTable versions={versions} />
            <ul className="flex flex-wrap gap-x-[22px] gap-y-[8px] text-[12.5px] text-black/70">
              <li className="flex items-center gap-[8px]">
                <Check size={14} strokeWidth={2.5} className="text-ink" />
                Supported
              </li>
              <li className="flex items-center gap-[8px]">
                <ZenGap />
                This Zen release does not have it
              </li>
              <li className="flex items-center gap-[8px]">
                <span className="font-mono text-black/35" aria-hidden>
                  —
                </span>
                Zennia does not support it here yet
              </li>
            </ul>
          </Card>
        </div>

        <div className="mx-auto mt-[28px] max-w-[900px] text-center">
          <p className="caption text-black/45">The small print</p>
          <p className="mt-[10px] text-[13px] leading-[1.6] text-black/55">
            Browser runtime tests run on Windows against each pinned Zen build. macOS and Linux installation paths are covered by automated filesystem
            tests; their browser runtime has not been validated yet. macOS builds are ad-hoc signed, not notarized; Windows and Linux builds are unsigned.
          </p>
          <a href={`${GITHUB}/tree/master/apps/installer/payload/zen-versions`} className="group mt-[18px] inline-flex items-center gap-2 text-[15px] text-black/70 hover:text-black">
            Browse the version files
            <ArrowRight size={15} className="transition-transform duration-300 group-hover:translate-x-[6px]" />
          </a>
        </div>
      </div>
    </section>
  );
}
