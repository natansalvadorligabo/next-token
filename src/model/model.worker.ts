/// <reference lib="webworker" />
/**
 * The real Model port adapter: Transformers.js in a Web Worker, on WebGPU
 * with a WASM fallback. It drives forward passes itself, with the KV cache,
 * so every Generation step and Forced token is visible to the app.
 *
 * Two priorities share the model: `next` (generation) always goes first;
 * `probability` (Influence) runs in the gaps, one chunk at a time.
 */
import {
  AutoModelForCausalLM,
  AutoTokenizer,
  DynamicCache,
  type PreTrainedModel,
  type PreTrainedTokenizer,
  Tensor,
  env,
} from '@huggingface/transformers';
import type { Backend, Candidate } from '../domain/modelPort';
import type { ModelEntry } from './catalog';
import type { WorkerRequest, WorkerResponse } from './protocol';

env.allowLocalModels = false;

const CHUNK = 128;

type Priority = 'high' | 'low';

class Aborted extends Error {}

/** One forward pass at a time; waiting generation passes jump the queue. */
class PriorityLock {
  private busy = false;
  private waiting: { priority: Priority; resolve: () => void }[] = [];

  acquire(priority: Priority): Promise<void> {
    if (!this.busy) {
      this.busy = true;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiting.push({ priority, resolve }));
  }

  release(): void {
    const i = this.waiting.findIndex((w) => w.priority === 'high');
    const next = i >= 0 ? this.waiting.splice(i, 1)[0] : this.waiting.shift();
    if (next) next.resolve();
    else this.busy = false;
  }
}

interface KV {
  ids: number[];
  cache: DynamicCache | null;
  logits: Float32Array | null;
}

const lock = new PriorityLock();
const cancelled = new Set<number>();

let tokenizer: PreTrainedTokenizer | null = null;
let model: PreTrainedModel | null = null;
let bos: number[] = [];
let special = new Set<number>();
let keepsOneLogit = false;
let loading: Promise<void> | null = null;

let main: KV = { ids: [], cache: null, logits: null };
let checkpoint: KV = { ids: [], cache: null, logits: null };

const post = (msg: WorkerResponse) => self.postMessage(msg);

function ensureNotCancelled(reqId: number) {
  if (cancelled.has(reqId)) throw new Aborted();
}

async function disposeKV(kv: KV) {
  await kv.cache?.dispose();
  kv.cache = null;
  kv.ids = [];
  kv.logits = null;
}

function lastRow(logits: Tensor): Float32Array {
  const t = logits.type === 'float32' ? logits : logits.to('float32');
  const [, len, vocab] = t.dims;
  const data = t.data as Float32Array;
  return data.slice((len - 1) * vocab, len * vocab);
}

function presentToPast(out: Record<string, Tensor>): Record<string, Tensor> {
  const pkv: Record<string, Tensor> = {};
  for (const name in out) {
    if (name.startsWith('present')) pkv[name.replace('present', 'past_key_values')] = out[name];
  }
  return pkv;
}

/**
 * Feed `ids[from:]` into the model, continuing from `past` (whose Tokens are
 * `ids[0:from]`). Returns a new cache; `past` is left untouched when
 * `keepPast` is set (so a checkpoint can be reused), otherwise it is updated.
 */
