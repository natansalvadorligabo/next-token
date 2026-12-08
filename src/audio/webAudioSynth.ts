import type { Synth } from '../domain/soundDirector';

const MUTE_KEY = 'nt-muted';

// A major pentatonic scale over two octaves, starting at A3: every tick is in tune.
const SCALE = [220, 246.94, 277.18, 329.63, 369.99, 440, 493.88, 554.37, 659.25, 739.99, 880];

/**
 * Calm sounds synthesised with the Web Audio API. Every sound has an attack
 * and a release ramp, so there are no clicks. Sound is on by default; the
 * mute choice is remembered.
 */
export class WebAudioSynth implements Synth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private chargeOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;
  private lastTick = 0;
  private _muted: boolean;

  constructor() {
    this._muted = localStorage.getItem(MUTE_KEY) === '1';
  }

  get muted(): boolean {
    return this._muted;
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.03);
    }
    if (muted) this.release();
  }

  /** Must be called from a user gesture the first time (browser autoplay rules). */
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.ratio.value = 3;
      this.master = this.ctx.createGain();
      this.master.gain.value = this._muted ? 0 : 0.9;
      this.master.connect(compressor).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private ready(): AudioContext | null {
    if (this._muted || !this.ctx || !this.master || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  /** A soft, short note: confident Tokens are higher and purer, uncertain ones lower and softer. */
  tick(probability: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Very fast generation: keep ticks at least 35 ms apart so they never pile up.
    if (now - this.lastTick < 0.035) return;
    this.lastTick = now;
    const p = Math.min(1, Math.max(0, probability));
    const freq = SCALE[Math.round(p * (SCALE.length - 1))];

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.value = freq * 2;
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.15 * p;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900 + 2600 * p;

    const env = ctx.createGain();
    const peak = 0.07 + 0.05 * p;
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(filter);
    overtone.connect(overtoneGain).connect(filter);
    filter.connect(env).connect(this.master!);
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.2);
    overtone.stop(now + 0.2);
  }

  /** A gentle hum that rises with the Token count while the knob is dragged. */
  charge(count: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freq = 110 * Math.pow(2, Math.min(count, 200) / 80);
    if (!this.chargeOsc) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.05, now + 0.12);
      osc.connect(filter).connect(gain).connect(this.master!);
      osc.start(now);
      this.chargeOsc = osc;
      this.chargeGain = gain;
    } else {
      this.chargeOsc.frequency.setTargetAtTime(freq, now, 0.05);
    }
  }

  release(): void {
    if (!this.ctx || !this.chargeOsc || !this.chargeGain) return;
    const now = this.ctx.currentTime;
    this.chargeGain.gain.cancelScheduledValues(now);
    this.chargeGain.gain.setValueAtTime(this.chargeGain.gain.value, now);
    this.chargeGain.gain.linearRampToValueAtTime(0, now + 0.15);
    this.chargeOsc.stop(now + 0.2);
    this.chargeOsc = null;
    this.chargeGain = null;
  }

  /** A soft two-note chime, a little lower for each stage closer to red. */
  cue(level: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 660 * Math.pow(2, -level / 12);
    [base, base * 0.75].forEach((f, i) => {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.06, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      osc.connect(env).connect(this.master!);
      osc.start(t);
      osc.stop(t + 0.65);
    });
  }
}
