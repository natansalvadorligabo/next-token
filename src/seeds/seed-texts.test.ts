import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../preferences/language";
import { defaultSeedText } from "./seed-texts";

describe("default seed text", () => {
  it("is written in the visitor's language", () => {
    expect(defaultSeedText("en")).toMatch(/\bthe\b/i);
    expect(defaultSeedText("pt-BR")).toMatch(/\b(o|a|de)\b/i);
  });

  it("ends without trailing space, so the model continues the last word", () => {
    for (const language of LANGUAGES) {
      expect(defaultSeedText(language)).toBe(defaultSeedText(language).trimEnd());
    }
  });
});
