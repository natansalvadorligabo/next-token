import { Emitter } from './emitter';
import { type Candidate, type ModelPort, type Token, isAbortError } from './modelPort';
import { sampleIndex } from './sampling';

/** One round in which the model looked at the whole Context and picked one Token. */
export interface GenerationStep {
  index: number;
  /** Candidates the model considered, sorted by probability, highest first. */
  candidates: Candidate[];
  chosen: Token;
  /** The model's own probability for the chosen Token. */
  chosenProb: number;
  /** True when the visitor picked this Token in place of the model's choice. */
  forced: boolean;
  /** Temperature used when the Token was sampled. */
  temperature: number;
}

export interface NoiseBlock {
  id: number;
  text: string;
  tokens: Token[];
}

/** A run of the Context, for Influence and rendering. */
export type ContextUnit =
  | { kind: 'noise'; noiseId: number; tokens: Token[] }
  | { kind: 'text'; tokens: Token[] };

export interface SessionEvents extends Record<string, unknown> {
  /** The Context changed in a way other than appending a step (seed, Noise, Forced token, reset). */
  change: undefined;
  /** A new Generation step was appended. */
  step: GenerationStep;
  /** Generation started (true) or finished (false). */
  running: boolean;
}

export interface SessionOptions {
  topK?: number;
  temperature?: number;
  random?: () => number;
}

/**
 * The Generation session owns the Context (Noise blocks, seed, generated
 * Tokens) and the history of Generation steps. It drives the Model port one
 * step at a time, samples at the chosen temperature, and regenerates from a
 * Forced token. The UI and sound layers subscribe to its events.
 */
export class GenerationSession extends Emitter<SessionEvents> {
  readonly topK: number;
  temperature: number;
  private random: () => number;

  private _seedText = '';
  private _seedTokens: Token[] = [];
  private _noise: NoiseBlock[] = [];
  private _steps: GenerationStep[] = [];
  private nextNoiseId = 1;

  private controller: AbortController | null = null;
  private loop: Promise<void> | null = null;
  private version = 0;

  constructor(private port: ModelPort, opts: SessionOptions = {}) {
    super();
    this.topK = opts.topK ?? 40;
    this.temperature = opts.temperature ?? 0.7;
    this.random = opts.random ?? Math.random;
  }

  get seedText(): string {
    return this._seedText;
  }
  get seedTokens(): readonly Token[] {
    return this._seedTokens;
  }
  get noise(): readonly NoiseBlock[] {
    return this._noise;
  }
  get steps(): readonly GenerationStep[] {
    return this._steps;
  }
  get isRunning(): boolean {
    return this.loop !== null;
  }

  /** The full Context: Noise blocks, then the seed, then every generated Token. */
  get contextIds(): number[] {
    return this.contextIdsBefore(this._steps.length);
  }

  get contextLength(): number {
    return this._noise.reduce((n, b) => n + b.tokens.length, 0) + this._seedTokens.length + this._steps.length;
  }

  /** The Context the model saw at a given Generation step. */
  contextIdsBefore(stepIndex: number, opts: { withoutNoise?: boolean } = {}): number[] {
    const ids: number[] = [];
    if (!opts.withoutNoise) for (const b of this._noise) for (const t of b.tokens) ids.push(t.id);
    for (const t of this._seedTokens) ids.push(t.id);
    for (let i = 0; i < stepIndex && i < this._steps.length; i++) ids.push(this._steps[i].chosen.id);
    return ids;
  }

  /** The Context before a step, as Noise blocks and one text run. */
  unitsBefore(stepIndex: number): ContextUnit[] {
    const units: ContextUnit[] = this._noise.map((b) => ({ kind: 'noise' as const, noiseId: b.id, tokens: b.tokens }));
    const text = [...this._seedTokens, ...this._steps.slice(0, stepIndex).map((s) => s.chosen)];
    units.push({ kind: 'text', tokens: text });
    return units;
  }

  /** Replace the seed text. Resets the generated text. */
  async setSeed(text: string): Promise<void> {
    await this.stop();
    const v = ++this.version;
    const tokens = await this.port.tokenize(text);
    if (v !== this.version) return;
    this._seedText = text;
    this._seedTokens = tokens;
    this._steps = [];
    this.emit('change', undefined);
  }

