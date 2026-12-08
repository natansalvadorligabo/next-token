import { describe, expect, it } from "vitest";
import { InMemoryPreferenceStore } from "./in-memory-preference-store";
import { chooseLanguage, currentLanguage } from "./language";

describe("language", () => {
  it("starts in Portuguese (BR) for a browser set to any Portuguese variant", () => {
    const store = new InMemoryPreferenceStore();

    expect(currentLanguage(store, ["pt-BR", "en"])).toBe("pt-BR");
    expect(currentLanguage(store, ["pt"])).toBe("pt-BR");
  });

  it("starts in English for any other browser language", () => {
    const store = new InMemoryPreferenceStore();

    expect(currentLanguage(store, ["fr-FR", "de"])).toBe("en");
    expect(currentLanguage(store, [])).toBe("en");
  });

  it("remembers the visitor's choice over the browser language", () => {
    const store = new InMemoryPreferenceStore();

    chooseLanguage(store, "en");

    expect(currentLanguage(store, ["pt-BR"])).toBe("en");
  });
});
