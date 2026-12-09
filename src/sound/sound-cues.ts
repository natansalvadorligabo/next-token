import type { GenerationEvent } from "../generation/generation-session";
import type { KnobEvent } from "../knob/knob-gesture";
import type { ContextMeterReading } from "../context-meter/context-meter";

/** The meter cues at each quarter of the way from green to red. */
const METER_STAGES = 4;

/** Hovers this far apart or more sound at full level; closer ones grow softer, down to `SWEEP_LEVEL`. */
const RELAXED_HOVER_GAP_MS = 160;
/** The level of hover cues during the fastest sweep. */
const SWEEP_LEVEL = 0.35;

/** Influence results closer together than this share one blip, so a rush of results never bursts. */
const MIN_INFLUENCE_GAP_MS = 60;

/** The lowest chime, for a Token the model barely considered: A3. */
const LOWEST_CHIME_HZ = 220;
/** Semitones above A3 of the A minor pentatonic scale over two octaves, up to A5. */
const PENTATONIC_STEPS = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24] as const;

/**
 * The pitch of a Generation step's chime, in hertz: higher the more confident the model was.
 * Snapped to a pentatonic scale, so a fast run of chimes sounds like a melody, not a siren.
 *
 * @example chimePitch(1) // 880 (A5); chimePitch(0) // 220 (A3)
 */
export function chimePitch(probability: number): number {
  const clamped = Math.min(1, Math.max(0, probability));
  const semitones = PENTATONIC_STEPS[Math.round(clamped * (PENTATONIC_STEPS.length - 1))] ?? 0;
  return LOWEST_CHIME_HZ * 2 ** (semitones / 12);
}

/**
 * A sound the app asks for; a Synth decides how it actually sounds.
 * - `step-chime`: one Generation step; `frequency` comes from `chimePitch(probability)`.
 * - `charge`: start or bend the held charging tone; `fraction` (0 to 1) is how far the knob is dragged.
 * - `charge-end`: fade the charging tone out.
 * - `meter`: the context bar's colour reached `colourProgress` (a quarter step, 1 = red).
 * - `hover`: the pointer entered a Token, Candidate or control.
 * - `select`: a generated Token was picked; `frequency` is its chime's pitch.
 * - `force`: a Candidate became a Forced token; `frequency` is the Candidate's chime pitch.
 * - `noise`: a Noise block was added or removed.
 * - `theme`, `language`: the header toggles.
 * - `unmute`: sound just came back on.
 * - `influence`: a word's Influence was just measured; `strength` (0 to 1) is its shading.
 */
export type SoundCue =
  | { readonly type: "step-chime"; readonly probability: number; readonly frequency: number }
  | { readonly type: "charge"; readonly fraction: number }
  | { readonly type: "charge-end" }
  | { readonly type: "meter"; readonly colourProgress: number }
  | {
      readonly type: "hover";
      readonly target: HoverTarget;
      /** The note to play; absent for something without a probability, which gets a soft unpitched tap. */
      readonly frequency?: number;
      /** 0 to 1: softer when the pointer sweeps fast. */
      readonly level: number;
      /** Stereo position, -1 left to 1 right. */
      readonly pan: number;
    }
  | { readonly type: "select"; readonly frequency: number; readonly pan: number }
  | { readonly type: "force"; readonly frequency: number; readonly pan: number }
  | { readonly type: "noise"; readonly added: boolean }
  | { readonly type: "theme"; readonly dark: boolean }
  | { readonly type: "language" }
  | { readonly type: "unmute" }
  | { readonly type: "influence"; readonly strength: number; readonly frequency: number };

/**
 * Something the visitor did that deserves its own sound. `pan` is where it happened on screen,
 * -1 at the left edge to 1 at the right.
 */
export type Interaction =
  | { readonly type: "select-token"; readonly probability: number; readonly pan: number }
  | { readonly type: "force-candidate"; readonly probability: number; readonly pan: number }
  | { readonly type: "add-noise" }
  | { readonly type: "remove-noise" }
  | { readonly type: "theme"; readonly dark: boolean }
  | { readonly type: "language" };

/** What the pointer can rest on: a Token in the Context, a Candidate, or a control (knob, buttons). */
export type HoverTarget = "token" | "candidate" | "control";

/** The pointer entered something that sounds. */
export interface Hover {
  readonly target: HoverTarget;
  /** Where it sits on screen, -1 at the left edge to 1 at the right. */
  readonly pan: number;
  /** A generated Token's or a Candidate's probability, when it has one. */
  readonly probability?: number;
  /** A word's Influence shading strength (0 to 1) on the selected Token, once measured; it sets the pitch over probability. */
  readonly influence?: number;
}

/** Turns cue requests into sound. The real one uses Web Audio; tests use a spy. */
export interface Synth {
  play(cue: SoundCue): void;
}

