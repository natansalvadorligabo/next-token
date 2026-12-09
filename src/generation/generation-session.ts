import type { Model, Token } from "../model/model";
import { NextTokenDistribution } from "./next-token-distribution";
import { sampleByProbability, type RandomSource } from "./sampling";

/** How many Candidates each Generation step keeps for display. */
const CANDIDATE_COUNT = 10;

/** A Token the model considered at a Generation step, with its probability. */
export interface Candidate {
  readonly token: Token;
  /** The probability shown in its bar: at the temperature in use, so 1 or 0 at temperature 0. */
  readonly probability: number;
  /**
   * The model's own probability (temperature 1), whatever the temperature: its confidence,
   * which pitches the Token's sound.
   */
  readonly modelProbability: number;
}

/** One round in which the model looked at the whole Context and picked one Token. */
export interface GenerationStep {
  readonly chosen: Candidate;
  /** The most likely Candidates, most likely first. */
  readonly candidates: readonly Candidate[];
  /** True when `chosen` is a Forced token: the visitor picked it in place of the model's choice. */
  readonly forced?: boolean;
  /** The model's odds at this step, to show its Candidates at another temperature. */
  readonly distribution: NextTokenDistribution;
}

/**
 * `step` with its Candidates' probabilities at `temperature` (the slider moved): the same
 * Tokens in the same order, only their bars change. The model's own probabilities stay.
 *
 * @example view.showCandidates(stepAtTemperature(session.steps[i], session.currentTemperature));
 */
export function stepAtTemperature(step: GenerationStep, temperature: number): GenerationStep {
  const reweighted = (candidate: Candidate): Candidate => ({
    ...candidate,
    probability: step.distribution.probabilityOf(candidate.token.id, temperature),
  });
  return { ...step, chosen: reweighted(step.chosen), candidates: step.candidates.map(reweighted) };
}

/**
 * What a session tells its subscribers (UI, sound).
 * A generation starts, then has one `step` per Token appended, then ends with
 * `finished` (all steps ran) or `stopped` (the signal was aborted).
 * Forcing a Candidate is a generation too: `forced` comes right after `started`, once the
 * steps from `stepIndex` on have been replaced by the Forced token's step.
 */
export type GenerationEvent =
  | { readonly type: "started" }
  | { readonly type: "forced"; readonly stepIndex: number; readonly step: GenerationStep }
  | { readonly type: "step"; readonly step: GenerationStep }
  | { readonly type: "finished" }
  | { readonly type: "stopped" };

/**
 * Irrelevant text added to the Context to show Influence spreading thin. Blocks sit before the
 * seed: the model continues raw text, so anything after the seed would be what it continues.
 */
export interface NoiseBlock {
  /** Unique within its session, so the block can be removed (and counted as one Influence piece). */
  readonly id: number;
  readonly tokens: readonly Token[];
}

export type GenerationListener = (event: GenerationEvent) => void;

export interface GenerationOptions {
  /** How freely Tokens are picked: 0 always takes the top Candidate; higher flattens the odds. Default 0. */
  readonly temperature?: number;
  /** Where sampling draws its randomness. Default `Math.random`. */
  readonly random?: RandomSource;
}

/**
 * Owns the Context and the Generation steps taken so far, and runs steps against a Model.
 *
 * @example
 * const session = await GenerationSession.start(model, "The sky is");
 * await session.generate(1);
 */
export class GenerationSession {
  private readonly tokens: Token[];
  private readonly noise: NoiseBlock[] = [];
  private nextNoiseId = 1;
  readonly #steps: GenerationStep[] = [];
  private readonly listeners = new Set<GenerationListener>();

  private readonly random: RandomSource;
  private temperature: number;

  private constructor(
    private readonly model: Model,
    seed: readonly Token[],
    options: GenerationOptions,
  ) {
    this.tokens = [...seed];
    this.random = options.random ?? Math.random;
    this.temperature = validTemperature(options.temperature ?? 0);
  }

  /**
   * A session whose Context is the tokenized seed text.
   *
   * @example const session = await GenerationSession.start(model, seedText("en"));
   */
  static async start(model: Model, seedText: string, options: GenerationOptions = {}): Promise<GenerationSession> {
    return new GenerationSession(model, await model.tokenize(seedText), options);
  }

  /** Everything the model sees: the Noise blocks, then the seed Tokens, then every generated Token. */
  get context(): readonly Token[] {
    return [...this.noise.flatMap((block) => block.tokens), ...this.tokens];
  }

  /** The Noise blocks in the Context, oldest first. */
  get noiseBlocks(): readonly NoiseBlock[] {
    return this.noise;
  }

  /**
   * Tokenizes `text` and adds it to the Context as one Noise block, after any earlier blocks
   * and before the seed. The following Generation steps read it.
   *
   * @example const block = await session.addNoise(noiseText("en", "lighthouse"));
   */
  async addNoise(text: string): Promise<NoiseBlock> {
    const block = { id: this.nextNoiseId++, tokens: await this.model.tokenize(text) };
    this.noise.push(block);
    return block;
  }

