import { useEffect, useState, type FormEvent } from "react";
import type { Settings } from "../api";

interface Props {
  settings: Settings;
  onSave: (settings: Settings) => Promise<void> | void;
}

const LIMITS = {
  workMinutes: [1, 180],
  shortBreakMinutes: [1, 60],
  longBreakMinutes: [1, 120],
  longBreakInterval: [1, 12],
} as const;

type NumericKey = keyof typeof LIMITS;

const FIELDS: Array<{ key: NumericKey; label: string; unit: string }> = [
  { key: "workMinutes", label: "Focus", unit: "min" },
  { key: "shortBreakMinutes", label: "Short break", unit: "min" },
  { key: "longBreakMinutes", label: "Long break", unit: "min" },
  { key: "longBreakInterval", label: "Sessions before a long break", unit: "" },
];

export function SettingsPanel({ settings, onSave }: Props) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [saved, setSaved] = useState(false);

  // Keep the form in sync if settings change elsewhere.
  useEffect(() => setDraft(settings), [settings]);

  const setNumber = (key: NumericKey, raw: string) => {
    const [min, max] = LIMITS[key];
    const value = Math.min(max, Math.max(min, Math.round(Number(raw) || min)));
    setDraft((d) => ({ ...d, [key]: value }));
    setSaved(false);
  };

  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await onSave(draft);
    setSaved(true);
  };

  return (
    <main className="panel">
      <h2 className="panel-title">Settings</h2>
      <form className="settings" onSubmit={submit}>
        {FIELDS.map(({ key, label, unit }) => (
          <label className="field" key={key}>
            <span>{label}</span>
            <span className="input-wrap">
              <input
                type="number"
                inputMode="numeric"
                min={LIMITS[key][0]}
                max={LIMITS[key][1]}
                value={draft[key]}
                onChange={(e) => setNumber(key, e.target.value)}
              />
              {unit && <span className="unit">{unit}</span>}
            </span>
          </label>
        ))}

        <label className="toggle">
          <input
            type="checkbox"
            checked={draft.autoStartBreaks}
            onChange={(e) => {
              setDraft({ ...draft, autoStartBreaks: e.target.checked });
              setSaved(false);
            }}
          />
          <span>Start breaks automatically</span>
        </label>

        <label className="toggle">
          <input
            type="checkbox"
            checked={draft.autoStartWork}
            onChange={(e) => {
              setDraft({ ...draft, autoStartWork: e.target.checked });
              setSaved(false);
            }}
          />
          <span>Start focus sessions automatically</span>
        </label>

        <div className="form-actions">
          <button
            type="button"
            className="btn ghost"
            disabled={!dirty}
            onClick={() => setDraft(settings)}
          >
            Discard
          </button>
          <button type="submit" className="btn primary" disabled={!dirty}>
            {saved && !dirty ? "Saved" : "Save changes"}
          </button>
        </div>
      </form>
    </main>
  );
}
