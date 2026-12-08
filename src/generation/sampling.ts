/** Returns a number in [0, 1), like `Math.random`; injected so tests can make sampling repeatable. */
export type RandomSource = () => number;

/**
 * Draws one entry with odds proportional to its probability, using one number from `random`.
 * Only the given entries are drawn from, so the odds are renormalized over them; an entry
 * with probability 0 is never drawn.
 *
 * @example sampleByProbability(candidates, Math.random) // usually the most likely Candidate
 */
export function sampleByProbability<Entry extends { readonly probability: number }>(
  entries: readonly Entry[],
  random: RandomSource,
): Entry {
  const total = entries.reduce((sum, entry) => sum + entry.probability, 0);
  const threshold = random() * total;
  let cumulative = 0;
  const drawn = entries.find((entry) => {
    cumulative += entry.probability;
    return entry.probability > 0 && threshold < cumulative;
  });
  // Rounding can leave the threshold just past the last cumulative sum; fall back to the most likely.
  const fallback = entries[0];
  if (!drawn && !fallback) throw new Error("expected at least one entry to sample from, got none");
  return drawn ?? fallback!;
}
