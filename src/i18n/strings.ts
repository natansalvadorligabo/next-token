import type { Language } from "../preferences/language";

// Technical terms (token, prompt, context) stay in English in both languages, per spec #1.
const EN = {
  "app.tagline": "Watch a real language model write, one token at a time.",
  "app.placeholder": "The model will appear here soon.",
  "theme.toggle": "Toggle theme",
  "language.label": "Language",
} as const;

export type StringKey = keyof typeof EN;
type Dictionary = Record<StringKey, string>;

const PT_BR: Dictionary = {
  "app.tagline": "Veja um modelo de linguagem real escrever, um token por vez.",
  "app.placeholder": "O modelo vai aparecer aqui em breve.",
  "theme.toggle": "Alternar tema",
  "language.label": "Idioma",
};

export const STRINGS: Record<Language, Dictionary> = { en: EN, "pt-BR": PT_BR };

/**
 * The interface text for a key in the given language.
 *
 * @example translate("pt-BR", "theme.toggle") // "Alternar tema"
 */
export function translate(language: Language, key: StringKey): string {
  return STRINGS[language][key];
}