export interface SoundCuesOptions {
  /** Current time in milliseconds. Default `performance.now`. */
  readonly now?: () => number;
  /**
   * Shortest time between two chimes, in milliseconds; steps that come sooner stay silent.
   * Default 70 (at most ~14 chimes per second), so 20+ Tokens per second doesn't buzz.
   */
  readonly minChimeGap?: number;
  /**
   * Shortest time between two hover cues, in milliseconds; hovers that come sooner stay silent.
   * Default 45, so sweeping across a line of Tokens sounds like a glissando, not a burst.
   */
  readonly minHoverGap?: number;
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
  private readonly minChimeGap: number;
  private readonly minHoverGap: number;
  private lastChimeAt = -Infinity;
  private lastHoverAt = -Infinity;
  private lastInfluenceAt = -Infinity;
  private shaded: readonly (number | undefined)[] = [];
  private charging = false;
  private meterStage = 0;
  private muted: boolean;

  constructor(
    private readonly synth: Synth,
    options: SoundCuesOptions = {},
  ) {
    this.now = options.now ?? (() => performance.now());
    this.minChimeGap = options.minChimeGap ?? 70;
    this.minHoverGap = options.minHoverGap ?? 45;
    this.muted = options.muted ?? false;
  }

  /**
   * A Generation step plays a chime for its chosen Token, unless the last chime was too recent.
   * Pitched by the model's own probability, so it carries the model's confidence at any
   * temperature, even at 0 where every chosen Token's bar shows 100%.
   */
  hearGeneration(event: GenerationEvent): void {
    if (event.type !== "step" || this.muted) return;
    const now = this.now();
    if (now - this.lastChimeAt < this.minChimeGap) return;
    this.lastChimeAt = now;
    const probability = event.step.chosen.modelProbability;
    this.synth.play({ type: "step-chime", probability, frequency: chimePitch(probability) });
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
   * The pointer entered a Token, Candidate or control: a soft cue, pitched by its Influence,
   * or by its probability, when it has one.
   */
  hearHover(hover: Hover): void {
    if (this.muted) return;
    const now = this.now();
    const gap = now - this.lastHoverAt;
    if (gap < this.minHoverGap) return;
    this.lastHoverAt = now;
    const level = Math.max(SWEEP_LEVEL, Math.min(1, gap / RELAXED_HOVER_GAP_MS));
    const pitchedBy = hover.influence ?? hover.probability;
    const frequency = pitchedBy === undefined ? undefined : chimePitch(pitchedBy);
    this.synth.play({ type: "hover", target: hover.target, ...(frequency !== undefined && { frequency }), level, pan: hover.pan });
  }

  /**
   * Hears the Context's Influence shading each time it is shown, one strength (0 to 1) per piece
   * or `undefined` while unmeasured. Words that just got shaded play a blip pitched by the
   * strongest of them; results arriving within 60 ms of the last blip stay silent.
   *
   * @example cues.hearInfluence(pieces.map((piece) => piece.influence?.strength));
   */
  hearInfluence(strengths: readonly (number | undefined)[]): void {
    const newlyShaded = strengths.filter(
      (strength, i): strength is number => strength !== undefined && this.shaded[i] === undefined,
    );
    this.shaded = strengths;
    if (this.muted || newlyShaded.length === 0) return;
    const now = this.now();
    if (now - this.lastInfluenceAt < MIN_INFLUENCE_GAP_MS) return;
    this.lastInfluenceAt = now;
    const strength = Math.max(...newlyShaded);
    this.synth.play({ type: "influence", strength, frequency: chimePitch(strength) });
  }

  /**
   * Plays the cue for something the visitor did: selecting a Token, forcing a Candidate,
   * adding or removing Noise, or a header toggle.
   *
   * @example noiseButton.onclick = () => cues.hearInteraction({ type: "add-noise" });
   */
  hearInteraction(interaction: Interaction): void {
    if (this.muted) return;
    this.synth.play(cueFor(interaction));
  }

  /**
   * Turns every cue off or back on; muting mid-drag fades the charging tone out, and turning
   * sound back on plays a short welcome so the visitor hears it worked.
   *
   * @example muteButton.onclick = () => cues.changeMuted(toggleMute(store));
   */
  changeMuted(muted: boolean): void {
    if (muted) this.endCharge();
    const unmuting = this.muted && !muted;
    this.muted = muted;
    if (unmuting) this.synth.play({ type: "unmute" });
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

function cueFor(interaction: Interaction): SoundCue {
  switch (interaction.type) {
    case "select-token":
      return { type: "select", frequency: chimePitch(interaction.probability), pan: interaction.pan };
    case "force-candidate":
      return { type: "force", frequency: chimePitch(interaction.probability), pan: interaction.pan };
    case "add-noise":
    case "remove-noise":
      return { type: "noise", added: interaction.type === "add-noise" };
    case "theme":
      return { type: "theme", dark: interaction.dark };
    case "language":
      return { type: "language" };
  }
}