  /**
   * Takes one Noise block out of the Context; the following Generation steps no longer read it.
   *
   * @example session.removeNoise(block.id);
   */
  removeNoise(id: number): void {
    const index = this.noise.findIndex((block) => block.id === id);
    if (index === -1) throw new Error(`expected the id of a Noise block in the Context, got ${id}`);
    this.noise.splice(index, 1);
  }

  /** Every Generation step so far, oldest first. */
  get steps(): readonly GenerationStep[] {
    return this.#steps;
  }

  /** How many Tokens the seed text was read into: the Context after the Noise and before the generated Tokens. */
  get seedLength(): number {
    return this.tokens.length - this.#steps.length;
  }

  /**
   * Sets how freely the following Generation steps pick: 0 always takes the top Candidate,
   * 1 keeps the model's own odds, higher flattens them. Steps already taken keep theirs.
   *
   * @example session.changeTemperature(0.7);
   */
  changeTemperature(temperature: number): void {
    this.temperature = validTemperature(temperature);
  }

  /** How freely the following Generation steps pick. */
  get currentTemperature(): number {
    return this.temperature;
  }

  /**
   * Calls `listener` with every event from now on; returns a function that unsubscribes it.
   *
   * @example const unsubscribe = session.subscribe((event) => render(event));
   */
  subscribe(listener: GenerationListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Runs `count` Generation steps, appending one Token to the Context per step.
   * Aborting `signal` stops after the current step without throwing; steps already
   * taken stay in the Context.
   *
   * @example await session.generate(1); // one knob click
   */
  async generate(count: number, signal?: AbortSignal): Promise<void> {
    this.emit({ type: "started" });
    await this.runSteps(count, signal);
  }

  /**
   * Makes `candidate` a Forced token at step `stepIndex`: it replaces the model's choice there,
   * every later Token is dropped, and as many Tokens as followed it are generated again from
   * the new Context. Aborting `signal` stops that regeneration, as in `generate`.
   *
   * @example await session.forceCandidate(2, session.steps[2].candidates[1], stop.signal);
   */
  async forceCandidate(stepIndex: number, candidate: Candidate, signal?: AbortSignal): Promise<void> {
    const replaced = this.stepAt(stepIndex);
    if (!replaced.candidates.some((entry) => entry.token.id === candidate.token.id)) {
      throw new Error(`expected one of the Candidates of step ${stepIndex}, got "${candidate.token.text}"`);
    }
    const followingCount = this.#steps.length - stepIndex - 1;
    const step: GenerationStep = { ...replaced, chosen: candidate, forced: true };
    this.tokens.splice(this.seedLength + stepIndex, Infinity, candidate.token);
    this.#steps.splice(stepIndex, Infinity, step);
    this.emit({ type: "started" });
    this.emit({ type: "forced", stepIndex, step });
    await this.runSteps(followingCount, signal);
  }

  private stepAt(stepIndex: number): GenerationStep {
    const step = this.#steps[stepIndex];
    if (!step) {
      throw new Error(`expected a Generation step from 0 to ${this.#steps.length - 1}, got ${stepIndex}`);
    }
    return step;
  }

  /** Runs up to `count` steps, then emits `finished`, or `stopped` if `signal` was aborted. */
  private async runSteps(count: number, signal?: AbortSignal): Promise<void> {
    try {
      for (let i = 0; i < count && !signal?.aborted; i++) await this.runStep(signal);
    } catch (error) {
      if (!signal?.aborted) throw error;
    }
    this.emit({ type: signal?.aborted ? "stopped" : "finished" });
  }

  private emit(event: GenerationEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private async runStep(signal?: AbortSignal): Promise<void> {
    const logits = await this.model.nextTokenLogits(
      this.context.map((token) => token.id),
      signal,
    );
    const distribution = NextTokenDistribution.fromLogits(logits);
    const ranked = distribution.mostLikely(CANDIDATE_COUNT, this.temperature);
    const texts = await this.model.tokenTexts(ranked.map((entry) => entry.id));
    const candidates = ranked.map((entry, i) => ({
      token: { id: entry.id, text: texts[i] ?? "" },
      probability: entry.probability,
      modelProbability: distribution.probabilityOf(entry.id, 1),
    }));
    if (candidates.length === 0) throw new Error("expected the model to give some Token a probability, got none");
    // Draw only among the shown Candidates (top-k), so the pick is always a bar the visitor
    // can see, and a high temperature can't reach the ~150k-entry tail of unlikely Tokens.
    const chosen = sampleByProbability(candidates, this.random);
    signal?.throwIfAborted();
    const step = { chosen, candidates, distribution };
    this.tokens.push(chosen.token);
    this.#steps.push(step);
    this.emit({ type: "step", step });
  }
}

function validTemperature(temperature: number): number {
  if (!(temperature >= 0 && Number.isFinite(temperature))) {
    throw new Error(`expected a temperature of 0 or more, got ${temperature}`);
  }
  return temperature;
}
