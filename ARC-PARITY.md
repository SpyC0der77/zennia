# Arc parity backlog

Differences between Arc for macOS and Zen 1.25b with Zennia, recorded 2026-12-06. Zen already has counterparts for Little Arc (Little Zen), Peek (Glance), Split View, Boosts and link routing (Space Routing), so they are not listed as missing.

The visual notes come from [the macOS comparison recording](demo-video/browser-comparison/exports/zennia-comparison-macos.mp4), not a fresh live comparison.

## In progress

- **Easels and app previews.** Arc arranges captures, including live regions of webpages, on a canvas, and shows interactive previews of Favorites. First version added: **Capture to Easel** (snapshot or live), easel boards with notes and links, and hover previews of Essentials. Arc's previews were interactive (for example, opening a Gmail thread from the preview); Zennia's are live thumbnails.

## Workflow gaps

- **Profiles per Space.** Arc attaches a full browser profile to a Space, so logins, history, extensions and the Favorites grid change with it. Zen's Space "Profile" is a container that only separates cookies and site data.
- **Archive.** Arc has per-profile timers and filters by Space, by Little Arc, and by manual versus automatic closure. Zennia has one timer and uses Zen's closed-tab history, capped at 100 entries per window.
- **Command Bar and Split View.** Arc has **Pin to [Folder]**, **Replace Pin with Current Page** and **Add Left/Right/Top/Bottom Split**. Zennia's split commands choose an orientation and pair the selected tabs or the next visible tab.
- **Link routing and Little Arc.** Arc rules can match the source app and combine conditions, and Little Arc windows archive on their own timer. Zen routes by URL only.

## Minor styling differences

- **Space colors.** Arc tints the sidebar and window frame per Space. Zennia overrides Zen's native Space themes with one shared light or dark palette, and saved presets apply globally, so switching Spaces gives no color cue.
- **Sidebar header and switcher.** Arc uses a text-first Space header and a compact footer switcher. Zennia keeps Zen's Space icons, the **Clear** placement and Zen's folder layout (recording, around 0:05).
- **Spaces overview.** Arc shows several narrow, tinted sidebar columns at once. Zennia shows wider Zen Space cards beside a labeled Library rail (recording, around 0:40).
- **Command results.** For a `split` query Arc highlights a command first and lists directional actions. Zennia leaves the web search first, with native Zen results and Zennia's commands below (recording, around 0:30).
- **Tab switcher.** Arc's `Ctrl+Tab` shows five recent tabs. Zen's optional recent-tab thumbnail grid uses its own layout.
- **Glance overlay.** Zen's Glance keeps Zen's overlay and controls rather than Arc's Peek frame.
- **Site controls and app menu.** Zennia styles Zen's site panel and application menu, so their layout and action order follow Zen. Keeping Zen's menu structure was a deliberate project choice.

## Already matched or no longer relevant

The gift-button downloads hover, image thumbnails, relative timestamps, download flight and sidebar dock animation are in Zennia. Arc turned off 5-Second Previews, Tidy Tab Titles, Tidy Downloads, Tidy Tabs and Instant Links on December 3, 2026, so Arc Max is not a target.
