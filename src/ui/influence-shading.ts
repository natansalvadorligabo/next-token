import type { StringKey } from "../i18n/strings";

/** How a piece of the Context is shaded by Influence. */
export interface InfluenceShade {
  /** The drop in the chosen Token's probability without this piece, from -1 to 1. */
  readonly value: number;
  /** How strongly to shade, 0 to 1: the drop as a share of the chosen Token's probability. */
  readonly strength: number;
}

/**
 * Influence shading: one hue, stronger where removing the piece hurts the chosen Token more,
 * with the exact value on hover. Shared by words, sentences and Noise blocks.
 *
 * @example shadeByInfluence(wordSpan, { value: 0.42, strength: 0.6 }, text);
 */
export function shadeByInfluence(element: HTMLElement, shade: InfluenceShade, text: (key: StringKey) => string): void {
  element.style.backgroundColor = `oklch(0.685 0.169 237.3 / ${(shade.strength * 0.75).toFixed(3)})`;
  // Not tagged for a language switch: that starts a new Context.
  const points = (shade.value * 100).toFixed(1);
  element.title = `${text("influence.label")}: ${points} ${text("influence.unit")}`;
}
