/// <reference lib="webworker" />
/**
 * The real model, running Transformers.js in a Web Worker. This is the only file
 * that imports the library. It drives the forward passes itself, keeping the KV cache
 * between calls, instead of using `generate()`, so every Generation step is visible.
 */
import {
  AutoModelForCausalLM,
  AutoTokenizer,
  DynamicCache,
  Tensor,
  type DataType,
  type PreTrainedModel,
  type PreTrainedTokenizer,
  type ProgressInfo,
} from "@huggingface/transformers";
import type { Backend, LoadProgress, Token, TokenId } from "./model";
import type { ModelEntry } from "./model-list";
import { RequestScheduler } from "./request-scheduler";
import type { ModelRequest, WorkerReply, WorkerRequest } from "./worker-protocol";

declare const self: DedicatedWorkerGlobalScope;

/**
 * Tokens per forward pass when reading a long Context. The exported graphs have no
 * `num_logits_to_keep` input, so a pass returns logits for every Token it reads
 * (~0.5 MB each for Gemma); chunking keeps that bounded.
 */
const PREFILL_CHUNK = 64;

interface LoadedModel {
  readonly tokenizer: PreTrainedTokenizer;
  readonly model: PreTrainedModel;
  /** Tokens the model expects before any text (BOS for Gemma and Llama), kept out of the visible Context. */
  readonly prefix: readonly TokenId[];
}

/** Where the model runs and which weights it needs there. */
interface Placement {
  readonly backend: Backend;
  readonly dtype: DataType;
}

let loaded: LoadedModel | undefined;
let cache: DynamicCache | undefined;
/** The Token ids (prefix included) whose keys and values are in `cache`. */
let cachedIds: TokenId[] = [];
/** Logits after the last Token in `cachedIds`. */
let lastLogits: Float32Array | undefined;

// One forward pass at a time, generation first: background work (Influence) runs chunk by
// chunk, and a generation request that arrives meanwhile cuts in before the next chunk.
const scheduler = new RequestScheduler();
self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.kind === "cancel") return scheduler.cancel(request.requestId);
  void answer(request.requestId, schedule(request));
});

function schedule(request: ModelRequest): Promise<unknown> {
  if (request.kind === "next-token-logits" && request.priority === "background") {
    return scheduler.background(request.requestId, logitsWithoutCache(request.context));
  }
  return scheduler.generation(request.requestId, () => handle(request));
}

async function answer(requestId: number, value: Promise<unknown>): Promise<void> {
  try {
    const result = await value;
    const transfer = result instanceof Float32Array ? [result.buffer] : [];
    reply({ requestId, kind: "done", value: result }, transfer);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    reply({ requestId, kind: "failed", message });
  }
}

function handle(request: ModelRequest): Promise<unknown> {
  switch (request.kind) {
    case "load":
      return load(request.entry, (progress) =>
        reply({ requestId: request.requestId, kind: "progress", progress }),
      );
    case "tokenize":
      return Promise.resolve(tokenize(request.text));
    case "token-texts":
      return Promise.resolve(request.ids.map((id) => tokenText(id)));
    case "next-token-logits":
      return nextTokenLogits(request.context);
  }
}

function reply(message: WorkerReply, transfer: Transferable[] = []): void {
  self.postMessage(message, transfer);
}

async function load(entry: ModelEntry, report: (progress: LoadProgress) => void): Promise<void> {
  report({ stage: "downloading", fraction: 0 });
  const onDownload = (info: ProgressInfo): void => {
    if (info.status === "progress_total") report({ stage: "downloading", fraction: info.progress / 100 });
  };
  await clearCache();
  await loaded?.model.dispose();
  const tokenizer = await AutoTokenizer.from_pretrained(entry.repository);
  const { model, backend } = await loadWeights(entry, onDownload);
  loaded = { tokenizer, model, prefix: tokenizer.encode("", { add_special_tokens: true }) };
  report({ stage: "warming-up" });
  await nextTokenLogits(tokenize("Hello").map((token) => token.id)); // Compiles the GPU shaders.
  await clearCache();
  report({ stage: "ready", backend });
}

/** Loads on WebGPU when the browser has it, falling back to WASM if that fails. */
async function loadWeights(
  entry: ModelEntry,
  onDownload: (info: ProgressInfo) => void,
): Promise<{ model: PreTrainedModel; backend: Backend }> {
  const placement = await choosePlacement(entry);
  const load = ({ backend, dtype }: Placement): Promise<PreTrainedModel> =>
    AutoModelForCausalLM.from_pretrained(entry.repository, {
      device: backend,
      dtype,
      progress_callback: onDownload,
    });
  try {
    return { model: await load(placement), backend: placement.backend };
  } catch (error) {
    if (placement.backend === "wasm") throw error;
    const fallback: Placement = { backend: "wasm", dtype: entry.weights.wasm as DataType };
    return { model: await load(fallback), backend: "wasm" };
  }
}

