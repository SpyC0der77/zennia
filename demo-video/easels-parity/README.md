# Easels parity video

This folder holds a repeatable recording of the same Easels steps in Arc and in Zennia. Each scene is recorded once per browser. `compose.sh` then puts each pair side by side:

1. Title card
2. "Before" card, then every scene as **Arc | Zennia — before**
3. "After" card, then every scene as **Arc | Zennia — after**

The video is 1920x1080, 60 fps, H.264. The gaps it shows come from `artifacts/easels-parity/REPORT.md`.

Phase 1 recorded the Arc clips and the Zennia "before" clips. Phase 2 re-recorded Zennia after the UI changes (`feature/easels-parity`, 2340ab9) and composed `artifacts/easels-parity-video/easels-parity.mp4` (5 min 24 s).

```
demo-video/easels-parity/
  README.md
  scripts/
    drive.swift        CGEvent pointer/keyboard driver (built to artifacts/easels-parity-video/bin/drive)
    record.sh          record one scene in one browser
    compose.sh         build the final video
    zennia-setup.cjs   reset the development Zen to a scene's start state (Marionette)
    wiki-clean.js      hide Wikipedia banners, scroll to top (both browsers)
    arc.sh             Arc helpers: place the window, select/open the article tab
    arc/NN-scene.txt           Arc steps (recorded)
    arc/NN-scene.setup.txt     Arc prep before recording (not recorded)
    arc/NN-scene.cleanup.txt   Arc undo after recording (not recorded)
    zennia/NN-scene.txt        Zennia steps (recorded)

artifacts/easels-parity-video/          (ignored)
  clips/arc/NN-scene.mp4                Arc, phase 1
  clips/zennia-before/NN-scene.mp4      Zennia before, phase 1
  clips/zennia-after/NN-scene.mp4       Zennia after, phase 2
  clips/*/raw/NN-scene.mov              screencapture originals
  preview-before-only.mp4               compose test (before clips used as "after")
  easels-parity.mp4                     the final video
```

## Scenes

| # | Scene | Steps (identical in both browsers) |
|---|---|---|
| 01 | new-easel | ⌃⇧E, then sidebar **+** › New Easel |
| 02 | capture-shortcut | ⌘⇧2, hover the infobox image, click it |
| 03 | capture-menu | ⌘L, type "capture", Return (Zennia: Down first); drag over the lead paragraph; type "Parity", Return (Send To) |
| 04 | board-select-duplicate | click the lead capture, ⌘D, shift-click the image capture, marquee all, Delete, ⌘Z, ⌘⇧Z |
| 05 | context-menus | right-click the lead capture › Bring to Front; right-click empty canvas, Escape |
| 06 | zoom | click the canvas; ⌘=, ⌘=, ⌘−, ⌘0 |
| 07 | text | T, click the canvas, type "Parity test", stepper **+**, stepper **Aa**, Escape |
| 08 | shapes | R, O, A drags; P freehand; V; select the rectangle (colour palette) |
| 09 | links | (board split with *Painting*) click the board, ⌘V a URL, drag the "visual art" link onto the board |
| 10 | live | select the lead capture, press its play (make live) control, Return to confirm |
| 11 | manage | right-click the easel in the sidebar, Escape; open the list of easels (Arc: Window › View Easels…; Zennia: Command Bar "View Easels") |
| 12 | share | click the share button at the bottom right of the board, Escape |

Every scene starts from the same state:

- A board called **Parity Board**, holding an infobox-image capture, a lead-paragraph capture and a rectangle, placed the same way in both browsers.
- The article https://en.wikipedia.org/wiki/Easel.

Scenes 01–03 start on the article; the others start on the board. In scene 09 the board is split with https://en.wikipedia.org/wiki/Painting.

## One-time setup

- The terminal needs **Accessibility** and **Screen Recording** permission (System Settings › Privacy & Security). The driver posts real input events; `screencapture -v` records the screen.
- `record.sh` builds the driver if it is missing. To build it yourself:
  `swiftc -O demo-video/easels-parity/scripts/drive.swift -o artifacts/easels-parity-video/bin/drive`
