import { describe, expect, it } from "vitest";
import type { Token } from "../model/model";
import { wordPieces } from "./pieces";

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
