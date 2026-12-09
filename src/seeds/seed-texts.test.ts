import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../preferences/language";
import { defaultSeedText, seedChoiceText, seedText, seedTexts, type SeedChoice } from "./seed-texts";

describe("default seed text", () => {
  it("is written in the visitor's language", () => {
    expect(defaultSeedText("en")).toMatch(/\bthe\b/i);
    expect(defaultSeedText("pt-BR")).toMatch(/\b(o|a|de)\b/i);
  });

  it("is the first seed text offered", () => {
    for (const language of LANGUAGES) {
      expect(defaultSeedText(language)).toBe(seedTexts(language)[0]?.text);
    }
  });
});

describe("seed texts", () => {
  it("offers 3 to 4 seed texts per language", () => {
    for (const language of LANGUAGES) {
      expect(seedTexts(language).length).toBeGreaterThanOrEqual(3);
      expect(seedTexts(language).length).toBeLessThanOrEqual(4);
    }
  });

  // Noise is prepared per seed id and language, so every language needs the same ids.
  it("offers the same seed ids, in the same order, in every language", () => {
    const idsIn = (language: (typeof LANGUAGES)[number]): string[] => seedTexts(language).map((seed) => seed.id);
    expect(idsIn("pt-BR")).toEqual(idsIn("en"));
    expect(new Set(idsIn("en")).size).toBe(idsIn("en").length);
  });

  it("gives every seed a title and text that end without trailing space, so the model continues the last word", () => {
    for (const language of LANGUAGES) {
      for (const seed of seedTexts(language)) {
        expect(seed.title, seed.id).not.toBe("");
        expect(seed.text, seed.id).toBe(seed.text.trim());
      }
    }
  });

  it("looks a seed text up by id, so switching language keeps the chosen seed", () => {
    expect(seedText("en", "lighthouse")).toMatch(/lighthouse/);
    expect(seedText("pt-BR", "lighthouse")).toMatch(/faroleiro/);
  });

  it("rejects an unknown seed id, naming it", () => {
    expect(() => seedText("en", "nope")).toThrow(/"nope"/);
  });
});

describe("seed choice", () => {
  it("a ready seed follows the language, so switching language switches its text", () => {
    const lighthouse: SeedChoice = { kind: "ready", id: "lighthouse" };

    expect(seedChoiceText(lighthouse, "en")).toMatch(/lighthouse keeper/);
    expect(seedChoiceText(lighthouse, "pt-BR")).toMatch(/velho faroleiro/);
  });

  it("the visitor's own text stays as written in every language", () => {
    const own: SeedChoice = { kind: "own", text: "Once upon a time" };

    expect(seedChoiceText(own, "pt-BR")).toBe("Once upon a time");
  });
});
