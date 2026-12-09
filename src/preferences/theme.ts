import type { PreferenceStore } from "./preference-store";

export type Theme = "light" | "dark";

const THEME_KEY = "next-token:theme";

function isTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark";
}

/**
 * The theme to show: the visitor's remembered choice, or the system theme if there is none.
 *
 * @example currentTheme(store, matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
 */
export function currentTheme(store: PreferenceStore, systemTheme: Theme): Theme {
  const chosen = store.read(THEME_KEY);
  return isTheme(chosen) ? chosen : systemTheme;
}

/**
 * Switches to the opposite of the current theme, remembers it, and returns it.
 *
 * @example const theme = toggleTheme(store, "light"); // "dark", remembered for the next visit
 */
export function toggleTheme(store: PreferenceStore, systemTheme: Theme): Theme {
  const next: Theme = currentTheme(store, systemTheme) === "dark" ? "light" : "dark";
  store.write(THEME_KEY, next);
  return next;
}
