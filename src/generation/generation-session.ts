import type { Model, Token } from "../model/model";
import { mostLikelyTokens } from "./next-token-distribution";

/** How many Candidates each Generation step keeps for display. */
const CANDIDATE_COUNT = 10;

/** A Token the model considered at a Generation step, with its probability. */
export interface Candidate {
  readonly token: Token;
  readonly probability: number;
}

/** One round in which the model looked at the whole Context and picked one Token. */
export interface GenerationStep {
  readonly chosen: Candidate;
  /** The most likely Candidates, most likely first. */
  readonly candidates: readonly Candidate[];
}

/**
 * What a session tells its subscribers (UI, sound).
 * A generation starts, then has one `step` per Token appended, then ends with
 * `finished` (all steps ran) or `stopped` (the signal was aborted).
 */
export type GenerationEvent =
  | { readonly type: "started" }
  | { readonly type: "step"; readonly step: GenerationStep }
  | { readonly type: "finished" }
  | { readonly type: "stopped" };

export type GenerationListener = (event: GenerationEvent) => void;

/**
 * Owns the Context and the history of Generation steps, and runs steps against a Model.
 *
 * @example
 * const session = await GenerationSession.start(model, "The sky is");
 * await session.generate(1);
 */
export class GenerationSession {
  private readonly tokens: Token[];
  private readonly history: GenerationStep[] = [];
  private readonly listeners = new Set<GenerationListener>();

  private constructor(
    private readonly model: Model,
    seed: readonly Token[],
  ) {
    this.tokens = [...seed];
  }

  /**
   * A session whose Context is the tokenized seed text.
   *
   * @example const session = await GenerationSession.start(model, seedText("en"));
   */
  static async start(model: Model, seedText: string): Promise<GenerationSession> {
    return new GenerationSession(model, await model.tokenize(seedText));
  }

  /** Everything the model sees: the seed Tokens followed by every generated Token. */
  get context(): readonly Token[] {
    return this.tokens;
  }

  /** Every Generation step so far, oldest first. */
  get steps(): readonly GenerationStep[] {
    return this.history;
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
      this.tokens.map((token) => token.id),
      signal,
    );
    const ranked = mostLikelyTokens(logits, CANDIDATE_COUNT);
    const texts = await this.model.tokenTexts(ranked.map((entry) => entry.id));
    const candidates = ranked.map((entry, i) => ({
      token: { id: entry.id, text: texts[i] ?? "" },
      probability: entry.probability,
    }));
    const chosen = candidates[0];
    if (!chosen) throw new Error("expected the model to give some Token a probability, got none");
    signal?.throwIfAborted();
    const step = { chosen, candidates };
    this.tokens.push(chosen.token);
    this.history.push(step);
    this.emit({ type: "step", step });
  }
}
