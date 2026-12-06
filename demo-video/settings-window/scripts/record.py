"""Compose the dev Zen settings window, its color editor dialog and popups onto a 1280x720
wallpaper with a drawn cursor, captured with PrintWindow (never foregrounds or screen-grabs).
usage: record.py <pid> <out.mp4> <stopfile> <cursorlog> [fps]"""
import ctypes, importlib.util, json, os, subprocess, sys, time
from ctypes import wintypes
from pathlib import Path
spec = importlib.util.spec_from_file_location('dw', Path(__file__).resolve().parents[3] / 'apps/installer/scripts/dev-window.py')
dw = importlib.util.module_from_spec(spec); spec.loader.exec_module(dw)
from PIL import Image, ImageDraw, ImageFilter
ASSETS = Path(__file__).resolve().parents[1] / 'assets'
W, H = 1280, 720
dw.u.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
dw.u.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]

def title(h):
    b = ctypes.create_unicode_buffer(256); dw.u.GetWindowTextW(h, b, 256); return b.value

def client(h):
    r = wintypes.RECT(); dw.u.GetClientRect(h, ctypes.byref(r)); p = wintypes.POINT(0, 0); dw.u.ClientToScreen(h, ctypes.byref(p))
    return p.x, p.y, r.right, r.bottom

def grab_client(h):
    im, (wx, wy) = dw.grab(h)
    cx, cy, cw, ch = client(h)
    return im.convert('RGB').crop((cx-wx, cy-wy, cx-wx+cw, cy-wy+ch)), (cx, cy)

def shadow(size, radius=8, blur=18, alpha=90):
    w, h = size; pad = blur*2
    m = Image.new('L', (w+pad*2, h+pad*2), 0); ImageDraw.Draw(m).rounded_rectangle((pad, pad+6, pad+w, pad+h+6), radius, fill=alpha)
    return m.filter(ImageFilter.GaussianBlur(blur)), pad

def rounded(im, radius=8):
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width-1, im.height-1), radius, fill=255); return m

wall = Image.open(ASSETS / 'wallpaper.jpg').convert('RGB')
s = max(W/wall.width, H/wall.height); wall = wall.resize((int(wall.width*s)+1, int(wall.height*s)+1)).crop((0, 0, W, H)).filter(ImageFilter.GaussianBlur(6))
cursor = Image.open(ASSETS / 'cursor.png').convert('RGBA')
shadows = {}

def cursor_at(log, t):
    pos = None
    for e in log:
        if e['t'] > t: break
        if e['dur'] <= 0 or t >= e['t'] + e['dur']: pos = (e['x'], e['y'])
        else:
            k = (t - e['t']) / e['dur']; pos = (e['x0'] + (e['x']-e['x0'])*k, e['y0'] + (e['y']-e['y0'])*k)
    return pos

if __name__ == '__main__':
    pid, out, stop, clog = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
    fps = float(sys.argv[5]) if len(sys.argv) > 5 else 30
    main = max([w for w in dw.windows(pid) if w[1] == 'MozillaWindowClass'], key=lambda w: (w[2][2]-w[2][0])*(w[2][3]-w[2][1]))[0]
    sh = [w[0] for w in dw.windows(pid) if w[1] == 'MozillaWindowClass' and w[0] != main][0]
    sx, sy, sw, shh = client(sh)
    ox, oy = (W - sw)//2, (H - shh)//2          # settings client origin on the canvas
    def to_canvas(x, y): return int(ox + x - sx), int(oy + y - sy)
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
                           '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    start = time.time(); n = 0; last = None; dup = 0
    open(stop + '.started', 'w').write(json.dumps({'start': start, 'settings_screen': [sx, sy]}))
    while not os.path.exists(stop):
        due = start + n/fps
        if time.time() < due: time.sleep(due - time.time())
        try:
            canvas = wall.copy()
            layers = [(sh, 'settings')] + [(w[0], 'dialog') for w in dw.windows(pid) if w[1] == 'MozillaDialogClass']
            for h, kind in layers:
                im, (cx, cy) = grab_client(h)
                px, py = to_canvas(cx, cy)
                key = im.size
                if key not in shadows: shadows[key] = shadow(im.size)
                m, pad = shadows[key]
                canvas.paste((0, 0, 0), (px-pad, py-pad), m)
                canvas.paste(im, (px, py), rounded(im))
            for h, cls, r in dw.windows(pid):
                if cls != 'MozillaDropShadowWindowClass': continue
                im, (qx, qy) = dw.grab(h); w_, h_ = im.size
                black = Image.eval(im.convert('L'), lambda v: 255 if v == 0 else 0)
                for c in ((0, 0), (w_-1, 0), (0, h_-1), (w_-1, h_-1)):
                    if black.getpixel(c): ImageDraw.floodfill(black, c, 128)
                canvas.paste(im.convert('RGB'), to_canvas(qx, qy), Image.eval(black, lambda v: 0 if v == 128 else 255))
            try: log = [json.loads(l) for l in open(clog) if l.strip()]
            except FileNotFoundError: log = []
            p = cursor_at(log, time.time())
            if p: canvas.paste(cursor, to_canvas(*p), cursor)
            last = canvas.tobytes()
        except SystemExit:
            pass
        if last is None: continue
        slots = max(1, int((time.time()-start)*fps) - n)
        dup += slots - 1
        for _ in range(slots): ff.stdin.write(last); n += 1
    ff.stdin.close()
    if ff.wait(): raise SystemExit(ff.returncode)
    print(json.dumps({'start': start, 'frames': n, 'seconds': n/fps, 'duplicated': dup}))
