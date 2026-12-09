import type { LoadProgress, Model, RequestPriority, Token, TokenId } from "../model/model";

/** Waits one turn of the event loop, so a generation's next request can arrive first. */
const nextTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * A Model that puts generation first, on the page's side. Generation requests pass straight
 * through. A background request (Influence) is held while a generation request is running,
 * and one more turn of the event loop after, since a generation asks for its next step right
 * after the last one ends; so during a knob drag no background work reaches the model.
 * Once a background request is at the model, the model keeps generation first itself: the
 * worker runs background work one chunk (forward pass) at a time and serves any waiting
 * generation request before the next chunk (RequestScheduler). A knob press waits at most
 * for the chunk already running, never for a whole occlusion.
 * The background request's signal is passed on, so an abort stops it at the model too.
 *
 * @example const model = new PrioritizedModel(new WorkerModel(worker, DEFAULT_MODEL));
 */
export class PrioritizedModel implements Model {
  private generationRequests = 0;
  private wakeIdle: (() => void)[] = [];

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
    return this.inBackground(context, signal);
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
    return this.inner.nextTokenLogits(context, signal, "background");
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
