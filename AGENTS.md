# Repository instructions

When Carter says "main," use the repository's default branch, `master`.

## Personal and development Zen instances

Use **SF Pro family (all weights)** for every versioned development Zen profile. Select the folder containing the SF Pro Text and Display faces in the installer when setting up a profile, verify its receipt records `fontPreset: "sf-pro-family"`, and preserve that preset during upgrades. Use these profiles for development screenshots and recordings.

Keep the personal Zen application and profile untouched. On Carter's Windows machine, keep one reusable development app and a separate profile for every supported Zen version under `D:/Zennia/dev-zen/<version>/Zen` and `D:/Zennia/dev-zen/<version>/profile`. Set the ignored `zen-instances/dev-zen-root.txt` file to that absolute development root so the development and recording scripts use it. On other machines without that file, use the checkout's `zen-instances/dev-zen/` directory. The macOS development version is `1.24b`.

Development apps must not update themselves: Zen silently upgrades in place, which leaves a folder named for one version running another. After creating or replacing a development app, run `pnpm dev:lock` (`node apps/installer/scripts/dev-zen.cjs`). It writes a `DisableAppUpdate` enterprise policy into each app under the configured development root and warns when a folder's name does not match the Zen version inside it.

Always reuse the existing versioned development instance for testing and screenshots. Do not create or launch a disposable development copy when a reusable instance exists. Legacy copies under `zen-instances/retired-dev-zen/` are backups, not testing targets; do not launch them. Do not reuse personal profiles, change the personal installation, or close personal Zen for development testing.

Before relocating an installed development app/profile, close only that development instance, remove the theme through the installer at its original paths, move the pair, and reinstall at the new paths so ownership receipts remain valid. Never rewrite receipts to bypass checks. Reuse this same pair for later updates, using installer removal/reinstall and `-purgecaches`. The running-browser check may be overridden only for a verified development app while unrelated personal Zen remains open. Preserve all other installer safety checks. Keep Marionette and remote system access confined to the development child process.

Documentation-only changes do not require reinstalling the theme. The development-instance rules above take precedence over the older disposable-session and personal-restart instructions below. Fully isolated automated runtime tests may create fixtures when their isolation is required; clean up or retire their app copies afterward and never use them as additional everyday development instances.

## Development loop

Drive the development instance with `pnpm dev` (`apps/installer/scripts/dev.cjs`). Use it instead of hand-written close/reinstall/launch/capture commands:

- `pnpm dev reload` after editing the payload: closes only the development Zen, reinstalls through the installer if any payload file differs from the installed receipt (`--force` always reinstalls), locks updates, relaunches in the background with Marionette and `-purgecaches`, then waits until Zennia loads and prints Zennia console errors. It skips the restart when the installed theme already matches the source.
- `pnpm dev status` shows the version, process, Marionette state and which payload files differ from the installed theme, including installed copies edited or deleted since installing.
- `pnpm dev eval "<js>"` (or a `.js` file) runs chrome-context JavaScript and prints JSON. `pnpm dev errors` lists Zennia console errors.
- `pnpm dev shot <name> [--size 1200x800] [--setup "<js>"] [--wait ms]` saves `artifacts/shots/<name>.png` through Marionette. Add `--native` on Windows to include open menus and popups (PrintWindow composite). Use the same `--size` and `--setup` for before and after captures.
- `pnpm dev stop` / `pnpm dev start`.

On Windows it never activates the window or makes it topmost (on macOS and Linux Zen opens normally). It never force-kills Zen, refuses a Marionette port held by another profile, and keeps every installer receipt and edited-file check. Pass `--version <folder>` when more than one development instance exists. Write throwaway interaction scripts as `--setup` files rather than new launch or capture helpers.

## UI change screenshots

Whenever you make a UI improvement or change, show before and after screenshots in the chat. Capture the affected UI before editing and again after applying the change, using the same view and interaction state so the comparison is clear. Embed both screenshots in the final response.

## Recovering Zen automation on Windows

`pnpm dev shot` does not use the app-identity helper below. Try it on the development instance before any of these steps.

If app capture reports `window id ... no longer belongs to B08FBE11D35D62A1; current owner is B08FBE11D35D62A1`, the identical IDs do not mean a valid capture. This was reproduced with a fresh window after restarting Zen on 2026-10-28. Restarting alone did not fix it, and both Computer Use tools used the same failing helper. Do not ask the user to restart Zen or repeat the same capture loop.

1. Refresh the app/window inventory and retry once with the returned window object. Never reuse old handles, screenshot IDs, or accessibility indexes.
2. If the same error persists, use the repository's Marionette workflow in a **disposable application copy and profile**. Run `node apps/installer/scripts/chrome-session.cjs <unpatched Zen application folder>`. It creates an ignored `zen-instances/chrome-session-*` directory and prints its app, profile, PID, port and manifest. A clean application copy left by a successful `apps/installer/tests/runtime.cjs` run can be used as the source. The launcher refuses loader conflicts; do not force past them or strip loaders from the real installation.
3. Install the optional client if needed with `python -m pip install --target artifacts/test-python marionette_driver`. Follow `apps/installer/tests/interactive.py`: connect to localhost on the printed port, start a session, and set the context to `chrome`. Use native `ActionSequence` pointer input for hover/click verification. `m.screenshot()` returns a base64 PNG of the actual browser chrome. Save it under `artifacts/` and embed the PNGs in the final answer.
4. Fix the window size, page, sidebar state, pointer target and animation time for both captures. Capture before editing. For motion comparisons, pause the actual icon animation at a known time and also verify that it finishes and resets naturally. Account for easing when seeking a keyframe. Allow the compositor to paint after seeking before taking the screenshot; an immediate capture can contain the previous frame. Verify the screenshot actually shows the affected icon. Do not substitute an HTML recreation for browser screenshots.
5. Close the disposable session with `Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit)` through Marionette and wait for its PID to exit. To test updated payloads in the same disposable session, close it, use `apps/installer/installer/engine.cjs` to remove and reinstall into the printed app/profile, and reopen with `-purgecaches`. The running-browser check may be overridden **only for that verified disposable app copy** when an unrelated personal Zen is open. All other receipt and edited-file checks remain enabled.

