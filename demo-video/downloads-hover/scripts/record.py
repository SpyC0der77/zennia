"""Record the downloads hover list opening and closing over a long tab list in the development Zen.
The window is captured with PrintWindow (never foregrounded or screen-grabbed) and the cursor is drawn in.
usage: python -I demo-video/downloads-hover/scripts/record.py <marionette port> <out.mp4>"""
import base64, ctypes, importlib.util, json, subprocess, sys, threading, time
from ctypes import wintypes
from pathlib import Path

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / 'artifacts' / 'test-python'))
from marionette_driver.marionette import ActionSequence, Marionette
from PIL import Image

spec = importlib.util.spec_from_file_location('dw', root / 'apps/installer/scripts/dev-window.py')
dw = importlib.util.module_from_spec(spec); spec.loader.exec_module(dw)
dw.u.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
dw.u.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]

port, out = int(sys.argv[1]), sys.argv[2]
FPS, WIDTH, HEIGHT = 30, 1240, 776
cursor = Image.open(Path(__file__).resolve().parents[2] / 'settings-window/assets/cursor.png').convert('RGBA')

def icon(file):
    data = file.read_bytes()
    return f"data:{'image/png' if data.startswith(b'\x89PNG') else 'image/x-icon'};base64,{base64.b64encode(data).decode()}"
cached = root / 'artifacts/onboarding-site-icons'
icons = {n: icon(cached / f'{n}.img') for n in ['github', 'gmail', 'calendar', 'spotify', 'wikipedia', 'mdn', 'youtube']}
icons['figma'] = icon(root / 'artifacts/website/figma-favicon.png')

# A long list of everyday tabs, so the downloads list opens across tab rows.
TABS = [
    ('Inbox - Gmail', 'https://mail.google.com/', 'gmail'), ('Calendar', 'https://calendar.google.com/', 'calendar'),
    ('GitHub', 'https://github.com/', 'github'), ('Pull requests - GitHub', 'https://github.com/pulls', 'github'),
    ('Figma', 'https://www.figma.com/', 'figma'), ('MDN Web Docs', 'https://developer.mozilla.org/', 'mdn'),
    ('Array.prototype.map() - MDN', 'https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Array/map', 'mdn'),
    ('Spotify', 'https://open.spotify.com/', 'spotify'), ('YouTube', 'https://www.youtube.com/', 'youtube'),
    ('Lo-fi beats - YouTube', 'https://www.youtube.com/results?search_query=lofi', 'youtube'),
    ('Wikipedia', 'https://en.wikipedia.org/', 'wikipedia'), ('Issues - GitHub', 'https://github.com/issues', 'github'),
    ('Design system - Figma', 'https://www.figma.com/files', 'figma'), ('Team calendar', 'https://calendar.google.com/calendar/r/week', 'calendar'),
]
PAGE = 'https://en.wikipedia.org/wiki/Zen_Browser'

m = Marionette('localhost', port=port, socket_timeout=60)
m.start_session()
m.set_context('chrome')

def js(source, *args):
    return m.execute_script(source, script_args=list(args))

def run(source, *args):
    result = m.execute_async_script('''const args = Array.from(arguments), done = args.pop();
      (async () => {''' + source + '''})().then(value => done({value}), error => done({error:String(error)}));''', script_args=list(args))
    if 'error' in result: raise RuntimeError(result['error'])
    return result.get('value')

def wait_for(condition, what, tries=100):
    for _ in range(tries):
        if js(condition): return
        time.sleep(.2)
    raise RuntimeError(f'{what} did not happen')

pid = js('return Services.appinfo.processID')
hwnd = max([w for w in dw.windows(pid) if w[1] == 'MozillaWindowClass'], key=lambda w: (w[2][2]-w[2][0])*(w[2][3]-w[2][1]))[0]

def client_frame():
    im, (wx, wy) = dw.grab(hwnd)
    r = wintypes.RECT(); dw.u.GetClientRect(hwnd, ctypes.byref(r)); p = wintypes.POINT(0, 0); dw.u.ClientToScreen(hwnd, ctypes.byref(p))
    return im.convert('RGB').crop((p.x-wx, p.y-wy, p.x-wx+r.right, p.y-wy+r.bottom))

pointer = {'pos': None}
def move(x, y):
    ActionSequence(m, 'pointer', 'demo-pointer', {'pointerType': 'mouse'}).pointer_move(int(x), int(y), origin='viewport').perform()
    pointer['pos'] = (x, y)

def glide(x1, y1, seconds):
    x0, y0 = pointer['pos']
    start = time.time()
    while True:
        k = min(1, (time.time() - start) / seconds)
        e = k * k * (3 - 2 * k)
        move(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e)
        if k >= 1: return

