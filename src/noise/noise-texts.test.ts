import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../preferences/language";
import { seedTexts } from "../seeds/seed-texts";
import { noiseText } from "./noise-texts";

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

// About 1,000 Qwen Tokens. Measured with the Qwen3 tokenizer on these texts: English runs
// ~1.12 Tokens per word, Portuguese ~1.6, and every block came out at 950-1,060 Tokens.
const WORDS_PER_BLOCK = { en: { min: 820, max: 980 }, "pt-BR": { min: 570, max: 690 } } as const;

describe("noiseText", () => {
  for (const language of LANGUAGES) {
    for (const seed of seedTexts(language)) {
      it(`has a ~1,000-Token Noise block for the "${seed.id}" seed in ${language}`, () => {
        const words = wordCount(noiseText(language, { kind: "ready", id: seed.id }, 0));

        expect(words).toBeGreaterThanOrEqual(WORDS_PER_BLOCK[language].min);
        expect(words).toBeLessThanOrEqual(WORDS_PER_BLOCK[language].max);
      });
    }
  }

  it("gives each seed its own Noise", () => {
    const blocks = seedTexts("en").map((seed) => noiseText("en", { kind: "ready", id: seed.id }, 0));

    expect(new Set(blocks).size).toBe(blocks.length);
  });

  it("ends each block with a paragraph break, so the seed starts a new paragraph", () => {
    expect(noiseText("pt-BR", { kind: "ready", id: "recipe" }, 0)).toMatch(/[.!?]\n\n$/);
  });

  it("varies the text when more blocks are added, starting from the seed's own", () => {
    const recipe = { kind: "ready", id: "recipe" } as const;

    expect(noiseText("en", recipe, 1)).not.toBe(noiseText("en", recipe, 0));
    expect(noiseText("en", recipe, 4)).toBe(noiseText("en", recipe, 0));
  });

  it("gives the visitor's own text the first seed's Noise", () => {
    const own = noiseText("en", { kind: "own", text: "Hello" }, 0);

    expect(own).toBe(noiseText("en", { kind: "ready", id: seedTexts("en")[0]!.id }, 0));
  });

  it("refuses an unknown seed id", () => {
    expect(() => noiseText("en", { kind: "ready", id: "moon" }, 0)).toThrow('expected a seed id with Noise');
  });
});
