import { describe, expect, it } from "vitest";
import { InMemoryPreferenceStore } from "./in-memory-preference-store";
import { currentTheme, toggleTheme } from "./theme";

describe("theme", () => {
  it("follows the system theme when the visitor has not chosen one", () => {
    const store = new InMemoryPreferenceStore();

    expect(currentTheme(store, "dark")).toBe("dark");
    expect(currentTheme(store, "light")).toBe("light");
  });

  it("toggling switches to the opposite theme and remembers it over the system theme", () => {
    const store = new InMemoryPreferenceStore();

    expect(toggleTheme(store, "light")).toBe("dark");
    expect(currentTheme(store, "light")).toBe("dark");
    expect(toggleTheme(store, "light")).toBe("light");
    expect(currentTheme(store, "dark")).toBe("light");
  });

  it("ignores an unrecognised stored value and follows the system", () => {
    const store = new InMemoryPreferenceStore();
    store.write("next-token:theme", "purple");

    expect(currentTheme(store, "dark")).toBe("dark");
  });
});
