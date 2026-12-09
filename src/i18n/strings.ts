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
  "model.title": "Model",
  "model.hint":
    "Models from different providers all write the same way: one token at a time. Each one downloads once, then loads from your browser's cache. Switching keeps your seed text.",
  "model.choose": "Choose a model",
  "model.downloadSize": "download",
  "mobile.title": "On a phone or tablet, the model waits for you",
  "mobile.body":
    "It hasn't started downloading, to spare your mobile data. It runs slower here than on a computer, and older devices may not manage it. Once downloaded, it stays in your browser's cache. You can pick a lighter model below first.",
  "mobile.load": "Load model",
  "seed.title": "Seed text",
  "seed.choose": "Choose a seed text",
  "seed.edit": "Edit the seed text",
  "seed.hint": "Pick a seed text or write your own. Editing it starts the text over.",
  "context.title": "Context",
  "context.hint": "Each box is one token: the model reads word fragments, not whole words.",
  "knob.generate": "Click to generate the next token, or hold and drag away to generate more",
  "knob.stop": "Stop generating",
  "knob.countUnit": "tokens",
  "candidates.title": "Candidates",
  "candidates.empty": "Click the knob at the end of the text to generate one token, or hold it and drag away to generate several, and see the candidates the model considered.",
  "candidates.hint": "Click a generated token to see its step. Click a candidate to force it there instead.",
  "candidates.force": "Force this token here and regenerate the text after it",
  "candidates.forced": "Forced",
  "context.selectToken": "Show the candidates for this token",
  "contextBar.title": "Context window",
  "contextBar.tokens": "tokens",
  "temperature.title": "Temperature",
  "temperature.mostLikely": "Always the most likely",
  "temperature.creative": "Creative",
  "sound.mute": "Mute sound",
  "sound.unmute": "Turn sound on",
  "noise.add": "Add Noise",
  "noise.hint": "Adds ~1,000 tokens of unrelated text before the seed, to see how a noisy context changes the model's choices.",
  "noise.block": "Noise",
  "noise.tokens": "tokens",
  "noise.remove": "Remove this Noise block",
  "influence.note":
    "Influence approximates Attention: how much the choice changes if this word disappears (a whole sentence in a long context, a whole block for Noise)",
  "influence.label": "Influence",
  "influence.unit": "pts",
  "influence.noiseEffect": "The model's own probability for the chosen token (before temperature):",
  "influence.withNoise": "with Noise",
  "influence.withoutNoise": "without Noise",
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
  "model.title": "Modelo",
  "model.hint":
    "Modelos de empresas diferentes escrevem do mesmo jeito: um token por vez. Cada um é baixado uma vez e depois carrega do cache do navegador. Trocar de modelo mantém o seu texto inicial.",
  "model.choose": "Escolha um modelo",
  "model.downloadSize": "de download",
  "mobile.title": "No celular ou tablet, o modelo espera por você",
  "mobile.body":
    "O download ainda não começou, para poupar seus dados móveis. Aqui ele roda mais devagar do que num computador, e aparelhos mais antigos podem não dar conta. Depois de baixado, fica no cache do navegador. Se quiser, escolha antes um modelo mais leve abaixo.",
  "mobile.load": "Carregar modelo",
  "seed.title": "Texto inicial",
  "seed.choose": "Escolha um texto inicial",
  "seed.edit": "Edite o texto inicial",
  "seed.hint": "Escolha um texto inicial ou escreva o seu. Editar recomeça o texto.",
  "context.title": "Context",
  "context.hint": "Cada caixa é um token: o modelo lê pedaços de palavras, não palavras inteiras.",
  "knob.generate": "Clique para gerar o próximo token, ou segure e arraste para gerar mais",
  "knob.stop": "Parar a geração",
  "knob.countUnit": "tokens",
  "candidates.title": "Candidatos",
  "candidates.empty": "Clique no botão no fim do texto para gerar um token, ou segure e arraste para gerar vários, e veja os candidatos que o modelo considerou.",
  "candidates.hint": "Clique em um token gerado para ver o passo dele. Clique em um candidato para forçá-lo no lugar.",
  "candidates.force": "Forçar este token aqui e gerar de novo o texto depois dele",
  "candidates.forced": "Forçado",
  "context.selectToken": "Mostrar os candidatos deste token",
  "contextBar.title": "Janela de context",
  "contextBar.tokens": "tokens",
  "temperature.title": "Temperatura",
  "temperature.mostLikely": "Sempre o mais provável",
  "temperature.creative": "Criativo",
  "sound.mute": "Silenciar o som",
  "sound.unmute": "Ativar o som",
  "noise.add": "Adicionar ruído",
  "noise.hint": "Adiciona ~1.000 tokens de texto sem relação antes do texto inicial, para ver como um context ruidoso muda as escolhas do modelo.",
  "noise.block": "Ruído",
  "noise.tokens": "tokens",
  "noise.remove": "Remover este bloco de ruído",
  "influence.note":
    "Influência aproxima a atenção: o quanto a escolha muda se esta palavra sumir (uma frase inteira num context longo, um bloco inteiro de ruído)",
  "influence.label": "Influência",
  "influence.unit": "p.p.",
  "influence.noiseEffect": "Probabilidade que o próprio modelo dá ao token escolhido (antes da temperatura):",
  "influence.withNoise": "com ruído",
  "influence.withoutNoise": "sem ruído",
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
