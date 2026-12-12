// Pure release selection, shared with the updater's regression tests.
export const REPO = 'SpyC0der77/zennia';
export function newer(a, b) {
  const parse = v => /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(v);
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i];
  if (!x[4] || !y[4]) return !x[4] && !!y[4];
  const left = x[4].split('.'), right = y[4].split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] === right[i]) continue;
    if (left[i] === undefined || right[i] === undefined) return right[i] === undefined;
    const xn = /^\d+$/.test(left[i]), yn = /^\d+$/.test(right[i]);
    if (xn !== yn) return !xn;
    return xn ? +left[i] > +right[i] : left[i] > right[i];
  }
  return false;
}
export function assetName(version, os, arch) {
  return `Zennia-${version.replace(/^v/, '')}-Update.json`;
}
/**
 * A release's installer for this system and its checksum list, or null. The names are
 * electron-builder's (package.json build); releases before the rename call it Arc-UI-Zen.
 */
export function installerAsset(release, os, abi) {
  const version = release.tag_name.replace(/^v/, '');
  const arm = abi.startsWith('aarch64');
  const suffix = os === 'WINNT' ? 'Windows.exe'
    : os === 'Darwin' ? `macOS-${arm ? 'arm64' : 'x64'}.dmg`
    : `Linux-${arm ? 'arm64' : 'x86_64'}.AppImage`;
  const names = [`Zennia-${version}-${suffix}`, `Arc-UI-Zen-${version}-${suffix}`];
  const asset = release.assets?.find(a => names.includes(a.name));
  const checksum = release.assets?.find(a => a.name === 'SHA256SUMS.txt');
  return asset && checksum ? { asset, checksum } : null;
}

export function releaseTrack(value, current) {
  return ['stable', 'beta'].includes(value) ? value : current.includes('-') ? 'beta' : 'stable';
}
export function selectRelease(releases, current, os, arch, track = releaseTrack('', current)) {
  return releases.filter(r => !r.draft && (track === 'beta' || (!r.prerelease && !r.tag_name?.includes('-'))) && newer(r.tag_name, current))
    .sort((a, b) => newer(a.tag_name, b.tag_name) ? -1 : newer(b.tag_name, a.tag_name) ? 1 : 0)
    .map(r => ({ ...r, asset: r.assets?.find(a => a.name === assetName(r.tag_name)), checksum: r.assets?.find(a => a.name === 'SHA256SUMS.txt') }))
    .find(r => r.asset && r.checksum);
}
export function trustedAsset(url) {
  return typeof url === 'string' && url.startsWith(`https://github.com/${REPO}/releases/download/`);
}
export const shortVersion = release => release.tag_name.replace(/^v/, '');

/** Splits one line of Markdown into text with an optional style: strong or code. Links keep their text. */
function inlineParts(line) {
  const text = line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  return text.split(/(\*\*.+?\*\*|`[^`]+`)/).filter(Boolean).map(part =>
    part.startsWith('**') && part.length > 4 ? { text: part.slice(2, -2), style: 'strong' }
      : part.startsWith('`') && part.length > 2 ? { text: part.slice(1, -1), style: 'code' }
      : { text: part });
}
/**
 * The changelog section of a release body as blocks ({type: 'item'|'heading'|'text', parts}),
 * or an empty list when the release has none.
 */
export function changelog(body) {
  const lines = (body || '').slice(0, 40000).split(/\r?\n/);
  const start = lines.findIndex(line => /^#{1,6}\s+(?:changelog|changes(?: since the previous release)?|what.s new)\s*$/i.test(line.trim()));
  if (start < 0) return [];
  const level = lines[start].trim().match(/^#+/)[0].length;
  const end = lines.findIndex((line, index) => index > start && new RegExp(`^#{1,${level}}\\s+`).test(line));
  const blocks = [];
  let open = false;
  for (const line of lines.slice(start + 1, end < 0 ? undefined : end)) {
    const text = line.trim();
    if (!text) { open = false; continue; }
    const [, marker, rest] = /^(#{1,6}|[-*+]|\d+\.)\s+(.*)$/.exec(text) || [];
    // A line without a marker continues the block above it, as Markdown does.
    if (!marker && open) blocks.at(-1).parts.push({ text: ' ' }, ...inlineParts(text));
    else blocks.push({ type: !marker ? 'text' : marker.startsWith('#') ? 'heading' : 'item', parts: inlineParts(rest ?? text) });
    open = !marker?.startsWith('#');
  }
  return blocks;
}

/** Whether a download or check failed because the network or GitHub was unavailable. */
export const unreachable = error => !!error.becauseSourceFailed || ['NetworkError', 'AbortError', 'TypeError'].includes(error.name) || /NetworkError|GitHub returned (?:403|429|5\d\d)/.test(error.message);