// Weight names come from model-list.ts, which stays free of the library, hence the casts.
async function choosePlacement(entry: ModelEntry): Promise<Placement> {
  const gpu = (navigator as WorkerNavigator & { gpu?: GpuLike }).gpu;
  const adapter = await gpu?.requestAdapter().catch(() => null);
  if (!adapter) return { backend: "wasm", dtype: entry.weights.wasm as DataType };
  const hasFp16 = adapter.features.has("shader-f16");
  const dtype = hasFp16 ? entry.weights.webgpu : entry.weights.webgpuWithoutFp16;
  return { backend: "webgpu", dtype: dtype as DataType };
}

/** The slice of the WebGPU API used here; the DOM typings in use don't include WebGPU. */
interface GpuLike {
  requestAdapter(): Promise<{ readonly features: ReadonlySet<string> } | null>;
}

function loadedModel(): LoadedModel {
  if (!loaded) throw new Error("expected the model to be loaded first, but load() has not finished");
  return loaded;
}

function tokenize(text: string): Token[] {
  const ids = loadedModel().tokenizer.encode(text, { add_special_tokens: false });
  return ids.map((id) => ({ id, text: tokenText(id) }));
}

// A Token that is part of a multi-byte character (some emoji) decodes to U+FFFD on its own.
function tokenText(id: TokenId): string {
  return loadedModel().tokenizer.decode([id], {
    skip_special_tokens: false,
    clean_up_tokenization_spaces: false,
  });
}

/**
 * Reads only the Tokens not already in the KV cache. When the Context no longer extends
 * the cached one (a Forced token, a removed piece), the cache is rebuilt from scratch,
 * since cached tensors live on the GPU and can't be truncated.
 */
async function nextTokenLogits(context: readonly TokenId[]): Promise<Float32Array> {
  const ids = [...loadedModel().prefix, ...context];
  if (ids.length === 0) throw new Error("expected a Context of at least one Token, got none");
  if (!extendsCache(ids)) await clearCache();
  for (let start = cachedIds.length; start < ids.length; start += PREFILL_CHUNK) {
    await read(ids.slice(start, start + PREFILL_CHUNK));
  }
  if (!lastLogits) throw new Error(`expected logits after reading ${ids.length} Tokens, got none`);
  return lastLogits.slice(); // A copy, since the original is transferred to the page.
}

function extendsCache(ids: readonly TokenId[]): boolean {
  return cachedIds.length <= ids.length && cachedIds.every((id, i) => ids[i] === id);
}

/** One forward pass over `newIds`, extending the generation's KV cache. */
async function read(newIds: readonly TokenId[]): Promise<void> {
  const pass = await forward(newIds, cachedIds.length, cache);
  if (cache) cache.update(pass.entries); // Disposes the replaced GPU tensors.
  else cache = new DynamicCache(pass.entries);
  cachedIds = [...cachedIds, ...newIds];
  lastLogits = pass.logits;
}

/**
 * Logits for a Context read from scratch into a throwaway cache (an Influence occlusion,
 * #12). The generation's KV cache is left as it was, so the next generation step stays a
 * single-Token pass instead of rereading the whole Context. Yields after each chunk, so the
 * scheduler can run a generation request in between, or stop here if the page cancelled;
 * the scratch cache is freed either way.
 */
async function* logitsWithoutCache(context: readonly TokenId[]): AsyncGenerator<void, Float32Array> {
  const ids = [...loadedModel().prefix, ...context];
  if (ids.length === 0) throw new Error("expected a Context of at least one Token, got none");
  let scratch: DynamicCache | undefined;
  let logits: Float32Array | undefined;
  try {
    for (let start = 0; start < ids.length; start += PREFILL_CHUNK) {
      const pass = await forward(ids.slice(start, start + PREFILL_CHUNK), start, scratch);
      if (scratch) scratch.update(pass.entries);
      else scratch = new DynamicCache(pass.entries);
      logits = pass.logits;
      yield;
    }
  } finally {
    await scratch?.dispose();
  }
  if (!logits) throw new Error(`expected logits after reading ${ids.length} Tokens, got none`);
  return logits;
}

/** One forward pass over `newIds` after the `pastLength` Tokens held in `past`. */
async function forward(
  newIds: readonly TokenId[],
  pastLength: number,
  past: DynamicCache | undefined,
): Promise<{ entries: Record<string, Tensor>; logits: Float32Array }> {
  const total = pastLength + newIds.length;
  const outputs: Record<string, Tensor> = await loadedModel().model.forward({
    input_ids: new Tensor("int64", BigInt64Array.from(newIds, BigInt), [1, newIds.length]),
    attention_mask: new Tensor("int64", new BigInt64Array(total).fill(1n), [1, total]),
    past_key_values: past,
  });
  const entries: Record<string, Tensor> = {};
  for (const [name, tensor] of Object.entries(outputs)) {
    if (name.startsWith("present")) entries[name.replace("present", "past_key_values")] = tensor;
  }
  // .to("float32") because q4f16 models return fp16 logits.
  const logits = outputs.logits!.slice(null, -1, null).to("float32").data as Float32Array;
  return { entries, logits };
}

async function clearCache(): Promise<void> {
  await cache?.dispose();
  cache = undefined;
  cachedIds = [];
  lastLogits = undefined;
}