- `ffmpeg` and ImageMagick (`magick`) are required. The installed ffmpeg has no `drawtext` filter, so `compose.sh` renders all text with ImageMagick and overlays it.
- Record on a 1920x1080 display at 1x. Both browser windows sit at (0,25) at 1440x900, so a pixel in a clip is the coordinate a step file uses (`origin 0 25`).

## Phase 2: re-record Zennia after the UI changes

Run from the repository root.

```bash
# 1. Install the changed theme into the development Zen and check it matches the source.
pnpm dev reload
pnpm dev status

# 2. Check the step files against "Zennia coordinates after the UI changes", then rehearse a scene unrecorded.
demo-video/easels-parity/scripts/record.sh zennia 05-context-menus --label zennia-after --no-record

# 3. Record every scene.
for s in 01-new-easel 02-capture-shortcut 03-capture-menu 04-board-select-duplicate \
         05-context-menus 06-zoom 07-text 08-shapes 09-links 10-live 11-manage 12-share; do
  demo-video/easels-parity/scripts/record.sh zennia "$s" --label zennia-after || break
done

# 4. Check a contact sheet of any clip, e.g.
ffmpeg -v error -i artifacts/easels-parity-video/clips/zennia-after/05-context-menus.mp4 \
  -vf "fps=1,scale=480:-1,tile=4x3" -frames:v 1 -y /tmp/sheet.png

# 5. Compose the video (artifacts/easels-parity-video/easels-parity.mp4).
demo-video/easels-parity/scripts/compose.sh
```

If `record.sh` prints **"screencapture stopped early"**, run the same command again. `screencapture -v` sometimes exits on its own a moment after it starts. `record.sh` then discards that clip and exits with status 1, so the loop above stops at it.

Other `compose.sh` options:

- `--scenes "05 07"`: build only those scenes, for a quick look.
- `--arc DIR`, `--before DIR`, `--after DIR`, `--out FILE`: override the default paths.

Example:

```bash
demo-video/easels-parity/scripts/compose.sh --scenes "05 07 08" --out /tmp/check.mp4
```

The phase 1 test build used the before clips as the after clips:

```bash
demo-video/easels-parity/scripts/compose.sh --after artifacts/easels-parity-video/clips/zennia-before \
  --out artifacts/easels-parity-video/preview-before-only.mp4
```

### What `zennia-setup.cjs` changes in the development profile

The script runs before every Zennia scene. It only connects to the development Zen through Marionette on port 2828, and it never touches personal Zen. Before every scene it:

- removes **every easel** in the development profile and closes its tabs, pinned or not;
- closes unpinned ordinary tabs;
- removes bookmarks of easel pages;
- removes Wikipedia search-result pages from history;
- sets the default search engine to **Wikipedia** (a Google search showed a CAPTCHA page with the IP address);
- forces light appearance (`ui.systemUsesDarkTheme` = 0; it stays set afterwards).

The seeded board is a pinned tab, like Arc's easel above the sidebar divider, except in scene 09: Zen cannot split a pinned tab with an unpinned one. Its rectangle is Mint, Arc's colour. When a capture overlay or Glance is still open from a previous scene, the script closes it first.

Both phases backed up the profile's original easels and restored them afterwards: stop Zen with `pnpm dev stop` and copy `<profile>/zennia-easels`. Restore them the same way when you are done, and set the default search engine back (it was Google).

## Zennia coordinates after the UI changes

Coordinates are window pixels (the 1440x900 clip). The Arc step files and clips are unchanged. Where Zennia's control sits elsewhere, only the Zennia file differs.

| Scene | Zennia "after" step | Notes |
|---|---|---|
| 01 | ⌃⇧E; **+** (241,874) › **New Easel** (304,701) | New Easel is the third row, after New Space and New Folder. New easels are pinned above the divider. |
| 02 | ⌘⇧2; hover and click the image (1036,430) | Camera cursor, veil and the ⇧⌘ tip show. The hover highlight does not (see "Known bugs"), so the click does nothing. |
| 03 | ⌘L "capture", **Down**, Return; drag (527,194)→(890,508); "Parity", Return | The web-search row still ranks above **Capture…**. The board then opens in a Glance with the capture selected. |
| 04 | same as Arc | Group box, corner handles, ⌘D, marquee, undo/redo. |
| 05 | same as Arc; Bring to Front at (908,317) | The menu opens with its first row at the pointer, like Arc's, but closes on mouse-up (see "Known bugs"). |
| 06 | same as Arc | Canvas zoom; the toolbar stays fixed. |
| 07 | stepper **+** (525,574), **Aa** (525,602) | Arc: + (386,573), Aa (387,598). |
| 08 | same as Arc, no colour-button block | The palette opens above the selected shape. |
| 09 | same as before; "visual art" at (417,786) | Arc's link is at (420,818). |
| 10 | play (927,397); Return | Make it Live dialog with an EXPERIMENTAL ribbon. |
| 11 | right-click (84,293), Escape; ⌘L, click the field (700,244), ⌘A, "View Easels", **Down**, Return | The click and ⌘A work around the ⌘L focus bug. The web-search row still ranks first. |
| 12 | share (1397,857), Escape | Same spot as Arc. |

