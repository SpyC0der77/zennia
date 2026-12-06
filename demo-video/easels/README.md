# Easels and Essentials previews demo

[Final MP4](zennia-easels-demo.mp4) · 1440×900 at 60 fps · 98.5 s · [poster](zennia-easels-demo.png)

The demo opens Capture to Easel from the command bar, saves a snapshot to Monet Study, and adds a live capture of the NIST clocks. On the board, it moves and refreshes the live capture, resizes the portrait, adds text, draws an arrow and a pen circle, and pastes a link. It finishes with the local Share Easel controls, the Easels gallery, and Essentials previews.

The recording uses [Wikipedia’s Claude Monet article](https://en.wikipedia.org/wiki/Claude_Monet), [NIST’s official U.S. time site](https://www.time.gov/), and public pages in Essentials. The [Easels reference notes](../../apps/installer/dev/references/arc/easels/NOTES.md) credit the Arc workflow references and link to their timecodes.

Recorded on macOS with the reusable 1.25b development Zen, the SF Pro family font preset, and real pointer and keyboard input via `screencapture -v`. This recording used 1.25b; use that version and its development profile for the reset in step 3. Before resetting, prepare the existing Essentials in order (Wikipedia, OpenStreetMap, MDN, NASA) and the tabs needed for the recorded layout. The script loads existing Essentials but does not create or reorder them, and preserves other pinned tabs, which can change the coordinates. To record a fresh take from the repository root:

1. Build the input driver: `swiftc -O demo-video/easels/scripts/drive.swift -o <scratch>/drive`. The terminal needs Accessibility and Screen Recording access.
2. Put the pasted link on the clipboard: `printf "https://en.wikipedia.org/wiki/Impressionism" | pbcopy`.
3. Reset the window: `pnpm dev eval demo-video/easels/scripts/demo-setup.js`. It removes all easels, removes other unpinned ordinary tabs, opens time.gov and Claude Monet if needed, loads existing Essentials, creates an empty "Monet Study" easel, forces the light appearance and places the window at 240,90 with a 1440×900 size.
4. Close Wikipedia's fundraising banner if it shows: `node demo-video/easels/scripts/nobanner.cjs "$PWD/apps/installer/scripts/marionette.cjs"`.
5. Bring the development Zen to the front, then record and drive it together:

```sh
screencapture -v -C -k -V 100 -R 240,90,1440,900 raw.mov &
sleep 1; <scratch>/drive demo-video/easels/scripts/demo-steps.txt; wait
ffmpeg -ss 1.0 -i raw.mov -t 98.5 -vf "fade=t=in:st=0:d=0.4,fade=t=out:st=98.0:d=0.5,format=yuv420p" \
  -c:v libx264 -preset slow -crf 21 -r 60 -movflags +faststart -an demo-video/easels/zennia-easels-demo.mp4
ffmpeg -ss 79.5 -i demo-video/easels/zennia-easels-demo.mp4 -frames:v 1 -update 1 demo-video/easels/zennia-easels-demo.png
```

`demo-steps.txt` uses screen coordinates for that window position, so keep the window where the setup script puts it. Do not run `pnpm dev eval` while the driver runs: starting a Marionette session closes the open command bar.
