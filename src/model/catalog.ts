export interface ModelEntry {
  /** Stable id used by the app. */
  id: string;
  provider: string;
  name: string;
  /** Hugging Face repository with the ONNX weights. */
  repo: string;
  /** Weights to use on WebGPU and on the WASM fallback. */
  dtype: { webgpu: string; wasm: string };
  /** Approximate download size in MB (WebGPU weights). */
  sizeMB: number;
  /** Context window in Tokens. */
  contextWindow: number;
}

export const MODELS: readonly ModelEntry[] = [
  {
    id: 'qwen3-0.6b',
    provider: 'Alibaba',
    name: 'Qwen3 0.6B',
    repo: 'onnx-community/Qwen3-0.6B-ONNX',
    dtype: { webgpu: 'q4f16', wasm: 'q4' },
    sizeMB: 570,
    contextWindow: 32_768,
  },
  {
    id: 'gemma3-1b',
    provider: 'Google',
    name: 'Gemma 3 1B',
    repo: 'onnx-community/gemma-3-1b-it-ONNX',
    dtype: { webgpu: 'q4f16', wasm: 'q4' },
    sizeMB: 760,
    contextWindow: 32_768,
  },
  {
    id: 'llama3.2-1b',
    provider: 'Meta',
    name: 'Llama 3.2 1B',
    repo: 'onnx-community/Llama-3.2-1B-Instruct-q4f16',
    dtype: { webgpu: 'q4f16', wasm: 'q4f16' },
    sizeMB: 1100,
    contextWindow: 131_072,
  },
];

/** The default model. Revisit after the speed check on the diagnostics view (≥20 Tokens/s). */
export const DEFAULT_MODEL_ID = 'qwen3-0.6b';

export function findModel(id: string): ModelEntry {
  return MODELS.find((m) => m.id === id) ?? MODELS.find((m) => m.id === DEFAULT_MODEL_ID)!;
}
