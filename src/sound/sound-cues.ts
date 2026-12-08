import type { GenerationEvent } from "../generation/generation-session";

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

/** A sound the app asks for; a Synth decides how it actually sounds. */
export type SoundCue = { readonly type: "tick"; readonly probability: number; readonly frequency: number };

/** Turns cue requests into sound. The real one uses Web Audio; tests use a spy. */
export interface Synth {
  play(cue: SoundCue): void;
}

export interface SoundCuesOptions {
  /** Current time in milliseconds. Default `performance.now`. */
  readonly now?: () => number;
}

/**
 * Decides which sounds the app's events call for, and asks a Synth to play them.
 *
 * @example
 * const cues = new SoundCues(new WebAudioSynth(new AudioContext()));
 * session.subscribe((event) => cues.hearGeneration(event));
 */
export class SoundCues {
  constructor(
    private readonly synth: Synth,
    _options: SoundCuesOptions = {},
  ) {}

  /** A Generation step plays a tick for its chosen Token. */
  hearGeneration(event: GenerationEvent): void {
    if (event.type !== "step") return;
    const { probability } = event.step.chosen;
    this.synth.play({ type: "tick", probability, frequency: tickPitch(probability) });
  }
}