Never enable Marionette or `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS` in the user's regular profile. Set that environment variable only on the disposable child process. Keep personal tabs and data out of screenshots. This fallback bypasses the broken app-identity helper; it does not repair that external helper.

The user authorizes graceful Zen restarts needed for this project's update/recovery workflow. If native app control cannot close Zen, PowerShell's `Get-Process zen | Where-Object MainWindowHandle -ne 0` followed by `CloseMainWindow()` is an authorized fallback. Wait for all Zen processes to exit. Do not force-kill Zen, remove profile locks, or delete browser data. Reopen the personal profile with the installer's **Open Zen** action, then rediscover any native window handles.

## Zen theme updates

After every change to this project, update the installed Zen theme before handing off:

1. If Zen is running, close it and wait until its processes have exited.
2. Use the installer to remove the previous theme from the same Zen installation and profile.
3. Install the updated theme to that same installation and profile.
4. Reopen Zen with the installer's Open Zen action so startup caches are purged.

Never delete Zen's profile or browser data. If removal or installation reports edited files, a mismatched receipt, or another condition that prevents a safe update, stop the unsafe installer operation and investigate before handing back. Compare the selected app/profile paths with the installation receipt (`PROFILE/chrome/zennia.install.json`) and app ownership file (`RESOURCES/zennia-owner.json`, where `RESOURCES` is the Zen installation folder on Windows/Linux or `Zen.app/Contents/Resources` on macOS), check whether the recorded paths still exist, and identify whether the cause is a moved development instance, a wrong target, or edited files. Do not rewrite receipts, bypass ownership or edited-file checks, or force the update.

An installer failure does not require stopping the whole task. Continue safe read-only investigation and independent authorized work, including preparing source changes. Recover through the installer at the original paths when those paths and ownership can be verified safely; otherwise report the exact mismatch and the remaining recovery step. Do not relocate an app/profile onto an occupied path or modify personal Zen to repair a development instance. Documentation-only changes still do not require a theme reinstall.

## Never restyle web pages

Zennia themes the browser. It must never change how a website, or anything the browser shows on a website's behalf, looks. Several of those things are elements in the browser window, so a broad selector reaches them even though no stylesheet targets a website:

- The `<browser>` element that displays the page. Firefox sets its `color-scheme` from the Website appearance setting, and every site reads `prefers-color-scheme` from it. Overriding it forces sites into Zennia's light or dark mode.
- Popups the browser draws for a page: a `<select>` dropdown (`#ContentSelectDropdown`), form autocomplete (`#PopupAutoComplete`), the date picker (`#DateTimePickerPanel`, document `datetimepicker.xhtml`), form-validation bubbles (`#invalid-form-popup`), the paste prompt for a site's clipboard read (`#clipboardReadPasteMenuPopup`) and the tooltip for a page's title text (`#remoteBrowserTooltip`, `#aHTMLTooltip[contenttooltip]`). Firefox gives them the page's font or color scheme.

Rules:

- No catch-all selectors in the browser window: no `*` rule for `color-scheme` or colors, and no bare `menupopup`, `panel` or `browser` selector. Set Zennia's color mode on `:root`, and name each browser surface that needs it explicitly (see the surface list in `shared/palette.css`).
- Theme popups in general only through the `[zennia-menu]` attribute. `features/menus/create-menu.js` adds it to the browser's own menus and panels as they open. A specific browser-owned popup, such as `#appMenu-popup`, may still be styled by its id. Popups for which `ZenniaMenus.belongsToPage()` is true get `[zennia-page-popup]` instead, which keeps Zennia's font out of them. Add a newly found page popup to that function, never as a CSS rule or `:not(...)` exception that names its id.
- Leave code and monospace text alone. Zennia's font applies to browser interface text and Firefox's own pages, never to DevTools code, web pages or page popups.
- `apps/installer/tests/page-boundary.test.cjs` enforces this. Do not weaken it to make a change pass. Fix the selector instead.
- Before shipping a style change that touches popups, color scheme or fonts, open a dark local test page on the development instance with Website appearance set to Light, then check a `<select>` dropdown, a `<datalist>` and a form-validation bubble.

## Design decisions

Easels and every other new feature run only on Zen versions with the native Library, the second sidebar that slides out beside the tabs (`features.library` is `"native"` in the merged version data; 1.22.x and 1.23b use `"menu"`). Return early from the feature's `install` on other versions rather than building a fallback for them. Keep a feature's code in its own files (for Easels, `easels/` and `features/easels/`) and touch shared files only for small, generic hooks.

Do not add macOS traffic-light window buttons (red/yellow/green circles) on Windows or Linux. The owner considers them unnecessary. Keep each platform's native window controls; macOS-like polish should come from typography, menus, dialogs and motion instead.
