import type { Language } from "../preferences/language";

// Kept apart from i18n/strings.ts: only the #diagnostics page uses these.
// Technical terms (token, backend, benchmark) stay in English in both languages, per spec #1.
const EN = {
  "diagnostics.title": "Diagnostics",
  "diagnostics.intro": "Checks how fast a model generates on this device. The model picked here is also the one the app loads.",
  "diagnostics.back": "Back to the app",
  "diagnostics.model": "Model",
  "diagnostics.backend": "Backend",
  "diagnostics.loadTime": "Load time",
  "diagnostics.firstToken": "Time to first token",
  "diagnostics.tokensPerSecond": "Tokens per second",
  "diagnostics.run": "Run benchmark",
  "diagnostics.running": "Running the benchmark…",
  "diagnostics.notRun": "Not run yet",
  "diagnostics.goalMet": "Meets the goal of 20 tokens per second",
  "diagnostics.goalMissed": "Below the goal of 20 tokens per second",
} as const;

export type DiagnosticsStringKey = keyof typeof EN;
type Dictionary = Record<DiagnosticsStringKey, string>;

const PT_BR: Dictionary = {
  "diagnostics.title": "Diagnóstico",
  "diagnostics.intro": "Verifica a velocidade com que um modelo gera neste dispositivo. O modelo escolhido aqui também é o que o app carrega.",
  "diagnostics.back": "Voltar ao app",
  "diagnostics.model": "Modelo",
  "diagnostics.backend": "Backend",
  "diagnostics.loadTime": "Tempo de carregamento",
  "diagnostics.firstToken": "Tempo até o primeiro token",
  "diagnostics.tokensPerSecond": "Tokens por segundo",
  "diagnostics.run": "Rodar benchmark",
  "diagnostics.running": "Rodando o benchmark…",
  "diagnostics.notRun": "Ainda não rodou",
  "diagnostics.goalMet": "Atinge a meta de 20 tokens por segundo",
  "diagnostics.goalMissed": "Abaixo da meta de 20 tokens por segundo",
};

export const DIAGNOSTICS_STRINGS: Record<Language, Dictionary> = { en: EN, "pt-BR": PT_BR };

/**
 * The diagnostics page's text for a key in the given language.
 *
 * @example diagnosticsText("pt-BR", "diagnostics.run") // "Rodar benchmark"
 */
export function diagnosticsText(language: Language, key: DiagnosticsStringKey): string {
  return DIAGNOSTICS_STRINGS[language][key];
}