### Known bugs in the after build (2340ab9)

- **Hover capture never highlights a block.** `getActor("ZenniaEasel")` throws `NotSupportedError: Window protocol 'ZenniaEasel' doesn't match remote type 'webIsolated=https://wikipedia.org'`, for any registration options. Clicking without a drag therefore captures nothing.
- **Board right-click menus close on mouse-up.** In the board's chrome document the right button's `click` reaches `document`. `onLinkClick` (`easel.js`) then calls `closeMenu()` without checking `event.button`.
- **⌘L on an easel tab does not focus the Command Bar.** `#urlbar[zennia-easel]:not([focused], [open]) .urlbar-input-box { visibility: hidden }` (`features/easels/easels.css`) hides the field that ⌘L tries to focus. The bar opens, but typed letters go to the board's tool keys: `i` opens the image file picker.
- **Aa changes nothing visible.** The item stores `fontFamily: "serif"`, but the text's computed font stays `Zennia Custom, system-ui` (with a font preset installed).
- **New easels show "/" before their title in the sidebar.** The tab is pinned at `…&new=1` and the page then drops the flag, so Zen treats the pinned tab as having moved away from its pinned URL.

## Arc notes (only needed to re-record Arc)

The Arc clips are final. Phase 1 deleted the Arc space, window and easel it created (see below). To re-record Arc you have to recreate them by hand:

1. Open a new Arc window in a new space named **Easel Parity Video**. `arc.sh window` refuses to run in any other space.
2. Open https://en.wikipedia.org/wiki/Easel in it with Wikipedia's Appearance › Color set to Light.
3. Create a pinned easel named **Parity Board** containing an infobox-image capture, a lead-paragraph capture and a mint rectangle. Use these window rects: image {422,197,107,223}, lead {720,197,259,223}, rectangle {1049,519,202,132}.

Arc behaviour the step files rely on:

- The macOS menu bar auto-hides on the recording Mac. Scene 11 rests the pointer at window y=−24 for 1.3 s before clicking **Window**.
- Arc asks "Replace this screenshot with the live website?" only the first time you make a capture live. Later Returns in scene 10 do nothing.
- Arc's context menu opens with its first row at the pointer.
- Closing tabs through AppleScript can make Arc offer to delete the whole space, so `arc.sh` never closes tabs. The cleanup files use the UI.
- Scene 09 closes the split and archives the duplicate board tab. It then removes the dropped cards with a marquee and Delete, and scrolls the board back.
- `record.sh` puts the scene 09 URL on the clipboard and restores the previous clipboard afterwards.

## Clip lengths

All clips are 1440x900 at 60 fps.

| Scene | Arc (s) | Zennia before (s) | Zennia after (s) |
|---|---|---|---|
| 01 | 12.1 | 12.1 | 12.1 |
| 02 | 9.2 | 9.2 | 9.2 |
| 03 | 14.8 | 14.8 | 14.9 |
| 04 | 16.0 | 16.1 | 16.1 |
| 05 | 10.9 | 10.9 | 10.9 |
| 06 | 9.6 | 9.5 | 9.6 |
| 07 | 10.2 | 10.7 | 10.8 |
| 08 | 17.0 | 19.2 | 17.1 |
| 09 | 10.8 | 11.4 | 11.4 |
| 10 | 9.5 | 9.6 | 9.6 |
| 11 | 12.7 | 11.6 | 12.1 |
| 12 | 7.1 | 7.1 | 7.1 |
