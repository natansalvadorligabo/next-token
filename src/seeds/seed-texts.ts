import type { Language } from "../preferences/language";

// No trailing space: the model's Tokens carry their own leading space, so a seed
// ending in a space pushes it towards odd Tokens.
const DEFAULT_SEED_TEXTS: Record<Language, string> = {
  en: "The old lighthouse keeper climbed the stairs every evening, and when he reached the top he",
  "pt-BR": "O velho faroleiro subia a escada todas as noites e, quando chegava ao topo,",
};

/**
 * The seed text the page opens with, in the visitor's language.
 *
 * @example defaultSeedText("pt-BR") // "O velho faroleiro subia ..."
 */
export function defaultSeedText(language: Language): string {
  return DEFAULT_SEED_TEXTS[language];
}
