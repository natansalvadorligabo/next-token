import type { PieceInfluence } from "../influence/influence";
import type { InfluenceShade } from "./influence-shading";
import type { NoiseEffect } from "./generation-view";

/**
 * The Influence measured so far for the selected Generation step, ready to shade the page:
 * a shade per Context Token (by its index in the Context) and per Noise block (by its id),
 * the chosen Token's probability with and without Noise, and the measurement still running.
 *
 * @example
 * const signal = shades.startMeasuring();
 * for await (const result of measureInfluence(model, request, signal)) shades.keep(result);
 */
export class InfluenceShades {
  private measuring: AbortController | undefined;
  private readonly tokenShades = new Map<number, InfluenceShade>();
  private readonly noiseShades = new Map<number, InfluenceShade>();
  private effect: NoiseEffect | undefined;

  /**
   * Cancels and drops any earlier measurement, and returns the signal for a new one.
   *
   * @example for await (const result of measureInfluence(model, request, shades.startMeasuring())) …
   */
  startMeasuring(): AbortSignal {
    this.clear();
    this.measuring = new AbortController();
    return this.measuring.signal;
  }

  /**
   * Remembers one Influence result for the following renders.
   *
   * @example shades.keep(result);
   */
  keep(result: PieceInfluence): void {
    const shade = shadeOf(result);
    const { piece } = result;
    if (piece.noiseBlock !== undefined) this.noiseShades.set(piece.noiseBlock, shade);
    else for (let i = piece.start; i < piece.end; i++) this.tokenShades.set(i, shade);
    if (result.chosenProbabilityWithoutNoise !== undefined) {
      this.effect = { withNoise: result.chosenProbability, withoutNoise: result.chosenProbabilityWithoutNoise };
    }
  }

  /** Cancels any measurement still running and drops every shade, so the next render is unshaded. */
  clear(): void {
    this.measuring?.abort();
    this.measuring = undefined;
    this.tokenShades.clear();
    this.noiseShades.clear();
    this.effect = undefined;
  }

  /** The shade of the Context Token at `index`, once measured. */
  tokenShade(index: number): InfluenceShade | undefined {
    return this.tokenShades.get(index);
  }

  /** The shade of Noise block `id`, once measured. */
  noiseShade(id: number): InfluenceShade | undefined {
    return this.noiseShades.get(id);
  }

  /** The chosen Token's probability with and without Noise, once measured. */
  get noiseEffect(): NoiseEffect | undefined {
    return this.effect;
  }
}

/** Shading strength is the drop relative to the chosen Token's probability, so it stays put as results arrive. */
function shadeOf(result: PieceInfluence): InfluenceShade {
  const share = result.chosenProbability > 0 ? result.influence / result.chosenProbability : 0;
  return { value: result.influence, strength: Math.min(Math.max(share, 0), 1) };
}
