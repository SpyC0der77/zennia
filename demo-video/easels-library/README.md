# Easels in the Library video

A short recording of the Easels section of Zen's Library, recorded in the Windows development Zen (1.25b). It shows only this feature:

1. The Library button opens the Library, and the Easels item on its rail shows your Easels.
2. Hovering a card scales it up. Clicking a card shows that easel beside the Library, and the selected card is tinted.
3. Search filters the cards.
4. A right click offers Delete.
5. A double click opens the easel in a Glance over the Library, like Arc's Peek.
6. Closing the Library leaves the easel open in its tab.
7. "View Easels…" in the Command Bar opens the Library on Easels.

```
python -I demo-video/easels-library/scripts/record.py <marionette port> demo-video/easels-library/recordings/take.mp4
```

The script drives the development instance through Marionette and captures it with PrintWindow, so the window never comes to the front. Open menus are composited in and the cursor is drawn in. It restores the tabs, the Library state and the window size when it finishes.

To export the take, add fades:

```
ffmpeg -i recordings/take.mp4 -vf "fade=in:d=0.4,fade=out:st=<duration - 0.5>:d=0.5" -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart exports/zennia-easels-library.mp4
```

`recordings/` and `exports/` are ignored by git.
