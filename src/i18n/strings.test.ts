import { describe, expect, it } from "vitest";
import { STRINGS, translate } from "./strings";

describe("interface strings", () => {
  it("returns the text for the given language", () => {
    expect(translate("en", "theme.toggle")).toBe("Toggle theme");
    expect(translate("pt-BR", "theme.toggle")).toBe("Alternar tema");
  });

  it("has a non-empty Portuguese (BR) text for every English string", () => {
    for (const key of Object.keys(STRINGS.en) as (keyof typeof STRINGS.en)[]) {
      expect(STRINGS["pt-BR"][key], key).not.toBe("");
    }
  });
});
