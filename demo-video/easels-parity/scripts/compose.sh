#!/bin/bash
# Compose the Easels parity video: title card, "Before" card, Arc | Zennia-before side by side for
# every scene, "After" card, Arc | Zennia-after side by side for every scene.
#
#   compose.sh [--after DIR] [--before DIR] [--arc DIR] [--out FILE] [--scenes "01 02 …"]
#
# Defaults (relative to the repository):
#   --arc     artifacts/easels-parity-video/clips/arc
#   --before  artifacts/easels-parity-video/clips/zennia-before
#   --after   artifacts/easels-parity-video/clips/zennia-after
#   --out     artifacts/easels-parity-video/easels-parity.mp4
#
# Output: 1920x1080, 60 fps, H.264 (yuv420p), no audio. Each pair is padded to the longer clip by
# holding the shorter clip's last frame. The installed ffmpeg has no drawtext filter, so all text
# (cards, labels, captions) is rendered to PNG with ImageMagick (`magick`) and overlaid.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
VID="$ROOT/artifacts/easels-parity-video"
ARC="$VID/clips/arc"
BEFORE="$VID/clips/zennia-before"
AFTER="$VID/clips/zennia-after"
OUT="$VID/easels-parity.mp4"
ONLY=""

while [ $# -gt 0 ]; do
  case "$1" in
    --arc) ARC="$2"; shift 2 ;;
    --before) BEFORE="$2"; shift 2 ;;
    --after) AFTER="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --scenes) ONLY="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done
abspath() { python3 -c 'import os, sys; print(os.path.abspath(sys.argv[1]))' "$1"; }
ARC="$(abspath "$ARC")"; BEFORE="$(abspath "$BEFORE")"; AFTER="$(abspath "$AFTER")"; OUT="$(abspath "$OUT")"

# Scene id | caption. Keep in step with the step files in arc/ and zennia/.
SCENES=(
  "01-new-easel|New Easel: ⌃⇧E, then + › New Easel"
  "02-capture-shortcut|Capture with ⌘⇧2, then click an image"
  "03-capture-menu|Capture from the Command Bar: drag a region, send it to an easel"
  "04-board-select-duplicate|Select, duplicate (⌘D), shift-select, marquee, delete, undo, redo"
  "05-context-menus|Context menus: on a capture, then on the empty canvas"
  "06-zoom|Zoom: ⌘=, ⌘=, ⌘−, ⌘0"
  "07-text|Text: T, type, make it bigger, change the typeface"
  "08-shapes|Shapes: rectangle, ellipse, arrow, pen, then select and recolour"
  "09-links|Links: paste a URL, drag a link in from a split view"
  "10-live|Live capture: make a capture live"
  "11-manage|Manage: the easel's sidebar menu, then the list of easels"
  "12-share|Share the easel"
)

FONT_BOLD=/Library/Fonts/SF-Pro-Display-Bold.otf
FONT_SEMI=/Library/Fonts/SF-Pro-Display-Semibold.otf
FONT_REG=/Library/Fonts/SF-Pro-Display-Regular.otf
for f in FONT_BOLD FONT_SEMI FONT_REG; do [ -f "${!f}" ] || printf -v "$f" '%s' Helvetica; done

BG="#111114"; FG="#f4f4f6"; DIM="#9a9aa4"; FRAME="#2c2c33"
W=1920; H=1080; FPS=60
CW=936; CH=585            # each clip, scaled from 1440x900
LX=16; RX=968; CY=322     # clip positions
HEAD=0.4; TAIL=0.9; FADE=0.25; CARD=2.4; TITLE=3.2

command -v magick >/dev/null || { echo "ImageMagick (magick) is required" >&2; exit 1; }
WORK="$(mktemp -d "${TMPDIR:-/tmp}/easels-compose.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
ENC=(-c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r $FPS -video_track_timescale 60000 -an)

