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

/** The model the page preloads on open. */
export const DEFAULT_MODEL: ModelEntry = QWEN3_0_6B;
