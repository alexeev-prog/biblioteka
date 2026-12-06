# Biblioteka 4.0

**Biblioteka** is a private, offline-first work journal for Linux, macOS and Windows. It turns your active windows into an honest timeline of your day, measures focus and distractions, ties time to projects and goals, keeps a schedule and exports clean reports. Your data never leaves your computer: no account, no cloud, no telemetry.

Built on Electron with vanilla ES modules and CSS variables — no React, no heavy UI frameworks.

## Features

- **Automatic timeline** — active windows become color-coded blocks with apps, categories and activity types (code, meeting, mail, reading, video, chat…). Short blocks stay readable, tooltips show the full description.
- **Timeline modes** — zoom 64–128 px per hour with `−`/`+` buttons, or a dense list view for busy days.
- **Activity Intelligence** — hundreds of known apps and sites get a readable name, category and activity type automatically. Fixing a category once is remembered locally and applied to similar windows.
- **Custom rules** — words, regular expressions and window classes. Scope a rule to the window title, app or window class, toggle it on/off and test it against a live sample window (eyedropper-style: grab the current active window and see what matches).
- **Projects & goals** — link entries to projects, set daily and weekly goals, watch progress, deadlines and colored cards.
- **Plan vs. fact** — block your week in the Plan tab, then see how your recorded time actually overlaps with the plan.
- **Statistics** — 7/30/90 days, custom range, and a full-year view with a year heatmap. Breakdowns by category, day, hour, app and **project**, plus focus and distraction metrics.
- **Insights** — weekly pulse (a 7×24 heatmap), your rhythm, active-day streaks, the main theme and small experiments for next week.
- **Schedule** — events with daily/weekly/monthly recurrence, local reminders and `.ics` export.
- **Focus mode** — 25/45/60/90-minute timer or open-ended, with a switch counter.
- **Journal** — search, filters by category / source / project / period, editing and deletion with undo.
- **Export** — CSV, Markdown, HTML and PDF reports (light **or dark** theme), JSON backups and `.ics` calendars.
- **Backups** — manual backup anytime, plus scheduled **automatic backups** (daily/weekly/monthly) with configurable retention and rotation.
- **Auto-updates** — optional checks against GitHub Releases on start; download and install with one click. Never forced.
- **Themes & accents** — system, light and dark themes, four accent colors, smooth transitions.
- **UI scale** — 80–160% zoom, applied to the whole interface and remembered across restarts.
- **Fast actions** — `Ctrl+K`: new entry, task, focus, navigation, theme, pause recording and more.
- **Onboarding** — six steps: privacy, your day, distractions, recording, planning and shortcuts.
- **Mascot** — an animated cloud with a leaf that reacts to context and respects `prefers-reduced-motion`.
- **GNOME integration** — system theme sync, autostart, app menu entry, notifications and a GNOME Shell extension for reading the active window on Wayland.
- **Background mode** — tray with quick actions, a global shortcut and protection from accidentally losing the window.
- **SQLite storage** — entries, projects, goals and time blocks live in a local `biblioteka.db`; old JSON days are migrated automatically. Backups include everything.

## Installation

### From GitHub Releases

