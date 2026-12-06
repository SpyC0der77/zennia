import { Compare } from '@/components/compare';
import { Compatibility } from '@/components/compatibility';
import { Contribute } from '@/components/contribute';
import { ClosingCta, FloatingCta, StickyCta } from '@/components/cta';
import { Features } from '@/components/features';
import { Footer } from '@/components/footer';
import { Hero } from '@/components/hero';
import { Installer } from '@/components/installer';
import { Local } from '@/components/local';
import { Nav } from '@/components/nav';
import { Steps } from '@/components/steps';
import { installerVersion, recentChanges, stars, zenVersions } from '@/lib/content';

export default async function Home() {
  const versions = zenVersions();
  const range = `${versions[0].version} to ${versions[versions.length - 1].version}`;
  const note = `For Zen ${range} on Windows, macOS and Linux.`;
  const version = installerVersion();
  const latest = recentChanges().map(c => c.text);

  return (
    <>
      <Nav stars={await stars()} />
      <main id="main" className="flex-1">
        <div className="relative">
          <Hero note={note} />
          <StickyCta note={note} />
          <Compare />
          <Steps />
          <Features />
          <Installer />
          <Compatibility versions={versions} />
          <Local />
          <Contribute release={version} highlights={latest.slice(0, 3)} />
          <ClosingCta note={note} />
          <FloatingCta />
        </div>
      </main>
      <Footer version={version} range={range} />
    </>
  );
}
