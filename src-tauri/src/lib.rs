mod storage;
mod timer;

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;

use storage::{DayStat, Persisted, Preferences, Task, TaskTotal};
use timer::{Engine, Phase, Settings, Snapshot, Status, Transition};

const STORE_FILE: &str = "rama-northpoint-pomodoro.json";
const APP_TITLE: &str = "Rama Northpoint Pomodoro";
const TRAY_ID: &str = "main-tray";
const MAIN_WINDOW: &str = "main";

pub struct AppState {
    engine: Mutex<Engine>,
    store: Mutex<Persisted>,
    task: Mutex<String>,
    path: PathBuf,
}

/// Everything the UI needs to render. Returned by `get_state` and settings updates.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullState {
    pub timer: Snapshot,
    pub settings: Settings,
    pub prefs: Preferences,
    pub task: String,
    pub today: DayStat,
    pub week: Vec<DayStat>,
    pub heatmap: Vec<DayStat>,
    pub streak: u32,
    pub task_totals: Vec<TaskTotal>,
    pub tasks: Vec<Task>,
}

fn full_state(state: &AppState) -> FullState {
    let timer = state.engine.lock().unwrap().snapshot();
    let task = state.task.lock().unwrap().clone();
    let store = state.store.lock().unwrap();
    FullState {
        timer,
        settings: store.settings.clone(),
        prefs: store.prefs.clone(),
        task,
        today: store.today(),
        week: store.week(),
        heatmap: store.heatmap(),
        streak: store.streak(store.prefs.daily_goal),
        task_totals: store.task_totals(30, 8),
        tasks: store.tasks.clone(),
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

fn prefs_of(app: &AppHandle) -> Preferences {
    app.state::<AppState>().store.lock().unwrap().prefs.clone()
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn hide_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.hide();
    }
}

// ------------------------------------------------------- timer controls

fn start_inner(app: &AppHandle) -> Snapshot {
    let snap = {
        let state = app.state::<AppState>();
        let mut engine = state.engine.lock().unwrap();
        engine.start();
        engine.snapshot()
    };
    if snap.phase == Phase::Work && snap.status == Status::Running && prefs_of(app).quiet_focus {
        hide_main(app);
    }
    let _ = app.emit("timer://tick", &snap);
    snap
}

fn pause_inner(app: &AppHandle) -> Snapshot {
    let snap = {
        let state = app.state::<AppState>();
        let mut engine = state.engine.lock().unwrap();
        engine.pause();
        engine.snapshot()
    };
    let _ = app.emit("timer://tick", &snap);
    snap
}

fn toggle_inner(app: &AppHandle) {
    let running = app.state::<AppState>().engine.lock().unwrap().snapshot().status == Status::Running;
    if running {
        pause_inner(app);
    } else {
        start_inner(app);
    }
}

fn reset_inner(app: &AppHandle) -> Snapshot {
    let snap = {
        let state = app.state::<AppState>();
        let mut engine = state.engine.lock().unwrap();
        engine.reset();
        engine.snapshot()
    };
    let _ = app.emit("timer://tick", &snap);
    snap
}

fn skip_inner(app: &AppHandle) -> Transition {
    let transition = app.state::<AppState>().engine.lock().unwrap().skip();
    after_transition(app, &transition, false);
    let snap = app.state::<AppState>().engine.lock().unwrap().snapshot();
    let _ = app.emit("timer://tick", &snap);
    transition
}

/// Shared side effects for a phase change: notification, window visibility and events.
fn after_transition(app: &AppHandle, t: &Transition, notify: bool) {
    let prefs = prefs_of(app);
    if notify && prefs.notifications_enabled {
        send_notification(app, t);
    }
    if t.finished == Phase::Work && prefs.quiet_focus {
        show_main(app);
    }
    let _ = app.emit("timer://transition", t);
}

fn send_notification(app: &AppHandle, t: &Transition) {
    let (title, body) = match t.finished {
        Phase::Work => (
            "Focus complete".to_string(),
            format!("{} min logged. Time for a break.", t.focus_minutes),
        ),
        _ => (
            "Break over".to_string(),
            "Ready for your next focus session?".to_string(),
        ),
    };
    if let Err(err) = app.notification().builder().title(title).body(body).show() {
        eprintln!("notification failed: {err}");
    }
}

/// Registers a new global shortcut, rolling back to the old one if it fails.
fn apply_shortcut(app: &AppHandle, old: &str, new: &str) -> Result<(), String> {
    let shortcuts = app.global_shortcut();
    let _ = shortcuts.unregister_all();
    if new.is_empty() {
        return Ok(());
    }
    if let Err(err) = shortcuts.register(new) {
        if !old.is_empty() {
            let _ = shortcuts.register(old);
        }
        return Err(format!("Could not register shortcut \"{new}\": {err}"));
    }
    Ok(())
}

// ---------------------------------------------------------------- commands

#[tauri::command]
fn get_state(state: State<AppState>) -> FullState {
    full_state(&state)
}

#[tauri::command]
fn start_timer(app: AppHandle) -> Snapshot {
    start_inner(&app)
}

#[tauri::command]
fn pause_timer(app: AppHandle) -> Snapshot {
    pause_inner(&app)
}

#[tauri::command]
fn reset_timer(app: AppHandle) -> Snapshot {
    reset_inner(&app)
}

#[tauri::command]
fn skip_phase(app: AppHandle) -> Transition {
    skip_inner(&app)
}

#[tauri::command]
fn set_task(state: State<AppState>, task: String) {
    *state.task.lock().unwrap() = task.chars().take(120).collect();
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    state: State<AppState>,
    settings: Settings,
    prefs: Preferences,
) -> Result<FullState, String> {
    let settings = settings.sanitized();
    let prefs = prefs.sanitized();
    let old_shortcut = state.store.lock().unwrap().prefs.global_shortcut.clone();
    if prefs.global_shortcut != old_shortcut {
        apply_shortcut(&app, &old_shortcut, &prefs.global_shortcut)?;
    }
    {
        let mut store = state.store.lock().unwrap();
        store.settings = settings.clone();
        store.prefs = prefs;
        store.save(&state.path)?;
    }
    state.engine.lock().unwrap().set_settings(settings);
    let snap = state.engine.lock().unwrap().snapshot();
    let _ = app.emit("timer://tick", &snap);
    Ok(full_state(&state))
}

#[tauri::command]
fn export_data(state: State<AppState>, format: String) -> Result<String, String> {
    let content = state.store.lock().unwrap().export(&format)?;
    let extension = if format == "json" { "json" } else { "csv" };
    let dir = state
        .path
        .parent()
        .map(|p| p.join("exports"))
        .ok_or_else(|| "no data directory available".to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let file = dir.join(format!("rama-focus-{stamp}.{extension}"));
    fs::write(&file, content).map_err(|e| e.to_string())?;
    Ok(file.display().to_string())
}

#[tauri::command]
fn add_task(state: State<AppState>, title: String) -> Result<Task, String> {
    let task = state.store.lock().unwrap().add_task(title);
    state.store.lock().unwrap().save(&state.path).map_err(|e| e.to_string())?;
    Ok(task)
}

#[tauri::command]
fn update_task(state: State<AppState>, id: String, title: String) -> Result<Task, String> {
    let task = state.store.lock().unwrap().update_task(id, title).ok_or("Task not found")?;
    state.store.lock().unwrap().save(&state.path).map_err(|e| e.to_string())?;
    Ok(task)
}

#[tauri::command]
fn delete_task(state: State<AppState>, id: String) -> Result<bool, String> {
    let deleted = state.store.lock().unwrap().delete_task(id);
    if deleted {
        state.store.lock().unwrap().save(&state.path).map_err(|e| e.to_string())?;
    }
    Ok(deleted)
}

#[tauri::command]
fn toggle_task(state: State<AppState>, id: String) -> Result<Task, String> {
    let task = state.store.lock().unwrap().toggle_task(id).ok_or("Task not found")?;
    state.store.lock().unwrap().save(&state.path).map_err(|e| e.to_string())?;
    Ok(task)
}

// -------------------------------------------------------------- background

fn format_tooltip(snap: &Snapshot) -> String {
    format_title(snap)
}

/// Advances the engine once per second, records finished focus sessions,
/// keeps the window title and tray tooltip current, and emits tick events.
fn spawn_ticker(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(1));

        let (snap, transition) = {
            let state = app.state::<AppState>();
            let mut engine = state.engine.lock().unwrap();
            let transition = engine.tick();
            (engine.snapshot(), transition)
        };

        if let Some(t) = transition {
            if t.completed_focus {
                let state = app.state::<AppState>();
                let task = state.task.lock().unwrap().clone();
                let mut store = state.store.lock().unwrap();
                store.record_focus(t.focus_minutes, &task);
                if let Err(err) = store.save(&state.path) {
                    eprintln!("failed to save history: {err}");
                }
            }
            after_transition(&app, &t, true);
        }

        let text = format_tooltip(&snap);
        if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
            let _ = window.set_title(&text);
        }
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            let _ = tray.set_tooltip(Some(text));
        }
        let _ = app.emit("timer://tick", &snap);
    });
}