card() { # out title subtitle
  magick -size ${W}x${H} "xc:$BG" \
    -font "$FONT_BOLD" -pointsize 96 -fill "$FG" -gravity center -annotate +0-40 "$2" \
    -font "$FONT_REG" -pointsize 38 -fill "$DIM" -gravity center -annotate +0+50 "$3" "$1"
}
card_video() { # png seconds out
  ffmpeg -v error -y -loop 1 -framerate $FPS -i "$1" -t "$2" \
    -vf "fade=in:st=0:d=$FADE,fade=out:st=$(python3 -c "print($2-$FADE)"):d=$FADE,format=yuv420p" "${ENC[@]}" "$3"
}
scene_bg() { # out index caption right-label
  magick -size ${W}x${H} "xc:$BG" \
    -font "$FONT_REG" -pointsize 30 -fill "$DIM" -gravity northwest -annotate +$LX+180 "$2 / ${#SCENES[@]}" \
    -font "$FONT_SEMI" -pointsize 46 -fill "$FG" -gravity northwest -annotate +$((LX + 116))+170 "$3" \
    -font "$FONT_SEMI" -pointsize 34 -fill "$FG" -gravity northwest -annotate +$LX+262 "Arc" \
    -font "$FONT_SEMI" -pointsize 34 -fill "$FG" -gravity northwest -annotate +$RX+262 "$4" \
    -fill none -stroke "$FRAME" -strokewidth 2 \
    -draw "rectangle $((LX - 2)),$((CY - 2)) $((LX + CW + 1)),$((CY + CH + 1))" \
    -draw "rectangle $((RX - 2)),$((CY - 2)) $((RX + CW + 1)),$((CY + CH + 1))" "$1"
}
duration() { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"; }

pair_video() { # bg left right out
  local dl dr total padl padr
  dl="$(duration "$2")"; dr="$(duration "$3")"
  total="$(python3 -c "print(round(max($dl,$dr)+$HEAD+$TAIL,3))")"
  padl="$(python3 -c "print(round(max($dl,$dr)-$dl+$TAIL,3))")"
  padr="$(python3 -c "print(round(max($dl,$dr)-$dr+$TAIL,3))")"
  ffmpeg -v error -y -loop 1 -framerate $FPS -i "$1" -i "$2" -i "$3" -filter_complex "
    [1:v]fps=$FPS,scale=$CW:$CH:flags=lanczos,setsar=1,tpad=start_mode=clone:start_duration=$HEAD:stop_mode=clone:stop_duration=$padl[l];
    [2:v]fps=$FPS,scale=$CW:$CH:flags=lanczos,setsar=1,tpad=start_mode=clone:start_duration=$HEAD:stop_mode=clone:stop_duration=$padr[r];
    [0:v][l]overlay=$LX:$CY:shortest=0[a];[a][r]overlay=$RX:$CY,trim=duration=$total,
    fade=in:st=0:d=$FADE,fade=out:st=$(python3 -c "print($total-$FADE)"):d=$FADE,format=yuv420p[v]" \
    -map "[v]" -t "$total" "${ENC[@]}" "$4"
}

# Check every clip exists before spending time encoding.
missing=0
for entry in "${SCENES[@]}"; do
  id="${entry%%|*}"
  if [ -n "$ONLY" ] && [[ " $ONLY " != *" ${id%%-*} "* ]]; then continue; fi
  for dir in "$ARC" "$BEFORE" "$AFTER"; do
    [ -f "$dir/$id.mp4" ] || { echo "Missing clip: $dir/$id.mp4" >&2; missing=1; }
  done
done
[ "$missing" = 0 ] || exit 1

list="$WORK/list.txt"; : > "$list"
add() { echo "file '$1'" >> "$list"; }

card "$WORK/title.png" "Easels parity" "Arc and Zennia doing the same scripted steps"
card_video "$WORK/title.png" $TITLE "$WORK/00-title.mp4"; add "$WORK/00-title.mp4"

for phase in before after; do
  if [ "$phase" = before ]; then dir="$BEFORE"; label="Zennia — before"; sub="Zennia before the parity work"
  else dir="$AFTER"; label="Zennia — after"; sub="Zennia after the parity work"; fi
  title="$(tr '[:lower:]' '[:upper:]' <<< "${phase:0:1}")${phase:1}"
  card "$WORK/$phase.png" "$title" "$sub"
  card_video "$WORK/$phase.png" $CARD "$WORK/$phase-00.mp4"; add "$WORK/$phase-00.mp4"
  i=0
  for entry in "${SCENES[@]}"; do
    i=$((i + 1)); id="${entry%%|*}"; caption="${entry#*|}"
    if [ -n "$ONLY" ] && [[ " $ONLY " != *" ${id%%-*} "* ]]; then continue; fi
    scene_bg "$WORK/$phase-$id.png" "$i" "$caption" "$label"
    pair_video "$WORK/$phase-$id.png" "$ARC/$id.mp4" "$dir/$id.mp4" "$WORK/$phase-$id.mp4"
    add "$WORK/$phase-$id.mp4"
    echo "  $phase $id"
  done
done

mkdir -p "$(dirname "$OUT")"
ffmpeg -v error -y -f concat -safe 0 -i "$list" -c copy -movflags +faststart "$OUT"
echo "$OUT ($(duration "$OUT") s)"
