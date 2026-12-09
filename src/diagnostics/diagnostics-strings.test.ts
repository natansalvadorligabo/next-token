import { describe, expect, it } from "vitest";
import { DIAGNOSTICS_STRINGS, diagnosticsText } from "./diagnostics-strings";

describe("diagnostics strings", () => {
  it("returns the text for the given language", () => {
    expect(diagnosticsText("en", "diagnostics.title")).toBe("Diagnostics");
    expect(diagnosticsText("pt-BR", "diagnostics.title")).toBe("Diagnóstico");
  });

  it("has a non-empty Portuguese (BR) text for every English string", () => {
    for (const key of Object.keys(DIAGNOSTICS_STRINGS.en) as (keyof typeof DIAGNOSTICS_STRINGS.en)[]) {
      expect(DIAGNOSTICS_STRINGS["pt-BR"][key], key).not.toBe("");
    }
  });
});
