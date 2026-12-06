# Zennia thesis

Zennia makes Zen feel like Arc on macOS, on every platform it runs on, while changing nothing except the browser itself.

Every change to this project should be judged against the four principles below. When a feature conflicts with one of them, the principle wins and the feature changes.

## 1. It should feel like Arc for macOS, everywhere

The reference is Arc on macOS. Not Arc for Windows, and not a generic "Arc-inspired" look. A user on Windows or Linux should get the same sidebar, typography, menus, dialogs and motion that a Mac user gets, and the experience should feel the same on each platform.

"Feel like" means behavior and polish, not imitation of the operating system. Zennia keeps each platform's native window controls and does not draw macOS traffic-light buttons on Windows or Linux. The macOS character comes from fonts, spacing, menus, animation and the way the browser responds to input.

## 2. Websites are off limits

Zennia themes the browser. It never changes how a website looks or behaves.

The only pages Zennia may style are the ones built into the Firefox engine and Zen, such as `about:` pages and other browser-owned pages. Everything a website supplies is left alone, including things the browser draws on a website's behalf: `<select>` dropdowns, form autocomplete, date pickers, validation bubbles, page tooltips and the page's color scheme. If Zennia is in dark mode and the user picked a light website appearance, websites stay light.

## 3. DevTools belongs to the website

DevTools exists to inspect and debug web pages, so Zennia treats it as part of the page. Zennia does not restyle DevTools, change its fonts, or alter its code and monospace text. A developer should see the same DevTools with or without Zennia installed.

## 4. Anything outside the browser stays scoped to the browser

Some features need to reach past the browser window: fonts, window behavior, installed files, startup flags, update settings. Those changes apply to the selected Zen installation and profile and nothing else. Zennia does not install fonts system-wide, change operating system settings, touch other browsers or profiles, or change the default browser. Removing Zennia through the installer returns that Zen installation and profile to how they were.