async function feed(
  ids: number[],
  from: number,
  past: DynamicCache | null,
  priority: Priority,
  reqId: number,
  keepPast: boolean,
): Promise<{ cache: DynamicCache | null; logits: Float32Array }> {
  let cache = past;
  let owned = !keepPast;
  let logits: Float32Array | null = null;
  for (let pos = from; pos < ids.length; pos += CHUNK) {
    const chunk = ids.slice(pos, pos + CHUNK);
    await lock.acquire(priority);
    try {
      ensureNotCancelled(reqId);
      const total = pos + chunk.length;
      const inputs: Record<string, unknown> = {
        input_ids: new Tensor('int64', BigInt64Array.from(chunk, BigInt), [1, chunk.length]),
        attention_mask: new Tensor('int64', new BigInt64Array(total).fill(1n), [1, total]),
        past_key_values: cache,
      };
      if (keepsOneLogit) inputs.num_logits_to_keep = new Tensor('int64', [1n], []);
      const out = (await model!.forward(inputs)) as Record<string, Tensor>;
      const pkv = presentToPast(out);
      if (cache && owned) cache.update(pkv);
      else {
        cache = new DynamicCache(pkv);
        owned = true;
      }
      if (total === ids.length) logits = lastRow(out.logits);
      if (out.logits.location === 'gpu-buffer') out.logits.dispose();
    } catch (e) {
      if (owned && cache && cache !== past) await cache.dispose();
      throw e;
    } finally {
      lock.release();
    }
  }
  if (!logits) throw new Error('Empty context');
  return { cache, logits };
}

function isPrefix(prefix: number[], ids: number[]): boolean {
  if (prefix.length > ids.length) return false;
  for (let i = 0; i < prefix.length; i++) if (prefix[i] !== ids[i]) return false;
  return true;
}

function topCandidates(logits: Float32Array, k: number): Candidate[] {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i++) if (logits[i] > max) max = logits[i];
  let sum = 0;
  for (let i = 0; i < logits.length; i++) sum += Math.exp(logits[i] - max);
  const logZ = max + Math.log(sum);
  const top: { id: number; logit: number }[] = [];
  for (let i = 0; i < logits.length; i++) {
    const v = logits[i];
    if (top.length === k && v <= top[k - 1].logit) continue;
    if (special.has(i) || !Number.isFinite(v)) continue;
    let j = top.length < k ? top.length : k - 1;
    if (top.length < k) top.push({ id: i, logit: v });
    while (j > 0 && top[j - 1].logit < v) {
      top[j] = top[j - 1];
      j--;
    }
    top[j] = { id: i, logit: v };
  }
  return top.map(({ id, logit }) => ({
    id,
    logit,
    prob: Math.exp(logit - logZ),
    text: tokenizer!.decode([id], { skip_special_tokens: false }),
  }));
}

function probabilityOf(logits: Float32Array, id: number): number {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i++) if (logits[i] > max) max = logits[i];
  let sum = 0;
  for (let i = 0; i < logits.length; i++) sum += Math.exp(logits[i] - max);
  return Math.exp(logits[id] - max) / sum;
}

/** Last-position logits for a Context, reusing the generation KV cache when it is a prefix. */
async function generationLogits(context: number[], reqId: number): Promise<Float32Array> {
  const ids = [...bos, ...context];
  if (main.logits && main.ids.length === ids.length && isPrefix(main.ids, ids)) return main.logits;
  if (!main.cache || !isPrefix(main.ids, ids) || main.ids.length === 0) await disposeKV(main);
  try {
    const { cache, logits } = await feed(ids, main.ids.length, main.cache, 'high', reqId, false);
    main = { ids, cache, logits };
    return logits;
  } catch (e) {
    // The cache may hold part of this Context now: start over next time.
    await disposeKV(main);
    throw e;
  }
}

async function backgroundProbability(context: number[], tokenId: number, keepPrefix: number | undefined, reqId: number) {
  const ids = [...bos, ...context];
  let past: DynamicCache | null = null;
  let from = 0;
  if (keepPrefix && keepPrefix > 0) {
    const prefix = ids.slice(0, bos.length + keepPrefix);
    if (!(checkpoint.cache && checkpoint.ids.length === prefix.length && isPrefix(checkpoint.ids, prefix))) {
      await disposeKV(checkpoint);
      try {
        const built = await feed(prefix, 0, null, 'low', reqId, false);
        checkpoint = { ids: prefix, cache: built.cache, logits: built.logits };
      } catch (e) {
        await disposeKV(checkpoint);
        throw e;
      }
    }
    if (prefix.length === ids.length) return probabilityOf(checkpoint.logits!, tokenId);
    past = checkpoint.cache;
    from = prefix.length;
  }
  const { cache, logits } = await feed(ids, from, past, 'low', reqId, true);
  if (cache && cache !== past) await cache.dispose();
  return probabilityOf(logits, tokenId);
}

