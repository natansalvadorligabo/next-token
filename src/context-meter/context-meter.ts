/** The share of the context window at which the meter turns fully red (spec #1: compact early). */
const RED_AT_FILL = 0.15;

/** An oklch colour; the meter blends lightness, chroma and hue linearly between two of them. */
interface Oklch {
  readonly lightness: number;
  readonly chroma: number;
  readonly hue: number;
}

const GREEN: Oklch = { lightness: 0.72, chroma: 0.19, hue: 145 };
const RED: Oklch = { lightness: 0.63, chroma: 0.24, hue: 27 };

/** What the context bar shows for one Context size. */
export interface ContextMeterReading {
  readonly tokenCount: number;
  readonly contextWindow: number;
  /** Bar fill, from 0 (empty Context) to 1 (window full). */
  readonly fill: number;
  /** How far the colour has gone from green (0) to red (1); 1 from 15% of the window on. */
  readonly colourProgress: number;
  /** CSS colour for the bar. */
  readonly colour: string;
}

/**
 * The context bar's fill and colour for a Context of `tokenCount` Tokens.
 *
 * @example contextMeterReading(6_144, 40_960).colour // fully red: 15% of the window
 */
export function contextMeterReading(tokenCount: number, contextWindow: number): ContextMeterReading {
  if (!(contextWindow > 0)) throw new Error(`expected a positive context window, got ${contextWindow}`);
  const fill = clampToUnit(tokenCount / contextWindow);
  const colourProgress = clampToUnit(fill / RED_AT_FILL);
  return { tokenCount, contextWindow, fill, colourProgress, colour: cssColour(blend(GREEN, RED, colourProgress)) };
}

function clampToUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function blend(from: Oklch, to: Oklch, progress: number): Oklch {
  const between = (start: number, end: number): number => start + (end - start) * progress;
  return {
    lightness: between(from.lightness, to.lightness),
    chroma: between(from.chroma, to.chroma),
    hue: between(from.hue, to.hue),
  };
}

function cssColour({ lightness, chroma, hue }: Oklch): string {
  const rounded = (value: number, digits: number): number => Number(value.toFixed(digits));
  return `oklch(${rounded(lightness, 3)} ${rounded(chroma, 3)} ${rounded(hue, 1)})`;
}

export type ContextMeterListener = (reading: ContextMeterReading) => void;

/**
 * The context bar's live state for one model: measure the Context as it grows, and
 * subscribers (the bar, and later the sound layer's colour cue) get each new reading.
 *
 * @example
 * const meter = new ContextMeter(DEFAULT_MODEL.contextWindow);
 * meter.subscribe((reading) => playCueAt(reading.colourProgress));
 * meter.measure(session.context.length);
 */
export class ContextMeter {
  private current: ContextMeterReading;
  private readonly listeners = new Set<ContextMeterListener>();

  constructor(private readonly contextWindow: number) {
    this.current = contextMeterReading(0, contextWindow);
  }

  /** The most recent reading; empty until the first `measure`. */
  get reading(): ContextMeterReading {
    return this.current;
  }

  /** Calls `listener` with every reading from now on; returns a function that unsubscribes it. */
  subscribe(listener: ContextMeterListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Records the Context's current size in Tokens and tells every subscriber. */
  measure(tokenCount: number): void {
    this.current = contextMeterReading(tokenCount, this.contextWindow);
    for (const listener of this.listeners) listener(this.current);
  }
}
