# Elastic scrolling demo

[Final MP4](exports/zennia-elastic-scrolling-demo.mp4) ? 1920?1080 at 60 fps

From the repository root, run with Python 3, FFmpeg and ffprobe on PATH.

```powershell
python demo-video/make.py elastic-scrolling
```

This applies the final fades to the original composite in recordings/take.mp4.
Add --composite on Windows with Pillow installed to rebuild that composite
from the two window streams in recordings/windows and the pointer and wheel
events in recordings/events.jsonl.

For a fresh take, use --capture with Node.js on PATH and the Windows
development Zen with the theme installed and its settings window closed.
The capture creates a temporary Space with demo tabs, records the sidebar
and settings windows, then restores the Space, window size and preferences.
