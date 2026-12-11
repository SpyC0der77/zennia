#!/bin/bash
# Arc helpers for the parity recordings (AppleScript; Arc needs "Allow JavaScript from Apple Events"
# only for `article`).
#   arc.sh window    activate Arc, check the front window shows the "Easel Parity Video" space,
#                    and place it at (0,25) sized 1440x900
#   arc.sh article [URL]  select the tab showing URL (default https://en.wikipedia.org/wiki/Easel)
#                    in that space, opening it if needed, hide Wikipedia's banners and scroll to
#                    the top (wiki-clean.js)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SPACE="Easel Parity Video"
case "${1:-}" in
  window)
    osascript -e 'tell application "Arc" to activate' >/dev/null
    sleep 0.4
    space="$(osascript -e 'tell application "Arc" to get title of active space of front window')"
    if [ "$space" != "$SPACE" ]; then
      echo "Arc's front window shows space \"$space\", not \"$SPACE\". Bring the test window to the front." >&2
      exit 1
    fi
    osascript -e 'tell application "System Events" to tell process "Arc" to set position of front window to {0, 25}' \
      -e 'tell application "System Events" to tell process "Arc" to set size of front window to {1440, 900}' >/dev/null
    ;;
  article)
    url="${2:-https://en.wikipedia.org/wiki/Easel}"
    js="$(cat "$HERE/wiki-clean.js")"
    osascript -e 'on run argv' -e 'set u to item 1 of argv' -e 'set js to item 2 of argv' \
      -e 'tell application "Arc" to tell front window' \
      -e 'repeat with t in (tabs of active space)' \
      -e 'if URL of t starts with u then' \
      -e 'select t' -e 'delay 0.5' -e 'return execute t javascript js' \
      -e 'end if' -e 'end repeat' \
      -e 'make new tab with properties {URL:u}' -e 'delay 3' \
      -e 'return execute active tab javascript js' \
      -e 'end tell' -e 'end run' "$url" "$js"
    ;;
  *) echo "usage: arc.sh window|article [URL]" >&2; exit 2 ;;
esac