initial_rect = js('return {x:screenX, y:screenY, width:outerWidth, height:outerHeight}')
initial_mode = js('return Services.prefs.prefHasUserValue("zennia.appearance.mode") ? Services.prefs.getStringPref("zennia.appearance.mode") : null')
assert not js('return Zennia.debug.enabled'), 'Debug Mode is already on in this window'
recording = False
try:
    js('Services.prefs.setStringPref("zennia.appearance.mode", "light")')
    m.set_window_rect(width=WIDTH, height=HEIGHT)
    run('await Zennia.debug.enable(); await Zennia.setRail(false);')
    wait_for('return document.documentElement.getAttribute("data-zennia-debug") === "true"', 'Debug Mode')
    # Debug Mode supplies the sample downloads; its Work space holds only these tabs for the recording.
    run('''const [tabs, page] = args;
      const style = document.createElementNS('http://www.w3.org/1999/xhtml', 'style');
      style.id = 'zennia-demo-capture';
      style.textContent = '#remote-control-box, #navigator-toolbox .tabbrowser-tab:not([data-zennia-demo]):not([zen-essential]), zen-folder { display:none !important; }' +
        ' #navigator-toolbox, #navigator-toolbox * { scrollbar-width: none !important; }';
      document.documentElement.append(style);
      // The tab list's scrollbar lives in each arrowscrollbox's shadow root.
      for (const box of document.querySelectorAll('.workspace-arrowscrollbox')) {
        const inner = document.createElementNS('http://www.w3.org/1999/xhtml', 'style');
        inner.className = 'zennia-demo-capture';
        inner.textContent = 'scrollbox { scrollbar-width: none !important; }';
        box.shadowRoot?.append(inner);
      }
      const space = gZenWorkspaces.getWorkspaces().find(s => s.name === 'Debug Work');
      await gZenWorkspaces.changeWorkspaceWithID(space.uuid);
      for (const s of gZenWorkspaces.getWorkspaces()) if (s.zenniaDebugToken) { s.name = s.name.replace('Debug ', ''); await gZenWorkspaces.saveWorkspace(s); }
      const principal = Services.scriptSecurityManager.getSystemPrincipal();
      window.zenniaDemoTabs = [];
      for (const [label, url, type] of [...tabs].reverse()) {
        const tab = gBrowser.addTab(url, {triggeringPrincipal: principal, skipAnimation: true, createLazyBrowser: true});
        tab.setAttribute('data-zennia-demo', '');
        gZenWorkspaces.moveTabToWorkspace(tab, space.uuid);
        window.zenniaDemoTabs.push({tab, label, type});
      }
      const selected = gBrowser.addTab(page, {triggeringPrincipal: principal, skipAnimation: true});
      selected.setAttribute('data-zennia-demo', '');
      gZenWorkspaces.moveTabToWorkspace(selected, space.uuid);
      gBrowser.selectedTab = selected;''', TABS, PAGE)
    wait_for(f'return !gBrowser.selectedBrowser.isLoadingDocument && gBrowser.selectedBrowser.currentURI.spec.startsWith({json.dumps(PAGE)})', 'page load')
    time.sleep(1.5)
    js('''const icons = arguments[0];
      // Debug Mode's Essentials are local pages: give them the sites they stand for.
      const essentials = {'Mail': ['Inbox - Gmail', 'gmail'], 'Calendar': ['Calendar', 'calendar'], 'Source code': ['GitHub', 'github']};
      for (const tab of gBrowser.tabs) {
        const value = tab.hasAttribute('zen-essential') && tab.hasAttribute('zennia-debug-token') && essentials[tab.label];
        if (value) window.zenniaDemoTabs.push({tab, label: value[0], type: value[1]});
      }
      for (const {tab, label, type} of window.zenniaDemoTabs) { gBrowser.setIcon(tab, icons[type]); tab.setAttribute('label', label); tab.label = label; }''', icons)
    time.sleep(1)
    dpr = js('return devicePixelRatio')
    w, h = js('return [innerWidth, innerHeight]')
    gift = js('const r = document.getElementById("zennia-gift-button").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];')
    rest = (w * 0.62, h * 0.55)
    move(*rest)
    time.sleep(.6)

    fw, fh = client_frame().size
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{fw}x{fh}', '-r', str(FPS), '-i', '-',
                           '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p',
                           '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    count = [0]
    def record():
        start = time.time()
        while recording:
            due = start + count[0] / FPS
            if time.time() < due: time.sleep(due - time.time())
            frame = client_frame()
            if pointer['pos']:
                x, y = pointer['pos']
                frame.paste(cursor, (int(x * dpr) - 2, int(y * dpr) - 2), cursor)
            data = frame.tobytes()
            # A slow grab repeats the frame so the video keeps real time.
            for _ in range(max(1, int((time.time() - start) * FPS) - count[0])):
                ff.stdin.write(data); count[0] += 1
    recording = True
    thread = threading.Thread(target=record); thread.start()
    time.sleep(1.2)
    for _ in range(2):
        glide(*gift, .7)
        time.sleep(2.6)          # the tabs fade, then the files rise in
        glide(*rest, .6)
        time.sleep(1.8)          # the list sinks away and the tabs return
    recording = False; thread.join()
    ff.stdin.close()
    if ff.wait(): raise SystemExit(ff.returncode)
    print(json.dumps({'out': out, 'frames': count[0], 'size': [fw, fh], 'dpr': dpr}))
finally:
    recording = False
    try:
        move(w // 2, h // 2) if 'w' in dir() else None
        run('''Zennia.hideDownloads();
          for (const tab of Array.from(gBrowser.tabs)) if (tab.hasAttribute('data-zennia-demo')) gBrowser.removeTab(tab, {animate: false, skipSessionStore: true});
          document.getElementById('zennia-demo-capture')?.remove(); delete window.zenniaDemoTabs;
          for (const box of document.querySelectorAll('.workspace-arrowscrollbox')) box.shadowRoot?.querySelector('.zennia-demo-capture')?.remove();
          for (const s of gZenWorkspaces.getWorkspaces()) if (s.zenniaDebugToken && !s.name.startsWith('Debug ')) { s.name = 'Debug ' + s.name; await gZenWorkspaces.saveWorkspace(s); }
          if (Zennia.debug.enabled) await Zennia.debug.disable();''')
    finally:
        if initial_mode is None: js('Services.prefs.clearUserPref("zennia.appearance.mode")')
        else: js('Services.prefs.setStringPref("zennia.appearance.mode", arguments[0])', initial_mode)
        m.set_window_rect(**initial_rect)
        m.delete_session()
