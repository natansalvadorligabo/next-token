import { Instrument } from "./instrument";
import type { HoverTarget, SoundCue, Synth } from "./sound-cues";

/** The charging tone glides from A2 up to E4 as the knob is dragged further. */
const CHARGE_LOWEST_HZ = 110;
const CHARGE_OCTAVES = 1.585;

/** The meter cue steps down E5, D5, C5, A4 as the bar's colour nears red: calmer, then more grave. */
const METER_NOTES_HZ = [659.26, 587.33, 523.25, 440] as const;

/** Notes of the A minor pentatonic scale the step chimes use, for the cues that aren't pitched by data. */
const A3 = 220;
const E4 = 329.63;
const A4 = 440;
const C5 = 523.25;
const E5 = 659.26;

/** Peak of a hover cue at full level: under a step chime, as hovers come far more often. */
const HOVER_PEAK = 0.035;

/** A tone held while the knob is dragged. */
interface HeldTone {
  readonly oscillator: OscillatorNode;
  readonly gain: GainNode;
}

/**
 * Plays SoundCues on an Instrument: soft sine and triangle notes on the step chimes' pentatonic scale
 * for anything about the model (Tokens, Candidates, Influence), short band-passed noise taps
 * for touching the page's controls, and breaths of noise for Noise itself. Plays nothing while
 * the AudioContext is suspended (autoplay policy); see `resumeOnFirstGesture`.
 *
 * @example const synth = new WebAudioSynth(new AudioContext());
 */
export class WebAudioSynth implements Synth {
  private readonly instrument: Instrument;
  private charge: HeldTone | undefined;

  constructor(private readonly context: AudioContext) {
    this.instrument = new Instrument(context);
  }

  play(cue: SoundCue): void {
    // A cue asked for while suspended would all sound at once on resume, as a burst.
    if (this.context.state !== "running") return;
    switch (cue.type) {
      case "step-chime":
        return this.playStepChime(cue.frequency, cue.probability);
      case "charge":
        return this.bendCharge(cue.fraction);
      case "charge-end":
        return this.releaseCharge();
      case "meter":
        return this.playMeter(cue.colourProgress);
      case "hover":
        return this.playHover(cue.target, cue.level, cue.pan, cue.frequency);
      case "select":
        return this.playSelect(cue.frequency, cue.pan);
      case "force":
        return this.playForce(cue.frequency, cue.pan);
      case "noise":
        return this.playNoise(cue.added);
      case "theme":
        return this.playTheme(cue.dark);
      case "language":
        return this.playLatch(2_200, 2_900, 0);
      case "unmute":
        return this.playUnmute();
      case "influence":
        return this.playInfluence(cue.frequency);
    }
  }

  /** Confident Tokens chime short and clean on a sine; uncertain ones softer and rounder on a triangle. */
  private playStepChime(frequency: number, probability: number): void {
    const shape: OscillatorType = probability >= 0.5 ? "sine" : "triangle";
    this.instrument.tone({ shape, frequency, peak: 0.05 + 0.05 * probability, decay: 0.04 + 0.03 * (1 - probability) });
  }

  private playMeter(colourProgress: number): void {
    const stage = Math.max(1, Math.round(colourProgress * METER_NOTES_HZ.length));
    const frequency = METER_NOTES_HZ[stage - 1] ?? METER_NOTES_HZ[0];
    // A slow, bell-like note with a quiet octave below for warmth.
    this.instrument.tone({ frequency, peak: 0.07, decay: 0.35, attack: 0.02, wet: 0.2 });
    this.instrument.tone({ frequency: frequency / 2, peak: 0.035, decay: 0.35, attack: 0.02 });
  }

  /**
   * A Token or Candidate rings its own note softly in the room, Tokens on a sine, Candidates on
   * a rounder triangle; something without a note (a seed Token, a control) gets a light tap.
   */
  private playHover(target: HoverTarget, level: number, pan: number, frequency?: number): void {
    if (frequency === undefined) {
      const band = target === "control" ? 3_200 : 2_400;
      this.instrument.tap({ frequency: band, q: 4, peak: 0.12 * level, decay: 0.01, pan });
      return;
    }
    const shape: OscillatorType = target === "candidate" ? "triangle" : "sine";
    this.instrument.tone({ shape, frequency, peak: HOVER_PEAK * level, decay: 0.06, attack: 0.006, pan, wet: 0.3 });
  }

  /** A tap, then the Token's note, held a little longer: picked. */
  private playSelect(frequency: number, pan: number): void {
    this.instrument.tap({ frequency: 2_000, peak: 0.12, decay: 0.008, pan });
    this.instrument.tone({ frequency, peak: 0.06, decay: 0.12, delay: 0.01, pan, wet: 0.3 });
  }

  /** A latch, then the Candidate's note resolving up an octave: the text takes a new path. */
  private playForce(frequency: number, pan: number): void {
    this.playLatch(1_800, 2_600, pan);
    this.instrument.tone({ frequency, peak: 0.06, decay: 0.08, delay: 0.02, pan, wet: 0.3 });
    this.instrument.tone({ frequency: frequency * 2, peak: 0.05, decay: 0.25, delay: 0.09, pan, wet: 0.4 });
  }

  /** Two taps a breath apart, like a switch: the first higher when opening, lower when closing. */
  private playLatch(first: number, second: number, pan: number): void {
    this.instrument.tap({ frequency: first, peak: 0.12, decay: 0.007, pan });
    this.instrument.tap({ frequency: second, peak: 0.09, decay: 0.007, delay: 0.014, pan });
  }

  /** Noise sounds like noise: a breath of static sweeping up as it fills the Context, down as it leaves. */
  private playNoise(added: boolean): void {
    const [from, to] = added ? [500, 2_400] : [2_400, 500];
    this.instrument.tap({ frequency: from, glideTo: to, q: 1.5, peak: 0.06, attack: 0.04, decay: 0.08, wet: 0.3 });
    const [low, high] = added ? [A3, E4] : [E4, A3];
    this.instrument.tone({ frequency: low, peak: 0.04, decay: 0.08, delay: 0.05, wet: 0.3 });
    this.instrument.tone({ frequency: high, peak: 0.035, decay: 0.15, delay: 0.12, wet: 0.3 });
  }

  /** Night falls (E5 down to A4) or day breaks (A4 up to E5). */
  private playTheme(dark: boolean): void {
    const [first, second] = dark ? [E5, A4] : [A4, E5];
    this.instrument.tap({ frequency: 2_600, peak: 0.08, decay: 0.007 });
    this.instrument.tone({ frequency: first, peak: 0.045, decay: 0.08, delay: 0.01, wet: 0.4 });
    this.instrument.tone({ frequency: second, peak: 0.045, decay: 0.2, delay: 0.08, wet: 0.4 });
  }

  /** A quiet rising arpeggio: sound is back. */
  private playUnmute(): void {
    [A4, C5, E5].forEach((frequency, i) => {
      this.instrument.tone({ frequency, peak: 0.04, decay: 0.1 + i * 0.05, delay: i * 0.06, wet: 0.35 });
    });
  }

  /** The model answers: a glassy blip, higher the more the word mattered. */
  private playInfluence(frequency: number): void {
    this.instrument.tone({ frequency, peak: 0.04, decay: 0.07, shimmer: 1.2, wet: 0.35 });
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
    oscillator.connect(gain).connect(this.instrument.tones);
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
