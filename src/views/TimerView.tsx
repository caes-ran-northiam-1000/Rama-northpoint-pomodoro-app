import { useEffect, useState } from "react";
import type { FullState, Phase } from "../api";
import { TimerRing } from "../components/TimerRing";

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

interface Props {
  data: FullState;
  onToggle: () => void;
  onReset: () => void;
  onSkip: () => void;
  onTask: (task: string) => void;
  onFocusMode: () => void;
  onOpenTasks?: () => void;
  onUpdateSettings?: (settings: { workMinutes: number }) => void;
}

export function TimerView({ data, onToggle, onReset, onSkip, onTask, onFocusMode, onOpenTasks, onUpdateSettings }: Props) {
  const { timer, prefs, today } = data;
  const [task, setTaskDraft] = useState(data.task);
  useEffect(() => setTaskDraft(data.task), [data.task]);

  const running = timer.status === "running";
  const elapsed = timer.totalSecs - timer.remainingSecs;
  const progress = timer.totalSecs > 0 ? elapsed / timer.totalSecs : 0;
  
  // Format time as HH:MM:SS for sessions over 1 hour, otherwise MM:SS
  const hours = Math.floor(timer.remainingSecs / 3600);
  const minutes = Math.floor((timer.remainingSecs % 3600) / 60);
  const seconds = timer.remainingSecs % 60;
  
  let timeDisplay: string;
  if (hours > 0) {
    timeDisplay = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  } else {
    timeDisplay = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  
  const goalPct = Math.min(100, (today.sessions / prefs.dailyGoal) * 100);

  const durationPresets = [
    { label: "25m", minutes: 25 },
    { label: "1h", minutes: 60 },
    { label: "4h", minutes: 240 },
    { label: "10h", minutes: 600 },
  ];

  const setWorkDuration = (minutes: number) => {
    if (data.settings.workMinutes !== minutes) {
      onUpdateSettings?.({ workMinutes: minutes });
    }
  };

  return (
    <main className="panel timer-panel">
      <input
        className="task-input"
        type="text"
        value={task}
        maxLength={120}
        placeholder="What are you working on?"
        aria-label="Current task"
        onChange={(e) => {
          setTaskDraft(e.target.value);
          onTask(e.target.value);
        }}
      />

      <div className="duration-presets">
        {durationPresets.map((preset) => (
          <button
            key={preset.label}
            className={`preset-btn ${data.settings.workMinutes === preset.minutes ? "active" : ""}`}
            onClick={() => onUpdateSettings?.({ workMinutes: preset.minutes })}
            disabled={timer.status === "running"}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="phase-label">{PHASE_LABEL[timer.phase]}</div>

      <TimerRing progress={progress}>
        <div className="time">
          {timeDisplay}
        </div>
        <div className="status">
          {timer.status === "idle" ? "Ready" : running ? "In progress" : "Paused"}
        </div>
      </TimerRing>

      <p className="hint">{PHASE_HINT[timer.phase]}</p>

      <div className="controls">
        <button className="btn ghost" onClick={onReset} title="Reset this phase">
          Reset
        </button>
        <button className="btn primary big" onClick={onToggle}>
          {running ? "Pause" : timer.status === "paused" ? "Resume" : "Start"}
        </button>
        <button className="btn ghost" onClick={onSkip} title="Skip to the next phase">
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

      <div className="goal">
        <div className="goal-head">
          <span>Today’s goal</span>
          <span className="tabular">
            {today.sessions} / {prefs.dailyGoal} sessions
          </span>
        </div>
        <div className="goal-track" role="progressbar" aria-valuemin={0} aria-valuemax={prefs.dailyGoal} aria-valuenow={today.sessions}>
          <div className="goal-fill" style={{ width: `${goalPct}%` }} />
        </div>
      </div>

      <div className="row-actions">
        <button className="btn ghost" onClick={onFocusMode}>
          Enter focus mode
        </button>
        {onOpenTasks && (
          <button className="btn ghost" onClick={onOpenTasks}>
            Manage tasks
          </button>
        )}
        <span className="small muted">Space starts or pauses</span>
      </div>
    </main>
  );
}
