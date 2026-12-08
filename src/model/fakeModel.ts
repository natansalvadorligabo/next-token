import {
  type CallOptions,
  type Candidate,
  type LoadProgress,
  type LoadResult,
  type ModelPort,
  type ModelSpec,
  type Token,
  AbortError,
  throwIfAborted,
} from '../domain/modelPort';

export interface FakeModelOptions {
  /** Token texts always in the vocabulary (more are added as text is tokenized). */
  vocabulary?: string[];
  /** After a Token (trimmed, lower case), raise the score of these next Tokens. */
  bigrams?: Record<string, Record<string, number>>;
  /** When a word appears anywhere in the Context, raise the score of these next Tokens. */
  keywords?: Record<string, Record<string, number>>;
  /** Simulated time per call, in ms. */
  delayMs?: number;
}

const TOKEN_RE = /\s*[\p{L}\p{N}]+|\s*[^\s\p{L}\p{N}]|\s+/gu;

const norm = (s: string) => s.trim().toLowerCase();

/**
 * A deterministic fake model: a tiny vocabulary with fixed scores that can
 * depend on which Tokens are in the Context. Used by the tests, and by the
 * app with `?fake` for checking the interface without a download.
 */
export class FakeModel implements ModelPort {
  private ids = new Map<string, number>();
  private texts: string[] = [];
  private bigrams: Map<string, Record<string, number>>;
  private keywords: Map<string, Record<string, number>>;
  readonly delayMs: number;
  calls = { next: 0, probability: 0 };

  constructor(opts: FakeModelOptions = {}) {
    for (const t of opts.vocabulary ?? []) this.idFor(t);
    this.bigrams = new Map(Object.entries(opts.bigrams ?? {}).map(([k, v]) => [norm(k), v]));
    this.keywords = new Map(Object.entries(opts.keywords ?? {}).map(([k, v]) => [norm(k), v]));
    for (const table of [...this.bigrams.values(), ...this.keywords.values()]) {
      for (const t of Object.keys(table)) this.idFor(t);
    }
    this.delayMs = opts.delayMs ?? 0;
  }

  /** A fake model whose bigram scores come from counting a corpus. */
  static fromCorpus(corpus: string, opts: Omit<FakeModelOptions, 'bigrams'> = {}): FakeModel {
    const words = corpus.match(TOKEN_RE) ?? [];
    const bigrams: Record<string, Record<string, number>> = {};
    for (let i = 0; i + 1 < words.length; i++) {
      const a = norm(words[i]);
      const b = words[i + 1];
      if (b.trim() === '') continue;
      bigrams[a] ??= {};
      bigrams[a][b] = (bigrams[a][b] ?? 0) + 1;
    }
    for (const table of Object.values(bigrams)) {
      for (const k of Object.keys(table)) table[k] = 2.2 * Math.log(1 + table[k]) + 2;
    }
    return new FakeModel({ ...opts, vocabulary: [...(opts.vocabulary ?? []), ...words], bigrams });
  }

  private idFor(text: string): number {
    let id = this.ids.get(text);
    if (id === undefined) {
      id = this.texts.length;
      this.ids.set(text, id);
      this.texts.push(text);
    }
    return id;
  }

  textOf(id: number): string {
    return this.texts[id];
  }

  async load(_model: ModelSpec, onProgress?: (p: LoadProgress) => void, opts?: CallOptions): Promise<LoadResult> {
    for (const progress of [0, 0.5, 1]) {
      await this.wait(opts?.signal);
      onProgress?.({ phase: 'download', progress, loadedBytes: progress * 1e6, totalBytes: 1e6 });
    }
    onProgress?.({ phase: 'warmup', progress: 1 });
    return { backend: 'fake', loadMs: 3 * this.delayMs };
  }

  async tokenize(text: string): Promise<Token[]> {
    return (text.match(TOKEN_RE) ?? []).map((t) => ({ id: this.idFor(t), text: t }));
  }

  /** Scores for every Token in the vocabulary, given a Context. */
  private logits(context: readonly number[]): Float64Array {
    const out = new Float64Array(this.texts.length);
    const last = context.length > 0 ? norm(this.texts[context[context.length - 1]]) : '';
    const add = (table: Record<string, number> | undefined) => {
      if (!table) return;
      for (const [t, v] of Object.entries(table)) out[this.idFor(t)] += v;
    };
    add(this.bigrams.get(last));
    const seen = new Set(context.map((id) => norm(this.texts[id])));
    for (const [word, table] of this.keywords) if (seen.has(word)) add(table);
    return out;
  }

  private distribution(context: readonly number[]): Float64Array {
    const l = this.logits(context);
    const probs = new Float64Array(l.length);
    let max = -Infinity;
    for (const v of l) max = Math.max(max, v);
    let sum = 0;
    for (let i = 0; i < l.length; i++) sum += probs[i] = Math.exp(l[i] - max);
    for (let i = 0; i < l.length; i++) probs[i] /= sum;
    return probs;
  }

  async next(context: readonly number[], topK: number, opts?: CallOptions): Promise<Candidate[]> {
    this.calls.next++;
    await this.wait(opts?.signal);
    const l = this.logits(context);
    const p = this.distribution(context);
    return [...l.keys()]
      .filter((id) => this.texts[id].trim() !== '')
      .sort((a, b) => p[b] - p[a] || a - b)
      .slice(0, topK)
      .map((id) => ({ id, text: this.texts[id], logit: l[id], prob: p[id] }));
  }

  async probability(context: readonly number[], tokenId: number, opts?: CallOptions): Promise<number> {
    this.calls.probability++;
    await this.wait(opts?.signal);
    return this.distribution(context)[tokenId] ?? 0;
  }

  private wait(signal?: AbortSignal): Promise<void> {
    throwIfAborted(signal);
    if (this.delayMs <= 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, this.delayMs);
      const onAbort = () => {
        clearTimeout(t);
        reject(new AbortError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}
