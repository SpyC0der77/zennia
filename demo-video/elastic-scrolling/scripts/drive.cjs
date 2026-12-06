// Elastic scrolling off/on and the scrollbar gutter, driven with Marionette input.
const fs = require('fs');
const { Marionette } = require('../../../apps/installer/scripts/marionette.cjs');
const [,, elog, stopFile, mode, port] = process.argv;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let m, handle = {}, win = null, cur = null;

const ev = e => fs.appendFileSync(elog, JSON.stringify({ t: Date.now() / 1000, ...e }) + '\n');
async function handles() { const r = await m.send('WebDriver:GetWindowHandles'); return Array.isArray(r) ? r : r.value; }
async function find(test) {
  for (const h of await handles()) {
    await m.send('WebDriver:SwitchToWindow', { handle: h, focus: false });
    if (test(await m.execute('return location.href'))) return h;
  }
  throw new Error('window not found');
}
async function use(name) { win = name; await m.send('WebDriver:SwitchToWindow', { handle: handle[name], focus: false }); }
async function act(type, list, id = type === 'wheel' ? 'wheel' : 'mouse') {
  const src = type === 'wheel' ? { type: 'wheel', id, actions: list } : { type: 'pointer', id, parameters: { pointerType: 'mouse' }, actions: list };
  await m.send('WebDriver:PerformActions', { actions: [src] });
}
function logMove(x, y, dur) {
  ev({ dur: dur / 1000, win0: cur ? cur.win : win, x0: cur ? cur.x : x, y0: cur ? cur.y : y, win, x, y });
  cur = { win, x, y };
}
// Moves within the current window; a move from the other window is drawn as one glide.
async function move([x, y], dur = 600) {
  if (!cur || cur.win !== win) {
    logMove(x, y, dur);
    // Wait over the browser's page (which has no hover states) while the drawn cursor glides
    // across, so the row only highlights when the cursor reaches it.
    if (win === 'main') await act('pointer', [{ type: 'pointerMove', x: 600, y: Math.round(y), duration: 0, origin: 'viewport' }]);
    await sleep(dur);
    await act('pointer', [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), duration: 0, origin: 'viewport' }]);
    return;
  }
  const n = Math.max(1, Math.round(dur / 50)), sx = cur.x, sy = cur.y;
  for (let i = 1; i <= n; i++) {
    const k = i / n, e = k * k * (3 - 2 * k);
    const px = sx + (x - sx) * e, py = sy + (y - sy) * e;
    logMove(px, py, dur / n);
    await act('pointer', [{ type: 'pointerMove', x: Math.round(px), y: Math.round(py), duration: Math.round(dur / n), origin: 'viewport' }]);
  }
}
async function click(p, dur = 650) {
  await move(p, dur); await sleep(120);
  await act('pointer', [{ type: 'pointerDown', button: 0 }]); await sleep(90); await act('pointer', [{ type: 'pointerUp', button: 0 }]);
}
// Mouse-wheel notches (3 lines each, as Windows sends them), dispatched inside the browser so
// their timing holds, and scrolled by Gecko's own smooth wheel scrolling. `plan` is a list of
// flicks [notches, direction] separated by pauses (ms).
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
async function scroll(plan) {
  const steps = [];
  for (const item of plan) {
    if (typeof item === 'number') { steps.push([item, 0]); continue; }
    const [notches, dir, gap = 55] = item;
    for (let i = 0; i < notches; i++) steps.push([i ? Math.round(gap * (0.75 + rand() * 0.5)) : 0, dir * 3]);
  }
  const sent = await m.execute(`const [x, y, steps] = arguments;
    return (async () => {
      const sent = [];
      for (const [wait, lines] of steps) {
        if (wait) await new Promise(r => setTimeout(r, wait));
        if (lines) { window.windowUtils.sendWheelEvent(x, y, 0, lines, 0, WheelEvent.DOM_DELTA_LINE, 0, 0, lines, 0); sent.push([Date.now() / 1000, Math.sign(lines)]); }
      }
      return sent;
    })();`, [Math.round(cur.x), Math.round(cur.y), steps]);
  // each notch, for the wheel indicator drawn next to the cursor
  for (const [t, dir] of sent) ev({ t, wheel: dir });
}
async function elasticSwitch() {
  return m.execute(`const row=[...document.querySelectorAll('#zennia-settings-panel-appearance .zennia-settings-row')].find(r=>r.textContent.includes('Elastic scrolling'));const r=row.querySelector('input[type=checkbox]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`);
}
const listTop = () => m.execute(`document.querySelector('zen-workspace[active] .workspace-arrowscrollbox').scrollbox.scrollTop=0`);

