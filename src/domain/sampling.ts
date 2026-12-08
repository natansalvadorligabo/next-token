import type { Candidate } from './modelPort';

/** At or below this temperature the top Candidate is always chosen. */
export const GREEDY_TEMPERATURE = 0.05;
export const MAX_TEMPERATURE = 1.5;

/**
 * Probabilities of the given Candidates after applying a temperature,
 * renormalised over those Candidates. Same order as the input.
 */
export function applyTemperature(candidates: readonly Candidate[], temperature: number): number[] {
  if (candidates.length === 0) return [];
  if (temperature <= GREEDY_TEMPERATURE) {
    let best = 0;
    for (let i = 1; i < candidates.length; i++) {
      if (candidates[i].logit > candidates[best].logit) best = i;
    }
    return candidates.map((_, i) => (i === best ? 1 : 0));
  }
  let max = -Infinity;
  for (const c of candidates) max = Math.max(max, c.logit / temperature);
  const exps = candidates.map((c) => Math.exp(c.logit / temperature - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

/** Pick a Candidate index from temperature-adjusted probabilities. */
export function sampleIndex(candidates: readonly Candidate[], temperature: number, random: () => number): number {
  const probs = applyTemperature(candidates, temperature);
  if (temperature <= GREEDY_TEMPERATURE) return probs.indexOf(1);
  let r = random();
  for (let i = 0; i < probs.length; i++) {
    r -= probs[i];
    if (r <= 0) return i;
  }
  return probs.length - 1;
}
