import { type ModelPort, type Token, throwIfAborted } from './modelPort';
import type { ContextUnit } from './session';

/** Up to this many words, Influence is measured per word; above it, per sentence. */
export const WORD_PIECE_LIMIT = 80;

/** A stretch of the Context whose Influence is measured by removing it. */
export interface Piece {
  /** Index of the first Token, counted over the whole Context. */
  start: number;
  /** Index one past the last Token. */
  end: number;
  kind: 'word' | 'sentence' | 'noise';
  text: string;
  noiseId?: number;
}

const SENTENCE_END = /[.!?…。]["'”’)\]]*\s*$/;

function startsWord(tokens: readonly Token[], i: number): boolean {
  if (i === 0) return true;
  return /^\s/.test(tokens[i].text) || /\s$/.test(tokens[i - 1].text);
}

/** Number of whitespace-separated words in a run of Tokens. */
export function countWords(tokens: readonly Token[]): number {
  let n = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].text.trim() === '') continue;
    if (startsWord(tokens, i) || n === 0) n++;
  }
  return n;
}

/**
 * Split the Context into pieces: words while it holds up to ~80 words,
 * sentences above that. Each Noise block is always a single piece.
 */
export function buildPieces(units: readonly ContextUnit[], wordLimit = WORD_PIECE_LIMIT): Piece[] {
  const totalWords = units.reduce((n, u) => n + countWords(u.tokens), 0);
  const mode: 'word' | 'sentence' = totalWords > wordLimit ? 'sentence' : 'word';
  const pieces: Piece[] = [];
  let offset = 0;
  for (const unit of units) {
    const tokens = unit.tokens;
    if (unit.kind === 'noise') {
      if (tokens.length > 0) {
        pieces.push({
          start: offset,
          end: offset + tokens.length,
          kind: 'noise',
          text: tokens.map((t) => t.text).join(''),
          noiseId: unit.noiseId,
        });
      }
    } else {
      let start = 0;
      const close = (end: number) => {
        if (end <= start) return;
        const text = tokens.slice(start, end).map((t) => t.text).join('');
        if (text.trim() !== '') pieces.push({ start: offset + start, end: offset + end, kind: mode, text });
        start = end;
      };
      for (let i = 0; i < tokens.length; i++) {
        if (mode === 'word') {
          if (i > start && startsWord(tokens, i)) close(i);
        } else if (i > start && (SENTENCE_END.test(tokens[i - 1].text) || tokens[i - 1].text.includes('\n'))) {
          close(i);
        }
      }
      close(tokens.length);
    }
    offset += tokens.length;
  }
  return pieces;
}

export type InfluenceEvent =
  | { type: 'base'; prob: number }
  | { type: 'withoutNoise'; prob: number }
  | { type: 'piece'; index: number; piece: Piece; probWithout: number; influence: number };

/**
 * Influence by occlusion: for each piece, how much the target Token's
 * probability drops when that piece is removed from the Context. Results are
 * yielded one by one, nearest pieces first, so the UI can fill in
 * progressively. Runs at background priority through the Model port.
 */
export async function* computeInfluence(
  port: ModelPort,
  context: readonly number[],
  targetId: number,
  pieces: readonly Piece[],
  signal?: AbortSignal,
): AsyncGenerator<InfluenceEvent> {
  const base = await port.probability(context, targetId, { signal });
  throwIfAborted(signal);
  yield { type: 'base', prob: base };

  const noisePieces = pieces.filter((p) => p.kind === 'noise');
  if (noisePieces.length > 0) {
    const without = removeRanges(context, noisePieces);
    const prob = await port.probability(without, targetId, { signal });
    throwIfAborted(signal);
    yield { type: 'withoutNoise', prob };
  }

  // Text after the last Noise block shares the Noise as a prefix: let the
  // adapter keep its KV cache instead of recomputing ~1,000 Tokens per piece.
  const noiseEnd = noisePieces.length > 0 ? noisePieces[noisePieces.length - 1].end : 0;
  const order = pieces.map((_, i) => i).reverse();
  for (const index of order) {
    const piece = pieces[index];
    const keepPrefix = piece.start >= noiseEnd && noiseEnd > 0 ? noiseEnd : undefined;
    const probWithout = await port.probability(removeRanges(context, [piece]), targetId, { signal, keepPrefix });
    throwIfAborted(signal);
    yield { type: 'piece', index, piece, probWithout, influence: base - probWithout };
  }
}

function removeRanges(context: readonly number[], ranges: readonly { start: number; end: number }[]): number[] {
  return context.filter((_, i) => !ranges.some((r) => i >= r.start && i < r.end));
}
