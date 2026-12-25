import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

// These types mirror the camelCase structs serialized by the Rust backend.

export type Phase = "work" | "shortBreak" | "longBreak";
export type Status = "idle" | "running" | "paused";

export interface Settings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  autoStartBreaks: boolean;
  autoStartWork: boolean;
}

export interface Preferences {
  notificationsEnabled: boolean;
  minimizeToTray: boolean;
  quietFocus: boolean;
  globalShortcut: string;
  dailyGoal: number;
  theme: "night" | "light" | "contrast";
  reducedMotion: boolean;
  ambientSound: "off" | "rain" | "forest" | "pad";
  ambientVolume: number;
  ambientDuringBreaks: boolean;
}

export interface Snapshot {
  phase: Phase;
  status: Status;
  remainingSecs: number;
  totalSecs: number;
  completedInSet: number;
  interval: number;
}

export interface DayStat {
  date: string;
  focusMinutes: number;
  sessions: number;
}

export interface TaskTotal {
  task: string;
  minutes: number;
}

export interface FullState {
  timer: Snapshot;
  settings: Settings;
  prefs: Preferences;
  task: string;
  today: DayStat;
  week: DayStat[];
  heatmap: DayStat[];
  streak: number;
  taskTotals: TaskTotal[];
}

export interface Transition {
  finished: Phase;
  next: Phase;
  status: Status;
  completedFocus: boolean;
  focusMinutes: number;
}

export const api = {
  getState: () => invoke<FullState>("get_state"),
  start: () => invoke<Snapshot>("start_timer"),
  pause: () => invoke<Snapshot>("pause_timer"),
  reset: () => invoke<Snapshot>("reset_timer"),
  skip: () => invoke<Transition>("skip_phase"),
  setTask: (task: string) => invoke<void>("set_task", { task }),
  updateSettings: (settings: Settings, prefs: Preferences) =>
    invoke<FullState>("update_settings", { settings, prefs }),
  exportData: (format: "csv" | "json") => invoke<string>("export_data", { format }),
};

export const onTick = (cb: (snap: Snapshot) => void): Promise<UnlistenFn> =>
  listen<Snapshot>("timer://tick", (event) => cb(event.payload));

export const onTransition = (cb: (t: Transition) => void): Promise<UnlistenFn> =>
  listen<Transition>("timer://transition", (event) => cb(event.payload));