fn build_tray(app: &App) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Start / Pause", true, None::<&str>)?;
    let skip = MenuItem::with_id(app, "skip", "Skip phase", true, None::<&str>)?;
    let show = MenuItem::with_id(app, "show", "Show window", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &skip, &show, &quit])?;

    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(APP_TITLE)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_inner(app),
            "skip" => {
                skip_inner(app);
            }
            "show" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon().cloned() {
        tray = tray.icon(icon);
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_inner(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let path = dir.join(STORE_FILE);
            let store = Persisted::load(&path);
            let engine = Engine::new(store.settings.clone());
            let shortcut = store.prefs.global_shortcut.clone();

            app.manage(AppState {
                engine: Mutex::new(engine),
                store: Mutex::new(store),
                task: Mutex::new(String::new()),
                path,
            });

            if let Err(err) = apply_shortcut(app.handle(), "", &shortcut) {
                eprintln!("{err}");
            }
            build_tray(app)?;

            if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                let handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        let minimize = prefs_of(&handle).minimize_to_tray;
                        if minimize {
                            api.prevent_close();
                            hide_main(&handle);
                        }
                    }
                });
            }

            spawn_ticker(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            start_timer,
            pause_timer,
            reset_timer,
            skip_phase,
            set_task,
            update_settings,
            export_data,
            add_task,
            update_task,
            delete_task,
            toggle_task
        ])
        .run(tauri::generate_context!())
        .expect("error while running Rama Northpoint Pomodoro");
}
