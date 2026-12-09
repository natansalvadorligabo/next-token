import type { LoadProgress, Model, RequestPriority, Token, TokenId } from "../model/model";

/** Waits one turn of the event loop, so a generation's next request can arrive first. */
const nextTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * A Model that puts generation first. Generation requests pass straight through.
 * A background request (Influence) waits until no generation request is running, and
 * then one more turn of the event loop, since a generation asks for its next step right
 * after the last one ends; background requests run one at a time, so at most one
 * forward pass ever stands between a new generation request and the model.
 *
 * @example const model = new PrioritizedModel(new WorkerModel(worker, DEFAULT_MODEL));
 */
export class PrioritizedModel implements Model {
  private generationRequests = 0;
  private wakeIdle: (() => void)[] = [];
  /** The background request now at the model, so the next one waits for it. */
  private backgroundTurn: Promise<void> = Promise.resolve();

  constructor(private readonly inner: Model) {}

  load(signal?: AbortSignal): AsyncIterable<LoadProgress> {
    return this.inner.load(signal);
  }

  dispose(): void {
    this.inner.dispose?.();
  }

  tokenize(text: string): Promise<Token[]> {
    return this.forGeneration(() => this.inner.tokenize(text));
  }

  tokenTexts(ids: readonly TokenId[]): Promise<string[]> {
    return this.forGeneration(() => this.inner.tokenTexts(ids));
  }

  nextTokenLogits(
    context: readonly TokenId[],
    signal?: AbortSignal,
    priority: RequestPriority = "generation",
  ): Promise<Float32Array> {
    if (priority === "generation") return this.forGeneration(() => this.inner.nextTokenLogits(context, signal));
    const turn = this.backgroundTurn.then(() => this.inBackground(context, signal));
    this.backgroundTurn = turn.then(
      () => undefined,
      () => undefined,
    );
    return turn;
  }

  private async forGeneration<T>(request: () => Promise<T>): Promise<T> {
    this.generationRequests++;
    try {
      return await request();
    } finally {
      this.generationRequests--;
      if (this.generationRequests === 0) this.wakeIdle.splice(0).forEach((wake) => wake());
    }
  }

  private async inBackground(context: readonly TokenId[], signal?: AbortSignal): Promise<Float32Array> {
    await this.untilGenerationIdle(signal);
    signal?.throwIfAborted();
    // Not given the signal: the model finishes the pass anyway, and the next background
    // request must wait for that, so the abort is honoured only once it has.
    const logits = await this.inner.nextTokenLogits(context, undefined, "background");
    signal?.throwIfAborted();
    return logits;
  }

  private async untilGenerationIdle(signal?: AbortSignal): Promise<void> {
    do {
      while (this.generationRequests > 0 && !signal?.aborted) {
        await new Promise<void>((resolve) => {
          this.wakeIdle.push(resolve);
          signal?.addEventListener("abort", () => resolve(), { once: true });
        });
      }
      await nextTurn();
    } while (this.generationRequests > 0 && !signal?.aborted);
  }
}
