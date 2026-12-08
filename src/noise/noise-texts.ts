import type { Language } from "../preferences/language";
import { seedTexts, type SeedChoice } from "../seeds/seed-texts";
import { NOISE_EN } from "./noise-en";
import { NOISE_PT_BR } from "./noise-pt-br";

const NOISE_TEXTS: Record<Language, Readonly<Record<string, string>>> = { en: NOISE_EN, "pt-BR": NOISE_PT_BR };

/**
 * The text of a Noise block (~1,000 Tokens of irrelevant prose) for a seed choice. The first
 * block is the seed's own Noise; later blocks take the other seeds' Noise in turn, so adding
 * several doesn't repeat one text. The visitor's own text starts from the first seed's Noise.
 *
 * @example await session.addNoise(noiseText("en", { kind: "ready", id: "recipe" }, session.noiseBlocks.length));
 */
export function noiseText(language: Language, choice: SeedChoice, blockIndex: number): string {
  const seedIds = seedTexts(language).map((seed) => seed.id);
  // The visitor's own text has no Noise of its own, so it borrows the first seed's.
  const seedId = choice.kind === "ready" ? choice.id : (seedIds[0] ?? "");
  const start = seedIds.indexOf(seedId);
  if (start === -1) throw new Error(`expected a seed id with Noise (${seedIds.join(", ")}), got "${seedId}"`);
  return noiseOfSeed(language, seedIds[(start + blockIndex) % seedIds.length] ?? "");
}

function noiseOfSeed(language: Language, seedId: string): string {
  const text = NOISE_TEXTS[language][seedId];
  if (text === undefined) throw new Error(`expected Noise for seed "${seedId}" in ${language}, found none`);
  return text;
}
