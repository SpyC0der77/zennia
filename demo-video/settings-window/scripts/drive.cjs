// Drives the dev Zen settings window with Marionette pointer actions and logs the cursor path.
const fs = require('fs');
const { Marionette } = require('../../../apps/installer/scripts/marionette.cjs');
const [,, clog, stopFile, mode, port] = process.argv;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let m, settingsHandle, cur = null, origin = [0, 0];

async function handles() {
  const r = await m.send('WebDriver:GetWindowHandles');
  return Array.isArray(r) ? r : r.value;
}
async function windowFor(test) {
  for (let tries = 0; tries < 40; tries++) {
    for (const h of await handles()) {
      await m.send('WebDriver:SwitchToWindow', { handle: h, focus: false });
      if ((await m.execute('return location.href')).includes(test)) return h;
    }
    await sleep(100);
  }
  throw new Error('no window ' + test);
}
async function use(handle) {
  await m.send('WebDriver:SwitchToWindow', { handle, focus: false });
  origin = await m.execute('return [mozInnerScreenX, mozInnerScreenY]');
}
// A point on an element (fractions across it) in viewport coordinates.
async function at(sel, fx = 0.5, fy = 0.5) {
  return m.execute(`const e=document.querySelector(arguments[0]);if(!e)throw new Error('missing '+arguments[0]);const r=e.getBoundingClientRect();return [r.left+r.width*arguments[1], r.top+r.height*arguments[2]]`, [sel, fx, fy]);
}
function log(x, y, dur) {
  const sx = origin[0] + x, sy = origin[1] + y;
  const e = { t: Date.now() / 1000, dur: dur / 1000, x0: cur ? cur[0] : sx, y0: cur ? cur[1] : sy, x: sx, y: sy };
  fs.appendFileSync(clog, JSON.stringify(e) + '\n'); cur = [sx, sy];
}
async function act(list) {
  await m.send('WebDriver:PerformActions', { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: list }] });
}
async function jump([x, y]) {
  cur = null; log(x, y, 0);
  await act([{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), duration: 0, origin: 'viewport' }]);
}
async function move([x, y], dur = 600) {
  // Eased path: short linear segments on a smoothstep curve.
  const n = Math.max(1, Math.round(dur / 50));
  const start = cur ? [cur[0] - origin[0], cur[1] - origin[1]] : [x, y];
  for (let i = 1; i <= n; i++) {
    const k = i / n, e = k * k * (3 - 2 * k);
    const px = start[0] + (x - start[0]) * e, py = start[1] + (y - start[1]) * e;
    log(px, py, dur / n);
    await act([{ type: 'pointerMove', x: Math.round(px), y: Math.round(py), duration: Math.round(dur / n), origin: 'viewport' }]);
  }
}
async function down() { await act([{ type: 'pointerDown', button: 0 }]); }
async function up() { await act([{ type: 'pointerUp', button: 0 }]); }
async function click(p, dur = 650, hold = 90) { await move(p, dur); await sleep(120); await down(); await sleep(hold); await up(); }
async function drag(points, durEach = 500) { await down(); await sleep(150); for (const p of points) await move(p, durEach); await sleep(150); await up(); }
async function scrollPanel(dy) {
  await m.execute(`document.querySelector('.zennia-settings-body').scrollBy({top: arguments[0], behavior: 'smooth'})`, [dy]);
  await sleep(900);
}
async function thumb(sel, value) {
  return m.execute(`const i=document.querySelector(arguments[0]);const r=i.getBoundingClientRect();const tw=34;const k=(arguments[1]-i.min)/(i.max-i.min);return [r.left+tw/2+k*(r.width-tw), r.top+r.height/2]`, [sel, value]);
}

