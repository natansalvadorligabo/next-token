import { describe, expect, it } from "vitest";
import type { Token } from "../model/model";
import { visibleTokenRuns, visibleTokens } from "./visible-tokens";

const tokens = (...texts: string[]): Token[] => texts.map((text, id) => ({ id, text }));

describe("visible tokens", () => {
  it("shows one piece per Token when every Token is whole text", () => {
    expect(visibleTokens(tokens("The", " sky", " is"), "The sky is")).toEqual(["The", " sky", " is"]);
  });

  it("merges the Tokens of one multi-Token character into one piece, recovered from the source text", () => {
    const pizza = tokens("I", " love", " �", "�", " pizza");

    expect(visibleTokens(pizza, "I love 🍕 pizza")).toEqual(["I", " love", " 🍕", " pizza"]);
  });

  it("recovers a split character at the end of the text", () => {
    expect(visibleTokens(tokens("Hi", " �", "�"), "Hi 🍕")).toEqual(["Hi", " 🍕"]);
  });

  it("without a source text, shows a split character as one replacement mark", () => {
    expect(visibleTokens(tokens("Hi", " �", "�", "!"))).toEqual(["Hi", " �", "!"]);
  });

  it("says how many Tokens each piece stands for", () => {
    const runs = visibleTokenRuns(tokens("I", " �", "�", "�", "!"), "I 🍕!");

    expect(runs).toEqual([
      { text: "I", tokenCount: 1 },
      { text: " 🍕", tokenCount: 3 },
      { text: "!", tokenCount: 1 },
    ]);
  });
});
