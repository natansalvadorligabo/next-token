import { describe, expect, it } from "vitest";
import type { Token } from "../model/model";
import { influencePieces, wordPieces } from "./pieces";

function tokens(...texts: string[]): Token[] {
  return texts.map((text, id) => ({ id, text }));
}

describe("wordPieces", () => {
  it("starts a word at each Token that begins with a space, keeping word fragments together", () => {
    const pieces = wordPieces(tokens("The", " sk", "y", " is", " blue", "."));

    expect(pieces).toEqual([
      { start: 0, end: 1, text: "The" },
      { start: 1, end: 3, text: " sky" },
      { start: 3, end: 4, text: " is" },
      { start: 4, end: 6, text: " blue." },
    ]);
  });

  it("joins whitespace-only Tokens to the word that follows them", () => {
    const pieces = wordPieces(tokens("Hi", "\n", "there"));

    expect(pieces.map((piece) => piece.text)).toEqual(["Hi", "\nthere"]);
  });

  it("has no pieces for an empty Context", () => {
    expect(wordPieces([])).toEqual([]);
  });
});

describe("influencePieces", () => {
  /** `count` words, as Tokens " w0", " w1", ... */
  function words(count: number): string[] {
    return Array.from({ length: count }, (_, i) => ` w${i}`);
  }

  it("cuts a Context of up to 80 words into words", () => {
    const pieces = influencePieces([])(tokens(...words(79), " end", "."));

    expect(pieces).toHaveLength(80);
    expect(pieces.at(-1)?.text).toBe(" end.");
  });

  it("cuts a Context of more than 80 words into sentences", () => {
    const pieces = influencePieces([])(tokens(...words(40), ".", ...words(40), "!", " last", " one"));

    expect(pieces.map((piece) => [piece.start, piece.end])).toEqual([
      [0, 41],
      [41, 82],
      [82, 84],
    ]);
    expect(pieces[2]?.text).toBe(" last one");
  });

  it("starts a sentence at a line break", () => {
    const pieces = influencePieces([])(tokens(...words(81), "\n", " next"));

    expect(pieces.map((piece) => piece.text.startsWith("\n"))).toEqual([false, true]);
  });

  it("makes each Noise block one piece, whatever the grouping of the rest", () => {
    const context = tokens(" n0", " n1.", " n2", " The", " sky.");
    const noiseBlocks = [
      { id: 4, tokens: context.slice(0, 2) },
      { id: 7, tokens: context.slice(2, 3) },
    ];

    const pieces = influencePieces(noiseBlocks)(context);

    expect(pieces).toEqual([
      { start: 0, end: 2, text: " n0 n1.", noiseBlock: 4 },
      { start: 2, end: 3, text: " n2", noiseBlock: 7 },
      { start: 3, end: 4, text: " The" },
      { start: 4, end: 5, text: " sky." },
    ]);
  });

  it("counts the Noise's words toward the 80, so a Noise-heavy Context is cut into sentences", () => {
    const noise = tokens(...words(100));
    const context = [...noise, { id: 100, text: " The" }, { id: 101, text: " sky." }];

    const pieces = influencePieces([{ id: 1, tokens: noise }])(context);

    expect(pieces.map((piece) => piece.text)).toEqual([noise.map((token) => token.text).join(""), " The sky."]);
  });
});