  /** Re-tokenize the seed and Noise (after switching models). Resets the generated text. */
  async retokenize(): Promise<void> {
    await this.stop();
    const v = ++this.version;
    const seed = await this.port.tokenize(this._seedText);
    const noise = await Promise.all(this._noise.map(async (b) => ({ ...b, tokens: await this.port.tokenize(b.text) })));
    if (v !== this.version) return;
    this._seedTokens = seed;
    this._noise = noise;
    this._steps = [];
    this.emit('change', undefined);
  }

  /** Add a block of Noise in front of the seed. The generated text is kept. */
  async addNoise(text: string, tokens?: Token[]): Promise<NoiseBlock> {
    await this.stop();
    const block: NoiseBlock = { id: this.nextNoiseId++, text, tokens: tokens ?? (await this.port.tokenize(text)) };
    this._noise = [...this._noise, block];
    this.emit('change', undefined);
    return block;
  }

  async removeNoise(id: number): Promise<void> {
    await this.stop();
    this._noise = this._noise.filter((b) => b.id !== id);
    this.emit('change', undefined);
  }

  async clearNoise(): Promise<void> {
    await this.stop();
    if (this._noise.length === 0) return;
    this._noise = [];
    this.emit('change', undefined);
  }

  /**
   * Generate up to `count` Tokens, one Generation step at a time. Each step
   * is yielded (and emitted) as soon as it is produced. Stopping keeps the
   * Tokens produced so far.
   */
  async *generate(count: number, signal?: AbortSignal): AsyncGenerator<GenerationStep> {
    if (this.loop) throw new Error('Generation already running');
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    if (signal?.aborted) controller.abort();
    this.controller = controller;
    let done!: () => void;
    this.loop = new Promise<void>((r) => (done = r));
    this.emit('running', true);
    try {
      for (let i = 0; i < count && !controller.signal.aborted; i++) {
        const step = await this.nextStep(controller.signal);
        if (!step) break;
        yield step;
      }
    } finally {
      signal?.removeEventListener('abort', onAbort);
      this.controller = null;
      this.loop = null;
      done();
      this.emit('running', false);
    }
  }

  /** Generate `count` Tokens and resolve with the steps produced. */
  async run(count: number, signal?: AbortSignal): Promise<GenerationStep[]> {
    const produced: GenerationStep[] = [];
    for await (const step of this.generate(count, signal)) produced.push(step);
    return produced;
  }

  /** Stop a running generation. Resolves once it has fully stopped. */
  async stop(): Promise<void> {
    if (!this.loop) return;
    this.controller?.abort();
    await this.loop;
  }

  /**
   * Make a Candidate a Forced token at a past step: it replaces the model's
   * choice there, and the text after it is regenerated from that point.
   */
  async force(stepIndex: number, tokenId: number, signal?: AbortSignal): Promise<GenerationStep[]> {
    await this.stop();
    const step = this._steps[stepIndex];
    if (!step) throw new Error(`No Generation step ${stepIndex}`);
    const candidate = step.candidates.find((c) => c.id === tokenId);
    if (!candidate) throw new Error(`Token ${tokenId} is not a Candidate at step ${stepIndex}`);
    const regenerate = this._steps.length - stepIndex - 1;
    this.version++;
    this._steps = [
      ...this._steps.slice(0, stepIndex),
      {
        ...step,
        chosen: { id: candidate.id, text: candidate.text },
        chosenProb: candidate.prob,
        forced: true,
      },
    ];
    this.emit('change', undefined);
    return this.run(regenerate, signal);
  }

  private async nextStep(signal: AbortSignal): Promise<GenerationStep | null> {
    const version = this.version;
    let candidates: Candidate[];
    try {
      candidates = await this.port.next(this.contextIds, this.topK, { signal });
    } catch (e) {
      if (isAbortError(e)) return null;
      throw e;
    }
    if (signal.aborted || version !== this.version || candidates.length === 0) return null;
    const temperature = this.temperature;
    const chosen = candidates[sampleIndex(candidates, temperature, this.random)];
    const step: GenerationStep = {
      index: this._steps.length,
      candidates,
      chosen: { id: chosen.id, text: chosen.text },
      chosenProb: chosen.prob,
      forced: false,
      temperature,
    };
    this._steps = [...this._steps, step];
    this.emit('step', step);
    return step;
  }
}
