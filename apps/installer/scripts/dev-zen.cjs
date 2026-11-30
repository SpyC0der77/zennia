// Versioned development Zen instances must stay on
// the version they are named after. Zen updates itself unless an enterprise
// policy turns that off, so this writes one into each development app.
// Usage: node scripts/dev-zen.cjs            (lock every development instance)
//        node scripts/dev-zen.cjs <app folder>
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../installer/engine.cjs');

const instancesDir = path.resolve(__dirname, '..', '..', '..', 'zen-instances');
const rootFile = path.join(instancesDir, 'dev-zen-root.txt');
const configuredRoot = fs.existsSync(rootFile) ? fs.readFileSync(rootFile, 'utf8').trim() : null;
if (configuredRoot !== null && !path.isAbsolute(configuredRoot))
  throw new Error(`Set an absolute development directory in ${rootFile}.`);
const ROOT = path.resolve(configuredRoot ?? path.join(instancesDir, 'dev-zen'));
const POLICIES = { DisableAppUpdate: true, DontCheckDefaultBrowser: true };

// Adds the policies to the app's distribution/policies.json, keeping any others.
function disableUpdates(app) {
  const distribution = path.join(engine.layout(app).resources, 'distribution');
  const file = path.join(distribution, 'policies.json');
  for (const item of [distribution, file]) {
    if (fs.lstatSync(item, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`Refusing linked policy path: ${item}`);
  }
  const existing = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const merged = { ...existing, policies: { ...existing.policies, ...POLICIES } };
  fs.mkdirSync(distribution, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(merged, null, 2) + '\n');
  return file;
}

function appVersion(app) {
  const { resources } = engine.layout(app);
  for (const ini of [path.join(resources, 'application.ini'), path.join(resources, 'browser', 'application.ini')]) {
    try { return engine.parseIni(fs.readFileSync(ini, 'utf8')).App?.Version; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return undefined;
}

// Every development app, with the version its folder names and the one it runs.
function instances(root = ROOT) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).flatMap(entry => {
    const app = ['Zen', 'Zen.app'].map(name => path.join(root, entry.name, name)).find(fs.existsSync);
    if (!app) return [];
    try { return [{ folder: entry.name, app, profile: path.join(root, entry.name, 'profile'), version: appVersion(app) }]; }
    catch (error) { console.warn(`Skipping ${app}: ${error.message}`); return []; }
  });
}

module.exports = { disableUpdates, instances, appVersion, ROOT };

if (require.main === module) {
  const target = process.argv.slice(2).find(arg => arg !== '--');
  if (target === '--root') {
    console.log(ROOT);
    return;
  }
  const apps = target ? [{ app: path.resolve(target), folder: null, version: appVersion(path.resolve(target)) }] : instances();
  if (!apps.length) console.log(`No development instances under ${ROOT}.`);
  for (const { app, folder, version } of apps) {
    if (!version) { console.warn(`Skipping ${app}: could not read the Zen version.`); continue; }
    console.log(`Updates disabled for Zen ${version}: ${disableUpdates(app)}`);
    if (folder && folder !== version)
      console.warn(`  Folder ${folder} holds Zen ${version}. Move it to ${path.join(ROOT, version)} with the installer (see AGENTS.md).`);
  }
}
