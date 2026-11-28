const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const asar = require('@electron/asar');
const {verifyPackage} = require('../scripts/verify-package.cjs');

async function fixture(t) {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'zennia-package-'));
  t.after(() => fs.rm(temporary, {recursive: true, force: true}));
  const source = path.join(temporary, 'source');
  const archive = path.join(temporary, 'app.asar');
  for (const [file, content] of Object.entries({
    'package.json': '{"name":"fixture","version":"1.0.0","main":"installer/main.cjs"}',
    'installer/main.cjs': 'module.exports = {};',
    'payload/zennia.css': ':root { color: black; }',
    'payload/content/debug.sys.mjs': 'export const enabled = false;'
  })) {
    await fs.mkdir(path.dirname(path.join(source, file)), {recursive: true});
    await fs.writeFile(path.join(source, file), content);
  }
  return {source, archive};
}

// @electron/asar's createPackage resolves once it calls end() on its write
// stream, not once the data is on disk, so on Windows a read straight after it
// could come back short (zero-filled). Wait until the archive reaches the
// length its own header describes.
async function pack(source, archive) {
  await asar.createPackage(source, archive);
  const {header, headerSize} = asar.getRawHeader(archive);
  let end = 0;
  (function walk(node) {
    for (const entry of Object.values(node.files ?? {})) {
      if (entry.files) walk(entry);
      else if (!entry.unpacked && entry.offset !== undefined) end = Math.max(end, Number(entry.offset) + entry.size);
    }
  })(header);
  const length = 8 + headerSize + end;
  for (const started = Date.now(); (await fs.stat(archive)).size < length;) {
    if (Date.now() - started > 5000) throw new Error(`The test archive stayed shorter than ${length} bytes.`);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

test('package verification accepts a complete runtime archive', async t => {
  const {source, archive} = await fixture(t);
  await pack(source, archive);
  assert.equal(verifyPackage(archive, source), 4);
});

test('package verification rejects development reference images', async t => {
  const {source, archive} = await fixture(t);
  await fs.mkdir(path.join(source, 'dev/references'), {recursive: true});
  await fs.writeFile(path.join(source, 'dev/references/arc.png'), 'reference fixture');
  await pack(source, archive);
  assert.throws(() => verifyPackage(archive, source), /Development references/);
});

test('package verification rejects missing runtime modules', async t => {
  const {source, archive} = await fixture(t);
  await pack(source, archive);
  await fs.writeFile(path.join(source, 'payload/content/new.sys.mjs'), 'export {};');
  assert.throws(() => verifyPackage(archive, source), /Missing packaged runtime file/);
});

test('package verification rejects stale packaged payloads', async t => {
  const {source, archive} = await fixture(t);
  await pack(source, archive);
  await fs.writeFile(path.join(source, 'payload/zennia.css'), ':root { color: purple; }');
  assert.throws(() => verifyPackage(archive, source), /Packaged file differs/);
});

test('package verification rejects archive-only files outside the named exclusions', async t => {
  const {source, archive} = await fixture(t);
  await fs.mkdir(path.join(source, 'reference-cache'));
  await fs.writeFile(path.join(source, 'reference-cache/arc.png'), 'reference fixture');
  await pack(source, archive);
  assert.throws(() => verifyPackage(archive, source), /Unexpected packaged files/);
});

for (const field of ['name', 'version', 'main']) {
  test(`package verification rejects a mismatched runtime manifest ${field}`, async t => {
    const {source, archive} = await fixture(t);
    await pack(source, archive);
    const manifest = path.join(source, 'package.json');
    const data = JSON.parse(await fs.readFile(manifest, 'utf8'));
    data[field] = 'changed';
    await fs.writeFile(manifest, JSON.stringify(data));
    assert.throws(() => verifyPackage(archive, source), new RegExp(`Packaged manifest differs: ${field}`));
  });
}

test('package verification tolerates builder-stripped development metadata', async t => {
  const {source, archive} = await fixture(t);
  await pack(source, archive);
  const manifest = path.join(source, 'package.json');
  const data = JSON.parse(await fs.readFile(manifest, 'utf8'));
  data.devDependencies = {fixture: '1.0.0'};
  await fs.writeFile(manifest, JSON.stringify(data));
  assert.equal(verifyPackage(archive, source), 4);
});
