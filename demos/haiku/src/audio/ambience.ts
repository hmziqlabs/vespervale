export interface Ambience {
  readonly on: boolean;
  setOn(on: boolean): void;
  setNight(amount: number): void;
  chirp(): void;
}

function brownBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  return buf;
}

/**
 * Procedural ambience only: filtered brown noise for wind and river, plus
 * sparse synthesized birdsong and crickets. Created lazily on first use.
 */
export function createAmbience(): Ambience {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let cricketGain: GainNode | null = null;
  let on = false;
  let night = 0;

  const ensure = (): AudioContext | null => {
    if (ctx) return ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const wind = ctx.createBufferSource();
    wind.buffer = brownBuffer(ctx, 6);
    wind.loop = true;
    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 620;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.55;
    wind.connect(windLp).connect(windGain).connect(master);
    wind.start();
    const river = ctx.createBufferSource();
    river.buffer = brownBuffer(ctx, 5);
    river.loop = true;
    const riverBp = ctx.createBiquadFilter();
    riverBp.type = 'bandpass';
    riverBp.frequency.value = 230;
    riverBp.Q.value = 0.6;
    const riverGain = ctx.createGain();
    riverGain.gain.value = 0.32;
    river.connect(riverBp).connect(riverGain).connect(master);
    river.start();
    const crick = ctx.createOscillator();
    crick.type = 'sine';
    crick.frequency.value = 4300;
    cricketGain = ctx.createGain();
    cricketGain.gain.value = 0;
    crick.connect(cricketGain).connect(master);
    crick.start();
    window.setInterval(() => {
      if (!ctx || !on) return;
      if (night < 0.5 && Math.random() < 0.55) chirp();
      if (night > 0.5 && cricketGain) {
        const t = ctx.currentTime;
        cricketGain.gain.setValueAtTime(0, t);
        for (let i = 0; i < 4; i++) {
          cricketGain.gain.setValueAtTime(0.012, t + i * 0.09);
          cricketGain.gain.setValueAtTime(0, t + i * 0.09 + 0.05);
        }
      }
    }, 2400);
    return ctx;
  };

  const chirp = (): void => {
    const c = ctx;
    if (!c || !master) return;
    const t = c.currentTime + 0.01;
    const osc = c.createOscillator();
    const g = c.createGain();
    const base = 2200 + Math.random() * 1600;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * (1.25 + Math.random() * 0.4), t + 0.09);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.2);
  };

  return {
    get on() {
      return on;
    },
    setOn(v) {
      on = v;
      const c = ensure();
      if (!c || !master) return;
      if (v && c.state === 'suspended') void c.resume();
      master.gain.setTargetAtTime(v ? 0.22 : 0, c.currentTime, 0.4);
    },
    setNight(amount) {
      night = amount;
    },
    chirp() {
      chirp();
    },
  };
}
