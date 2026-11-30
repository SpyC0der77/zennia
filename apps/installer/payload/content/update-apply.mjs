// Shared by the browser updater and filesystem regression tests.
export async function applyThemeUpdate(bundle, {io, paths, hash, decode, encode, zenData, browserVersion, platform, version, prefs}) {
  const {profile, resources, join} = paths;
  const root = join(profile, 'chrome', 'zennia');
  const receiptPath = join(profile, 'chrome', 'zennia.install.json');
  const ownerPath = join(resources, 'zennia-owner.json');
  const journalPath = join(profile, 'chrome', 'zennia-update-journal.json');
  const localFont = new Set(['content/custom-font/face', 'content/custom-font/style.css']);
  const localFontPaths = new Set([...localFont].map(file => join(root,...file.split('/'))));
  if (await io.exists(journalPath)) throw new Error('An interrupted update needs recovery before another update.');
  // Marked so the updater stops offering a release that cannot run on this Zen.
  const unsupported = message => Object.assign(new Error(message), {code:'unsupported-zen'});
  if (bundle.format !== 1 || bundle.version !== version) throw new Error('This update does not support this Zen version.');
  if (!bundle.supported?.includes(browserVersion)) throw unsupported('This update does not support this Zen version.');
  await io.assertPath(receiptPath);
  await io.assertPath(ownerPath);
  const receipt = await io.readJSON(receiptPath), owner = await io.readJSON(ownerPath);
  if (receipt.profile !== profile || receipt.resources !== resources || owner.profile !== profile || owner.version !== receipt.version) throw new Error('Update ownership does not match this installation and profile.');
  const files = bundle.files;
  if (!files || typeof files !== 'object' || !files['zennia.uc.js'] || !files['chrome.manifest'] || Object.keys(files).length > 2000) throw new Error('Incomplete update bundle.');
  const data = new Map();
  for (const [relative, value] of Object.entries(files)) {
    if (localFont.has(relative) || relative.startsWith('content/custom-font/sf-pro/') || !/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(relative) || relative.split('/').some(s => s === '.' || s === '..') || typeof value !== 'string') throw new Error('Invalid update payload path.');
    data.set(relative, decode(value));
  }
  const json = relative => {
    if (!data.has(relative)) throw new Error('Incomplete update bundle.');
    return JSON.parse(new TextDecoder().decode(data.get(relative)));
  };
  // Only a missing version file means the release cannot run on this Zen.
  if (!data.has(`zen-versions/${browserVersion}.json`)) throw unsupported('This update has no data for this Zen version.');
  const versionData = zenData.resolve(json('zen-versions/base.json'), json(`zen-versions/${browserVersion}.json`), browserVersion);
  const settings = zenData.prefsFor(versionData, platform === 'WINNT' ? 'windows' : platform === 'Darwin' ? 'macos' : 'linux');
  const loaders = new Map([
    ['zennia.cfg', join(resources, 'zennia.cfg')],
    ['zennia-autoconfig.js', join(resources, 'defaults', 'pref', 'zennia-autoconfig.js')],
  ]);
  const appFiles = [...loaders.values(), ownerPath];
  const userPath = join(profile,'user.js');
  const underRoot = file => file.startsWith(root + paths.separator);
  const valid = file => appFiles.includes(file) || file === userPath || underRoot(file);
  const seen = new Set();
  for (const file of receipt.files) {
    if (!valid(file.path) || seen.has(file.path)) throw new Error('Invalid installation receipt.');
    seen.add(file.path);
    await io.assertPath(file.path);
    const current = await io.read(file.path);
    if (file.path !== userPath && await hash(current) !== file.installedHash) throw new Error('A patch file was edited after installation: ' + file.path);
  }
  if (!appFiles.every(file => seen.has(file)) || !seen.has(userPath)) throw new Error('Incomplete installation receipt.');
  if ([...loaders.keys()].some(relative => !data.get(relative)?.length)) throw new Error('Incomplete update bundle.');
  // settings*.json are only in bundles for updaters that predate zen-versions/.
  const skip = new Set(['settings.json','settings.windows.json']);
  // The imported SF Pro family is kept, like the single font file, so updates never remove it.
  const familyRoot = join(root, 'content', 'custom-font', 'sf-pro') + paths.separator;
  const isThemeFile = file => underRoot(file) && !localFontPaths.has(file) && !file.startsWith(familyRoot);
  const writes = new Map(), nextFiles = receipt.files.filter(file => !isThemeFile(file.path)).map(file => ({...file}));
  for (const [relative, bytes] of data) {
    if (skip.has(relative)) continue;
    const loader = loaders.get(relative);
    if (loader) {
      const installedHash = await hash(bytes);
      const entry = nextFiles.find(file => file.path === loader);
      if (installedHash !== entry.installedHash) {
        writes.set(loader, bytes);
        entry.installedHash = installedHash;
      }
      continue;
    }
    const target = join(root,...relative.split('/'));
    await io.assertPath(target);
    if (!seen.has(target) && await io.exists(target)) throw new Error('An existing file would be overwritten: ' + target);
    writes.set(target,bytes);
    nextFiles.push({path:target,before:null,installedHash:await hash(bytes)});
  }
  for (const file of receipt.files) if (isThemeFile(file.path) && !writes.has(file.path)) writes.set(file.path,null);
  const originalPrefs = {...receipt.originalPrefs};
  const previousPrefs = new Map(), nextPrefs = new Map();
  const changedPrefs = new Set([...Object.keys(receipt.settings), ...Object.keys(settings)]);
  for (const key of changedPrefs) {
    const old = Object.hasOwn(receipt.settings, key) ? receipt.settings[key] : undefined;
    const next = Object.hasOwn(settings, key) ? settings[key] : undefined;
    if (old === next) continue;
    if (!validPrefKey(key) || (next !== undefined && !validPrefValue(next))) throw new Error('Invalid managed preference: ' + key);
    if (prefs.locked(key)) throw new Error('A managed preference is locked: ' + key);
    const current = prefs.read(key);
    previousPrefs.set(key, current);
    if (old === undefined) originalPrefs[key] = current === null ? '' : prefLine(key, current);
    if (next !== undefined) {
      nextPrefs.set(key, next);
    } else {
      if (current === old) {
        const original = originalPrefs[key];
        nextPrefs.set(key, original ? JSON.parse(original.match(/^user_pref\("[^"]+",\s*(.*)\);$/)[1]) : null);
      }
      delete originalPrefs[key];
    }
  }
  if (previousPrefs.size) {
    const currentUser = await io.read(userPath);
    const user = new TextDecoder('utf-8', {ignoreBOM: true, fatal: true}).decode(currentUser);
    const blocks = [...user.matchAll(/^\/\/ BEGIN Zennia\r?\n[\s\S]*?^\/\/ END Zennia\r?$/gm)];
    if (blocks.length !== 1 || blocks[0][0].replace(/\r\n/g, '\n') !== settingsBlock(receipt.settings)) {
      throw new Error('The managed user.js settings block was edited. Restore it before updating.');
    }
    const block = settingsBlock(settings);
    const userBytes = encode(user.replace(blocks[0][0], () => blocks[0][0].includes('\r\n') ? block.replaceAll('\n', '\r\n') : block));
    writes.set(userPath, userBytes);
    const userEntry = nextFiles.find(file => file.path === userPath);
    // If user.js also contains personal edits, uninstall must strip the managed block
    // from the current file instead of restoring the original file over those edits.
    if (await hash(currentUser) !== userEntry.installedHash) userEntry.preserveUserEdits = true;
    userEntry.installedHash = await hash(userBytes);
  }
  const ownerBytes = encode(JSON.stringify({...owner,version}));
  writes.set(ownerPath,ownerBytes);
  nextFiles.find(file => file.path === ownerPath).installedHash = await hash(ownerBytes);
  writes.set(receiptPath,encode(JSON.stringify({...receipt,version,settings,originalPrefs,files:nextFiles},null,2)));
  const backups = [];
  for (const [file] of writes) {
    await io.assertPath(file);
    backups.push({path:file,bytes:await io.exists(file) ? Array.from(await io.read(file)) : null});
  }
  await io.assertPath(journalPath);
  await io.write(journalPath,encode(JSON.stringify({files:backups, preferences:[...previousPrefs]})));
  try {
    for (const [file, bytes] of writes) if (bytes === null) await io.remove(file); else await io.write(file,bytes);
    await writePrefs(prefs, nextPrefs);
    await io.remove(journalPath);
  } catch (error) {
    try {
      await recoverThemeUpdate({io, paths, prefs});
    } catch { throw new Error('Update rollback needs recovery. Keep zennia-update-journal.json. ' + error.message); }
    throw new Error('Update was rolled back. ' + error.message);
  }
}

const validPrefKey = key => typeof key === 'string' && /^[\w.-]+$/.test(key);
const validPrefValue = value => typeof value === 'string' || typeof value === 'boolean' || Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;
const prefLine = (key, value) => `user_pref(${JSON.stringify(key)}, ${JSON.stringify(value)});`;
const settingsBlock = settings => ['// BEGIN Zennia', ...Object.entries(settings).map(([key,value]) => prefLine(key, value)), '// END Zennia'].join('\n');

async function writePrefs(prefs, entries) {
  let hasEntries = false;
  for (const [key,value] of entries) {
    hasEntries = true;
    if (prefs.read(key) !== value) prefs.write(key,value);
  }
  if (hasEntries) await prefs.save();
}

export async function recoverThemeUpdate({io, paths, prefs}) {
  const {profile, resources, join} = paths;
  const journalPath = join(profile,'chrome','zennia-update-journal.json');
  if (!await io.exists(journalPath)) return;
  await io.assertPath(journalPath);
  const journal = await io.readJSON(journalPath);
  const root = join(profile,'chrome','zennia') + paths.separator;
  const allowed = [
    join(profile,'chrome','zennia.install.json'), join(resources,'zennia-owner.json'), join(profile,'user.js'),
    join(resources,'zennia.cfg'), join(resources,'defaults','pref','zennia-autoconfig.js'),
  ];
  const preferences = journal.preferences ?? [];
  if (!Array.isArray(preferences) || (preferences.length && !prefs) ||
      preferences.some(entry => !Array.isArray(entry) || entry.length !== 2 ||
        !validPrefKey(entry[0]) || (entry[1] !== null && !validPrefValue(entry[1])))) {
    throw new Error('Invalid update recovery preferences.');
  }
  if (!Array.isArray(journal.files) || journal.files.length > 4005) throw new Error('Invalid update recovery journal.');
  for (const file of journal.files) {
    if (typeof file.path !== 'string' || !(file.path.startsWith(root) || allowed.includes(file.path)) || !(file.bytes === null || Array.isArray(file.bytes) && file.bytes.every(n=>Number.isInteger(n)&&n>=0&&n<=255))) throw new Error('Invalid update recovery entry.');
    await io.assertPath(file.path);
  }
  for (const file of [...journal.files].reverse()) {
    const exists = await io.exists(file.path);
    if (file.bytes === null) {
      if (exists) await io.remove(file.path);
      continue;
    }
    const current = exists ? await io.read(file.path) : null;
    if (current?.length === file.bytes.length && current.every((byte, index) => byte === file.bytes[index])) continue;
    await io.write(file.path, new Uint8Array(file.bytes));
  }
  await writePrefs(prefs, preferences);
  await io.remove(journalPath);
}
