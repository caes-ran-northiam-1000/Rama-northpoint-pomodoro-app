// Background focus sounds, generated procedurally with the Web Audio API.
// No audio files are shipped: rain and forest are filtered noise, and the
// warm pad is a slowly drifting chord.

export type AmbientKind = "off" | "rain" | "forest" | "pad" | "cafe" | "white" | "brown";

export const AMBIENT_OPTIONS: Array<{ id: Exclude<AmbientKind, "off">; label: string; blurb: string }> = [
  { id: "rain", label: "Rain", blurb: "Soft, low rainfall built from brown noise" },
  { id: "forest", label: "Forest", blurb: "Airy canopy hush built from pink noise" },
  { id: "pad", label: "Warm pad", blurb: "Slow, drifting chords for deep work" },
  { id: "cafe", label: "Cafe", blurb: "Muffled cafe ambience with gentle crowd noise" },
  { id: "white", label: "White noise", blurb: "Flat frequency noise for blocking distractions" },
  { id: "brown", label: "Brown noise", blurb: "Deep, low-frequency rumble for relaxation" },
];

const PREVIEW_MS = 8000;

function makeNoise(ctx: AudioContext, kind: "brown" | "pink" | "white"): AudioBuffer {
  const seconds = 8;
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let brown = 0;
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === "brown") {
        brown = (brown + 0.02 * white) / 1.02;
        data[i] = brown * 3.5;
      } else if (kind === "white") {
        data[i] = white * 0.5;
      } else {
        // Paul Kellet's pink-noise approximation.
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    }
  }
  return buffer;
}

class AmbientPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private builtKind: AmbientKind | null = null;
  private generation = 0;

  private kind: AmbientKind = "off";
  private level = 0.5;
  private active = false; // timer says sound should play
  private previewing = false;
  private previewTimer?: number;

  private ensure(): { ctx: AudioContext; master: GainNode } {
    if (!this.ctx || !this.master) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return { ctx: this.ctx, master: this.master };
  }

  /** Set which sound to use and how loud. Safe to call at any time. */
  configure(kind: AmbientKind, volume: number): void {
    this.kind = kind;
    this.level = Math.min(1, Math.max(0, volume));
    this.sync();
  }

  /** Whether the timer says sound should currently play. */
  setActive(on: boolean): void {
    this.active = on;
    this.sync();
  }

  /** Play the chosen sound for a few seconds, even when the timer is idle. */
  preview(): void {
    if (this.kind === "off") return;
    this.previewing = true;
    window.clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => {
      this.previewing = false;
      this.sync();
    }, PREVIEW_MS);
    this.sync();
  }

  private sync(): void {
    const gen = ++this.generation;
    const audible = (this.active || this.previewing) && this.kind !== "off";

    if (!audible) {
      if (!this.master || !this.ctx) return;
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(0, now, 0.4);
      window.setTimeout(() => {
        if (gen === this.generation) this.clear();
      }, 1800);
      return;
    }

    const { ctx, master } = this.ensure();
    if (this.builtKind !== this.kind) {
      this.clear();
      this.build(ctx, master);
    }
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(this.level, now, 0.6);
  }

  private build(ctx: AudioContext, out: GainNode): void {
    if (this.kind === "rain" || this.kind === "forest" || this.kind === "white" || this.kind === "brown") {
      const noiseType = this.kind === "rain" || this.kind === "brown" ? "brown" : this.kind === "forest" ? "pink" : "white";
      const source = ctx.createBufferSource();
      source.buffer = makeNoise(ctx, noiseType);
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = this.kind === "rain" ? 1400 : this.kind === "forest" ? 3200 : this.kind === "white" ? 4000 : 800;
      source.connect(filter).connect(out);
      source.start();
      this.sources.push(source);
    } else if (this.kind === "cafe") {
      // Cafe: filtered pink noise with occasional "voice-like" formants
      const baseNoise = ctx.createBufferSource();
      baseNoise.buffer = makeNoise(ctx, "pink");
      baseNoise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1200;
      filter.Q.value = 1.5;
      baseNoise.connect(filter).connect(out);
      baseNoise.start();
      this.sources.push(baseNoise);

      // Add occasional formant sweeps to simulate voices
      const formant = ctx.createOscillator();
      formant.type = "sine";
      formant.frequency.value = 800;
      const formantGain = ctx.createGain();
      formantGain.gain.value = 0.08;
      const formantLfo = ctx.createOscillator();
      formantLfo.frequency.value = 0.3;
      const formantLfoGain = ctx.createGain();
      formantLfoGain.gain.value = 400;
      formantLfo.connect(formantLfoGain).connect(formant.frequency);
      formant.connect(formantGain).connect(out);
      formant.start();
      formantLfo.start();
      this.sources.push(formant, formantLfo);
    } else {
      // Warm pad: C3, E3, G3, B3 triangles, gently detuned and filter-swept.
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 900;
      filter.connect(out);

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 250;
      lfo.connect(lfoDepth).connect(filter.frequency);
      lfo.start();
      this.sources.push(lfo);

      for (const freq of [130.81, 164.81, 196.0, 246.94]) {
        for (const detune of [-6, 6]) {
          const osc = ctx.createOscillator();
          osc.type = "triangle";
          osc.frequency.value = freq;
          osc.detune.value = detune;
          const gain = ctx.createGain();
          gain.gain.value = 0.09;
          osc.connect(gain).connect(filter);
          osc.start();
          this.sources.push(osc);
        }
      }
    }
    this.builtKind = this.kind;
  }

  private clear(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    }
    this.sources = [];
    this.builtKind = null;
  }
}

export const ambient = new AmbientPlayer();