Download the latest `.deb` or `.AppImage` from the [Releases page](https://github.com/alexeev-prog/biblioteka/releases). Windows and macOS installers are in development.

```bash
# Debian / Ubuntu / Mint
sudo apt install ./biblioteka_4.0.0_amd64.deb

# AppImage
chmod +x Biblioteka-4.0.0.AppImage
./Biblioteka-4.0.0.AppImage
```

### From source

Requires Node.js 20+ and npm.

```bash
npm install
npm start
```

Demo data (does not touch your profile):

```bash
node scripts/seed-demo.mjs --out /tmp/biblioteka-demo
BIBLIOTEKA_DATA_DIR=/tmp/biblioteka-demo npm start
```

UI smoke test and screenshots (Linux with a graphical session):

```bash
node scripts/seed-demo.mjs --out /tmp/biblioteka-demo
BIBLIOTEKA_DATA_DIR=/tmp/biblioteka-demo npx electron . --smoke=/tmp/biblioteka-shots
```

## Building

```bash
npm run icons        # regenerate PNG/ICO from the built-in script
npm run pack         # unpacked build
npm run dist:linux   # AppImage + deb
npm run dist:win     # NSIS
npm run dist:mac     # DMG
```

Packaging config lives in `electron-builder.yml`. Linux icons are in `assets/icons`, Windows icon is `assets/icon.ico`.

Releasing a new version:

```bash
npm version 4.0.1
git push --tags
```

The CI workflow builds and publishes AppImage, deb and `latest-linux.yml` to GitHub Releases on `v*` tags; the app finds those releases automatically for auto-updates.

## Where your data lives

| Platform | Path |
| --- | --- |
| Linux | `~/.config/biblioteka` |
| Windows | `%APPDATA%\biblioteka` |
| macOS | `~/Library/Application Support/biblioteka` |

Override with `BIBLIOTEKA_DATA_DIR`. Inside:

```text
biblioteka/
  settings.json        settings, categories, rules
  schedule.json        schedule events
  reminders-fired.json sent reminder marks
  biblioteka.db        SQLite: entries, projects, goals, blocks, learning
  backup/autobackup-*.json  automatic backups (rotation by settings)
  days/YYYY-MM-DD.json old JSON entries (migrated automatically)
  logs/main.log        app log
```

Files are written atomically (temp file + rename). If something is corrupted, the file is quarantined as `*.corrupt-*` and the app keeps working.

## How recording works

Every 20 seconds (configurable) Biblioteka checks input idle time and the active window. Active segments are merged; switching app or category closes the current block and starts a new one. After a few minutes of no input, recording pauses. A manual task suspends automatic recording so time is not counted twice.

Active-window sources:

| Environment | Method |
| --- | --- |
| GNOME Wayland | `biblioteka@local` extension via local D-Bus, or AT-SPI |
| X11 | `xprop` |
| Sway | `swaymsg` IPC |
| Hyprland | `hyprctl` |
| KDE Wayland | `kdotool` |
| macOS | System Events (`osascript`, may need permission) |
| Windows | PowerShell + Win32 API: process name and active-window title |

On GNOME, the preferred source is the `biblioteka@local` extension: it asks the shell for the focused window and sees every app (VS Code, Firefox, Telegram, Electron apps…). After installing the extension, log out and back in once — GNOME only loads new extensions at login. Until then, the GNOME (AT-SPI) source works without a session restart but only sees apps that publish their window on the accessibility bus, and the first name appears after a window switch.

If no source is available, Biblioteka still records active time as "Working at the computer", and you can add manual tasks. For AT-SPI you need the `gjs` package and the accessibility bus enabled (on by default in GNOME). The current source and the reason it is unavailable are shown in Settings.

### GNOME extension

In Settings → System integration, click Install next to the GNOME extension. The app copies the extension to `~/.local/share/gnome-shell/extensions/biblioteka@local/` and tries to enable it via `gnome-extensions enable`. On GNOME Wayland a logout/login may be required after the first install. The extension only serves the active window name/class over local D-Bus — nothing leaves the machine.

### Background mode

On GNOME the tray panel may be hidden. Background mode relies on the global shortcut (`Ctrl+Shift+B` by default) and/or the tray indicator. If the shortcut is not registered, the app will not silently hide: the window closes and recording stops. Autostart enables background mode and starts the app minimized.

## Rules and smart detection

Rules decide which windows belong to which category. Each rule has:

- **Patterns** — comma-separated words (case-insensitive substring match) or regular expressions.
- **Match mode** — words/substrings or explicit regex. Regex patterns are also auto-detected when you type something like `^git|\[BIL\].*`.
- **Scope** — anywhere, title only, app only, or **window class only** (e.g. `code`, `firefox`, `org.gnome.Nautilus`).
- **Live test** — fill in app/class/title manually or grab the current active window and press Check to see whether the rule matches and which category it would choose.

The built-in rules cover YouTube, Telegram, VS Code, Figma, LibreOffice, mail clients, meetings and more; you can add your own or disable the defaults.

## Privacy

- No network requests, accounts or sync — the only optional network call is the update check against GitHub Releases.
- Window titles can be switched off in settings (only app + time are kept).
- Notifications and reminders are processed locally.
- Reports and PDFs are generated locally by the embedded Electron renderer.

## Keyboard shortcuts

| Action | Keys |
| --- | --- |
| Quick actions | `Ctrl+K` |
| New entry | `Ctrl+N` |
| Settings | `Ctrl+,` |
| Day / week / stats | `Ctrl+1` / `Ctrl+2` / `Ctrl+3` |
| Schedule / journal | `Ctrl+4` / `Ctrl+5` |
| Insights | `Ctrl+6` |
| Plan | `Ctrl+7` |
| Focus mode | `Ctrl+Shift+F` |
| Previous / next period | `←` / `→` |
| Today | `T` |
| Search in journal | `Ctrl+F` |
| UI scale | `Ctrl +` / `Ctrl −` / `Ctrl 0` |

## Project structure

```text
src/
  main/            Electron main: window, IPC, tray, tracker, storage, export
    main.js
    preload.cjs
    tracker.js
    window-provider.js
    updater.js       GitHub Releases auto-update service
    atspi-watcher.js wrapper over the gjs AT-SPI helper
    helpers/atspi-active-window.js
    sqlite-store.js   SQLite storage and JSON migration
    store.js
    settings.js
    schedule.js
    reminders.js
    focus.js
    exporter.js
    gnome.js
    smoke.js
  shared/          pure modules: dates, stats, recurrence, reports, validation,
                   activity.js — human-readable activities and auto categories
                   theme.js — accent themes
                   projects.js — projects, goals and time blocks
  renderer/        vanilla UI: HTML, CSS variables, ES modules
    js/components/
    js/views/
    styles/
  gnome-extension/ GNOME Shell extension
scripts/           icon generator and demo data
test/              node:test for shared logic and storage
index.html         project landing page
```

The `shared` layer never imports Electron and is covered by tests. The main process talks to the renderer only through a narrow preload bridge; `nodeIntegration` is off, `contextIsolation` and `sandbox` are on. The UI is served from the privileged `app://` scheme with a strict CSP.

## Tests

```bash
npm test
```

Covers calendar math and midnight transitions, formatting, statistics (including overlaps and clipping), recurring events, CSV/ICS/HTML reports, atomic writes, SQLite migration, projects, goals, time blocks, activity classification, auto categories and the Windows provider parser.

## CI

`.github/workflows/ci.yml`:

- tests on Ubuntu, macOS and Windows;
- AppImage + deb build on Ubuntu;
- UI smoke test under Xvfb;
- artifact upload for every push/PR;
- on `v*` tags: publish AppImage, deb and `latest-linux.yml` to GitHub Releases for auto-updates.

## Onboarding and quick actions

The onboarding has six steps: privacy, yesterday, distractions, recording, planning and shortcuts. The planning step shows the “project → goal → time block” connection. You can restart it from Settings → About or `Ctrl+K`.

The quick-actions palette searches by name and hint, supports `↑`/`↓`, `Enter` and `Esc`, and gives access to new entry, task, focus, stats, insights, schedule, journal, settings, export, theme switching, pause recording and restarting onboarding.

## Limitations

- Active-window detection depends on the desktop environment. On GNOME Wayland without the extension, AT-SPI works but the first title appears after a window switch; install the extension and log in again for instant detection at startup.
- Names and categories are decided by local rules; an unfamiliar window may stay in "Other" until you add a rule or category.
- "System" theme follows the OS; on GNOME the UI updates automatically when the theme changes.
- Focus mode does not mute other apps' system notifications — only Biblioteka's.
- One profile is meant for one user; files are not encrypted (your account permissions are the protection).

## License

MIT. The Inter font is distributed under the SIL Open Font License; see `src/renderer/assets/fonts/LICENSE-Inter.txt`.