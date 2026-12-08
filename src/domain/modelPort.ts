/**
 * The Model port: the only way the app talks to a language model.
 *
 * Behind it sit the real Transformers.js adapter (in a Web Worker) and a
 * deterministic fake model used by the tests. Everything above it — the
 * Generation session, Influence, the context meter and sound — is tested
 * against the fake.
 */

/** A Token as the model sees it: its vocabulary id and its text. */
export interface Token {
  id: number;
  text: string;
}

/** A Token the model considered at a Generation step. */
export interface Candidate extends Token {
  /** Raw score from the model. Used to re-apply temperature. */
  logit: number;
  /** The model's own probability for this Token (temperature 1, whole vocabulary). */
  prob: number;
}

export type Backend = 'webgpu' | 'wasm' | 'fake';

export interface LoadProgress {
  phase: 'download' | 'warmup';
  /** 0..1 */
  progress: number;
  loadedBytes?: number;
  totalBytes?: number;
}

export interface LoadResult {
  backend: Backend;
  loadMs: number;
}

export interface ModelSpec {
  id: string;
}

export interface CallOptions {
  signal?: AbortSignal;
}

export interface ProbabilityOptions extends CallOptions {
  /**
   * Hint: the first `keepPrefix` Tokens of this Context will recur in the
   * next calls, so an adapter may keep their KV cache and reuse it.
   */
  keepPrefix?: number;
}

export interface ModelPort {
  /** Download (or read from cache) and warm up a model, reporting progress. */
  load(model: ModelSpec, onProgress?: (p: LoadProgress) => void, opts?: CallOptions): Promise<LoadResult>;
  /** Split text into Tokens (no special tokens). */
  tokenize(text: string, opts?: CallOptions): Promise<Token[]>;
  /**
   * The next-token distribution for a Context: the top `topK` Candidates,
   * sorted by probability, highest first. Runs at generation priority.
   */
  next(context: readonly number[], topK: number, opts?: CallOptions): Promise<Candidate[]>;
  /**
   * The probability of one Token following a Context. Runs at background
   * priority: it must never hold up `next`.
   */
  probability(context: readonly number[], tokenId: number, opts?: ProbabilityOptions): Promise<number>;
}

export class AbortError extends Error {
  constructor() {
    super('Aborted');
    this.name = 'AbortError';
  }
}

export function isAbortError(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError';
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AbortError();
}
