import { useEffect, useState, type FormEvent } from "react";
import type { Preferences, Settings } from "../api";

interface Props {
  settings: Settings;
  prefs: Preferences;
  onSave: (settings: Settings, prefs: Preferences) => Promise<boolean>;
}

const LIMITS = {
  workMinutes: [1, 180],
  shortBreakMinutes: [1, 60],
  longBreakMinutes: [1, 120],
  longBreakInterval: [1, 12],
} as const;

type TimerKey = keyof typeof LIMITS;

const TIMER_FIELDS: Array<{ key: TimerKey; label: string; unit: string }> = [
  { key: "workMinutes", label: "Focus", unit: "min" },
  { key: "shortBreakMinutes", label: "Short break", unit: "min" },
  { key: "longBreakMinutes", label: "Long break", unit: "min" },
  { key: "longBreakInterval", label: "Sessions before a long break", unit: "" },
];

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="toggle wide">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function SettingsView({ settings, prefs, onSave }: Props) {
  const [s, setS] = useState<Settings>(settings);
  const [p, setP] = useState<Preferences>(prefs);

  useEffect(() => setS(settings), [settings]);
  useEffect(() => setP(prefs), [prefs]);

  const dirty =
    JSON.stringify(s) !== JSON.stringify(settings) || JSON.stringify(p) !== JSON.stringify(prefs);

  const setNumber = (key: TimerKey, raw: string) => {
    const [min, max] = LIMITS[key];
    const value = Math.min(max, Math.max(min, Math.round(Number(raw) || min)));
    setS((prev) => ({ ...prev, [key]: value }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await onSave(s, p);
  };

  const discard = () => {
    setS(settings);
    setP(prefs);
  };

  return (
    <main className="panel">
      <h2 className="panel-title">Settings</h2>
      <form className="settings" onSubmit={submit}>
        <section className="card">
          <h3 className="card-title">Timer</h3>
          {TIMER_FIELDS.map(({ key, label, unit }) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <span className="input-wrap">
                <input
                  type="number"
                  inputMode="numeric"
                  min={LIMITS[key][0]}
                  max={LIMITS[key][1]}
                  value={s[key]}
                  onChange={(e) => setNumber(key, e.target.value)}
                />
                {unit && <span className="unit">{unit}</span>}
              </span>
            </label>
          ))}
          <Toggle
            label="Start breaks automatically"
            checked={s.autoStartBreaks}
            onChange={(v) => setS({ ...s, autoStartBreaks: v })}
          />
          <Toggle
            label="Start focus sessions automatically"
            checked={s.autoStartWork}
            onChange={(v) => setS({ ...s, autoStartWork: v })}
          />
        </section>

        <section className="card">
          <h3 className="card-title">Goals</h3>
          <label className="field">
            <span>Daily goal</span>
            <span className="input-wrap">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                value={p.dailyGoal}
                onChange={(e) =>
                  setP({ ...p, dailyGoal: Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 1))) })
                }
              />
              <span className="unit">sessions</span>
            </span>
          </label>
        </section>

        <section className="card">
          <h3 className="card-title">Notifications and windows</h3>
          <Toggle
            label="Notify me when a phase ends"
            checked={p.notificationsEnabled}
            onChange={(v) => setP({ ...p, notificationsEnabled: v })}
          />
          <Toggle
            label="Close to tray instead of quitting"
            checked={p.minimizeToTray}
            onChange={(v) => setP({ ...p, minimizeToTray: v })}
          />
          <Toggle
            label="Hide the window while a focus session runs"
            checked={p.quietFocus}
            onChange={(v) => setP({ ...p, quietFocus: v })}
          />
          <label className="field stacked">
            <span>Global shortcut to start or pause</span>
            <input
              type="text"
              className="text-input"
              value={p.globalShortcut}
              placeholder="CommandOrControl+Alt+P"
              onChange={(e) => setP({ ...p, globalShortcut: e.target.value })}
            />
            <span className="small muted">Leave empty to turn it off. Example: CommandOrControl+Shift+Space</span>
          </label>
        </section>

        <section className="card">
          <h3 className="card-title">Appearance</h3>
          <label className="field">
            <span>Theme</span>
            <select
              className="select-input"
              value={p.theme}
              onChange={(e) => setP({ ...p, theme: e.target.value as Preferences["theme"] })}
            >
              <option value="night">Northpoint night</option>
              <option value="light">Daylight</option>
              <option value="contrast">High contrast</option>
            </select>
          </label>
          <label className="field">
            <span>Accent color</span>
            <select
              className="select-input"
              value={p.accentColor || "teal"}
              onChange={(e) => setP({ ...p, accentColor: e.target.value as "teal" | "purple" | "orange" | "pink" | "blue" })}
            >
              <option value="teal">Teal</option>
              <option value="purple">Purple</option>
              <option value="orange">Orange</option>
              <option value="pink">Pink</option>
              <option value="blue">Blue</option>
            </select>
          </label>
          <Toggle
            label="Reduce motion"
            checked={p.reducedMotion}
            onChange={(v) => setP({ ...p, reducedMotion: v })}
          />
        </section>

        <div className="form-actions">
          <button type="button" className="btn ghost" disabled={!dirty} onClick={discard}>
            Discard
          </button>
          <button type="submit" className="btn primary" disabled={!dirty}>
            Save changes
          </button>
        </div>
      </form>
    </main>
  );
}
