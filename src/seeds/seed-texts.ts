import type { Language } from "../preferences/language";

/** A ready text the visitor can start the Context from. */
export interface SeedText {
  /** Stable across languages and releases: Noise blocks are prepared per seed id and language. */
  readonly id: string;
  /** Short name shown on the seed picker. */
  readonly title: string;
  readonly text: string;
}

// No trailing space: the model's Tokens carry their own leading space, so a seed
// ending in a space pushes it towards odd Tokens.
// Each seed shows a different kind of next-token choice: an open story, a list with an
// obvious pattern, a routine with a few likely words, and a fact the model is sure of.
const SEED_TEXTS: Record<Language, readonly SeedText[]> = {
  en: [
    {
      id: "lighthouse",
      title: "Lighthouse",
      text: "The old lighthouse keeper climbed the stairs every evening, and when he reached the top he",
    },
    {
      id: "recipe",
      title: "Recipe",
      text: "To make a simple tomato sauce, first warm some olive oil in a pan, then add the",
    },
    {
      id: "rainy-morning",
      title: "Rainy morning",
      text: "Every morning before work, Ana looks out of the window. Today the sky was dark and grey, so she decided to",
    },
    {
      id: "capitals",
      title: "Capitals",
      text: "The capital of France is Paris, the capital of Japan is Tokyo, and the capital of Italy is",
    },
  ],
  "pt-BR": [
    {
      id: "lighthouse",
      title: "Farol",
      text: "O velho faroleiro subia a escada todas as noites e, quando chegava ao topo,",
    },
    {
      id: "recipe",
      title: "Receita",
      text: "Para fazer um molho de tomate simples, primeiro aqueça um pouco de azeite na panela e depois coloque o",
    },
    {
      id: "rainy-morning",
      title: "Manhã de chuva",
      text: "Toda manhã, antes do trabalho, Ana olha pela janela. Hoje o céu estava escuro e cinzento, então ela decidiu",
    },
    {
      id: "capitals",
      title: "Capitais",
      text: "A capital da França é Paris, a capital do Japão é Tóquio e a capital da Itália é",
    },
  ],
};

/**
 * Every ready seed text in the visitor's language, the default one first.
 *
 * @example seedTexts("en").map((seed) => seed.title) // ["Lighthouse", "Recipe", ...]
 */
export function seedTexts(language: Language): readonly SeedText[] {
  return SEED_TEXTS[language];
}

/**
 * The text of one seed in the given language.
 *
 * @example seedText("pt-BR", "lighthouse") // "O velho faroleiro subia ..."
 */
export function seedText(language: Language, id: string): string {
  const seed = SEED_TEXTS[language].find((entry) => entry.id === id);
  if (!seed) {
    const known = SEED_TEXTS[language].map((entry) => entry.id).join(", ");
    throw new Error(`expected a seed id (${known}), got "${id}"`);
  }
  return seed.text;
}

/** What the Context starts from: one of the ready seed texts, or text the visitor wrote. */
export type SeedChoice = { readonly kind: "ready"; readonly id: string } | { readonly kind: "own"; readonly text: string };

/**
 * The text of a seed choice in the given language: a ready seed follows the language,
 * the visitor's own text stays as written.
 *
 * @example seedChoiceText({ kind: "ready", id: "recipe" }, "pt-BR") // "Para fazer um molho ..."
 */
export function seedChoiceText(choice: SeedChoice, language: Language): string {
  return choice.kind === "ready" ? seedText(language, choice.id) : choice.text;
}

/**
 * The seed text the page opens with, in the visitor's language.
 *
 * @example defaultSeedText("pt-BR") // "O velho faroleiro subia ..."
 */
export function defaultSeedText(language: Language): string {
  const [first] = SEED_TEXTS[language];
  if (!first) throw new Error(`expected at least one seed text for "${language}", got none`);
  return first.text;
}
