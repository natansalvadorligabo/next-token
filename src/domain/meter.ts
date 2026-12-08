/** The share of the context window at which the bar is fully red. */
export const RED_AT = 0.15;
/** Number of colour stages that trigger a sound cue on the way to red. */
export const METER_LEVELS = 5;

const GREEN_HUE = 145;

export interface Meter {
  tokens: number;
  window: number;
  /** tokens ÷ window, 0..1 (clamped). */
  fraction: number;
  /** Percentage of the window, unclamped. */
  percent: number;
  /** 0 = green, 1 = fully red. Reaches 1 at 15% of the window. */
  redness: number;
  /** Hue in degrees: 145 (green) down to 0 (red). */
  hue: number;
  color: string;
  /** 0..METER_LEVELS: how many colour stages have been passed. */
  level: number;
}

export function contextMeter(tokens: number, window: number): Meter {
  const raw = window > 0 ? tokens / window : 0;
  const fraction = Math.min(1, Math.max(0, raw));
  const redness = Math.min(1, fraction / RED_AT);
  const hue = GREEN_HUE * (1 - redness);
  return {
    tokens,
    window,
    fraction,
    percent: raw * 100,
    redness,
    hue,
    color: `hsl(${hue.toFixed(1)} 72% 46%)`,
    level: Math.floor(redness * METER_LEVELS + 1e-9),
  };
}
