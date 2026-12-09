import type { Model, Token, TokenId } from "../model/model";
import type { Piece, PieceStrategy } from "./pieces";

/** What to measure: the Context before a Generation step and the Token chosen there. */
export interface InfluenceRequest {
  readonly context: readonly Token[];
  readonly chosen: TokenId;
  readonly pieces: PieceStrategy;
}

/** The Influence of one Piece on the chosen Token. */
export interface PieceInfluence {
  readonly piece: Piece;
  /**
   * How much the chosen Token's probability drops when the Piece is removed, from -1 to 1.
   * Negative when removing it makes the Token more likely.
   */
  readonly influence: number;
  /** The chosen Token's probability with the whole Context. */
  readonly chosenProbability: number;
  /** The chosen Token's probability with every Noise block removed; only when the Context holds Noise. */
  readonly chosenProbabilityWithoutNoise?: number;
}

/**
 * Influence by occlusion: for each Piece of the Context, the drop in the chosen Token's
 * probability when that Piece is removed. Results arrive one Piece at a time from
 * background-priority requests, so a generation is never kept waiting. The words nearest the
 * chosen Token come first, since they usually weigh most and sit where the visitor clicked;
 * Noise blocks come last, nearest first. With Noise, one extra pass on the Context without
 * any Noise runs first: it is short, and it gives the headline "with vs without Noise".
 * Probabilities are the model's own (temperature 1), whatever temperature picked the Token.
 * Aborting `signal` ends the iteration with the abort reason.
 *
 * @example
 * for await (const result of measureInfluence(model, { context, chosen, pieces: wordPieces }, signal)) shade(result);
 */
export async function* measureInfluence(
  model: Model,
  request: InfluenceRequest,
  signal?: AbortSignal,
): AsyncIterable<PieceInfluence> {
  const ids = request.context.map((token) => token.id);
  const probabilityWithout = async (removed: readonly Piece[]): Promise<number> => {
    const kept = ids.filter((_, i) => !removed.some((piece) => i >= piece.start && i < piece.end));
    const logits = await model.nextTokenLogits(kept, signal, "background");
    signal?.throwIfAborted();
    return probabilityOf(request.chosen, logits);
  };
  const pieces = measurementOrder(request.pieces(request.context));
  const noise = pieces.filter((piece) => piece.noiseBlock !== undefined);
  const chosenProbability = await probabilityWithout([]);
  const withoutNoise = noise.length > 0 && noise.length < pieces.length ? await probabilityWithout(noise) : undefined;
  for (const piece of pieces) {
    const influence = chosenProbability - (await probabilityWithout([piece]));
    yield {
      piece,
      influence,
      chosenProbability,
      ...(withoutNoise !== undefined && { chosenProbabilityWithoutNoise: withoutNoise }),
    };
  }
}

/** The Pieces nearest the chosen Token first, with Noise blocks after every other Piece. */
function measurementOrder(pieces: readonly Piece[]): Piece[] {
  const isNoise = (piece: Piece): number => (piece.noiseBlock === undefined ? 0 : 1);
  return [...pieces].sort((a, b) => isNoise(a) - isNoise(b) || b.start - a.start);
}

/** The softmax probability of Token `id`, in one pass over a vocabulary of ~150k logits. */
function probabilityOf(id: TokenId, logits: Float32Array): number {
  const target = logits[id];
  if (target === undefined) throw new Error(`expected a Token id below ${logits.length}, got ${id}`);
  if (target === -Infinity) return 0;
  const largest = logits.reduce((max, logit) => Math.max(max, logit), -Infinity);
  let total = 0;
  for (const logit of logits) total += Math.exp(logit - largest);
  return Math.exp(target - largest) / total;
}
