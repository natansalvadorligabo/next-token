import type { Language } from "../preferences/language";

// Technical terms (token, prompt, context) stay in English in both languages, per spec #1.
const EN = {
  "app.tagline": "Watch a real language model write, one token at a time.",
  "theme.toggle": "Toggle theme",
  "language.label": "Language",
  "model.downloading": "Downloading the model",
  "model.warmingUp": "Warming up the model",
  "model.ready": "Model ready",
  "model.wasmNotice": "WebGPU isn't available in this browser, so the model runs on the slower WASM engine.",
  "model.failed": "The model couldn't be loaded. Reload the page to try again.",
  "context.title": "Context",
  "knob.generate": "Click to generate the next token, or hold and drag away to generate more",
  "knob.stop": "Stop generating",
  "knob.countUnit": "tokens",
  "candidates.title": "Candidates",
  "candidates.empty": "Click the knob at the end of the text to generate one token, or hold it and drag away to generate several, and see the candidates the model considered.",
  "contextBar.title": "Context window",
  "contextBar.tokens": "tokens",
  "temperature.title": "Temperature",
  "temperature.mostLikely": "Always the most likely",
  "temperature.creative": "Creative",
} as const;

export type StringKey = keyof typeof EN;
type Dictionary = Record<StringKey, string>;

const PT_BR: Dictionary = {
  "app.tagline": "Veja um modelo de linguagem real escrever, um token por vez.",
  "theme.toggle": "Alternar tema",
  "language.label": "Idioma",
  "model.downloading": "Baixando o modelo",
  "model.warmingUp": "Aquecendo o modelo",
  "model.ready": "Modelo pronto",
  "model.wasmNotice": "WebGPU não está disponível neste navegador, então o modelo roda no motor WASM, mais lento.",
  "model.failed": "Não foi possível carregar o modelo. Recarregue a página para tentar de novo.",
  "context.title": "Context",
  "knob.generate": "Clique para gerar o próximo token, ou segure e arraste para gerar mais",
  "knob.stop": "Parar a geração",
  "knob.countUnit": "tokens",
  "candidates.title": "Candidatos",
  "candidates.empty": "Clique no botão no fim do texto para gerar um token, ou segure e arraste para gerar vários, e veja os candidatos que o modelo considerou.",
  "contextBar.title": "Janela de context",
  "contextBar.tokens": "tokens",
  "temperature.title": "Temperatura",
  "temperature.mostLikely": "Sempre o mais provável",
  "temperature.creative": "Criativo",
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
