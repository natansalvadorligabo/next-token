import { currentLanguage, type Language } from "./preferences/language";
import { LocalStoragePreferenceStore, type PreferenceStore } from "./preferences/preference-store";
import { currentTheme, type Theme } from "./preferences/theme";
import { showTheme } from "./ui/app-shell";

/** What every page (the app, #diagnostics) reads from the visitor's preferences on open. */
export interface PageStart {
  readonly store: PreferenceStore;
  /** The remembered language, or else the browser's. */
  readonly language: Language;
  /** The theme the system asks for right now. */
  readonly systemTheme: () => Theme;
}

/**
 * Reads the visitor's preferences and shows the page in their language and theme; without a
 * remembered theme, the page keeps following the system's as it changes.
 *
 * @example const { store, language } = startPage();
 */
export function startPage(): PageStart {
  const store = new LocalStoragePreferenceStore(window.localStorage);
  const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const systemTheme = (): Theme => (systemDarkQuery.matches ? "dark" : "light");
  const language = currentLanguage(store, navigator.languages);
  document.documentElement.lang = language;
  showTheme(currentTheme(store, systemTheme()));
  systemDarkQuery.addEventListener("change", () => showTheme(currentTheme(store, systemTheme())));
  return { store, language, systemTheme };
}
