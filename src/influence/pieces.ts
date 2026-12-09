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
  /** For a Piece that is a whole Noise block, that block's id. */
  readonly noiseBlock?: number;
}

/** How a Context is cut into Pieces: `wordPieces`, or `influencePieces` for a Context that may be long or hold Noise. */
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

/** Above this many words, Influence groups the Context by sentence, so it needs fewer passes. */
const MOST_WORDS_FOR_WORD_PIECES = 80;

/** A Noise block as Influence needs it: its id and its Tokens, which sit at the Context's start. */
export interface NoiseBlockTokens {
  readonly id: number;
  readonly tokens: readonly Token[];
}

/**
 * The strategy for a Context whose first Tokens are `noiseBlocks`, in order: each Noise block
 * is one Piece, and the rest is cut into words while the whole Context (Noise included) has
 * up to ~80 words, or into sentences above that, so a long Context needs few passes.
 *
 * @example measureInfluence(model, { context, chosen, pieces: influencePieces(session.noiseBlocks) });
 */
export function influencePieces(noiseBlocks: readonly NoiseBlockTokens[]): PieceStrategy {
  return (context) => {
    const pieces: Piece[] = [];
    let start = 0;
    for (const block of noiseBlocks) {
      const end = start + block.tokens.length;
      pieces.push({ start, end, text: joinedText(context.slice(start, end)), noiseBlock: block.id });
      start = end;
    }
    const offset = start;
    const words = wordPieces(context.slice(offset)).map((word) => ({
      ...word,
      start: word.start + offset,
      end: word.end + offset,
    }));
    const wordCount = wordPieces(context).length;
    return [...pieces, ...(wordCount > MOST_WORDS_FOR_WORD_PIECES ? sentencesOf(words) : words)];
  };
}

/** A sentence ends after terminal punctuation, maybe followed by closing quotes or brackets. */
const SENTENCE_END = /[.!?…]["'”’)\]]*\s*$/;

/** Joins consecutive words into sentences; a line break also starts a new sentence. */
function sentencesOf(words: readonly Piece[]): Piece[] {
  const sentences: { start: number; end: number; text: string }[] = [];
  words.forEach((word, i) => {
    const current = sentences.at(-1);
    const startsSentence = !current || SENTENCE_END.test(words[i - 1]!.text) || word.text.startsWith("\n");
    if (startsSentence) {
      sentences.push({ start: word.start, end: word.end, text: word.text });
      return;
    }
    current.end = word.end;
    current.text += word.text;
  });
  return sentences;
}

function joinedText(tokens: readonly Token[]): string {
  return tokens.map((token) => token.text).join("");
}
