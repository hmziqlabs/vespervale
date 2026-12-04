// Procedural ambience: filtered noise for wind and river, tiny synthesized
// birds and crickets. No audio files, muted until the visitor asks for sound.

export class Ambience {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private birdTimer = 2.5;
  private cricketTimer = 0.4;
  private night = 0;
  enabled = false;
  failed = false;

  async toggle(): Promise<boolean> {
    if (this.enabled) {
      this.setEnabled(false);
      return false;
    }
    const ok = await this.start();
    return ok;
  }

  private async start(): Promise<boolean> {
    if (this.failed) return false;
    try {
      if (!this.context) this.build();
      if (!this.context || !this.master) return false;
      if (this.context.state === 'suspended') await this.context.resume();
      this.master.gain.cancelScheduledValues(this.context.currentTime);
      this.master.gain.setTargetAtTime(0.42, this.context.currentTime, 0.8);
      this.enabled = true;
      return true;
    } catch {
      this.failed = true;
      this.enabled = false;
      return false;
    }
  }

  private setEnabled(on: boolean): void {
    this.enabled = on;
    if (!this.context || !this.master) return;
    this.master.gain.setTargetAtTime(on ? 0.42 : 0, this.context.currentTime, 0.35);
  }

  private build(): void {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      this.failed = true;
      return;
    }
    const ctx = new Ctor();
    this.context = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    // A single looped noise bed shared by wind and river.
    const length = Math.floor(ctx.sampleRate * 4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.985 + white * 0.015;
      data[i] = last * 5.5;
    }

    const windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.75;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.2;
    windSource.connect(windFilter).connect(windGain).connect(master);
    windSource.start();

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.062;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.09;
    lfo.connect(lfoGain).connect(windGain.gain);
    lfo.start();

    const riverSource = ctx.createBufferSource();
    riverSource.buffer = buffer;
    riverSource.loop = true;
    const riverFilter = ctx.createBiquadFilter();
    riverFilter.type = 'lowpass';
    riverFilter.frequency.value = 980;
    riverFilter.Q.value = 0.4;
    const riverGain = ctx.createGain();
    riverGain.gain.value = 0.16;
    riverSource.connect(riverFilter).connect(riverGain).connect(master);
    riverSource.start();

    const shimmer = ctx.createBufferSource();
    shimmer.buffer = buffer;
    shimmer.loop = true;
    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'bandpass';
    shimmerFilter.frequency.value = 2600;
    shimmerFilter.Q.value = 0.9;
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.018;
    shimmer.connect(shimmerFilter).connect(shimmerGain).connect(master);
    shimmer.start();
  }

  /** Called from the UI at roughly 20fps. */
  update(dt: number, hours: number): void {
    if (!this.enabled || !this.context || !this.master) return;
    this.night = hours >= 20.2 || hours < 5.4 ? 1 : 0;
    this.birdTimer -= dt;
    this.cricketTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 4.5 + Math.random() * 7.5;
      if (this.night < 0.5) this.chirp();
    }
    if (this.cricketTimer <= 0) {
      this.cricketTimer = 1.1 + Math.random() * 1.9;
      if (this.night > 0.5) this.cricket();
    }
  }

  private chirp(): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = 1650 + Math.random() * 900;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.34, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 1.06, now + 0.2);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.016, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  private cricket(): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 3900 + Math.random() * 500;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.006, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  dispose(): void {
    if (this.context) {
      void this.context.close();
      this.context = null;
      this.master = null;
    }
  }
}
