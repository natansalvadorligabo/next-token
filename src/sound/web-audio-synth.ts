import type { SoundCue, Synth } from "./sound-cues";

/** Every sound passes through this lowpass, so no tone ever gets bright or harsh. */
const LOWPASS_HZ = 2_800;
/** Overall loudness; cues stay quiet so they sit under a presenter's voice. */
const MASTER_GAIN = 0.8;
/** Fade-in time for every tone: long enough to never click, short enough to feel instant. */
const ATTACK_SECONDS = 0.008;

/** The charging tone glides from A2 up to E4 as the knob is dragged further. */
const CHARGE_LOWEST_HZ = 110;
const CHARGE_OCTAVES = 1.585;

/** The meter cue steps down E5, D5, C5, A4 as the bar's colour nears red: calmer, then more grave. */
const METER_NOTES_HZ = [659.26, 587.33, 523.25, 440] as const;

/** A tone held while the knob is dragged. */
interface HeldTone {
  readonly oscillator: OscillatorNode;
  readonly gain: GainNode;
}

/**
 * Plays SoundCues with the Web Audio API: sine and triangle tones under soft gain
 * envelopes (linear attack, exponential release via setTargetAtTime), through a lowpass
 * and a gentle limiter. Plays nothing while the AudioContext is suspended (autoplay policy);
 * see `resumeOnFirstGesture`.
 *
 * @example const synth = new WebAudioSynth(new AudioContext());
 */
export class WebAudioSynth implements Synth {
  private readonly output: AudioNode;
  private charge: HeldTone | undefined;

  constructor(private readonly context: AudioContext) {
    this.output = soften(context);
  }

  play(cue: SoundCue): void {
    // A cue asked for while suspended would all sound at once on resume, as a burst.
    if (this.context.state !== "running") return;
    if (cue.type === "tick") this.playTick(cue.frequency, cue.probability);
    if (cue.type === "charge") this.bendCharge(cue.fraction);
    if (cue.type === "charge-end") this.releaseCharge();
    if (cue.type === "meter") this.playMeter(cue.colourProgress);
  }

  /** Confident Tokens tick short and clean on a sine; uncertain ones softer and rounder on a triangle. */
  private playTick(frequency: number, probability: number): void {
    const shape: OscillatorType = probability >= 0.5 ? "sine" : "triangle";
    this.pluck(shape, frequency, 0.05 + 0.05 * probability, 0.04 + 0.03 * (1 - probability));
  }

  private playMeter(colourProgress: number): void {
    const stage = Math.max(1, Math.round(colourProgress * METER_NOTES_HZ.length));
    const frequency = METER_NOTES_HZ[stage - 1] ?? METER_NOTES_HZ[0];
    // A slow, bell-like note with a quiet octave below for warmth.
    this.pluck("sine", frequency, 0.07, 0.35, 0.02);
    this.pluck("sine", frequency / 2, 0.035, 0.35, 0.02);
  }

  private bendCharge(fraction: number): void {
    const now = this.context.currentTime;
    const tone = this.charge ?? this.startCharge(now);
    const frequency = CHARGE_LOWEST_HZ * 2 ** (fraction * CHARGE_OCTAVES);
    tone.oscillator.frequency.setTargetAtTime(frequency, now, 0.06);
    tone.gain.gain.setTargetAtTime(0.03 + 0.03 * fraction, now, 0.05);
  }

  private startCharge(now: number): HeldTone {
    const oscillator = new OscillatorNode(this.context, { type: "triangle", frequency: CHARGE_LOWEST_HZ });
    const gain = new GainNode(this.context, { gain: 0 });
    oscillator.connect(gain).connect(this.output);
    oscillator.start(now);
    this.charge = { oscillator, gain };
    return this.charge;
  }

  private releaseCharge(): void {
    if (!this.charge) return;
    const now = this.context.currentTime;
    // A later setTargetAtTime takes over from the running glide, from wherever it is: no jump.
    this.charge.gain.gain.setTargetAtTime(0, now, 0.08);
    // Eight time constants: the tone is ~0.03% of its level, so stopping is inaudible.
    this.charge.oscillator.stop(now + 0.08 * 8);
    this.charge = undefined;
  }

  /** One short note: a linear fade in to `peak`, then an exponential decay with time constant `decay`. */
  private pluck(shape: OscillatorType, frequency: number, peak: number, decay: number, attack = ATTACK_SECONDS): void {
    const now = this.context.currentTime;
    const oscillator = new OscillatorNode(this.context, { type: shape, frequency });
    const gain = new GainNode(this.context, { gain: 0 });
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + attack);
    gain.gain.setTargetAtTime(0, now + attack, decay);
    oscillator.connect(gain).connect(this.output);
    oscillator.start(now);
    oscillator.stop(now + attack + decay * 8);
  }
}

/** The shared output chain: lowpass, master gain, then a gentle limiter so overlapping ticks never clip. */
function soften(context: AudioContext): AudioNode {
  const lowpass = new BiquadFilterNode(context, { type: "lowpass", frequency: LOWPASS_HZ, Q: 0.5 });
  const master = new GainNode(context, { gain: MASTER_GAIN });
  const limiter = new DynamicsCompressorNode(context, { threshold: -18, knee: 12, ratio: 6, attack: 0.005, release: 0.2 });
  lowpass.connect(master).connect(limiter).connect(context.destination);
  return lowpass;
}

/** Pointer, key and touch presses: what browsers accept as the gesture that unlocks audio. */
const GESTURE_EVENTS = ["pointerdown", "keydown", "touchend"] as const;

/**
 * Resumes `context` on the visitor's first gesture, as browsers' autoplay policy requires,
 * then stops listening.
 *
 * @example resumeOnFirstGesture(audioContext, window);
 */
export function resumeOnFirstGesture(context: AudioContext, target: EventTarget): void {
  const resume = (): void => {
    void context.resume().then(() => {
      for (const type of GESTURE_EVENTS) target.removeEventListener(type, resume, { capture: true });
    });
  };
  for (const type of GESTURE_EVENTS) target.addEventListener(type, resume, { capture: true });
}
