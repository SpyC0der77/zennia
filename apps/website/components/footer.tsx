import { DOWNLOAD, GITHUB } from '@/lib/content';
import { Mark } from './icons';

const columns: [string, [string, string][]][] = [
  ['Product', [['Download', DOWNLOAD], ['Release notes', `${GITHUB}/releases`], ['Changelog', `${GITHUB}/blob/main/CHANGES.md`], ['Features', '#features'], ['Zen versions', '#versions']]],
  ['Resources', [['Install guide', `${GITHUB}#install`], ['Command line', `${GITHUB}#command-line`], ['Upgrading from Arc UI', `${GITHUB}#upgrading-from-arc-ui-for-zen`], ['Code structure', `${GITHUB}/blob/main/apps/installer/dev/CODE-STRUCTURE.md`], ['Zen versions guide', `${GITHUB}/blob/main/apps/installer/dev/ZEN-VERSIONS.md`]]],
  ['Project', [['GitHub', GITHUB], ['Issues', `${GITHUB}/issues`], ['Pull requests', `${GITHUB}/pulls`], ['Releases', `${GITHUB}/releases`]]],
];

export function Footer({ version, range }: { version: string; range: string }) {
  return (
    <footer className="relative">
      <div className="mx-auto max-w-[1152px] px-[24px] md:px-[32px]">
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-[24px] gap-y-[36px] pt-[60px] pb-[24px] md:grid-cols-[repeat(3,minmax(0,1fr))_1.4fr]">
          {columns.map(([title, links]) => (
            <div key={title}>
              <h3 className="caption text-ink">{title}</h3>
              <ul className="mt-[10px] flex flex-col gap-[10px]">
                {links.map(([label, href]) => (
                  <li key={label}>
                    <a href={href} className="caption text-[#8a7f74] transition-colors hover:text-ink">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="col-span-2 md:col-span-1 md:justify-self-end">
            <h3 className="caption text-ink">Built for</h3>
            <p className="mt-[10px] max-w-[260px] text-[14px] leading-[1.5] text-black/55">
              Zen Browser {range}. Zennia restyles Zen; it does not replace the browser engine or fork Zen.
            </p>
            <p className="caption mt-[14px] text-[#8a7f74]">Installer {version}</p>
          </div>
        </nav>
        <div className="flex flex-col justify-between gap-[16px] border-t border-black/15 pt-[20px] pb-[48px] md:flex-row">
          <p className="caption flex flex-col text-[#8a7f74]">
            <span>An Arc-inspired interface</span>
            <span>for Zen Browser</span>
            <span>
              Website design taken from{' '}
              <a href="https://crabrowser.app" className="underline underline-offset-2 transition-colors hover:text-ink">
                crabrowser.app
              </a>
            </span>
          </p>
          <p className="caption flex flex-col text-[#8a7f74] md:text-right">
            <span>© 2026 Zennia</span>
            <span>Not affiliated with The Browser Company or Zen</span>
          </p>
        </div>
        <div className="flex justify-center pb-[40px]">
          <a href="#top" aria-label="Back to top">
            <Mark size={36} />
          </a>
        </div>
      </div>
    </footer>
  );
}