async function detectWebGPU(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function load(entry: ModelEntry, reqId: number) {
  const started = performance.now();
  await disposeKV(main);
  await disposeKV(checkpoint);
  if (model) await model.dispose();
  model = null;
  tokenizer = null;

  const progress_callback = (info: { status: string; loaded?: number; total?: number }) => {
    if (info.status === 'progress_total' && info.total) {
      post({
        type: 'progress',
        reqId,
        progress: { phase: 'download', progress: (info.loaded ?? 0) / info.total, loadedBytes: info.loaded, totalBytes: info.total },
      });
    }
  };

  tokenizer = await AutoTokenizer.from_pretrained(entry.repo, { progress_callback });
  bos = tokenizer.encode('', { add_special_tokens: true });
  special = new Set(tokenizer.all_special_ids);

  let backend: Backend = (await detectWebGPU()) ? 'webgpu' : 'wasm';
  const fromPretrained = (device: Backend) =>
    AutoModelForCausalLM.from_pretrained(entry.repo, {
      device: device as 'webgpu' | 'wasm',
      dtype: (device === 'webgpu' ? entry.dtype.webgpu : entry.dtype.wasm) as 'q4f16',
      progress_callback,
    });
  try {
    model = await fromPretrained(backend);
  } catch (e) {
    if (backend !== 'webgpu') throw e;
    console.warn('WebGPU load failed, falling back to WASM', e);
    backend = 'wasm';
    model = await fromPretrained(backend);
  }
  const session = (model as unknown as { sessions: Record<string, { inputNames: string[] }> }).sessions.model;
  keepsOneLogit = !!session?.inputNames.includes('num_logits_to_keep');

  // Warm up: compile shaders and allocate buffers with a short forward pass.
  post({ type: 'progress', reqId, progress: { phase: 'warmup', progress: 0 } });
  await generationLogits(tokenizer.encode('Hello, world', { add_special_tokens: false }), reqId);
  await disposeKV(main);
  post({ type: 'progress', reqId, progress: { phase: 'warmup', progress: 1 } });
  post({ type: 'loaded', reqId, backend, loadMs: performance.now() - started });
}

async function handle(msg: WorkerRequest) {
  if (msg.type === 'cancel') {
    cancelled.add(msg.reqId);
    return;
  }
  const { reqId } = msg;
  try {
    if (msg.type === 'load') {
      loading = load(msg.model, reqId);
      await loading;
      return;
    }
    await loading;
    if (!tokenizer || !model) throw new Error('No model loaded');
    switch (msg.type) {
      case 'tokenize': {
        const ids = tokenizer.encode(msg.text, { add_special_tokens: false });
        const tokens = ids.map((id) => ({ id, text: tokenizer!.decode([id], { skip_special_tokens: false }) }));
        post({ type: 'tokens', reqId, tokens });
        break;
      }
      case 'next': {
        const logits = await generationLogits(msg.context, reqId);
        post({ type: 'candidates', reqId, candidates: topCandidates(logits, msg.topK) });
        break;
      }
      case 'probability': {
        const prob = await backgroundProbability(msg.context, msg.tokenId, msg.keepPrefix, reqId);
        post({ type: 'probability', reqId, prob });
        break;
      }
    }
  } catch (e) {
    post({
      type: 'error',
      reqId,
      message: e instanceof Error ? e.message : String(e),
      aborted: e instanceof Aborted,
    });
  } finally {
    cancelled.delete(reqId);
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  void handle(event.data);
};
