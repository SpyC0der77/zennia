'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { version } = require('../package.json');
const { VERSION, SUPPORTED } = require('../installer/engine.cjs');

function validate(env = process.env) {
  if (env.GITHUB_REF_TYPE !== 'tag') throw new Error('Run Create release against an existing version tag, not a branch.');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('Expected a semantic installer version.');
  if (env.GITHUB_REF_NAME !== `v${version}`) throw new Error(`Release tag must be v${version}, matching package.json.`);
  if (VERSION !== version) throw new Error('installer/engine.cjs VERSION must match package.json.');
}

function releaseChanges(changelog, tag) {
  const sections = changelog.replace(/\r\n/g, '\n').split(/^## +/m);
  const matching = sections.slice(1).filter(section => section.split('\n', 1)[0].trim() === tag);
  if (matching.length !== 1) throw new Error(`Expected one "## ${tag}" section in CHANGES.md.`);
  const changes = matching[0].slice(matching[0].indexOf('\n') + 1).trim();
  const bullets = changes.match(/^\s*- +\S.*$/gm) || [];
  if (!bullets.length) throw new Error(`Add release changes to "## ${tag}" in CHANGES.md.`);
  if (new Set(bullets.map(bullet => bullet.trim().toLowerCase())).size !== bullets.length) {
    throw new Error(`Remove duplicate release changes from "## ${tag}" in CHANGES.md.`);
  }
  return changes;
}

function prepare(directory = 'release', notesFile = 'release-notes.md') {
  const changelog = fs.readFileSync(path.join(__dirname, '../../../CHANGES.md'), 'utf8');
  const changes = releaseChanges(changelog, `v${version}`);
  const names = fs.readdirSync(directory).filter(name => /\.(exe|dmg|zip|AppImage)$/.test(name)).sort();
  for (const platform of ['Windows.exe', 'macOS-.*\\.dmg', 'macOS-.*\\.zip', 'Linux-.*\\.AppImage']) {
    if (!names.some(name => new RegExp(`^Zennia-${version.replaceAll('.', '\\.')}\-${platform}$`).test(name))) {
      throw new Error(`Missing release asset for ${platform}`);
    }
  }
  const payload = path.join(__dirname, '..', 'payload');
  const files = {};
  function collect(folder, prefix = '') {
    for (const entry of fs.readdirSync(folder, {withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      if (entry.isSymbolicLink()) throw new Error('Update payload contains a symbolic link.');
      const relative = prefix + entry.name;
      if (entry.isDirectory()) collect(path.join(folder, entry.name), relative + '/');
      else files[relative] = fs.readFileSync(path.join(folder, entry.name)).toString('base64');
    }
  }
  collect(payload);
  // Updaters released before zen-versions/ read managed preferences from these
  // files. They then refuse this bundle cleanly because its startup loader changed.
  const versions = require('../installer/versions.cjs');
  const shared = versions.base();
  files['settings.json'] = Buffer.from(JSON.stringify(shared.prefs)).toString('base64');
  files['settings.windows.json'] = Buffer.from(JSON.stringify(shared.platformPrefs.windows)).toString('base64');
  const updateName = `Zennia-${version}-Update.json`;
  fs.writeFileSync(path.join(directory, updateName), JSON.stringify({format:1, version, supported:versions.SUPPORTED_VERSIONS, files}));
  names.push(updateName); names.sort();
  const checksums = names.map(name => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(directory, name))).digest('hex')}  ${name}\n`).join('');
  fs.writeFileSync(path.join(directory, 'SHA256SUMS.txt'), checksums);
  fs.writeFileSync(notesFile, `## Changes since the previous release

${changes}

## Supported versions

- Zen Browser **${SUPPORTED}** only. Other versions are rejected by the installer.
- Installer **${version}**.
- Windows portable executable, macOS DMG/ZIP, and Linux AppImage are attached below. Architecture is included in macOS/Linux filenames.
- macOS bundles are ad-hoc signed and signature-verified, but are not Developer ID signed or notarized. Windows and Linux builds are unsigned.
- macOS may require approval in System Settings → Privacy & Security → Open Anyway after the first launch attempt. Do not disable Gatekeeper globally.
- macOS and Linux installation paths have automated filesystem coverage; full hosted browser runtime coverage remains Windows-only.

## Installation and updates

Download the file for your operating system. Zen must already be installed in a user-writable application folder. Immutable Flatpak/Snap/AppImage browser installations are not supported directly.

When a release supports in-place updates, you can apply it from the sidebar and restart Zen.

Close Zen before using an installer. To update an older theme, install this version into the same application and profile; the installer removes the previous version and installs the new one automatically. Use **Open Zen** in the installer afterward to refresh startup caches. Keep your profile and browser data.

## Checksums

SHA256SUMS.txt contains SHA-256 hashes for all attached installers and archives. On Linux, run \`sha256sum -c SHA256SUMS.txt\` with the downloaded files in the same folder. On Windows, compare \`Get-FileHash <file> -Algorithm SHA256\`; on macOS, use \`shasum -a 256 <file>\`.
`);
}

if (require.main === module) {
  try {
    validate();
    if (process.argv[2] === 'prepare') prepare();
    else if (process.argv[2] !== 'validate') throw new Error('Usage: node scripts/release.cjs <validate|prepare>');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { validate, prepare, releaseChanges };
