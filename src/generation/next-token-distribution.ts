import type { TokenId } from "../model/model";

export interface RankedToken {
  readonly id: TokenId;
  readonly probability: number;
}

/**
 * The `count` most likely next Tokens, most likely first, with probabilities from a
 * softmax over the full vocabulary at the given temperature. Temperature 1 keeps the
 * model's own odds, lower sharpens them, and 0 gives the top Token all the probability.
 * Tokens the model rules out (logit -Infinity) are left out.
 * Runs in one pass over the logits, since a real vocabulary has ~150k entries.
 *
 * @example mostLikelyTokens(logits, 10, 1)[0] // { id: 42, probability: 0.61 }
 */
export function mostLikelyTokens(logits: Float32Array, count: number, temperature: number): RankedToken[] {
  const largest = logits.reduce((max, logit) => Math.max(max, logit), -Infinity);
  const weightOf = (logit: number): number =>
    temperature === 0 ? Number(logit === largest) : Math.exp((logit - largest) / temperature);
  let total = 0;
  const top: { id: TokenId; logit: number }[] = [];
  logits.forEach((logit, id) => {
    total += weightOf(logit);
    if (logit > -Infinity) insertIntoTop(top, { id, logit }, count);
  });
  return top.map(({ id, logit }) => ({ id, probability: weightOf(logit) / total }));
}

function insertIntoTop(
  top: { id: TokenId; logit: number }[],
  entry: { id: TokenId; logit: number },
  count: number,
): void {
  if (top.length === count && entry.logit <= top[count - 1]!.logit) return;
  const position = top.findIndex((other) => entry.logit > other.logit);
  top.splice(position === -1 ? top.length : position, 0, entry);
  if (top.length > count) top.pop();
}
