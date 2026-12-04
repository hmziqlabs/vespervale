import { EnvState } from '../scene/environment';

/** Optional procedural ambience: wind, river, daytime birdsong, night crickets. No audio files. Muted until asked. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private wind!: GainNode;
  private river!: GainNode;
  private bird!: GainNode;
  private cricket!: GainNode;
  private on = false;
  private env: EnvState | null = null;

  get enabled(): boolean {
    return this.on;
  }

  private build(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // 4 s of looping pink-ish noise
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
    const src = (): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.loopStart = Math.random() * 2;
      s.start(0, Math.random() * 3);
      return s;
    };

    // wind: band-passed noise with a slow swell
    this.wind = ctx.createGain();
    this.wind.gain.value = 0.35;
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 520;
    wf.Q.value = 0.5;
    src().connect(wf).connect(this.wind).connect(this.master);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 0.22;
    lfo.connect(lg).connect(this.wind.gain);
    lfo.start();

    // river: brighter, steadier noise
    this.river = ctx.createGain();
    this.river.gain.value = 0.28;
    const rf = ctx.createBiquadFilter();
    rf.type = 'lowpass';
    rf.frequency.value = 1500;
    const rh = ctx.createBiquadFilter();
    rh.type = 'highpass';
    rh.frequency.value = 260;
    src().connect(rh).connect(rf).connect(this.river).connect(this.master);

    this.bird = ctx.createGain();
    this.bird.gain.value = 0;
    this.bird.connect(this.master);
    this.cricket = ctx.createGain();
    this.cricket.gain.value = 0;
    this.cricket.connect(this.master);
    window.setInterval(() => this.tick(), 520);
  }

  private chirp(dest: AudioNode, f0: number, f1: number, dur: number, vol: number, when = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + when;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private tick(): void {
    const env = this.env;
    if (!env || !this.ctx || !this.on) return;
    if (env.day > 0.55 && Math.random() < 0.35) {
      const f = 2200 + Math.random() * 1800;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.chirp(this.bird, f, f * (0.7 + Math.random() * 0.6), 0.09, 0.05, i * 0.13);
    }
    if (env.night > 0.45) {
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.chirp(this.cricket, 4300, 4500, 0.035, 0.018, i * 0.07);
    }
  }

  async setEnabled(on: boolean): Promise<void> {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (!this.ctx) return;
    if (on) await this.ctx.resume();
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.linearRampToValueAtTime(on ? 0.55 : 0, this.ctx.currentTime + 0.8);
    if (!on) window.setTimeout(() => void this.ctx?.suspend(), 900);
  }

  update(env: EnvState): void {
    this.env = env;
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    this.bird.gain.setTargetAtTime(env.day, t, 0.5);
    this.cricket.gain.setTargetAtTime(env.night, t, 0.5);
    this.wind.gain.setTargetAtTime(0.25 + 0.15 * env.twilight, t, 1);
  }
}
