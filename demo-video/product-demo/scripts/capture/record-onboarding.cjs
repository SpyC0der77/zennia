const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const { mkdirSync, mkdtempSync } = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { once } = require('node:events');
const { promisify } = require('node:util');

const demo = path.resolve(__dirname, '../..');
const installer = path.resolve(demo, '../../apps/installer/installer');
const engine = require(path.join(installer, 'engine.cjs'));
const runtime = path.join(demo, 'runtime');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function record() {
  if (process.platform !== 'win32') throw new Error('The product walkthrough uses the Windows installer.');
  const source = process.env.ARC_DEMO_ZEN_SOURCE;
  if (!source) throw new Error('Set ARC_DEMO_ZEN_SOURCE to an unpatched Zen application folder.');
  const output = path.resolve(process.argv[2] || path.join(demo, 'recordings/onboarding-window.mp4'));
  mkdirSync(runtime, { recursive: true });
  const session = mkdtempSync(path.join(runtime, 'onboarding-'));
  const installation = path.join(session, 'Zen');
  const profile = path.join(session, 'Default');
  const executable = engine.layout(installation).exe;
  app.disableHardwareAcceleration();
  app.setPath('userData', path.join(session, 'Electron'));
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  console.log('Demo fixture: ' + session);

  const checkClosed = async exe => {
    if (exe !== executable) throw new Error('Unexpected application outside the demo fixture.');
    const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name = 'zen.exe'\" | Select-Object -ExpandProperty ExecutablePath"
    ], { windowsHide: true });
    if (stdout.split(/\r?\n/).some(p => p.trim().toLowerCase() === exe.toLowerCase())) {
      throw new Error('The demo fixture is running.');
    }
  };

  await fs.cp(source, installation, { recursive: true });
  await fs.mkdir(profile);
  await fs.writeFile(path.join(profile, 'prefs.js'), '// Disposable demo profile\n');
  await engine.validate(installation, profile, { checkClosed });
  const handle = (name, handler) => ipcMain.handle('zennia:' + name, async (_, ...args) => {
    try { return { ok: true, value: await handler(...args) }; }
    catch (error) { return { ok: false, error: error.message }; }
  });
  handle('update-selection', () => null);
  handle('discover', () => ({
    platform: process.platform, version: engine.VERSION, supportedZen: engine.SUPPORTED,
    apps: [installation], profiles: [{ name: 'Default', path: profile }],
  }));
  const inspect = () => engine.inspect(installation, profile);
  handle('inspect', inspect);
  handle('apply', (action, choice) => {
    if (action !== 'install' || choice.installation !== installation || choice.profile !== profile) {
      throw new Error('Expected to install into the demo fixture.');
    }
    return engine.install(installation, profile, { checkClosed });
  });

  await app.whenReady();
  const window = new BrowserWindow({
    width: 1080, height: 740, useContentSize: true, show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(installer, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  await window.loadFile(path.join(installer, 'ui/index.html'));
  for (let attempts = 0; ; attempts++) {
    if (await window.webContents.executeJavaScript(
      "Boolean(document.getElementById('installation').value) && !document.getElementById('begin').disabled"
    )) break;
    if (attempts === 100) throw new Error('Installer did not discover the demo fixture.');
    await wait(50);
  }

  await fs.mkdir(path.dirname(output), { recursive: true });
  const ffmpeg = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', '30',
    '-vcodec', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16',
    '-pix_fmt', 'yuv420p', output], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  const encoded = once(ffmpeg, 'close');
  const actions = [[3, 'begin'], [6.6, 'browser-next'], [10.2, 'profile-next'], [14, 'install'], [18.3, 'finish']];
  const cues = [];
  const start = performance.now();
  for (let frame = 0; frame < 570; frame++) {
    if (actions.length && frame >= Math.round(actions[0][0] * 30)) {
      const [seconds, id] = actions.shift();
      const center = await window.webContents.executeJavaScript(
        '(() => { const button = document.getElementById(' + JSON.stringify(id) + ');' +
        'const box = button.getBoundingClientRect();' +
        "if (button.disabled || button.closest('[inert]')) throw new Error('Button unavailable: ' + button.id);" +
        "if (button.id !== 'finish') button.click();" +
        'return [box.left + box.width / 2, box.top + box.height / 2]; })()'
      );
      cues.push([seconds, ...center]);
    }
    const png = (await window.webContents.capturePage()).toPNG();
    if (!ffmpeg.stdin.write(png)) await once(ffmpeg.stdin, 'drain');
    const delay = start + (frame + 1) * 1000 / 30 - performance.now();
    if (delay > 0) await wait(delay);
  }
  ffmpeg.stdin.end();
  const [status] = await encoded;
  if (status || (await inspect()).installedVersion !== engine.VERSION) {
    throw new Error('The installer recording did not complete.');
  }
  await fs.writeFile(path.join(path.dirname(output), 'onboarding-cursor.json'), JSON.stringify(cues) + '\n');
  await engine.remove(installation, profile, { checkClosed });
  window.destroy();
  console.log(output);
  app.quit();
}

record().catch(error => {
  console.error(error);
  app.exit(1);
});
