mod storage;
mod timer;

use std::path::PathBuf;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use storage::{DayStat, Persisted};
use timer::{Engine, Phase, Settings, Snapshot, Transition};

const STORE_FILE: &str = "rama-northpoint-pomodoro.json";
const APP_TITLE: &str = "Rama Northpoint Pomodoro";

pub struct AppState {
    engine: Mutex<Engine>,
    store: Mutex<Persisted>,
    path: PathBuf,
}

/// Everything the UI needs to render, returned by `get_state` and settings updates.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullState {
    pub timer: Snapshot,
    pub settings: Settings,
    pub today: DayStat,
    pub week: Vec<DayStat>,
}

fn full_state(state: &AppState) -> FullState {
    let timer = state.engine.lock().unwrap().snapshot();
    let store = state.store.lock().unwrap();
    FullState {
        timer,
        settings: store.settings.clone(),
        today: store.today(),
        week: store.week(),
    }
}

fn format_title(snap: &Snapshot) -> String {
    let label = match snap.phase {
        Phase::Work => "Focus",
        Phase::ShortBreak => "Short break",
        Phase::LongBreak => "Long break",
    };
    let secs = snap.remaining_secs;
    format!("{:02}:{:02} · {} — {}", secs / 60, secs % 60, label, APP_TITLE)
}

// ---------------------------------------------------------------- commands

#[tauri::command]
fn get_state(state: State<AppState>) -> FullState {
    full_state(&state)
}

#[tauri::command]
fn start_timer(app: AppHandle, state: State<AppState>) -> Snapshot {
    let snap = {
        let mut engine = state.engine.lock().unwrap();
        engine.start();
        engine.snapshot()
    };
    let _ = app.emit("timer://tick", &snap);
    snap
}

#[tauri::command]
fn pause_timer(app: AppHandle, state: State<AppState>) -> Snapshot {
    let snap = {
        let mut engine = state.engine.lock().unwrap();
        engine.pause();
        engine.snapshot()
    };
    let _ = app.emit("timer://tick", &snap);
    snap
}

#[tauri::command]
fn reset_timer(app: AppHandle, state: State<AppState>) -> Snapshot {
    let snap = {
        let mut engine = state.engine.lock().unwrap();
        engine.reset();
        engine.snapshot()
    };
    let _ = app.emit("timer://tick", &snap);
    snap
}

#[tauri::command]
fn skip_phase(app: AppHandle, state: State<AppState>) -> Transition {
    let transition = state.engine.lock().unwrap().skip();
    let snap = state.engine.lock().unwrap().snapshot();
    let _ = app.emit("timer://tick", &snap);
    transition
}

#[tauri::command]
fn update_settings(app: AppHandle, state: State<AppState>, settings: Settings) -> Result<FullState, String> {
    let settings = settings.sanitized();
    {
        let mut store = state.store.lock().unwrap();
        store.settings = settings.clone();
        store.save(&state.path)?;
    }
    state.engine.lock().unwrap().set_settings(settings);
    let snap = state.engine.lock().unwrap().snapshot();
    let _ = app.emit("timer://tick", &snap);
    Ok(full_state(&state))
}

// ------------------------------------------------------------- background

/// Advances the engine once per second, persists finished focus sessions,
/// keeps the window title in sync and emits events to the frontend.
fn spawn_ticker(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(1));
        let state = app.state::<AppState>();

        let (snap, transition) = {
            let mut engine = state.engine.lock().unwrap();
            let transition = engine.tick();
            (engine.snapshot(), transition)
        };

        if let Some(t) = transition {
            if t.completed_focus {
                let mut store = state.store.lock().unwrap();
                store.record_focus(t.focus_minutes);
                if let Err(err) = store.save(&state.path) {
                    eprintln!("failed to save stats: {err}");
                }
            }
            let _ = app.emit("timer://transition", &t);
        }

        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_title(&format_title(&snap));
        }
        let _ = app.emit("timer://tick", &snap);
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let path = dir.join(STORE_FILE);
            let store = Persisted::load(&path);
            let engine = Engine::new(store.settings.clone());

            app.manage(AppState {
                engine: Mutex::new(engine),
                store: Mutex::new(store),
                path,
            });

            spawn_ticker(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            start_timer,
            pause_timer,
            reset_timer,
            skip_phase,
            update_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while running Rama Northpoint Pomodoro");
}
