"""Record the Easels section of the Library in the development Zen: opening it from the Library
button, hovering and opening cards beside the Library, search, the Delete menu, a Glance from a
double click, closing the Library, and View Easels from the Command Bar.
The window is captured with PrintWindow (never foregrounded or screen-grabbed), open menus are
composited in, and the cursor is drawn in.
usage: python -I demo-video/easels-library/scripts/record.py <marionette port> <out.mp4>"""
import ctypes, importlib.util, json, subprocess, sys, threading, time
from ctypes import wintypes
from pathlib import Path

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root / 'artifacts' / 'test-python'))
from marionette_driver.marionette import ActionSequence, Marionette
from PIL import Image, ImageDraw

spec = importlib.util.spec_from_file_location('dw', root / 'apps/installer/scripts/dev-window.py')
dw = importlib.util.module_from_spec(spec); spec.loader.exec_module(dw)
dw.u.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
dw.u.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]

port, out = int(sys.argv[1]), sys.argv[2]
FPS, WIDTH, HEIGHT = 30, 1280, 800
PAGE = 'https://en.wikipedia.org/wiki/Easel'
cursor = Image.open(root / 'demo-video/settings-window/assets/cursor.png').convert('RGBA')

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

pid = js('return Services.appinfo.processID')
def main_window():
    return max([w for w in dw.windows(pid) if w[1] == 'MozillaWindowClass'], key=lambda w: (w[2][2]-w[2][0])*(w[2][3]-w[2][1]))[0]

def frame():
    hwnd = main_window()
    im, (wx, wy) = dw.grab(hwnd)
    # Menus are separate popup windows: paste them over the window, keeping their real shape.
    for h, _, _ in [w for w in dw.windows(pid) if w[1] == 'MozillaDropShadowWindowClass']:
        pop, (px, py) = dw.grab(h)
        pw, ph = pop.size
        black = Image.eval(pop.convert('L'), lambda v: 255 if v == 0 else 0)
        for corner in ((0, 0), (pw - 1, 0), (0, ph - 1), (pw - 1, ph - 1)):
            if black.getpixel(corner): ImageDraw.floodfill(black, corner, 128)
        im.paste(pop, (px - wx, py - wy), Image.eval(black, lambda v: 0 if v == 128 else 255))
    r = wintypes.RECT(); dw.u.GetClientRect(hwnd, ctypes.byref(r)); p = wintypes.POINT(0, 0); dw.u.ClientToScreen(hwnd, ctypes.byref(p))
    return im.convert('RGB').crop((p.x-wx, p.y-wy, p.x-wx+r.right, p.y-wy+r.bottom))

pointer = {'pos': None}
def act(name='demo-pointer'):
    return ActionSequence(m, 'pointer', name, {'pointerType': 'mouse'})
def move(x, y):
    act().pointer_move(int(x), int(y), origin='viewport').perform()
    pointer['pos'] = (x, y)
def glide(x1, y1, seconds=.6):
    x0, y0 = pointer['pos']
    start = time.time()
    while True:
        k = min(1, (time.time() - start) / seconds)
        e = k * k * (3 - 2 * k)
        move(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e)
        if k >= 1: return
def click(button=0):
    act().pointer_down(button=button).pointer_up(button=button).perform()
def double_click():
    act().pointer_down().pointer_up().pause(60).pointer_down().pointer_up().perform()
def keys(text, delay=.11):
    for ch in text:
        ActionSequence(m, 'key', 'demo-keys').key_down(ch).key_up(ch).perform()
        time.sleep(delay)
def accel(ch):
    ActionSequence(m, 'key', 'demo-keys').key_down('').key_down(ch).key_up(ch).key_up('').perform()
ESC, ENTER, BACKSPACE, DOWN = '', '', '', ''

def center(selector):
    r = js('''const e = document.querySelector(arguments[0]) ?? document.querySelector("zen-library")?.querySelector(arguments[0]);
      if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];''', selector)
    if not r: raise RuntimeError(f'{selector} is not on screen')
    return r
def card(index):
    return js('''const c = document.querySelectorAll("zennia-library-easels-section .zennia-easels-card")[arguments[0]];
      const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];''', index)

