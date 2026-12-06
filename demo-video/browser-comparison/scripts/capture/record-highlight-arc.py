"""Record the six Arc comparison beats using the verified macOS fixture."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import time
import traceback

import live_arc as live

ROOT = live.ROOT
INPUT = ROOT / "artifacts/bin/arc-input"
SPACES = tuple(f"{name} ? Zennia Demo" for name in ("Work", "Personal", "Reading"))
PUB = {"MDN Web Docs", "Web APIs - MDN", "CSS: Cascading Style Sheets", "Wikipedia", "YouTube", "Spotify", "GitHub ? Change is constant"}
S = live.S
S.AX = ROOT / "artifacts/bin/arc-ax"
S.NATIVE = INPUT
live.DEMO_SPACES = SPACES


def nodes(require_front=True):
    state = json.loads(S.run(S.AX, "outline", WINDOW, 20, 4000))
    if require_front and not state["frontmost"]:
        raise RuntimeError("Arc demo lost focus")
    if state["nodes"][0].get("identifier") != WINDOW_IDENTIFIER:
        raise RuntimeError("Arc demo window identity changed")
    if state["nodes"][0].get("bounds") != {"x": 80, "y": 80, "width": 1592, "height": 896}:
        raise RuntimeError("Arc demo window geometry changed")
    return [n for n in state["nodes"] if n.get("visible")]


def visible_spaces(ns):
    return [n.get("value") for n in ns if n.get("identifier") == "sidebarSpaceName"]


def guard(expected=None):
    ns = nodes()
    names = visible_spaces(ns)
    if len(names) != 1 or names[0] not in SPACES or (expected and names != [expected]):
        raise RuntimeError("Unable to verify the active dedicated demo Space")
    pages = [n.get("title", "") for n in ns if n["role"] == "AXWebArea"]
    if not pages or any(not any(page.startswith(label) for label in PUB) for page in pages):
        raise RuntimeError("Visible web area is outside the public fixture")
    return ns


def control(predicate):
    return S.find(predicate)


def key(code, *modifiers):
    return S.run(INPUT, "key", code, *modifiers)


def native(command, *args):
    if command == "key":
        return key(*args)
    return S.run(INPUT, command, *args)


S.visible = nodes
S.native = native
live.guard = guard


class Take(live.Take):
    def begin(self, *args, **kwargs):
        super().begin(*args, **kwargs)
        self.cur["cursor"][0][0] = 0.0

    def click(self, event=None, right=False):
        time.sleep(.1)
        self.mark()
        if event:
            self.event(event)
        native("rightclick" if right else "click", *self.pointer)

    def mark(self):
        # Log the actual cursor position at the keyframes used by both edits.
        x, y = map(float, S.run(INPUT, "position").split())
        self.cur["cursor"].append([live.now() - self.t0, x, y])


def focus_work():
    ns = nodes()
    if any(n.get("identifier") == "commandBarTextField" for n in ns):
        key(53)
        time.sleep(.25)
        ns = nodes()
    if visible_spaces(ns) == []:
        S.menu("View", "Show Sidebar")
        time.sleep(.5)
        ns = nodes()
    names = visible_spaces(ns)
    if len(names) != 1 or names[0] not in SPACES:
        raise RuntimeError("Cannot reset a window outside the dedicated demo Spaces")
    if names[0] != SPACES[0]:
        S.menu("Spaces", SPACES[0])
        time.sleep(.65)
    guard(SPACES[0])


def select_tab(label, page):
    guard(SPACES[0])
    if any(n["role"] == "AXWebArea" and n.get("title", "").startswith(page) for n in nodes()):
        return
    native("click", *live.node_center(live.row(label)))
    time.sleep(.8)
    if not any(n["role"] == "AXWebArea" and n.get("title", "").startswith(page) for n in nodes()):
        for _ in range(3):
            if any(n["role"] == "AXWebArea" and n.get("title", "").startswith(page) for n in nodes()):
                break
            S.menu("Tabs", "Next Tab")
            time.sleep(.5)
    if not any(n["role"] == "AXWebArea" and n.get("title", "").startswith(page) for n in guard(SPACES[0])):
        raise RuntimeError("Public fixture tab did not activate")


def folders(t):
    focus_work()
    select_tab("Web APIs - MDN", "MDN Web Docs")
    live.disclose(True)
    t.start("folders")
    t.begin("work-space-essentials-and-real-documentation")
    time.sleep(.35)
    t.glide(*live.node_center(control(lambda n: n.get("value") == "Web development")))
    t.mark()
    t.event("collapse")
    live.disclose(False)
    time.sleep(.8)
    if any(n.get("title") == "CSS: Cascading Style Sheets" and n["role"] == "AXButton" for n in nodes()):
        raise RuntimeError("Arc did not hide the collapsed folder’s tab")
    t.mark()
    t.event("expand")
    live.disclose(True)
    if not any(n.get("title") == "CSS: Cascading Style Sheets" and n["role"] == "AXButton" for n in guard(SPACES[0])):
        raise RuntimeError("Arc did not show the expanded folder’s tab")
    t.ready(.9)


def space(t):
    focus_work()
    S.menu("Spaces", SPACES[1])
    time.sleep(.8)
    for _ in range(4):
        ns = nodes()
        if visible_spaces(ns) != [SPACES[1]]:
            raise RuntimeError("Personal demo Space did not activate")
        if any(n["role"] == "AXWebArea" and n.get("title", "").startswith("Wikipedia") for n in ns):
            break
        S.menu("Tabs", "Next Tab")
        time.sleep(1)
    else:
        raise RuntimeError("Wikipedia did not load in the Personal demo Space")
    focus_work()
    select_tab("CSS: Cascading Style Sheets", "CSS: Cascading Style Sheets")
    t.start("switch-spaces")
    t.begin("personal-space")
    time.sleep(.3)
    t.glide(*live.node_center(control(lambda n: n["role"] == "AXButton" and n.get("identifier") == f"SidebarDockItem-{SPACES[1]}")))
    t.click("switch")
    time.sleep(.55)
    if visible_spaces(nodes()) != [SPACES[1]]:
        t.event("switch")
        S.menu("Spaces", SPACES[1])
        time.sleep(.6)
    t.ready(1.6)
    if not any(n["role"] == "AXWebArea" and n.get("title", "").startswith("Wikipedia") for n in guard(SPACES[1])):
        raise RuntimeError("The Work-to-Personal switch did not land on Wikipedia")


def peek(t):
    focus_work()
    select_tab("CSS: Cascading Style Sheets", "CSS: Cascading Style Sheets")
    native("hover-hid", 875, 500)
    t.pointer = (875, 500)
    time.sleep(.35)
    t.start("hover-peek")
    t.begin("hover-peek")
    time.sleep(.3)
    t.event("hide")
    S.run(S.AX, "menu-press", WINDOW, "View", "Hide Sidebar")
    time.sleep(.8)
    if visible_spaces(nodes()):
        raise RuntimeError("Sidebar remained visible after hiding")
    for mode, x in (("hover-hid", 75), ("hover-hid", 81), ("hover-session", 81),
                    ("hover-annotated", 81), ("hover-target", 81), ("hover-hid", 88)):
        native(mode, 875, 500)
        time.sleep(.18)
        t.mark()
        native(mode, 475, 500)
        time.sleep(.08)
        t.mark()
        t.event("peek")
        native(mode, x, 500)
        t.pointer = (x, 500)
        time.sleep(.55)
        t.mark()
        names = visible_spaces(nodes())
        print("Left-edge test:", mode, x, t.cur["cursor"][-1], names, flush=True)
        if names == [SPACES[0]]:
            break
    else:
        raise RuntimeError("Native pointer at the left edge did not reveal the demo sidebar")
    time.sleep(.95)
    t.event("unpeek")
    t.mark()
    for x in (120, 210, 280, 340, 475, 650, 875):
        native(mode, x, 500)
        time.sleep(.08)
        t.mark()
    t.pointer = (875, 500)
    t.mark()
    time.sleep(1)
    if visible_spaces(nodes()):
        raise RuntimeError("Sidebar remained visible after leaving the edge")
    t.ready(.65)


def command(t):
    focus_work()
    select_tab("CSS: Cascading Style Sheets", "CSS: Cascading Style Sheets")
    t.start("centered-command-bar")
    t.begin("centered-command-bar")
    time.sleep(.4)
    t.event("open")
    key(37, "cmd")
    time.sleep(.3)
    field = control(lambda n: n.get("identifier") == "commandBarTextField")
    # Use the guarded native accessibility field edit in one operation. This
    # avoids intermediate autocomplete states with unrelated suggestions.
    t.event("typed")
    S.run(S.AX, "set-value", WINDOW, field["path"], field["identifier"], "split")
    time.sleep(.3)
    if not any(n.get("identifier") == "commandBarTextField" and n.get("value") == "split" for n in nodes()):
        raise RuntimeError("Arc did not accept the command-bar query")
    t.ready(1.2)


def split(t):
    focus_work()
    select_tab("CSS: Cascading Style Sheets", "CSS: Cascading Style Sheets")
    S.menu("View", "Add Split View")
    field = control(lambda n: n.get("identifier") == "commandBarTextField")
    S.run(S.AX, "set-value", WINDOW, field["path"], field["identifier"], "Web APIs")
    time.sleep(.65)
    table = control(lambda n: n.get("identifier") == "commandBarSuggestions")
    row = control(lambda n: n["path"].startswith(table["path"] + ".") and
                  n["role"] == "AXStaticText" and n.get("value") == "Web APIs - MDN")
    sibling = row["path"].rsplit(".", 1)[0] + "."
    if not any(n["path"].startswith(sibling) and n.get("value") == "Switch to Tab" for n in nodes()):
        raise RuntimeError("Split picker result is not the existing public demo tab")
    t.start("split-view")
    t.begin("side-by-side-split-view")
    time.sleep(.3)
    key(125)
    time.sleep(.35)
    t.event("split")
    key(36)
    time.sleep(.8)
    pages = [n.get("title", "") for n in guard(SPACES[0]) if n["role"] == "AXWebArea"]
    if not all(any(page.startswith(expected) for page in pages) for expected in ("MDN Web Docs", "CSS: Cascading Style Sheets")):
        raise RuntimeError("Native action did not produce the two verified MDN panes")
    t.ready(1.2)


def crop_spaces():
    ns = nodes()
    names = [(n["path"], n.get("value")) for n in ns
             if n.get("identifier") == "sidebarSpaceName" and n.get("value") in SPACES]
    if sorted(name for _, name in names) != sorted(SPACES):
        raise RuntimeError("Could not prove all three demo cards are visible exactly once")
    parents = {p.rsplit(".", 1)[0] for p, _ in names}
    cards = [n["bounds"] for n in ns if n["path"] in parents and n["role"] == "AXGroup"]
    if len(cards) != 3:
        raise RuntimeError("Demo card bounds are missing")
    profiles = [n for n in ns if n.get("value") == "Zennia Demo" and any(n["path"].startswith(p + ".") for p in parents)]
    if len(profiles) != 3:
        raise RuntimeError(f"Could not verify the renamed profile on each card ({len(profiles)}/3)")
    x, y = min(b["x"] for b in cards), min(b["y"] for b in cards)
    r, bot = max(b["x"] + b["width"] for b in cards), max(b["y"] + b["height"] for b in cards)
    if not 80 <= x < r <= 1672 or not 80 <= y < bot <= 976:
        raise RuntimeError("Crop escapes the Arc window")
    for n in ns:
        if n.get("identifier") != "sidebarSpaceName" or n.get("value") in SPACES:
            continue
        b = n["bounds"]
        if b["x"] < r and b["x"] + b["width"] > x and b["y"] < bot and b["y"] + b["height"] > y:
            raise RuntimeError("Crop overlaps an unrelated Space card")
    return round(x - 80), round(y - 80), round(r - x), round(bot - y)


def library(t):
    focus_work()
    guard(SPACES[0])
    t.start("library")
    live.f_library(t)
    # The editor needs clean handle frames for its transition into the cropped
    # library take. Keep recording this native window state before opening Home.
    time.sleep(.65)
    t.stop()
    t.rec = None
    # Start the cropped recording only once the demo-only rectangle is proven.
    home = control(lambda n: n["role"] == "AXButton" and n.get("description") == "Home")
    S.press(home)
    time.sleep(.55)
    button = control(lambda n: n.get("role") == "AXButton" and n.get("description") == "Spaces")
    S.press(button)
    time.sleep(1.15)
    crop = crop_spaces()
    print("Verified Spaces capture crop:", crop, flush=True)
    t.start("spaces", crop)
    live.f_library_cards(t)


def persist(features):
    for feature in features:
        feature["cursor"][0][0] = 0.0
    new = OUT / ".arc.json.new"
    new.write_text(json.dumps({"lane": "arc", "features": features}, indent=2) + "\n")
    new.replace(OUT / "arc.json")


def prepare():
    print(S.run(ROOT / "artifacts/bin/mac-native", "probe"), flush=True)
    print(S.run(S.AX, "wake", WINDOW), flush=True)
    time.sleep(.4)
    ns = nodes()
    if visible_spaces(ns) == [SPACES[0]] and not any(n["role"] == "AXWebArea" and n.get("title") for n in ns):
        S.menu("Tabs", "Next Tab")
        time.sleep(.8)
    guard()
    print("Verified demo window, public tab, and dedicated Space", flush=True)


def main():
    global OUT, WINDOW, WINDOW_IDENTIFIER
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--window", type=int, required=True, help="Core Graphics window ID")
    parser.add_argument("--applescript-window", required=True, help="Arc window UUID")
    parser.add_argument("--out", type=Path, required=True, help="New directory for recordings and arc.json")
    parser.add_argument("beats", nargs="+", choices=("folders", "space", "peek", "command", "split", "library"))
    args = parser.parse_args()
    OUT = args.out.resolve()
    WINDOW = S.WINDOW = args.window
    S.AS_WINDOW = args.applescript_window
    WINDOW_IDENTIFIER = f"bigBrowserWindow-{S.AS_WINDOW}"
    os.environ["ZENNIA_ARC_WINDOW_ID"] = str(WINDOW)
    os.environ["WINDOW_RECORDER_CODEC"] = "prores422hq"
    OUT.mkdir(parents=True)
    prepare()
    features = []
    failures = []
    for name in args.beats:
        print(f"CAPTURING {name}", flush=True)
        t = Take(OUT)
        t.rec = None
        complete = False
        try:
            globals()[name](t)
            complete = True
        except Exception:
            traceback.print_exc()
        finally:
            if t.rec is not None:
                try:
                    t.stop()
                except Exception:
                    complete = False
                    traceback.print_exc()
        if complete:
            ids = {f["id"] for f in t.features}
            features = [f for f in features if f["id"] not in ids] + t.features
            persist(features)
            print(f"SAVED {name}: {sorted(ids)}", flush=True)
        else:
            failures.append(name)
            print(f"FAILED {name}", flush=True)
        if name == "split" and complete:
            S.menu("View", "Separate Page from Split View")
            time.sleep(.7)
        if name == "library":
            try:
                live.close_library()
            except Exception:
                traceback.print_exc()
    print(f"Arc footage and metadata directory: {OUT}", flush=True)
    if failures:
        raise SystemExit("Capture failed for: " + ", ".join(failures))


if __name__ == "__main__":
    main()
