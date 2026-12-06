'use strict';
const { app, net, shell } = require('electron');
const { createHash } = require('node:crypto');
const { createWriteStream } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const engine = require('./engine.cjs');
const versions = require('./versions.cjs');

const latest = versions.SUPPORTED_VERSIONS.at(-1);

async function recommendation(installation) {
  if (typeof installation !== 'string' || !path.isAbsolute(installation)) return null;
  const target = engine.layout(installation);
  const version = await engine.readZenVersion(target).catch(() => null);
  if (!version || !versions.VERSION_PATTERN.test(version) || versions.compare(version, latest) >= 0) return null;
  if (!await fs.access(target.exe).then(() => true, () => false)) return null;
  return { version, latest };
}

async function downloadUpdate(installation) {
  if (!await recommendation(installation)) throw new Error('Choose a Zen installation that needs an update.');
  const key = process.platform === 'darwin' ? 'macos-universal' : `${versions.platformKey(process.platform)}-${process.arch}`;
  const filename = versions.UPDATE_ASSETS[key];
  if (!filename) {
    await shell.openExternal(`https://github.com/zen-browser/desktop/releases/tag/${latest}`);
    return `Opened the official Zen ${latest} release.`;
  }
  const url = `https://github.com/zen-browser/desktop/releases/download/${latest}/${filename}`;
  const expected = versions.resolve(latest).runtime[key]?.sha256;
  const folder = await fs.mkdtemp(path.join(app.getPath('downloads'), `Zen-${latest}-`));
  const file = path.join(folder, filename);
  try {
    const response = await net.fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok || !response.body) throw new Error(`Download failed (HTTP ${response.status}).`);
    const hash = createHash('sha256');
    await pipeline(response.body, async function* (source) {
      for await (const chunk of source) {
        hash.update(chunk);
        yield chunk;
      }
    }, createWriteStream(file, { flags: 'wx' }));
    if (expected && hash.digest('hex') !== expected) throw new Error('The download did not match Zen’s published checksum.');
  } catch (error) {
    await fs.rm(file, { force: true });
    await fs.rmdir(folder);
    throw error;
  }

  // Open native setup only for a verified package. Never let it close a running Zen.
  const closed = process.platform !== 'win32' ||
    await engine.assertClosed(engine.layout(installation).exe).then(() => true, () => false);
  if (closed && expected && process.platform !== 'linux' && !await shell.openPath(file)) {
    return `Zen ${latest} setup opened. Update the selected installation, then return here.`;
  }
  shell.showItemInFolder(file);
  const instructions = closed
    ? 'Use the package to update the selected installation.'
    : 'Close Zen, then run the downloaded installer.';
  return `Zen ${latest} saved to Downloads. ${instructions}`;
}

module.exports = { recommendation, downloadUpdate };
