# Rama Northpoint Pomodoro

A focused, elegant Pomodoro desktop app built with **Tauri 2** (Rust backend) and **React + TypeScript** (frontend).

- Bundle identifier: `com.ramapomodoroapp.rama`
- Focus / short break / long break cycles with a long break every N sessions
- Pause, resume, reset, skip; Space bar starts or pauses
- Adjustable durations, auto-start options, and a soft chime when a phase ends
- Daily focus totals and a 7-day chart, saved locally in the app data folder
- The window title shows the live countdown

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

## Project layout

```
src/                 React + TypeScript UI
  App.tsx            main screen, tabs, keyboard shortcuts
  api.ts             typed wrappers around Tauri commands and events
  components/        TimerRing, SettingsPanel, StatsPanel
  sound.ts           Web Audio chime (no audio assets)
  styles.css         theme and layout
src-tauri/
  src/timer.rs       pure timer state machine (with unit tests)
  src/storage.rs     JSON persistence for settings and daily stats
  src/lib.rs         Tauri commands, background ticker, app setup
  tauri.conf.json    window, bundle and identifier configuration
  icons/             generated app icons
```
