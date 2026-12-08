import type { GenerationEvent } from "../generation/generation-session";
import type { KnobEvent } from "../knob/knob-gesture";
import type { ContextMeterReading } from "../context-meter/context-meter";

/** The meter cues at each quarter of the way from green to red. */
const METER_STAGES = 4;

/** The lowest tick, for a Token the model barely considered: A3. */
const LOWEST_TICK_HZ = 220;
/** Semitones above A3 of the A minor pentatonic scale over two octaves, up to A5. */
const PENTATONIC_STEPS = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24] as const;

/**
 * The pitch of a Generation step's tick, in hertz: higher the more confident the model was.
 * Snapped to a pentatonic scale, so a fast run of ticks sounds like a melody, not a siren.
 *
 * @example tickPitch(1) // 880 (A5); tickPitch(0) // 220 (A3)
 */
export function tickPitch(probability: number): number {
  const clamped = Math.min(1, Math.max(0, probability));
  const semitones = PENTATONIC_STEPS[Math.round(clamped * (PENTATONIC_STEPS.length - 1))] ?? 0;
  return LOWEST_TICK_HZ * 2 ** (semitones / 12);
}

/**
 * A sound the app asks for; a Synth decides how it actually sounds.
 * - `tick`: one Generation step; `frequency` comes from `tickPitch(probability)`.
 * - `charge`: start or bend the held charging tone; `fraction` (0 to 1) is how far the knob is dragged.
 * - `charge-end`: fade the charging tone out.
 * - `meter`: the context bar's colour reached `colourProgress` (a quarter step, 1 = red).
 */
export type SoundCue =
  | { readonly type: "tick"; readonly probability: number; readonly frequency: number }
  | { readonly type: "charge"; readonly fraction: number }
  | { readonly type: "charge-end" }
  | { readonly type: "meter"; readonly colourProgress: number };

/** Turns cue requests into sound. The real one uses Web Audio; tests use a spy. */
export interface Synth {
  play(cue: SoundCue): void;
}

export interface SoundCuesOptions {
  /** Current time in milliseconds. Default `performance.now`. */
  readonly now?: () => number;
  /**
   * Shortest time between two ticks, in milliseconds; steps that come sooner stay silent.
   * Default 70 (at most ~14 ticks per second), so 20+ Tokens per second doesn't buzz.
   */
  readonly minTickGap?: number;
  /** Start muted (the visitor's remembered choice). Default false: sound is on. */
  readonly muted?: boolean;
}

/**
 * Decides which sounds the app's events call for, and asks a Synth to play them.
 *
 * @example
 * const cues = new SoundCues(new WebAudioSynth(new AudioContext()));
 * session.subscribe((event) => cues.hearGeneration(event));
 */
export class SoundCues {
  private readonly now: () => number;
  private readonly minTickGap: number;
  private lastTickAt = -Infinity;
  private charging = false;
  private meterStage = 0;
  private muted: boolean;

  constructor(
    private readonly synth: Synth,
    options: SoundCuesOptions = {},
  ) {
    this.now = options.now ?? (() => performance.now());
    this.minTickGap = options.minTickGap ?? 70;
    this.muted = options.muted ?? false;
  }

  /** A Generation step plays a tick for its chosen Token, unless the last tick was too recent. */
  hearGeneration(event: GenerationEvent): void {
    if (event.type !== "step" || this.muted) return;
    const now = this.now();
    if (now - this.lastTickAt < this.minTickGap) return;
    this.lastTickAt = now;
    const { probability } = event.step.chosen;
    this.synth.play({ type: "tick", probability, frequency: tickPitch(probability) });
  }

  /** Dragging the knob holds a charging tone that follows the drag; leaving the drag ends it. */
  hearKnob(event: KnobEvent): void {
    if (event.type === "drag") this.playCharge(event.fraction);
    if (event.type !== "state") return;
    if (event.state === "dragging") this.playCharge(0);
    else this.endCharge();
  }

  /**
   * A soft cue each time the context bar's colour passes another quarter of the way to red.
   * Shrinking (a new seed text, removed Noise) is silent, so growing back cues again.
   */
  hearMeter(reading: ContextMeterReading): void {
    const stage = Math.floor(reading.colourProgress * METER_STAGES) / METER_STAGES;
    const advanced = stage > this.meterStage;
    this.meterStage = stage;
    if (advanced && !this.muted) this.synth.play({ type: "meter", colourProgress: stage });
  }

  /**
   * Turns every cue off or back on; muting mid-drag fades the charging tone out.
   *
   * @example muteButton.onclick = () => cues.changeMuted(toggleMute(store));
   */
  changeMuted(muted: boolean): void {
    if (muted) this.endCharge();
    this.muted = muted;
  }

  private playCharge(fraction: number): void {
    if (this.muted) return;
    this.charging = true;
    this.synth.play({ type: "charge", fraction });
  }

  private endCharge(): void {
    if (!this.charging) return;
    this.charging = false;
    this.synth.play({ type: "charge-end" });
  }
}
