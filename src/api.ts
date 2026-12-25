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

export interface FullState {
  timer: Snapshot;
  settings: Settings;
  today: DayStat;
  week: DayStat[];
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
  updateSettings: (settings: Settings) =>
    invoke<FullState>("update_settings", { settings }),
};

export const onTick = (cb: (snap: Snapshot) => void): Promise<UnlistenFn> =>
  listen<Snapshot>("timer://tick", (event) => cb(event.payload));

export const onTransition = (cb: (t: Transition) => void): Promise<UnlistenFn> =>
  listen<Transition>("timer://transition", (event) => cb(event.payload));
