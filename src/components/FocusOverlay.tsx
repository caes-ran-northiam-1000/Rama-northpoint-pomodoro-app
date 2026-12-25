import { useEffect, useRef } from "react";
import type { Snapshot } from "../api";

const LABEL = {
  work: "Focus",
  shortBreak: "Short break",
  longBreak: "Long break",
} as const;

interface Props {
  timer: Snapshot;
  task: string;
  onToggle: () => void;
  onExit: () => void;
}

export function FocusOverlay({ timer, task, onToggle, onExit }: Props) {
  const exitRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    exitRef.current?.focus();
  }, []);

  const mm = String(Math.floor(timer.remainingSecs / 60)).padStart(2, "0");
  const ss = String(timer.remainingSecs % 60).padStart(2, "0");
  const running = timer.status === "running";

  return (
    <div className={`focus-overlay phase-${timer.phase}`} role="dialog" aria-modal="true" aria-label="Focus mode">
      <div className="focus-aurora" aria-hidden />
      <div className="focus-content">
        <div className="phase-label">{LABEL[timer.phase]}</div>
        {task && <p className="focus-task">{task}</p>}
        <div className="focus-time" aria-live="off">
          {mm}:{ss}
        </div>
        <div className="controls">
          <button className="btn primary big" onClick={onToggle}>
            {running ? "Pause" : timer.status === "paused" ? "Resume" : "Start"}
          </button>
          <button ref={exitRef} className="btn ghost" onClick={onExit}>
            Exit focus mode
          </button>
        </div>
        <p className="small muted">Space pauses · Esc exits</p>
      </div>
    </div>
  );
}
