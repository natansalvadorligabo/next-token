import type { TokenId } from "../model/model";

export interface RankedToken {
  readonly id: TokenId;
  readonly probability: number;
}

/** How many of the most likely Tokens a distribution keeps exactly. */
const KEPT_TOKENS = 64;
/** Width, in logits, of each bin the rest of the vocabulary is summed into. */
const TAIL_BIN_WIDTH = 0.25;
/**
 * Tokens further than this below the top logit are left out. Even at the slider's hottest
 * (1.5) and with a 260k vocabulary, they hold under a millionth of the probability.
 */
const TAIL_DEPTH = 40;
const TAIL_BINS = TAIL_DEPTH / TAIL_BIN_WIDTH;

interface KeptToken {
  readonly id: TokenId;
  /** How far below the top logit, 0 or more. */
  readonly drop: number;
}

/**
 * The model's next-Token odds after one Generation step, kept small enough to hold one per
 * step and re-weighted at any temperature later, so the Candidate bars follow the slider
 * (spec #1, story 27). The 64 most likely Tokens keep their exact logits; the rest of the
 * vocabulary (~150k) is summed into bins 0.25 logits wide, each holding its count and mean
 * logit. That tail only enters the normalising sum, so each kept Token's probability is the
 * full-vocabulary softmax up to the spread inside a bin: well under 1% at temperatures
 * from 0.5 to 1.5. A few KB per step instead of the ~600 KB of raw logits.
 *
 * @example
 * const distribution = NextTokenDistribution.fromLogits(logits);
 * distribution.mostLikely(10, 0.7)[0] // { id: 42, probability: 0.61 }
 */
export class NextTokenDistribution {
  private constructor(
    /** Most likely first. */
    private readonly kept: readonly KeptToken[],
    /** Per tail bin, how many Tokens it holds and their mean drop below the top logit. */
    private readonly tailCounts: Float64Array,
    private readonly tailMeanDrops: Float64Array,
  ) {}

  /**
   * Summarises a full vocabulary of logits, in one pass. Tokens the model rules out
   * (logit -Infinity) are left out.
   *
   * @example const distribution = NextTokenDistribution.fromLogits(await model.nextTokenLogits(ids));
   */
  static fromLogits(logits: Float32Array): NextTokenDistribution {
    const largest = logits.reduce((max, logit) => Math.max(max, logit), -Infinity);
    const top: { id: TokenId; logit: number }[] = [];
    const tailCounts = new Float64Array(TAIL_BINS);
    const tailDropSums = new Float64Array(TAIL_BINS);
    logits.forEach((logit, id) => {
      if (logit === -Infinity) return;
      const pushedOut = insertIntoTop(top, { id, logit }, KEPT_TOKENS);
      if (!pushedOut) return;
      const bin = Math.floor((largest - pushedOut.logit) / TAIL_BIN_WIDTH);
      if (bin >= TAIL_BINS) return;
      tailCounts[bin]! += 1;
      tailDropSums[bin]! += largest - pushedOut.logit;
    });
    const kept = top.map(({ id, logit }) => ({ id, drop: largest - logit }));
    const tailMeanDrops = tailDropSums.map((sum, bin) => (tailCounts[bin]! > 0 ? sum / tailCounts[bin]! : 0));
    return new NextTokenDistribution(kept, tailCounts, tailMeanDrops);
  }

  /**
   * The `count` most likely Tokens, most likely first, with their probabilities at
   * `temperature`: 1 keeps the model's own odds, lower sharpens them, and 0 gives the top
   * Token all the probability. The order is the same at every temperature.
   *
   * @example distribution.mostLikely(10, 1)
   */
  mostLikely(count: number, temperature: number): RankedToken[] {
    const total = this.totalWeight(temperature);
    return this.kept
      .slice(0, count)
      .map(({ id, drop }) => ({ id, probability: weightOf(drop, temperature) / total }));
  }

  /**
   * The probability of Token `id`, one of the most likely ones kept, at `temperature`.
   *
   * @example distribution.probabilityOf(candidate.token.id, newTemperature)
   */
  probabilityOf(id: TokenId, temperature: number): number {
    const token = this.kept.find((entry) => entry.id === id);
    if (!token) {
      throw new Error(`expected one of the ${this.kept.length} most likely Tokens kept, got Token id ${id}`);
    }
    return weightOf(token.drop, temperature) / this.totalWeight(temperature);
  }

  /** The softmax's normalising sum, relative to the top Token's weight of 1. */
  private totalWeight(temperature: number): number {
    let total = 0;
    for (const { drop } of this.kept) total += weightOf(drop, temperature);
    this.tailCounts.forEach((count, bin) => {
      if (count > 0) total += count * weightOf(this.tailMeanDrops[bin]!, temperature);
    });
    return total;
  }
}

/** A Token's softmax weight relative to the top one: at temperature 0, only the top Tokens weigh. */
function weightOf(drop: number, temperature: number): number {
  return temperature === 0 ? Number(drop === 0) : Math.exp(-drop / temperature);
}

/** Inserts `entry` into `top` (kept sorted, at most `count` long); returns whatever no longer fits. */
function insertIntoTop(
  top: { id: TokenId; logit: number }[],
  entry: { id: TokenId; logit: number },
  count: number,
): { id: TokenId; logit: number } | undefined {
  if (top.length === count && entry.logit <= top[count - 1]!.logit) return entry;
  const position = top.findIndex((other) => entry.logit > other.logit);
  top.splice(position === -1 ? top.length : position, 0, entry);
  return top.length > count ? top.pop() : undefined;
}
