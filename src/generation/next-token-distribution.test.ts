import { describe, expect, it } from "vitest";
import { NextTokenDistribution } from "./next-token-distribution";

/** Logits whose softmax at temperature 1 is exactly `probabilities`. */
function logitsOf(probabilities: readonly number[]): Float32Array {
  return Float32Array.from(probabilities, (probability) => Math.log(probability));
}

describe("NextTokenDistribution", () => {
  it("ranks the most likely Tokens first, with the model's own odds at temperature 1", () => {
    const distribution = NextTokenDistribution.fromLogits(logitsOf([0.1, 0.6, 0.3]));

    expect(distribution.mostLikely(2, 1)).toEqual([
      { id: 1, probability: expect.closeTo(0.6) },
      { id: 2, probability: expect.closeTo(0.3) },
    ]);
  });

  it("gives the top Token all the probability at temperature 0", () => {
    const distribution = NextTokenDistribution.fromLogits(logitsOf([0.1, 0.6, 0.3]));

    expect(distribution.mostLikely(3, 0).map((token) => token.probability)).toEqual([1, 0, 0]);
  });

  it("leaves out Tokens the model rules out", () => {
    const logits = Float32Array.from([0, -Infinity, 0]);

    expect(NextTokenDistribution.fromLogits(logits).mostLikely(3, 1).map((token) => token.id)).toEqual([0, 2]);
  });

  it("re-weights the same Tokens at another temperature, flatter when hotter", () => {
    const distribution = NextTokenDistribution.fromLogits(logitsOf([0.8, 0.2]));

    // At temperature 2 the odds are the square roots, renormalised: √0.8 : √0.2 = 2 : 1.
    expect(distribution.probabilityOf(0, 2)).toBeCloseTo(2 / 3);
    expect(distribution.probabilityOf(1, 2)).toBeCloseTo(1 / 3);
  });

  it("keeps a large vocabulary's long tail in its odds, within a fraction of a percent", () => {
    // 64 likely Tokens and 100,000 unlikely ones, sharing the probability between them.
    const logits = new Float32Array(100_064);
    logits.fill(-3);
    for (let id = 0; id < 64; id++) logits[id] = 6 - id * 0.05;
    const distribution = NextTokenDistribution.fromLogits(logits);

    for (const temperature of [0.5, 1, 1.5]) {
      const exact = exactProbability(logits, 0, temperature);
      expect(distribution.probabilityOf(0, temperature)).toBeCloseTo(exact, 3);
    }
  });

  it("refuses a Token outside the most likely ones it keeps", () => {
    const logits = new Float32Array(200).fill(0);
    logits[0] = 5;

    expect(() => NextTokenDistribution.fromLogits(logits).probabilityOf(199, 1)).toThrow(/199/);
  });
});

/** The softmax at `temperature`, over the whole vocabulary: the independent source of truth. */
function exactProbability(logits: Float32Array, id: number, temperature: number): number {
  let total = 0;
  for (const logit of logits) total += Math.exp(logit / temperature);
  return Math.exp(logits[id]! / temperature) / total;
}