async function scrollDemo() {
  await move([135, 470], 1100); await sleep(600);
  // down to the end in two flicks, then one more push past it
  await scroll([[4, 1], 380, [5, 1], 450, [4, 1, 60]]); await sleep(1300);
  // back up the same way, and past the top
  await scroll([[4, -1], 380, [5, -1], 450, [4, -1, 60]]); await sleep(1400);
}

(async () => {
  m = await Marionette.connect(Number(port || 2828));
  try {
    handle.settings = await find(u => u.includes('settings.xhtml'));
    handle.main = await find(u => u.startsWith('chrome://browser/content/browser.xhtml'));
    await use('settings');
    await m.execute(`document.getElementById('zennia-settings-tab-appearance').click();document.querySelector('.zennia-settings-body').scrollTo(0,0)`);
    const on = await m.execute(`return Services.prefs.getBoolPref('zennia.appearance.elastic-scroll', true)`);
    if (!on) throw new Error('elastic scrolling must start on');
    await use('main'); await m.execute(`return (async () => { const t = gBrowser.visibleTabs.find(t => t.label === 'Weather' || t.label === 'New Tab' && !t.pinned && t.selected) || gBrowser.visibleTabs.find(t => t.label === 'Weather'); gBrowser.selectedTab = t; await new Promise(r => setTimeout(r, 600)); gBrowser._setTabLabel(t, 'Weather'); })()`);
    await act('pointer', [{ type: 'pointerMove', x: 600, y: 400, duration: 0, origin: 'viewport' }]); await listTop();
    if (mode === 'probe') {
      await use('main');
      console.log(JSON.stringify(await m.execute(`const a=document.querySelector('zen-workspace[active] .workspace-arrowscrollbox');return {h:a.scrollbox.scrollHeight,c:a.scrollbox.clientHeight,r:a.getBoundingClientRect().toJSON()}`)));
      return;
    }
    for (const end = Date.now() + 20000; !fs.existsSync(stopFile + '.started'); await sleep(50)) if (Date.now() > end) throw new Error('recorder did not start');
    await use('settings');
    win = 'settings'; cur = null; logMove(330, 420, 0);
    await act('pointer', [{ type: 'pointerMove', x: 330, y: 420, duration: 0, origin: 'viewport' }]);
    ev({ caption: 'Zennia elastic scrolling: On' });
    await sleep(1300);

    // Off
    const sw = await elasticSwitch();
    await click(sw, 900); await sleep(300);
    ev({ caption: 'Zennia elastic scrolling: Off' });
    await sleep(900);
    await use('main');
    await scrollDemo();

    // On (leave the sidebar first, so its last row does not stay highlighted)
    await act('pointer', [{ type: 'pointerMove', x: 600, y: Math.round(cur.y), duration: 0, origin: 'viewport' }]);
    await use('settings');
    await click(sw, 1100); await sleep(300);
    ev({ caption: 'Zennia elastic scrolling: On' });
    await sleep(900);
    await use('main'); await listTop(); await sleep(200);
    await scrollDemo();

    // Scrollbar gutter, zoomed in
    ev({ caption: 'Rows beside the scrollbar make room for it' });
    await listTop();
    ev({ mode: 'zoom' });
    await move([140, 400], 500); await sleep(1200);
    // the thumb sits at the top: the selected tab and the Clear button area pull in
    const sep = await m.execute(`const s=document.querySelector('zen-workspace[active] .pinned-tabs-container-separator');const r=s.getBoundingClientRect();return [r.left+r.width*0.8,r.top+r.height/2]`);
    await move(sep, 900); await sleep(1600);
    await move([140, 420], 700); await sleep(400);
    // slow scroll, one notch at a time: rows ease in as the thumb reaches them and back out after
    await scroll(Array.from({ length: 9 }, (_, i) => i ? [400 + Math.round(rand() * 150), [1, 1]] : [[1, 1]]).flat());
    await sleep(900);
    await scroll(Array.from({ length: 9 }, (_, i) => i ? [400 + Math.round(rand() * 150), [1, -1]] : [[1, -1]]).flat());
    await sleep(1600);
    await act('pointer', [{ type: 'pointerMove', x: 600, y: 400, duration: 0, origin: 'viewport' }]);
  } finally {
    if (mode !== 'probe') fs.writeFileSync(stopFile, 'stop');
    await m.close();
  }
})().catch(e => { console.error(e); if (mode !== 'probe') fs.writeFileSync(stopFile, 'stop'); process.exit(1); });
