/**
 * The Model port: the app's only way to talk to a language model, and its single test seam.
 * The real adapter runs Transformers.js in a Web Worker; tests use FakeModel.
 */

export type TokenId = number;

/** A Token: the model's id for it plus the text it stands for. */
export interface Token {
  readonly id: TokenId;
  readonly text: string;
}

export type Backend = "webgpu" | "wasm";

/**
 * Who a logits request is for. `generation` requests come first; `background` ones
 * (Influence) wait for the generation to go idle and leave its KV cache untouched.
 */
export type RequestPriority = "generation" | "background";

/** One report while a model loads; `fraction` runs from 0 to 1 within each stage. */
export type LoadProgress =
  | { readonly stage: "downloading"; readonly fraction: number }
  | { readonly stage: "warming-up" }
  | { readonly stage: "ready"; readonly backend: Backend };

export interface Model {
  /**
   * Downloads and warms up the model, reporting progress as it goes.
   * The last report is `ready`; aborting the signal stops the load.
   *
   * @example for await (const progress of model.load()) showProgress(progress);
   */
  load(signal?: AbortSignal): AsyncIterable<LoadProgress>;

  /**
   * Splits text into Tokens, without adding any special or template Tokens.
   *
   * @example const seed = await model.tokenize("The sky is");
   */
  tokenize(text: string): Promise<Token[]>;

  /**
   * The text of each Token id, in the same order.
   *
   * @example const [text] = await model.tokenTexts([chosenId]);
   */
  tokenTexts(ids: readonly TokenId[]): Promise<string[]>;

  /**
   * The raw next-token logits over the whole vocabulary for any sequence of Token ids.
   * Logits rather than probabilities, so callers can re-weight them (temperature).
   * Index i is the logit of Token id i. `priority` defaults to `generation`.
   *
   * @example const logits = await model.nextTokenLogits(context.map((token) => token.id), signal);
   */
  nextTokenLogits(context: readonly TokenId[], signal?: AbortSignal, priority?: RequestPriority): Promise<Float32Array>;

  /**
   * Frees the memory the model holds (weights and KV cache), e.g. before another model
   * loads. Requests still waiting fail, and the model can't be used afterwards.
   * Optional, so a model holding nothing worth freeing (a test fake) can leave it out.
   *
   * @example previousModel.dispose?.();
   */
  dispose?(): void;
}
