"""Pass 2: composite the window streams from capture.py onto the 1920x1080 wallpaper at a steady
frame rate, using for each output frame the grab nearest its time, plus cursor and captions.
usage: composite.py <capdir> <eventlog> <out.mp4> [fps]"""
import bisect, json, os, subprocess, sys
from PIL import Image, ImageDraw
from window_capture import W, H, MAIN_CROP, GAP, wall, cursor, shadow, rounded, caption_img

capdir, elog, out = sys.argv[1], sys.argv[2], sys.argv[3]
fps = float(sys.argv[4]) if len(sys.argv) > 4 else 60
meta = json.load(open(os.path.join(capdir, 'times.json')))
size = {k: tuple(v) for k, v in meta['size'].items()}
times = meta['times']
log = sorted((json.loads(l) for l in open(elog) if l.strip()), key=lambda e: e['t'])
for event in log:
    if event.get('caption', '').startswith('Elastic scrolling:'):
        event['caption'] = event['caption'].replace('Elastic scrolling:', 'Zennia elastic scrolling:', 1)
wheels = [(e['t'], e['wheel']) for e in log if 'wheel' in e]
log = [e for e in log if 'wheel' not in e]

class Stream:
    def __init__(self, k):
        self.w, self.h = size[k]; self.times = times[k]; self.i = -1; self.im = None
        self.p = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-i', os.path.join(capdir, k + '.mkv'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    def at(self, t):
        # nearest grab to t
        j = bisect.bisect_left(self.times, t)
        if j > 0 and (j == len(self.times) or t - self.times[j-1] < self.times[j] - t): j -= 1
        j = max(j, self.i, 0)
        while self.i < j:
            buf = self.p.stdout.read(self.w * self.h * 3)
            if len(buf) < self.w * self.h * 3:
                raise RuntimeError(f'Window stream ended before frame {j}')
            self.im = Image.frombytes('RGB', (self.w, self.h), buf); self.i += 1
        return self.im

