# Arc Easels: UI spec from reference footage

The publisher frames stay local and are not included in the tracked manifest; this note indexes their sources and observations. They are full-resolution stills pulled with `yt-dlp` + `ffmpeg` from the videos listed in
`../../README.md` (rows for `arc/easels/`). File prefixes name the source:

- `tbc-*`: The Browser Company, *Arc Browser | Introducing Live Captures on Easel with Rosey* (Dec 2022) and *Arc Browser | Collect Your Internet with Easel* (Aug 2022). Light space theme.
- `tt-*`: Tech Teardown, *Arc Easels: Capturing, Creating, & Sharing* (Jul 2022). Purple/gold gradient space theme.
- `ty-*`: Ty Teaches Tech, *Complete Guide to Arc – Easels* (Aug 2023). Brown space theme, the most recent build.

Measurements are converted from video pixels to macOS points by the window width in each frame
(about 1.15 video px per pt for `ty-*`, 1.2 for `tbc-*`), so treat them as ±2 pt.

These observations come from the credited videos. The comparisons use local reference frames and screenshots of the reusable Zennia development profile.

| Surface | Credited reference and timecode |
| --- | --- |
| Annotated board and sidebar item | [The Browser Company, Collect Your Internet with Easel, 2:10](https://www.youtube.com/watch?v=ukquBSOpmTk&t=130s) |
| Light board and toolbar | [The Browser Company, Introducing Live Captures on Easel with Rosey, 0:40](https://www.youtube.com/watch?v=GjLAN9IwIjg&t=40s) |
| Live capture hover caption | [The Browser Company, Introducing Live Captures on Easel with Rosey, 0:58](https://www.youtube.com/watch?v=GjLAN9IwIjg&t=58s) |
| New Easel menu and title editing | [Ty Teaches Tech, Complete Guide to Arc – Easels, 0:40](https://www.youtube.com/watch?v=vMRnOG6bp5Y&t=40s) and [0:48](https://www.youtube.com/watch?v=vMRnOG6bp5Y&t=48s) |
| Capture hint and hover | [Ty Teaches Tech, Complete Guide to Arc – Easels, 3:36](https://www.youtube.com/watch?v=vMRnOG6bp5Y&t=216s) and [3:44](https://www.youtube.com/watch?v=vMRnOG6bp5Y&t=224s) |
| Capture menu | [Tech Teardown, Arc Easels: Capturing, Creating, & Sharing, 1:52](https://www.youtube.com/watch?v=XXmsqMns8rc&t=112s) |
| Colour palette | [Tech Teardown, Arc Easels: Capturing, Creating, & Sharing, 2:16](https://www.youtube.com/watch?v=XXmsqMns8rc&t=136s) |
| Sharing controls | [Ty Teaches Tech, Complete Guide to Arc – Easels, 2:56](https://www.youtube.com/watch?v=vMRnOG6bp5Y&t=176s) |

## 1. Where easels live

- **Creating.** The sidebar `+` menu has *New Easel* (shortcut ⌃⇧E) between *New Folder* and *New Note*, with a hand-drawn squiggle icon (`ty-plus-menu-new-easel.png`). The Command Bar also offers *New Easel*.
- **Sidebar.** An easel is an ordinary sidebar item, the same height and text style as a tab, with a small squiggle easel icon in place of a favicon (`ty-new-easel-title.png`: "Untitled Easel" selected in the tab list; `tbc-pen-annotation.png`: "Portland Trip" below the tabs). The item is named after the easel's title and updates as you type. Its context menu is the tab menu with *Archive Easel* / *Delete Easel*.
- There is no separate easel gallery screen; older easels are reached from Library (thumbnails in a two-column grid with the easel title underneath).

## 2. Board layout

- **Full-bleed canvas.** The easel fills the whole web-content frame; there is no header bar, back link, or button row (`ty-new-easel-title.png`, `tbc-live-board-light.png`, `tt-board-dark-card.png`).
- **Canvas background.** A flat fill taken from the space theme, not a dot grid: near-white `#f7f6f7` with a faint tint in light spaces (`tbc-live-board-light.png`, `tbc-pen-annotation.png`), a dark tinted brown `#56463b` in `ty-new-easel-title.png`, and a gradient in `tt-board-dark-card.png`. Users can drop an image as wallpaper (`ty-shape-color.png`, line art).
- **Title.** The easel title is a text object on the canvas, centred at the top: about 28–32 pt, heavy weight (800–900), tight letter-spacing, in the canvas's text colour (`ty-new-easel-title.png`, `tbc-pen-annotation.png` "Portland Trip", `tt-board-dark-card.png`). New easels start as "Untitled Easel" with the title already in edit mode. While editing, it shows a 2 pt light-blue rounded selection box with round corner handles and a small dark `+ / Aa / −` size stepper to its left (`ty-new-easel-title.png`).

## 3. Toolbar

- **Position.** Floating at the **bottom-left** of the canvas, inset about 12 pt from the left and bottom edges (`ty-new-easel-title.png`, `tbc-live-board-light.png`, `tt-board-dark-card.png`).
- **Order (left → right):** Select (arrow pointer) · Image · Text (outlined "A") · Ellipse · Rectangle · Arrow · Pen (scribble). The 2022 build adds a magnifier for zoom at the end (`tbc-pen-annotation.png`). Close-ups: `ty-toolbar-closeup.png`, `tbc-toolbar-light-closeup.png`.
- **Container.** One rounded rectangle, radius ≈ 8 pt, padding ≈ 4 pt, height ≈ 42–44 pt. Light theme: white with a soft 1 pt shadow and no visible border (`tbc-toolbar-light-closeup.png`). Dark/tinted theme: near-black `#141414`–`#1d1a18` (`ty-toolbar-closeup.png`, `tt-board-dark-card.png`).
- **Buttons.** ≈ 34 × 34 pt, radius ≈ 6 pt, icons ≈ 18 pt line art at ~1.75 pt stroke. The active tool is a filled accent square (lavender `#a99cf0` with a dark-blue icon in light, the space colour with a white icon in dark/tinted themes). Inactive icons are full-contrast; there are no labels.
- **Share button.** A separate square of the same style at the **bottom-right** (≈ 40 pt, radius 8, share glyph: box with an up arrow) (`ty-new-easel-title.png`, `ty-share-easel.png`).
- **Colour palette.** Selecting a shape, text or stroke shows a small dark popover with a pointer arrow, 2 rows of 6 swatches (≈ 18 pt circles): black, yellow, orange, red, green, dark green / white, grey, magenta, cyan, blue. The current colour carries a checkmark (`tt-color-palette.png`).

## 4. Objects on the canvas

- **Captures.** A captured page region is placed as a plain image card: white backing, radius ≈ 8 pt, a 1 pt light border, and a very soft shadow; no caption under the image (`tbc-live-board-light.png`, `tt-capture-on-board.png`, `tbc-pen-annotation.png`).
- **Caption on hover.** Hovering a capture shows a caption *inside* the bottom of the card: a rounded (≈ 8 pt) frosted white bar inset ≈ 6 pt, holding the source favicon, the page title (≈ 13 pt, regular, ellipsised) and two small square buttons on the right: play/pause (live) and ↗ open source (`tbc-live-caption-hover.png`, `tbc-pen-annotation.png`). Dark themes use a near-black bar (`tt-board-dark-card.png`: "Features" with ↗).
- **Selection.** A selected object gets a 2–3 pt light-blue (`#4aa8e0`) rounded ring just outside its edge (`tt-board-dark-card.png`, `tbc-live-caption-hover.png`), and round handles on its corners for text (`ty-new-easel-title.png`).
- **Live captures.** Look like snapshots; the hover caption's play/pause button starts and stops live updating, and the image refreshes in place (`tbc-live-caption-hover.png`, `tbc-live-board-light.png`).
- **Links.** Pasted links become cards: favicon/thumbnail, bold title, description and domain, rounded 8 pt, with the same hover caption (`tt-link-cards.png`).
- **Text.** Free text with no box; the default style is regular body text; titles are large heavy text (`tt-link-cards.png`, `ty-text-tool.png`).
- **Shapes.** Ellipses and rectangles are solid fills in the chosen palette colour (`tt-color-palette.png` red ellipse, `ty-shape-color.png` filled rectangle).
- **Pen and arrows.** Freehand strokes ≈ 3 pt, round caps, default black; arrows are straight strokes with an open arrowhead (`tbc-pen-annotation.png`, `tt-capture-on-board.png` blue underline).

## 5. Capture flow

- **Start.** Command Bar *Capture*, ⌘⇧2, or the camera button in the URL bar (`tbc-live-capture-select.png`, camera next to `google.com`).
- **Veil.** The whole page is washed out: desaturated to greyscale and dimmed (dark veil in the 2022 build, `tt-capture-menu.png`; light grey wash in 2023, `ty-capture-hint.png`). The sidebar is washed too.
- **Hint pill.** Bottom-centre: a white rounded (≈ 12 pt) pill with soft glow shadow, ≈ 44 pt tall, text in the accent/purple colour at ≈ 14 pt medium: "Drag to capture a portion of this page" (`tbc-live-capture-select.png`) or "Click or drag to capture a portion of this page" (`ty-capture-hint.png`).
- **Element hover.** Hovering shows a black 3 pt rounded box around the page element under the pointer with a camera badge in its top-left corner, and that element is shown in full colour (`ty-capture-hover-element.png`, `ty-capture-hint.png`). Clicking captures that element.
- **Selection.** The selected region stays in full colour, framed by a 3–4 pt white rounded (≈ 6 pt) border with a dark outer edge (`tt-capture-menu.png`).
- **Capture menu.** A dark popover (radius ≈ 10 pt, ≈ 300 pt wide) opens beside the selection, top-aligned with it: a *Send To…* search field; *Saved to Library* (checked); Copy; Save…; Send via iMessage…; separator; Edit; Retake; separator; **+ New Easel**; recent easels each with the squiggle easel icon; *See Older Easels* (`tt-capture-menu.png`). Choosing an easel adds the capture there and closes capture mode.
- **Motion.** The veil fades in (~150 ms); the menu scales in from the selection (`tt-capture-menu.png` sequence).

## 6. Sharing

- The bottom-right share button opens a dark popover anchored above it with a pointer arrow (`ty-share-easel.png`): bold title *Share Easel*, a muted sentence, three radio rows (Private Easel / Anyone can view / Anyone can edit, each with an emoji), then two equal buttons: secondary *Share via…* (outlined) and primary *Copy Link* in the accent colour. Radius ≈ 12 pt.

## 7. Colours and type (summary)

| Token | Light | Dark / tinted | Source |
| --- | --- | --- | --- |
| Canvas | `#f7f6f7` | space colour, e.g. `#56463b` | `tbc-live-board-light.png`, `ty-new-easel-title.png` |
| Toolbar | `#ffffff` + shadow | `#161412` | `tbc-toolbar-light-closeup.png`, `ty-toolbar-closeup.png` |
| Active tool | lavender `#a99cf0` | space accent `#8a5a2b` | same |
| Selection ring | `#4aa8e0`, 2–3 pt | same | `tbc-live-caption-hover.png` |
| Capture card | white, 1 pt `rgba(0,0,0,.1)` border, radius 8 | same | `tbc-live-board-light.png` |
| Title | 28–32 pt, weight 800+ | — | `tbc-pen-annotation.png` |
| Menus/popovers | dark `#151320`, radius 10–12 | — | `tt-capture-menu.png`, `ty-share-easel.png` |
