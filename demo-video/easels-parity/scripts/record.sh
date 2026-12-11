#!/bin/bash
# Records one Easels parity scene in one browser.
#
#   demo-video/easels-parity/scripts/record.sh <arc|zennia> <NN-scene> [--label NAME] [--no-record]
#
#   arc     runs arc/<NN-scene>.setup.txt (unrecorded prep, if present), then records
#           arc/<NN-scene>.txt, then runs arc/<NN-scene>.cleanup.txt (if present).
#   zennia  runs zennia-setup.cjs <NN> on the development Zen (Marionette :2828), then records
#           zennia/<NN-scene>.txt. With the zennia-before label (the default) it records
#           zennia-before/<NN-scene>.txt and seeds the board with zennia-setup.cjs --before.
#   --label  clip folder name under artifacts/easels-parity-video/clips/ (default: arc for Arc,
#            zennia-before for Zennia; use --label zennia-after in phase 2).
#   --no-record  run setup and steps without recording (for rehearsing coordinates).
#
# Both windows must be 1440x900 at (0,25); step coordinates are window coordinates, so a pixel
# in the clip is the coordinate to put in a step file. The terminal needs Accessibility and
# Screen Recording access. Build the driver first (README, "One-time setup").
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
OUT="$ROOT/artifacts/easels-parity-video"
DRIVE="$OUT/bin/drive"
browser="${1:?arc or zennia}"; scene="${2:?scene such as 04-board-select-duplicate}"; shift 2
label=""; record=1
while [ $# -gt 0 ]; do
  case "$1" in
    --label) label="$2"; shift 2 ;;
    --no-record) record=0; shift ;;
    *) echo "Unknown option $1" >&2; exit 2 ;;
  esac
done
[ -n "$label" ] || { [ "$browser" = arc ] && label=arc || label=zennia-before; }
stepdir="$browser"; setup_flags=()
[ "$browser" = zennia ] && [ "$label" = zennia-before ] && { stepdir=zennia-before; setup_flags=(--before); }
steps="$HERE/$stepdir/$scene.txt"
[ -f "$steps" ] || { echo "No step file $steps" >&2; exit 1; }
[ -x "$DRIVE" ] || { mkdir -p "$OUT/bin"; swiftc -O "$HERE/drive.swift" -o "$DRIVE"; }
num="${scene%%-*}"; num=$((10#$num))
REGION="0,25,1440,900"

# Scene 09 pastes a URL; keep whatever was on the clipboard and restore it afterwards.
saved_clip=""
if [ "$num" = 9 ]; then
  saved_clip="$(pbpaste 2>/dev/null || true)"
  printf 'https://en.wikipedia.org/wiki/Easel_painting' | pbcopy
fi

if [ "$browser" = zennia ]; then
  node "$HERE/zennia-setup.cjs" "$num" ${setup_flags[@]+"${setup_flags[@]}"}
  pid="$(pgrep -f 'Contents/MacOS/zen .*--marionette' | head -1)"
  [ -n "$pid" ] || { echo "Development Zen with Marionette is not running (pnpm dev start)." >&2; exit 1; }
  osascript -e "tell application \"System Events\" to set frontmost of (first process whose unix id is $pid) to true"
elif [ "$browser" = arc ]; then
  "$HERE/arc.sh" window
  [ "$num" = 9 ] && "$HERE/arc.sh" article https://en.wikipedia.org/wiki/Painting >/dev/null
  [ -f "$HERE/arc/$scene.setup.txt" ] && "$DRIVE" "$HERE/arc/$scene.setup.txt"
  [ "$num" -le 3 ] && "$HERE/arc.sh" article >/dev/null
else
  echo "Browser must be arc or zennia" >&2; exit 2
fi
sleep 1.2

if [ "$record" = 1 ]; then
  mkdir -p "$OUT/clips/$label/raw"
  raw="$OUT/clips/$label/raw/$scene.mov"
  rm -f "$raw"
  now() { python3 -c 'import time; print(f"{time.time():.3f}")'; }
  screencapture -v -C -k -R "$REGION" "$raw" &
  rec=$!
  sleep 1
  start="$(now)"
  "$DRIVE" "$steps"
  sleep 0.8
  length="$(python3 -c "print(f'{$(now) - $start:.3f}')")"
  # screencapture occasionally exits on its own a moment after starting. Its clip would be cut
  # short, so drop it, still run the Arc cleanup below, and fail so the scene is re-run.
  failed=0
  if kill -0 "$rec" 2>/dev/null; then kill -INT "$rec"; wait "$rec" || true; else failed=1; fi
  # screencapture only writes a frame when the screen changes, so a still ending (common when
  # the before build ignores an action) would be cut off. Hold the last frame and cut the clip
  # to the real length: from when the steps start until 0.8 s after they end.
  if [ "$failed" = 1 ]; then
    rm -f "$OUT/clips/$label/$scene.mp4"
    echo "screencapture stopped early; $label/$scene was not saved. Run the same command again." >&2
  else
  ffmpeg -v error -y -ss 0.9 -i "$raw" -vf "fps=60,tpad=stop_mode=clone:stop_duration=30,format=yuv420p" \
    -t "$length" -c:v libx264 -preset medium -crf 18 -movflags +faststart -an "$OUT/clips/$label/$scene.mp4"
  echo "$OUT/clips/$label/$scene.mp4 ($(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/clips/$label/$scene.mp4") s)"
  fi
else
  "$DRIVE" "$steps"
fi

if [ "$browser" = arc ] && [ -f "$HERE/arc/$scene.cleanup.txt" ]; then
  sleep 0.5; "$DRIVE" "$HERE/arc/$scene.cleanup.txt"
fi
if [ "$num" = 9 ]; then printf '%s' "$saved_clip" | pbcopy; fi
if [ "${failed:-0}" = 1 ]; then exit 1; fi
