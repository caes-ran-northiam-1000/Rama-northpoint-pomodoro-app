# Rama Northpoint Pomodoro

A focused Pomodoro timer and focus studio built with **Tauri 2** (Rust backend) and **React + TypeScript** (frontend).

- Bundle identifier: `com.ramapomodoroapp.rama`
- Version 1.1.0

## Features

**Timer**
- Focus, short break and long break cycles, with a long break after every N sessions
- Start, pause, resume, reset and skip
- Customisable durations, auto-start options, and a soft chime at each phase change
- Task field: name what you are working on and each session is tagged with it
- Live countdown in the window title and the tray tooltip

**Focus studio**
- Focus mode: a full-screen view with a slow ambient background and large timer
- Background focus sounds, generated on-device: Rain, Forest and Warm pad. Off by default. Sounds play while the timer runs, and can optionally continue through breaks. Adjustable volume and a preview.
- Desktop notifications when a phase ends (can be turned off)
- Quiet focus: optionally hide the window to the tray when a focus session starts
- Tray icon with Start/Pause, Skip, Show and Quit. Closing the window can minimise to the tray.
- Global shortcut (default `CommandOrControl+Alt+P`) to start or pause from any app. Editable or disable-able in Settings.

**Progress**
- Daily goal with a progress bar, plus a streak counter
- Stats: today, the last 7 days, a 12-week activity heatmap and time by task (last 30 days)
- Export every session to CSV or JSON, saved to the app data folder under `exports/`

**Appearance and accessibility**
- Themes: Northpoint night, Daylight and High contrast
- Reduce motion option (also follows the system setting)
- Screen-reader announcements when phases change

## Requirements

- Node.js 18+ and npm
- Rust (stable) via https://rustup.rs
- Platform prerequisites from https://v2.tauri.app/start/prerequisites/
  (Linux: WebKitGTK 4.1 and related libraries; Windows: WebView2; macOS: Xcode CLT)

## Run in development

```bash
npm install
npm run tauri:dev
```

## Build an installable app

```bash
npm install
npm run tauri:build
```

Installers are written to `src-tauri/target/release/bundle/`.

## Tests

```bash
cd src-tauri && cargo test
```

## Data location

Settings, preferences and session history are stored in `rama-northpoint-pomodoro.json` in the app data directory. Version 1.0 daily totals are migrated automatically.

## Project layout

```
src/                     React + TypeScript UI
  App.tsx                shell, tabs, keyboard shortcuts, live event handling
  api.ts                 typed wrappers around Tauri commands and events
  ambient.ts             generated background sounds (Web Audio)
  sound.ts               completion chime
  components/            TimerRing, FocusOverlay
  views/                 TimerView, StatsView, SoundsView, SettingsView
  styles.css             themes, layout and motion rules
src-tauri/
  src/timer.rs           pure timer state machine (unit tests)
  src/storage.rs         JSON persistence, statistics and export (unit tests)
  src/lib.rs             commands, ticker, notifications, tray, global shortcut, window handling
  tauri.conf.json        window, bundle and identifier configuration
  icons/                 generated app icons
```

## Notes

- Background sounds are synthesised, so no audio licences are involved. They are not field recordings.
- Quiet focus hides the app window. It does not change the operating system's Do Not Disturb setting, which needs a separate per-platform integration.
