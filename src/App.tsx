import { useCallback, useEffect, useState } from "react";
import { api, onTick, onTransition, type FullState, type Phase, type Snapshot } from "./api";
import { TimerRing } from "./components/TimerRing";
import { SettingsPanel } from "./components/SettingsPanel";
import { StatsPanel } from "./components/StatsPanel";
import { playChime } from "./sound";

type View = "timer" | "stats" | "settings";

const PHASE_LABEL: Record<Phase, string> = {
  work: "Focus",
  shortBreak: "Short break",
  longBreak: "Long break",
};

const PHASE_HINT: Record<Phase, string> = {
  work: "Deep work. One thing at a time.",
  shortBreak: "Stretch, breathe, look away from the screen.",
  longBreak: "Step away. You earned this.",
};

export default function App() {
  const [view, setView] = useState<View>("timer");
  const [data, setData] = useState<FullState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await api.getState());
    } catch (e) {
      setError(String(e));
    }
  }, []);

  // Initial load, plus live updates pushed from the Rust ticker.
  useEffect(() => {
    refresh();
    const unlisteners: Array<() => void> = [];
    let disposed = false;

    onTick((snap: Snapshot) => {
      setData((prev) => (prev ? { ...prev, timer: snap } : prev));
    }).then((u) => (disposed ? u() : unlisteners.push(u)));

    onTransition((t) => {
      if (t.completedFocus) playChime();
      refresh(); // pick up updated daily stats
    }).then((u) => (disposed ? u() : unlisteners.push(u)));

    return () => {
      disposed = true;
      unlisteners.forEach((u) => u());
    };
  }, [refresh]);

  // Space toggles start/pause unless the user is typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.code === "Space" && view === "timer") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const setTimer = (snap: Snapshot) =>
    setData((prev) => (prev ? { ...prev, timer: snap } : prev));

  const toggle = async () => {
    if (!data) return;
    const snap = data.timer.status === "running" ? await api.pause() : await api.start();
    setTimer(snap);
  };

  const reset = async () => setTimer(await api.reset());

  const skip = async () => {
    await api.skip();
    refresh();
  };

  const saveSettings = async (settings: FullState["settings"]) => {
    setData(await api.updateSettings(settings));
  };

  if (error) {
    return <div className="screen center"><p className="error">Could not reach the timer: {error}</p></div>;
  }
  if (!data) {
    return <div className="screen center"><p className="muted">Loading…</p></div>;
  }

  const { timer } = data;
  const running = timer.status === "running";
  const elapsed = timer.totalSecs - timer.remainingSecs;
  const progress = timer.totalSecs > 0 ? elapsed / timer.totalSecs : 0;
  const mm = String(Math.floor(timer.remainingSecs / 60)).padStart(2, "0");
  const ss = String(timer.remainingSecs % 60).padStart(2, "0");

  return (
    <div className={`screen phase-${timer.phase}`}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          <span>Rama Northpoint</span>
        </div>
        <nav className="tabs" role="tablist">
          {(["timer", "stats", "settings"] as View[]).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              className={view === v ? "tab active" : "tab"}
              onClick={() => setView(v)}
            >
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </nav>
      </header>

      {view === "timer" && (
        <main className="panel timer-panel">
          <div className="phase-label">{PHASE_LABEL[timer.phase]}</div>

          <TimerRing progress={progress}>
            <div className="time" aria-live="off">{mm}:{ss}</div>
            <div className="status">
              {timer.status === "idle" ? "Ready" : timer.status === "running" ? "In progress" : "Paused"}
            </div>
          </TimerRing>

          <p className="hint">{PHASE_HINT[timer.phase]}</p>

          <div className="controls">
            <button className="btn ghost" onClick={reset} title="Reset this phase">
              Reset
            </button>
            <button className="btn primary big" onClick={toggle}>
              {running ? "Pause" : timer.status === "paused" ? "Resume" : "Start"}
            </button>
            <button className="btn ghost" onClick={skip} title="Skip to the next phase">
              Skip
            </button>
          </div>

          <div className="sessions" aria-label="Sessions in this set">
            {Array.from({ length: timer.interval }).map((_, i) => (
              <span
                key={i}
                className={`dot ${i < timer.completedInSet ? "done" : ""}`}
                title={`Focus session ${i + 1} of ${timer.interval}`}
              />
            ))}
          </div>
          <p className="small muted">
            {data.today.sessions} focus {data.today.sessions === 1 ? "session" : "sessions"} today · press Space to start or pause
          </p>
        </main>
      )}

      {view === "stats" && <StatsPanel today={data.today} week={data.week} />}

      {view === "settings" && (
        <SettingsPanel settings={data.settings} onSave={saveSettings} />
      )}
    </div>
  );
}
