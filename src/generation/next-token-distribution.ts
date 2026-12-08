import type { TokenId } from "../model/model";

export interface RankedToken {
  readonly id: TokenId;
  readonly probability: number;
}

/**
 * The `count` most likely next Tokens, most likely first, with probabilities from a
 * softmax over the full vocabulary. Tokens with probability 0 are left out.
 * Runs in one pass over the logits, since a real vocabulary has ~150k entries.
 *
 * @example mostLikelyTokens(logits, 10)[0] // { id: 42, probability: 0.61 }
 */
export function mostLikelyTokens(logits: Float32Array, count: number): RankedToken[] {
  const largest = logits.reduce((max, logit) => Math.max(max, logit), -Infinity);
  let total = 0;
  const top: { id: TokenId; weight: number }[] = [];
  logits.forEach((logit, id) => {
    const weight = Math.exp(logit - largest);
    total += weight;
    if (weight > 0) insertIntoTop(top, { id, weight }, count);
  });
  return top.map(({ id, weight }) => ({ id, probability: weight / total }));
}

function insertIntoTop(
  top: { id: TokenId; weight: number }[],
  entry: { id: TokenId; weight: number },
  count: number,
): void {
  if (top.length === count && entry.weight <= top[count - 1]!.weight) return;
  const position = top.findIndex((other) => entry.weight > other.weight);
  top.splice(position === -1 ? top.length : position, 0, entry);
  if (top.length > count) top.pop();
}
