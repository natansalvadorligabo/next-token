import type { Token } from "../model/model";

/**
 * A run of consecutive Context Tokens that Influence removes as one unit:
 * Tokens `start` up to, but not including, `end`.
 */
export interface Piece {
  readonly start: number;
  readonly end: number;
  /** The Tokens' texts joined, as the visitor reads them. */
  readonly text: string;
}

/**
 * How a Context is cut into Pieces. Words today; sentences and Noise blocks for long
 * Contexts (#13) are another strategy with the same shape.
 */
export type PieceStrategy = (context: readonly Token[]) => Piece[];

/**
 * One Piece per word. A word starts at a Token that begins with whitespace, so word
 * fragments and trailing punctuation stay with their word, and whitespace-only Tokens
 * (line breaks) join the word after them.
 *
 * @example wordPieces(await model.tokenize("The sky is")) // [{ start: 0, end: 1, text: "The" }, ...]
 */
export const wordPieces: PieceStrategy = (context) => {
  const pieces: { start: number; end: number; text: string }[] = [];
  context.forEach((token, i) => {
    const current = pieces.at(-1);
    const startsWord = /^\s/.test(token.text) && /\S/.test(current?.text ?? "");
    if (!current || startsWord) {
      pieces.push({ start: i, end: i + 1, text: token.text });
      return;
    }
    current.end = i + 1;
    current.text += token.text;
  });
  return pieces;
};
