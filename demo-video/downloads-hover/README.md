# Downloads hover demo

[Final MP4](exports/zennia-downloads-hover.mp4) · 1224×768 at 30 fps

The recent-files list opening and closing twice over a long tab list. The tabs fade out above the list, and the list itself has no surface of its own, so it matches the sidebar.

To record a fresh take, use the Windows development Zen with the theme installed and Debug Mode off, then run from the repository root with Pillow and FFmpeg on PATH:

```powershell
python -I demo-video/downloads-hover/scripts/record.py <marionette port> demo-video/downloads-hover/exports/zennia-downloads-hover.mp4
```

The script turns on Debug Mode for its sample downloads, opens a list of everyday tabs, hovers the gift button with real pointer input and captures the window with PrintWindow, drawing the cursor in. It removes the tabs and turns Debug Mode off afterwards.
