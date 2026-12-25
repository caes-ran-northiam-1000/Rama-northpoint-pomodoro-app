import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  onTick,
  onTransition,
  type FullState,
  type Preferences,
  type Settings,
  type Snapshot,
} from "./api";
import { ambient, type AmbientKind } from "./ambient";
import { playChime } from "./sound";
import { FocusOverlay } from "./components/FocusOverlay";
import { TimerView } from "./views/TimerView";
import { StatsView } from "./views/StatsView";
import { SoundsView } from "./views/SoundsView";
import { SettingsView } from "./views/SettingsView";
import { TasksView } from "./views/TasksView";

type View = "timer" | "stats" | "sounds" | "settings" | "tasks";

const VIEWS: Array<{ id: View; label: string }> = [
  { id: "timer", label: "Timer" },
  { id: "tasks", label: "Tasks" },
  { id: "stats", label: "Stats" },
  { id: "sounds", label: "Sounds" },
  { id: "settings", label: "Settings" },
];

export default function App() {
  const [view, setView] = useState<View>("timer");
  const [data, setData] = useState<FullState | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A ref mirrors the latest state so debounced saves never write stale values.
  const dataRef = useRef<FullState | null>(null);
  dataRef.current = data;
  const noticeTimer = useRef<number | undefined>(undefined);

  const flash = useCallback((message: string) => {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4500);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setData(await api.getState());
    } catch (e) {
      setError(String(e));
    }
  }, []);

  // Initial load, plus live updates pushed from the Rust ticker.
  useEffect(() => {
    void refresh();
    let disposed = false;
    const unlisten: Array<() => void> = [];
    const keep = (p: Promise<() => void>) =>
      p.then((u) => (disposed ? u() : unlisten.push(u)));

    void keep(onTick((snap: Snapshot) => setData((prev) => (prev ? { ...prev, timer: snap } : prev))));
    void keep(
      onTransition((t) => {
        playChime();
        setAnnouncement(
          t.finished === "work" ? "Focus complete. Break time." : "Break over. Ready to focus.",
        );
        void refresh(); // pick up updated history and streaks
      }),
    );

    return () => {
      disposed = true;
      unlisten.forEach((u) => u());
    };
  }, [refresh]);

  // Background sound follows the timer: on while running, and during breaks only if enabled.
  const timerStatus = data?.timer.status;
  const timerPhase = data?.timer.phase;
  const ambientSound = data?.prefs.ambientSound;
  const ambientVolume = data?.prefs.ambientVolume;
  const ambientDuringBreaks = data?.prefs.ambientDuringBreaks;
  useEffect(() => {
    if (timerStatus === undefined) return;
    ambient.configure((ambientSound ?? "off") as AmbientKind, ambientVolume ?? 0.5);
    const audible =
      timerStatus === "running" && (timerPhase === "work" || Boolean(ambientDuringBreaks));
    ambient.setActive(audible);
  }, [timerStatus, timerPhase, ambientSound, ambientVolume, ambientDuringBreaks]);

  // Theme, accent color, and motion preferences are applied to the document root.
  const theme = data?.prefs.theme;
  const accentColor = data?.prefs.accentColor;
  const reducedMotion = data?.prefs.reducedMotion;
  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.accent = accentColor;
    root.dataset.motion = reducedMotion ? "reduced" : "full";
  }, [theme, accentColor, reducedMotion]);

  const patchTimer = (snap: Snapshot) =>
    setData((prev) => (prev ? { ...prev, timer: snap } : prev));

  const toggle = async () => {
    const current = dataRef.current;
    if (!current) return;
    try {
      patchTimer(current.timer.status === "running" ? await api.pause() : await api.start());
    } catch (e) {
      flash(String(e));
    }
  };

  // Space toggles start/pause and Escape leaves focus mode, unless typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && focusMode) {
        setFocusMode(false);
        return;
      }
      const tag = (e.target as HTMLElement).tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      if (e.code === "Space" && (view === "timer" || focusMode)) {
        e.preventDefault();
        void toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const reset = async () => {
    try {
      patchTimer(await api.reset());
    } catch (e) {
      flash(String(e));
    }
  };

  const skip = async () => {
    try {
      await api.skip();
      await refresh();
    } catch (e) {
      flash(String(e));
    }
  };

  const setTask = (task: string) => {
    setData((prev) => (prev ? { ...prev, task } : prev));
    api.setTask(task).catch(() => undefined);
  };

  const updateWorkDuration = async (settings: { workMinutes: number }) => {
    if (!data) return;
    try {
      const updated = await api.updateSettings({ ...data.settings, ...settings }, data.prefs);
      setData(updated);
    } catch (e) {
      flash(String(e));
    }
  };

  const saveAll = async (settings: Settings | null, prefs: Partial<Preferences> | null): Promise<boolean> => {
    const current = dataRef.current;
    if (!current) return false;
    try {
      const next = await api.updateSettings(settings ?? current.settings, {
        ...current.prefs,
        ...(prefs ?? {}),
      });
      setData(next);
      flash("Saved");
      return true;
    } catch (e) {
      flash(String(e));
      return false;
    }
  };

  const exportData = async (format: "csv" | "json") => {
    try {
      const path = await api.exportData(format);
      flash(`Exported to ${path}`);
    } catch (e) {
      flash(String(e));
    }
  };

  if (error) {
    return (
      <div className="screen center">
        <p className="error">Could not reach the timer: {error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="screen center">
        <p className="muted">Loading…</p>
      </div>
    );
  }

  return (
    <div className={`screen phase-${data.timer.phase}`}>
      <div className="sr-only" role="status" aria-live="assertive">
        {announcement}
      </div>

      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          <span>Rama Northpoint</span>
        </div>
        <nav className="tabs" role="tablist" aria-label="Sections">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              role="tab"
              aria-selected={view === v.id}
              className={view === v.id ? "tab active" : "tab"}
              onClick={() => setView(v.id)}
            >
              {v.label}
            </button>
          ))}
        </nav>
      </header>

      {view === "timer" && (
        <TimerView
          data={data}
          onToggle={toggle}
          onReset={reset}
          onSkip={skip}
          onTask={setTask}
          onFocusMode={() => setFocusMode(true)}
          onOpenTasks={() => setView("tasks")}
          onUpdateSettings={updateWorkDuration}
        />
      )}
      {view === "tasks" && (
        <TasksView data={data} onSelectTask={setTask} onRefresh={refresh} />
      )}
      {view === "stats" && <StatsView data={data} onExport={exportData} />}
      {view === "sounds" && (
        <SoundsView prefs={data.prefs} onSave={(patch) => saveAll(null, patch)} />
      )}
      {view === "settings" && (
        <SettingsView settings={data.settings} prefs={data.prefs} onSave={saveAll} />
      )}

      {focusMode && (
        <FocusOverlay
          timer={data.timer}
          task={data.task}
          onToggle={toggle}
          onExit={() => setFocusMode(false)}
        />
      )}

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}

