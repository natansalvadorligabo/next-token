import type { PreferenceStore } from "./preference-store";

export const LANGUAGES = ["en", "pt-BR"] as const;
export type Language = (typeof LANGUAGES)[number];

const LANGUAGE_KEY = "next-token:language";

function isLanguage(value: string | null): value is Language {
  return LANGUAGES.some((language) => language === value);
}

function languageFromBrowser(browserLanguages: readonly string[]): Language {
  const prefersPortuguese = browserLanguages.some((tag) => tag.toLowerCase().startsWith("pt"));
  return prefersPortuguese ? "pt-BR" : "en";
}

/**
 * The interface language: the visitor's remembered choice, otherwise derived from the browser.
 *
 * @example currentLanguage(store, navigator.languages)
 */
export function currentLanguage(
  store: PreferenceStore,
  browserLanguages: readonly string[],
): Language {
  const chosen = store.read(LANGUAGE_KEY);
  return isLanguage(chosen) ? chosen : languageFromBrowser(browserLanguages);
}

/**
 * Remembers the visitor's language choice for later visits.
 *
 * @example chooseLanguage(store, "pt-BR");
 */
export function chooseLanguage(store: PreferenceStore, language: Language): void {
  store.write(LANGUAGE_KEY, language);
}
