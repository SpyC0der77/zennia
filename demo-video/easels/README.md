# Easels and Essentials previews demo

[Final MP4](zennia-easels-demo.mp4) · 1440×900 at 60 fps · 74 s · [poster](zennia-easels-demo.png)

Capture to Easel from the command bar on a Wikipedia article (drag a region, Snapshot, Add to Easel, toast, Open), a Live capture of the NIST clocks at time.gov refreshing on the board, then moving and resizing items, adding a note, pasting a link, the Open Easels gallery, and hovering Essentials to show their previews before clicking one.

Recorded on macOS with the 1.25b development Zen (SF Pro family font preset), real pointer and keyboard input, and `screencapture -v`. To record a fresh take from the repository root:

1. Build the input driver: `swiftc -O demo-video/easels/scripts/drive.swift -o <scratch>/drive`. The terminal needs Accessibility and Screen Recording access.
2. Put the pasted link on the clipboard: `printf "https://en.wikipedia.org/wiki/Impressionism" | pbcopy`.
3. Reset the window: `pnpm dev eval demo-video/easels/scripts/demo-setup.js`. It removes all easels, keeps only the time.gov and Claude Monet tabs, loads the Essentials (Wikipedia, OpenStreetMap, MDN, NASA), creates an empty "Monet Study" easel and places the window at 240,90 with a 1440×900 size.
4. Close Wikipedia's fundraising banner if it shows: `node demo-video/easels/scripts/nobanner.cjs "$PWD/apps/installer/scripts/marionette.cjs"`.
5. Bring the development Zen to the front, then record and drive it together:

```sh
screencapture -v -C -k -V 82 -R 240,90,1440,900 raw.mov &
sleep 1; <scratch>/drive demo-video/easels/scripts/demo-steps.txt; wait
ffmpeg -ss 1.0 -i raw.mov -t 74.3 -vf "fade=t=in:st=0:d=0.4,fade=t=out:st=73.8:d=0.5,format=yuv420p" \
  -c:v libx264 -preset slow -crf 21 -r 60 -movflags +faststart -an demo-video/easels/zennia-easels-demo.mp4
```

`demo-steps.txt` uses screen coordinates for that window position, so keep the window where the setup script puts it. Do not run `pnpm dev eval` while the driver runs: starting a Marionette session closes the open command bar.
