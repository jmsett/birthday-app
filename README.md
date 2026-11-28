# Birthdays

A local, offline birthday calendar.

**[Open the app →](https://jmsett.github.io/birthday-app/)**

Twelve month grids show birthdays as colored squares. Each month starts in the top-left corner and fills rows from left to right, without weekday padding. Birthdays on the same day become a stack of offset tiles. Tap any square to view or add birthdays, or use the searchable People view.

On phones, the compact overview shows three months per row, or two on narrow screens. Each month keeps seven squares per line and five rows. Birthday stacks stay inside each square's reserved area, keeping the gaps clear.

- Add, edit and delete birthdays, with optional birth year and personal notes.
- Filter by Family, Close friends, Friends, Partner or Other.
- Synthwave is the default palette. Settings also offers Cyberpunk, Blade Runner and Custom.
- Custom colors include background, surface, accent, text, secondary text, borders and all five birthday categories. Use color pickers or six-digit hex values; changes preview live and save on the device. Derived surfaces and contrasting button text update automatically. Reset restores the custom palette to Synthwave colors.
- Upcoming birthdays include countdowns and ages when a birth year is known.
- Explore sample birthdays in an isolated demo; samples never enter your saved collection.
- Export and merge JSON backups in Settings. Import preserves existing records and skips duplicate IDs or matching names/dates.
- Install as a PWA and reopen offline after the first successful visit.

## On your phone

Open the app in Safari on iPhone or Chrome on Android. On iPhone, choose **Share → Add to Home Screen**. On Android, use **Install app** when Chrome offers it. The in-app Install button only appears after Chrome supplies a native `beforeinstallprompt` event. Otherwise, **Install help** explains availability; it never starts a shortcut flow. Dismissing or failing a prompt consumes it until Chrome offers another one.

A Chrome-badged home-screen shortcut is different from an Android PWA installed as a WebAPK. Check **Android Settings → Apps → Birthdays** for the installed app. Chrome controls WebAPK creation through its browser/device installation services; the website cannot force that outcome. Installation can still fall back to a shortcut if Chrome's packaging service is unavailable. See [Google's PWA installation guide](https://web.dev/learn/pwa/installation). Low device storage can also prevent installation; export a backup before removing app or browser data.

Data stays in this browser's local storage on this device. No account, server database, analytics, cloud sync or third-party runtime requests are involved. Installed apps and browsers may have different storage on some platforms. Export a backup before switching browsers/devices or clearing site data. Private browsing or browser eviction can remove local data. Backups contain readable personal information, so store them somewhere private.

The app was previously called Dayglow. Its legacy `dayglow.birthdays.v1` and `dayglow.theme.v1` storage keys, backup schema, service-worker cache prefix, and `/birthday-app/` PWA identity are retained so renaming does not discard data or create another installed-app identity. Custom colors use `dayglow.custom-palette.v1`. Existing selected themes are respected; visits without a saved theme use Synthwave. Older backups still import normally; new backup downloads use the `birthdays-backup-` filename prefix. Birthday backups contain birthdays; appearance preferences remain local to the browser.

February 29 birthdays appear on February 28 in non-leap years. The actual February 29 birthday remains saved. Dates use the device's local time; countdowns account for daylight saving changes. Birthdays does not send background birthday notifications.

## Local development

The app uses plain HTML, CSS and JavaScript modules. No Node installation, dependency install or build is required.

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory ..
```

Open `http://127.0.0.1:4173/birthday-app/` from this checkout, which must be named `birthday-app` for the command above. Use localhost or HTTPS for service workers and installation. Browser developer tools can unregister the service worker and clear its **app-shell cache** during development; clearing all site storage also deletes your birthdays.

## GitHub Pages

This repository publishes directly from **main / (root)** using GitHub Pages' existing branch deployment. `index.html` is the entry point and `.nojekyll` disables Jekyll processing. Push changes to `main` to trigger the Pages build and deployment. There is no build output to commit and no hosting secret to configure.

The manifest's identity, launch URL and scope are explicitly `/birthday-app/`, matching Family Manager's project-path setup. Its manifest link is versioned so browsers request the current installation metadata. Asset URLs and service-worker registration are relative to the project, and registration has an explicit scope. Manifest IDs resolve against the origin, so `./` would incorrectly identify the domain root as this app. Keep the app on the same origin to preserve access to existing local storage.

When changing any app-shell asset, increment `CACHE`'s release suffix in `sw.js`. A complete new shell is cached during installation. Updates wait until all older Birthdays windows close or the user clicks **Update app**, which activates the prepared shell and reloads. Installation metadata is refreshed from the network when available and cached for offline use. Birthdays are separate from the app-shell cache and survive app updates.

For the first update from the original release, open the site online once, close all Birthdays tabs and installed windows, then reopen it before retrying installation. The old release cannot display the new update button. There is no need to clear browser data. Android WebAPK installation and standalone launch were verified using USB debugging on Android 13 / Chrome 156.0.8078.79. Earlier failed attempts returned Chrome's `NOT_ENOUGH_SPACE` result; a fresh install returned `SUCCESS` and registered an app-drawer launcher.

The logo uses fixed Synthwave colors across themes. Regenerate its PNG install icons from `assets/icon.svg` with `python3 scripts/render-icons.py` (requires Pillow). Icon URLs carry a version so Chrome can detect the changed app identity artwork. An already installed Android launcher icon refreshes when Chrome updates the WebAPK metadata.

## Checks

The browser regression suite requires Python 3, Selenium, Chrome and a matching ChromeDriver. Install Selenium in your preferred virtual environment if needed (`pip install selenium`).

```sh
python3 tests/browser_smoke.py --driver /path/to/chromedriver --chrome /path/to/chrome
git diff --check
```

The suite starts its own temporary server under `/birthday-app/` and checks real add/edit/delete interactions, same-day stacks, search and filters, preset and custom theme persistence, cross-tab palette synchronization, JSON download/import, duplicate protection, leap days, DST and year rollover, storage failure/recovery, offline reload and saving, and layouts from 320 to 1440 pixels. Screenshots go to ignored `test-results/`. Browser downloads and test data are isolated from your normal browser profile. Native iOS installation still needs real-device verification.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css` | Responsive UI, native dialogs and theme tokens |
| `app.js` | UI interactions, persistence, backup and installation |
| `core.js` | Validation, recurring dates, countdowns and merging |
| `sw.js`, `manifest.webmanifest` | Offline app shell and PWA metadata |
| `assets/` | Local favicon and install icons |
| `tests/browser_smoke.py` | Browser regression suite |
