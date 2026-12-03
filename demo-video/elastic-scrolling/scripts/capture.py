"""Pass 1: grab the dev Zen browser and settings windows with PrintWindow (never foregrounds or
screen-grabs) into one lossless-ish stream per window, with the time of every grab.
usage: capture.py <pid> <outdir> <stopfile> <eventlog> [fps]"""
import json, os, queue, subprocess, sys, threading, time
from window_capture import dw, client, grab_client, MAIN_CROP

pid, outdir, stop, elog = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
fps = float(sys.argv[5]) if len(sys.argv) > 5 else 60
mains = sorted([w for w in dw.windows(pid) if w[1] == 'MozillaWindowClass'], key=lambda w: -(w[2][2]-w[2][0])*(w[2][3]-w[2][1]))
hw = {'main': mains[0][0], 'settings': mains[1][0]}
size = {'main': (MAIN_CROP, client(hw['main'])[3]), 'settings': client(hw['settings'])[2:]}
streams = {}
for k, (w, h) in size.items():
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-',
                           '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-crf', '0', os.path.join(outdir, k + '.mkv')], stdin=subprocess.PIPE)
    q = queue.Queue(maxsize=600)
    t = threading.Thread(target=lambda ff=ff, q=q: [ff.stdin.write(b) for b in iter(q.get, None)]); t.start()
    streams[k] = (ff, q, t, [])

log_pos = 0; active = 'settings'; mode = 'normal'; last_use = None; since = 0
start = time.time(); n = 0
open(stop + '.started', 'w').write(json.dumps({'start': start}))
while not os.path.exists(stop):
    due = start + n / fps; n += 1
    if time.time() < due: time.sleep(due - time.time())
    elif time.time() - due > 1 / fps: n = int((time.time() - start) * fps) + 1  # fell behind: skip, don't burst
    try:
        with open(elog, 'rb') as f:
            f.seek(log_pos); chunk = f.read()
        cut = chunk.rfind(b'\n') + 1; log_pos += cut
        for line in chunk[:cut].decode().splitlines():
            e = json.loads(line)
            if 'win' in e: active = e['win']
            if 'mode' in e: mode = e['mode']
    except FileNotFoundError: pass
    use = 'main' if mode == 'zoom' else active
    if use != last_use: last_use, since = use, n
    for k in ('main', 'settings'):
        # The window in use is grabbed every frame. The idle one does not change, so it is
        # only grabbed for 1.5 s after the pointer leaves it, to catch its last paint.
        if k == use or n - since < 90 or not streams[k][3]:
            t = time.time()
            im = grab_client(hw[k], MAIN_CROP if k == 'main' else None)
            streams[k][1].put(im.tobytes()); streams[k][3].append((t + time.time()) / 2)
for k, (ff, q, t, times) in streams.items():
    q.put(None); t.join(); ff.stdin.close()
    if ff.wait(): raise SystemExit(ff.returncode)
json.dump({'start': start, 'size': size, 'times': {k: s[3] for k, s in streams.items()}}, open(os.path.join(outdir, 'times.json'), 'w'))
iv = [b - a for a, b in zip(streams['main'][3], streams['main'][3][1:])]
print(json.dumps({'seconds': time.time() - start, 'main': len(iv) + 1, 'settings': len(streams['settings'][3]),
                  'main_fps': round(len(iv) / sum(iv), 1), 'gaps_over_25ms': sum(1 for d in iv if d > 0.025)}))
