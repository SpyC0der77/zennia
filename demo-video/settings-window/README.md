# Settings window demo

[Final MP4](exports/zennia-settings-demo.mp4) ? 1280?720 at 30 fps

From the repository root, run with Python 3, FFmpeg and ffprobe on PATH.

```powershell
python demo-video/make.py settings-window
```

This applies the final fades to the original take in recordings/take.mp4.

To record a fresh take, install Pillow, put Node.js on PATH, and use the Windows
development Zen with the theme installed and its settings window closed.
Run the same command with --capture. The recorder composites the settings
window, color editor, popups and pointer onto the bundled wallpaper.
