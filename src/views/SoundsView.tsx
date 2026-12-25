import { useEffect, useRef, useState } from "react";
import type { Preferences } from "../api";
import { ambient, AMBIENT_OPTIONS, type AmbientKind } from "../ambient";

interface Props {
  prefs: Preferences;
  onSave: (patch: Partial<Preferences>) => Promise<boolean>;
}

export function SoundsView({ prefs, onSave }: Props) {
  const [volume, setVolume] = useState(prefs.ambientVolume);
  const saveTimer = useRef<number | undefined>(undefined);

  useEffect(() => setVolume(prefs.ambientVolume), [prefs.ambientVolume]);

  const choose = (id: AmbientKind) => {
    ambient.configure(id, volume);
    void onSave({ ambientSound: id });
    if (id !== "off") ambient.preview();
  };

  const changeVolume = (value: number) => {
    setVolume(value);
    ambient.configure(prefs.ambientSound, value);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void onSave({ ambientVolume: value }), 400);
  };

  const options: Array<{ id: AmbientKind; label: string; blurb: string }> = [
    { id: "off", label: "Off", blurb: "No background sound" },
    ...AMBIENT_OPTIONS,
  ];

  return (
    <main className="panel">
      <h2 className="panel-title">Focus sounds</h2>
      <p className="small muted align-start">
        Sounds are generated on your device and play while the timer runs. Choosing one plays a short preview.
      </p>

      <div className="sound-grid" role="radiogroup" aria-label="Background sound">
        {options.map((o) => {
          const selected = prefs.ambientSound === o.id;
          return (
            <button
              key={o.id}
              role="radio"
              aria-checked={selected}
              className={`sound-card ${selected ? "selected" : ""}`}
              onClick={() => choose(o.id)}
            >
              <span className="sound-name">{o.label}</span>
              <span className="small muted">{o.blurb}</span>
            </button>
          );
        })}
      </div>

      <section className="card sound-volume">
        <label className="field-label" htmlFor="volume">
          <span>Volume</span>
          <span className="tabular">{Math.round(volume * 100)}%</span>
        </label>
        <input
          id="volume"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          disabled={prefs.ambientSound === "off"}
          onChange={(e) => changeVolume(Number(e.target.value))}
        />
        <div className="row-actions">
          <button
            className="btn ghost"
            disabled={prefs.ambientSound === "off"}
            onClick={() => {
              ambient.configure(prefs.ambientSound, volume);
              ambient.preview();
            }}
          >
            Preview
          </button>
        </div>
      </section>

      <label className="toggle wide">
        <input
          type="checkbox"
          checked={prefs.ambientDuringBreaks}
          onChange={(e) => void onSave({ ambientDuringBreaks: e.target.checked })}
        />
        <span>Keep sound playing during breaks</span>
      </label>
    </main>
  );
}