(async () => {
  m = await Marionette.connect(Number(port || 2828));
  try {
    settingsHandle = await windowFor('settings.xhtml');
    await use(settingsHandle);
    await m.execute(`document.getElementById('zennia-settings-tab-appearance').click();document.querySelector('.zennia-settings-body').scrollTo(0,0)`);
    if (mode === 'probe') { console.log(JSON.stringify({ origin, body: await at('.zennia-settings-body'), radius: await thumb('#zennia-content-radius', 10) })); return; }
    for (const end = Date.now() + 20000; !fs.existsSync(stopFile + '.started'); await sleep(50)) {
      if (Date.now() > end) throw new Error('recorder did not start');
    }
    await jump([330, 330]);
    await sleep(1200);

    // 1. Section tiles
    await click(await at('#zennia-settings-tab-colors'), 800); await sleep(1300);
    await click(await at('#zennia-settings-tab-presets')); await sleep(1500);
    await click(await at('#zennia-settings-tab-updates')); await sleep(1000);

    // 2. Release track dropdown melts out of its button
    await click(await at('#zennia-settings-panel-updates .zennia-select-trigger'), 700); await sleep(1100);
    const items = await m.execute(`return [...document.querySelectorAll('#zennia-settings-panel-updates .zennia-select-menu button')].map(b=>{const r=b.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})`);
    await move(items[1], 500); await sleep(500); await move(items[0], 400); await sleep(300);
    await click(items[0], 200); await sleep(1100);

    // 3. Back to Appearance, theme mode segmented lens
    await click(await at('#zennia-settings-tab-appearance'), 800); await sleep(900);
    await click(await at('label:has(#zennia-appearance-dark)'), 700); await sleep(1800);
    await click(await at('label:has(#zennia-appearance-system)'), 500); await sleep(1400);
    await click(await at('label:has(#zennia-appearance-light)'), 600); await sleep(1500);

    // 4. Liquid Glass slider: press and drag
    await move(await thumb('#zennia-content-radius', 10), 700); await sleep(300);
    await drag([await thumb('#zennia-content-radius', 2), await thumb('#zennia-content-radius', 16), await thumb('#zennia-content-radius', 10)], 900);
    await sleep(900);

    // 5. Switches
    const elastic = await m.execute(`const row=[...document.querySelectorAll('#zennia-settings-panel-appearance .zennia-settings-row')].find(r=>r.textContent.includes('Elastic scrolling'));const r=row.querySelector('input[type=checkbox]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`);
    await click(elastic, 700); await sleep(900);
    await click(elastic, 300); await sleep(1100);

    // 6. Color editor
    await move([330, 420], 500);
    await scrollPanel(330);
    await click(await at('[data-appearance-key=background] .zennia-color-swatch'), 700); await sleep(1300);
    const editor = await windowFor('color-editor');
    await use(editor);
    const sv = await at('.zennia-sv', 0.35, 0.55);
    await jump([sv[0] - 40, sv[1] + 30]);
    await move(sv, 500); await sleep(200);
    await drag([await at('.zennia-sv', 0.7, 0.3), await at('.zennia-sv', 0.55, 0.15)], 800); await sleep(500);
    const hb = await m.execute(`const r=document.querySelector('.zennia-hue').getBoundingClientRect();return [r.left,r.width,r.top+r.height/2]`);
    await move([hb[0] + hb[1] * 0.08, hb[2]], 600); await sleep(200);
    await drag([[hb[0] + hb[1] * 0.6, hb[2]], [hb[0] + hb[1] * 0.75, hb[2]]], 900); await sleep(900);
    const done = await m.execute(`const b=[...document.querySelectorAll('button')].find(b=>/done/i.test(b.textContent));const r=b.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`);
    // Done closes the editor window, so the release lands on a closed window.
    await move(done, 700); await sleep(120); await down(); await sleep(90); await up().catch(() => {});
    await use(settingsHandle);
    await jump([420, 520]);
    await sleep(900);
    await scrollPanel(-330); await sleep(800);
  } finally {
    if (mode !== 'probe') fs.writeFileSync(stopFile, 'stop');
    await m.close();
  }
})().catch(e => { console.error(e); if (mode !== 'probe') fs.writeFileSync(stopFile, 'stop'); process.exit(1); });
