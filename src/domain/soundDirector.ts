import { contextMeter } from './meter';
import type { GenerationSession } from './session';

/** What the sound layer can play. The real one uses the Web Audio API. */
export interface Synth {
  /** A soft tick for one generated Token, pitched by its probability (0..1). */
  tick(probability: number): void;
  /** Start or update the charging tone while dragging; `count` is the Token count so far. */
  charge(count: number): void;
  /** Fade the charging tone out. */
  release(): void;
  /** A soft cue when the context bar's colour advances a stage toward red. */
  cue(level: number): void;
}

/**
 * Turns Generation session events into sound: a tick per Generation step
 * carrying the chosen Token's probability, and a cue each time the context
 * bar's colour moves a stage closer to red.
 */
export class SoundDirector {
  private level = 0;
  private unsubscribe: (() => void)[] = [];

  constructor(
    private session: GenerationSession,
    private synth: Synth,
    private window: () => number,
  ) {
    this.level = this.currentLevel();
    this.unsubscribe.push(
      session.on('step', (step) => {
        synth.tick(step.chosenProb);
        this.checkLevel();
      }),
      session.on('change', () => this.checkLevel()),
    );
  }

  private currentLevel(): number {
    return contextMeter(this.session.contextLength, this.window()).level;
  }

  private checkLevel(): void {
    const level = this.currentLevel();
    if (level > this.level) this.synth.cue(level);
    this.level = level;
  }

  dispose(): void {
    for (const u of this.unsubscribe) u();
  }
}