S = {k: Stream(k) for k in size}
mw, mh = size['main']; sw, sh = size['settings']
total = MAIN_CROP + GAP + sw
origin = {'main': ((W-total)//2, (H-mh)//2 + 30), 'settings': ((W-total)//2 + MAIN_CROP + GAP, (H-mh)//2 + 30 + (mh-sh)//2)}
ZCROP = (0, 40, 258, mh - 12); ZS = 1.3
zsize = (int(258*ZS), int((ZCROP[3]-ZCROP[1])*ZS))
ZORIGIN = ((W - zsize[0])//2, H - zsize[1] - 22)
base = wall.copy()
for k in ('main', 'settings'):
    m, pad = shadow(size[k]); base.paste((0, 0, 0), (origin[k][0]-pad, origin[k][1]-pad), m)
zbase = wall.copy(); m, pad = shadow(zsize); zbase.paste((0, 0, 0), (ZORIGIN[0]-pad, ZORIGIN[1]-pad), m)
masks = {k: rounded(size[k]) for k in size}; zmask = rounded(zsize, 14)
caps = {}

SS = 4  # drawn at 4x and scaled down for smooth edges
def wheel_badge(t):
    """A mouse whose wheel lights up and arrows that slide in the scroll direction, for each notch."""
    past = [(tn, d) for tn, d in wheels if tn <= t]
    if not past or t - past[-1][0] > 0.75: return None
    last, d = past[-1]
    show = min(1, (0.75 - (t - last)) / 0.25)            # fade out after the wheel stops
    i = len(past) - 1                                       # start of this burst of notches
    while i > 0 and past[i][0] - past[i-1][0] <= 0.75: i -= 1
    show = min(show, (t - past[i][0]) / 0.12)                # quick fade in
    hit = max(0.0, 1 - (t - last) / 0.22)                  # flash on each notch
    w, h = 118, 76
    im = Image.new('RGBA', (w*SS, h*SS), (0, 0, 0, 0)); g = ImageDraw.Draw(im)
    S = lambda *v: [x*SS for x in v]
    g.rounded_rectangle(S(0, 0, w, h), 18*SS, fill=(20, 20, 24, 215))
    # mouse body and wheel
    g.rounded_rectangle(S(16, 12, 46, 64), 15*SS, outline=(255, 255, 255, 235), width=3*SS)
    g.line(S(31, 13, 31, 22), fill=(255, 255, 255, 235), width=2*SS)
    off = d * hit * 3
    col = tuple(int(a + (b - a)*hit) for a, b in zip((255, 255, 255), (90, 170, 255)))
    g.rounded_rectangle(S(27.5, 22 + off, 34.5, 36 + off), 3.5*SS, fill=col + (255,))
    # arrows sliding in the scroll direction
    for i in range(2):
        k = (1 - hit)  # slides back to rest between notches
        cy = 38 + d*(i*13 - 6.5) + d*(1 - k)*6
        a = int(255 * (0.45 + 0.55*hit) * (1 if i == 1 else 0.6))
        tip, back = (cy + 6*d, cy - 6*d)
        g.line(S(62, back, 76, tip, 90, back), fill=(255, 255, 255, a), width=4*SS, joint='curve')
    im = im.resize((w, h), Image.LANCZOS)
    if show < 1: im.putalpha(im.getchannel('A').point(lambda v: int(v * max(0, show))))
    return im

ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
                       '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
t0 = max(meta['start'], log[0]['t'] - 0.4); end = max(v[-1] for v in times.values())
n = 0
while (t := t0 + n / fps) <= end:
    mode = 'normal'; caption = None; pos = None
    for e in log:
        if e['t'] > t: break
        if 'mode' in e: mode = e['mode']
        if 'caption' in e: caption = e['caption']
    zoom = mode == 'zoom'
    def to_canvas(win, x, y):
        if zoom and win == 'main': return ZORIGIN[0] + (x - ZCROP[0])*ZS, ZORIGIN[1] + (y - ZCROP[1])*ZS
        return origin[win][0] + x, origin[win][1] + y
    ims = {k: S[k].at(t) for k in S}
    if zoom:
        canvas = zbase.copy()
        canvas.paste(ims['main'].crop(ZCROP).resize(zsize, Image.LANCZOS), ZORIGIN, zmask)
    else:
        canvas = base.copy()
        for k in ('main', 'settings'): canvas.paste(ims[k], origin[k], masks[k])
    for e in log:
        if e['t'] > t: break
        if 'x' not in e: continue
        a = to_canvas(e['win0'], e['x0'], e['y0']); b = to_canvas(e['win'], e['x'], e['y'])
        if e['dur'] <= 0 or t >= e['t'] + e['dur']: pos = b
        else:
            k = (t - e['t']) / e['dur']; pos = (a[0] + (b[0]-a[0])*k, a[1] + (b[1]-a[1])*k)
    if caption:
        if caption not in caps: caps[caption] = caption_img(caption)
        c = caps[caption]; canvas.paste(c, ((W - c.width)//2, 24 if zoom else 40), c)
    if pos:
        b = wheel_badge(t)
        # docked just outside the sidebar's right edge, level with the cursor, so it covers nothing
        if b: canvas.paste(b, (int((ZORIGIN[0] + zsize[0]) if zoom else (origin['main'][0] + 258)) + 18, int(pos[1]) - 28), b)
        canvas.paste(cursor, (int(pos[0]), int(pos[1])), cursor)
    ff.stdin.write(canvas.tobytes()); n += 1
ff.stdin.close()
if ff.wait(): raise SystemExit(ff.returncode)
for stream in S.values():
    # The last composite frame can precede the last recorded window grab.
    if stream.p.poll() is None:
        stream.p.terminate()
    stream.p.wait()
    stream.p.stdout.close()
print(json.dumps({'frames': n, 'seconds': n / fps}))