# Keeps the development window and its menus behind other windows while the take runs.
guard = subprocess.Popen([sys.executable, '-I', str(root / 'apps/installer/scripts/dev-window.py'), 'guard', str(pid)],
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
guard.stdout.readline()

initial_rect = js('return {x:screenX, y:screenY, width:outerWidth, height:outerHeight}')
initial_mode = js('return Services.prefs.prefHasUserValue("zennia.appearance.mode") ? Services.prefs.getStringPref("zennia.appearance.mode") : null')
recording = False
try:
    js('Services.prefs.setStringPref("zennia.appearance.mode", "light")')
    m.set_window_rect(width=WIDTH, height=HEIGHT)
    run('''const page = args[0];
      const Library = document.querySelector("zen-library").constructor;
      if (Library.isLibraryOpen) Library.animateProgress(0);
      for (const tab of [...gBrowser.tabs]) {
        const spec = tab.linkedBrowser?.currentURI?.spec ?? "";
        if (!tab.pinned && spec.startsWith("chrome://zennia/content/easels/")) gBrowser.removeTab(tab, {animate: false});
      }
      // Marionette's robot icon would otherwise sit in the address bar.
      const style = document.createElementNS("http://www.w3.org/1999/xhtml", "style");
      style.id = "zennia-demo-capture";
      style.textContent = "#remote-control-box { display: none !important; }";
      document.documentElement.append(style);
      const tab = gBrowser.addTab(page, {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(), skipAnimation: true});
      tab.setAttribute("data-zennia-demo", "");
      gBrowser.selectedTab = tab;
      // The Library opens on Media first, so choosing Easels shows in the take.
      Library.getInstance().activeTab = "media";''', PAGE)
    for _ in range(100):
        if js('return !gBrowser.selectedBrowser.isLoadingDocument'): break
        time.sleep(.2)
    time.sleep(1.5)
    dpr = js('return devicePixelRatio')
    w, h = js('return [innerWidth, innerHeight]')
    move(w * .6, h * .55)
    time.sleep(.5)

    fw, fh = frame().size
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{fw}x{fh}', '-r', str(FPS), '-i', '-',
                           '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p',
                           '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    count = [0]
    def record():
        start = time.time()
        while recording:
            due = start + count[0] / FPS
            if time.time() < due: time.sleep(due - time.time())
            image = frame()
            if pointer['pos']:
                x, y = pointer['pos']
                image.paste(cursor, (int(x * dpr) - 2, int(y * dpr) - 2), cursor)
            data = image.tobytes()
            # A slow grab repeats the frame so the video keeps real time.
            for _ in range(max(1, int((time.time() - start) * FPS) - count[0])):
                ff.stdin.write(data); count[0] += 1
    recording = True
    thread = threading.Thread(target=record); thread.start()
    time.sleep(1)

    # The Library button opens the Library, then Easels in its rail.
    glide(*center('#zennia-gift-button'), .8); time.sleep(.25); click(); time.sleep(1.6)
    glide(*center('.zen-library-tab[data-section="easels"]'), .7); time.sleep(.2); click(); time.sleep(1.6)
    # Hovering a card lifts it, as in Arc.
    for i in range(3):
        glide(*card(i), .45); time.sleep(.6)
    # A click shows the easel beside the Library; the next card reuses that tab.
    glide(*card(0), .5); time.sleep(.2); click(); time.sleep(2.2)
    glide(*card(1), .5); time.sleep(.2); click(); time.sleep(2.2)
    # Search by title.
    glide(*center('zennia-library-easels-section .zen-library-search-box input'), .6); click(); time.sleep(.3)
    keys('parity'); time.sleep(1.4)
    keys(BACKSPACE * 6, .06); time.sleep(.8)
    # A right click offers Delete.
    glide(*card(2), .6); time.sleep(.2); click(2); time.sleep(1.8)
    keys(ESC); time.sleep(.6)
    # A double click opens the easel in a Glance, like Arc's Peek.
    glide(*card(0), .5); time.sleep(.2); double_click(); time.sleep(2.6)
    glide(*center('.zen-glance-sidebar-close'), .7); time.sleep(.2); click(); time.sleep(1.6)
    # Closing the Library leaves the easel open in its tab.
    glide(*center('[data-l10n-id="library-footer-close-button"]'), .7); time.sleep(.2); click(); time.sleep(1.6)
    # View Easels… in the Command Bar opens the Library on Easels.
    glide(w * .6, h * .5, .5)
    accel('l'); time.sleep(.5)
    keys('view easels', .08); time.sleep(.9)
    # Firefox keeps its search row first; View Easels… is the next row.
    keys(DOWN); time.sleep(.5)
    keys(ENTER); time.sleep(2.4)

    recording = False; thread.join()
    ff.stdin.close()
    if ff.wait(): raise SystemExit(ff.returncode)
    print(json.dumps({'out': out, 'frames': count[0], 'seconds': round(count[0] / FPS, 1), 'size': [fw, fh], 'dpr': dpr}))
finally:
    recording = False
    try:
        run('''const Library = document.querySelector("zen-library").constructor;
          if (Library.isLibraryOpen) Library.animateProgress(0);
          for (const tab of [...gBrowser.tabs]) {
            const spec = tab.linkedBrowser?.currentURI?.spec ?? "";
            if (tab.hasAttribute("data-zennia-demo") || (!tab.pinned && spec.startsWith("chrome://zennia/content/easels/")))
              gBrowser.removeTab(tab, {animate: false, skipSessionStore: true});
          }
          document.getElementById("zennia-demo-capture")?.remove();''')
    finally:
        if initial_mode is None: js('Services.prefs.clearUserPref("zennia.appearance.mode")')
        else: js('Services.prefs.setStringPref("zennia.appearance.mode", arguments[0])', initial_mode)
        m.set_window_rect(**initial_rect)
        m.delete_session()
        guard.stdin.close(); guard.wait(timeout=10)
