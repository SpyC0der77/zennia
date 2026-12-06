"""Export the settings or elastic scrolling demo from saved or fresh footage."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


DEMOS = Path(__file__).resolve().parent
INSTALLER = DEMOS.parent / "apps/installer"


def run(*args, **kwargs):
    return subprocess.run(args, check=True, text=True, **kwargs)


def capture(scripts, raw, work, version, elastic):
    dev_root = Path(run("node", "scripts/dev-zen.cjs", "--root", cwd=INSTALLER,
                        stdout=subprocess.PIPE).stdout.strip())
    session = json.loads((dev_root / version / "session.json").read_text())

    def evaluate(source):
        script = work / "eval.js"
        script.write_text(source, encoding="utf-8")
        result = run("node", "scripts/dev.cjs", "eval", str(script), "--version", version,
                     cwd=INSTALLER, stdout=subprocess.PIPE)
        return json.loads(result.stdout)

    def js(name):
        return (scripts / name).read_text(encoding="utf-8")

    state = evaluate("""
        if (!window.Zennia) throw new Error('Zennia is missing from Dev Zen');
        if (Services.ww.getWindowByName('zennia-settings', window))
            throw new Error('Close the Dev Zen settings window before recording');
        const prefs = Services.prefs;
        const types = {32: 'String', 64: 'Int', 128: 'Bool'};
        const saved = {};
        for (const name of prefs.getChildList('zennia.')) {
            if (!prefs.prefHasUserValue(name)) continue;
            const type = types[prefs.getPrefType(name)];
            saved[name] = [type, prefs['get' + type + 'Pref'](name)];
        }
        return {pid: Services.appinfo.processID, size: [outerWidth, outerHeight], saved};
    """)
    space = None
    try:
        evaluate("""
            Services.prefs.setStringPref('zennia.appearance.mode', 'light');
            Services.prefs.setBoolPref('zennia.appearance.elastic-scroll', true);
            return true;
        """)
        if elastic:
            space = evaluate(js("setup-space.js"))
            evaluate(js("labels.js"))
            evaluate("window.resizeTo(800, 800); return true;")
        evaluate(js("open.js"))
        stop = work / "stop"
        events = work / "events.jsonl"
        take = work / "windows" if elastic else raw
        if elastic:
            take.mkdir()
        recorder = subprocess.Popen([
            sys.executable, scripts / ("capture.py" if elastic else "record.py"),
            str(state["pid"]), take, stop, events, "60" if elastic else "30",
        ])
        try:
            run("node", scripts / "drive.cjs", events, stop, "record", str(session.get("port", 2828)),
                timeout=120)
        finally:
            stop.touch()
            try:
                status = recorder.wait(timeout=60)
            except subprocess.TimeoutExpired:
                recorder.kill()
                recorder.wait()
                raise
        if status:
            raise subprocess.CalledProcessError(status, recorder.args)
    finally:
        try:
            if space:
                evaluate("const space = " + json.dumps(space) + ";\n" + js("cleanup.js"))
        finally:
            evaluate("const state = " + json.dumps(state) + """;
                Services.ww.getWindowByName('zennia-settings', window)?.close();
                const windows = Services.wm.getEnumerator(null);
                for (const w of windows) if (w.location.href.includes('color-editor')) w.close();
                const prefs = Services.prefs;
                for (const name of prefs.getChildList('zennia.'))
                    if (prefs.prefHasUserValue(name) && !(name in state.saved)) prefs.clearUserPref(name);
                for (const [name, [type, value]] of Object.entries(state.saved))
                    if (!prefs.prefHasUserValue(name) || prefs['get' + type + 'Pref'](name) !== value)
                        prefs['set' + type + 'Pref'](name, value);
                window.resizeTo(...state.size);
                return true;
            """)
    if elastic:
        run(sys.executable, scripts / "composite.py", take, events, raw, "60")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("demo", choices=["settings-window", "elastic-scrolling"])
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--capture", action="store_true", help="Record the versioned Windows Dev Zen")
    source.add_argument("--composite", action="store_true", help="Rebuild elastic footage from saved window streams")
    parser.add_argument("--version", default="1.24.1b", help="Dev Zen folder for --capture")
    parser.add_argument("--output", type=Path, help="Override the MP4 destination")
    args = parser.parse_args()
    demo = DEMOS / args.demo
    elastic = args.demo == "elastic-scrolling"
    if args.composite and not elastic:
        parser.error("--composite requires elastic-scrolling")
    scripts = demo / "scripts"
    name = "zennia-elastic-scrolling-demo" if elastic else "zennia-settings-demo"
    output = args.output or demo / "exports" / (name + ".mp4")
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as temp:
        work = Path(temp)
        raw = work / "take.mp4"
        if args.capture:
            capture(scripts, raw, work, args.version, elastic)
        elif args.composite:
            run(sys.executable, scripts / "composite.py", demo / "recordings/windows",
                demo / "recordings/events.jsonl", raw, "60")
        else:
            raw = demo / "recordings/take.mp4"
        duration = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration",
                             "-of", "csv=p=0", raw, stdout=subprocess.PIPE).stdout)
        fade = 0.6 if elastic else 0.5
        run("ffmpeg", "-v", "error", "-y", "-i", raw,
            "-vf", f"fade=t=in:st=0:d=0.4,fade=t=out:st={duration - fade}:d={fade}",
            "-c:v", "libx264", "-preset", "slow", "-crf", "17" if elastic else "16",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
            "-metadata", "title=" + ("Zennia elastic scrolling" if elastic else "Zennia settings"), output)


if __name__ == "__main__":
    main()
