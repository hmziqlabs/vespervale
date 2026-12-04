export class Ambience {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = false;

  async toggle(): Promise<boolean> {
    if (!this.context) this.create();
    if (!this.context || !this.master) return false;
    await this.context.resume();
    this.enabled = !this.enabled;
    this.master.gain.cancelScheduledValues(this.context.currentTime);
    this.master.gain.setTargetAtTime(this.enabled ? 0.12 : 0, this.context.currentTime, 0.35);
    return this.enabled;
  }

  dispose(): void {
    if (this.context) void this.context.close();
    this.context = null;
    this.master = null;
  }

  private create(): void {
    this.context = new AudioContext();
    const context = this.context;
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.master.connect(context.destination);
    const length = context.sampleRate * 4;
    const buffer = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      let previous = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        previous = previous * 0.985 + white * 0.015;
        data[i] = previous * 3.2;
      }
    }
    const wind = context.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 430;
    const windGain = context.createGain();
    windGain.gain.value = 0.65;
    wind.connect(windFilter).connect(windGain).connect(this.master);
    wind.start();

    const river = context.createBufferSource();
    river.buffer = buffer;
    river.loop = true;
    river.playbackRate.value = 1.37;
    const riverFilter = context.createBiquadFilter();
    riverFilter.type = 'bandpass';
    riverFilter.frequency.value = 1250;
    riverFilter.Q.value = 0.45;
    const riverGain = context.createGain();
    riverGain.gain.value = 0.32;
    river.connect(riverFilter).connect(riverGain).connect(this.master);
    river.start(0, 1.3);
  }
}
