/** Which quantized weights to download, per backend (Transformers.js `dtype` names). */
export interface ModelWeights {
  /** WebGPU on a GPU with fp16 shaders (`shader-f16`): the smallest download. */
  readonly webgpu: string;
  readonly webgpuWithoutFp16: string;
  readonly wasm: string;
}

/** One model the visitor can pick. */
export interface ModelEntry {
  /** Hugging Face repository holding the ONNX weights. */
  readonly repository: string;
  /** The company behind the model, e.g. "Alibaba". */
  readonly provider: string;
  readonly displayName: string;
  /** Size of the WebGPU weights plus tokenizer, shown before the visitor chooses the model. */
  readonly downloadBytes: number;
  /** How many Tokens of Context the model can read. */
  readonly contextWindow: number;
  readonly weights: ModelWeights;
}

const MEGABYTE = 1_000_000;

export const QWEN3_0_6B: ModelEntry = {
  repository: "onnx-community/Qwen3-0.6B-ONNX",
  provider: "Alibaba",
  displayName: "Qwen3 0.6B",
  downloadBytes: 579 * MEGABYTE,
  // config.max_position_embeddings; tokenizer_config's 131072 overstates it.
  contextWindow: 40_960,
  weights: { webgpu: "q4f16", webgpuWithoutFp16: "q4", wasm: "q8" },
};

// On WASM, each model takes whichever of q4 and q8 is the smaller download for it.
export const GEMMA3_1B: ModelEntry = {
  repository: "onnx-community/gemma-3-1b-it-ONNX",
  provider: "Google",
  displayName: "Gemma 3 1B",
  downloadBytes: 784 * MEGABYTE,
  contextWindow: 32_768,
  weights: { webgpu: "q4f16", webgpuWithoutFp16: "q4", wasm: "q4" },
};

export const LLAMA3_2_1B: ModelEntry = {
  repository: "onnx-community/Llama-3.2-1B-Instruct-ONNX",
  provider: "Meta",
  displayName: "Llama 3.2 1B",
  downloadBytes: 1_101 * MEGABYTE,
  contextWindow: 131_072,
  weights: { webgpu: "q4f16", webgpuWithoutFp16: "q4", wasm: "q8" },
};

/** The lighter option for slow GPUs and phones (#4). */
export const GEMMA3_270M: ModelEntry = {
  repository: "onnx-community/gemma-3-270m-it-ONNX",
  provider: "Google",
  displayName: "Gemma 3 270M",
  downloadBytes: 293 * MEGABYTE,
  contextWindow: 32_768,
  weights: { webgpu: "q4f16", webgpuWithoutFp16: "q4", wasm: "q4" },
};

/** Every model the visitor can pick, in the order the picker shows them. */
export const MODELS: readonly ModelEntry[] = [QWEN3_0_6B, GEMMA3_1B, LLAMA3_2_1B, GEMMA3_270M];

/** The model the page preloads on open; kept after the speed diagnostics (#4). */
export const DEFAULT_MODEL: ModelEntry = QWEN3_0_6B;
