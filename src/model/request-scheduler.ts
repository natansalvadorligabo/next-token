/** Waits one turn of the event loop, so messages that arrived meanwhile get queued. */
const nextTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface Settle {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

interface GenerationRequest extends Settle {
  readonly id: number;
  readonly run: () => Promise<unknown>;
}

interface BackgroundRequest extends Settle {
  readonly id: number;
  readonly chunks: AsyncGenerator<void, unknown>;
  cancelled: boolean;
}

/**
 * Decides what the model worker runs next, so generation always wins over Influence.
 * Generation requests (and every other request: load, tokenize) run whole, one at a time,
 * in the order they came. Background requests run one chunk (one forward pass) at a time,
 * and before each chunk any waiting generation request goes first; so a knob press waits
 * at most for the chunk already on the GPU, never for a whole occlusion.
 * A cancelled background request stops at its next chunk, and its generator's `finally`
 * runs, which is where it frees its scratch KV cache.
 *
 * @example
 * const scheduler = new RequestScheduler();
 * const logits = await scheduler.background(requestId, logitsInChunks(context));
 */
export class RequestScheduler {
  private readonly generationQueue: GenerationRequest[] = [];
  private readonly backgroundQueue: BackgroundRequest[] = [];
  private draining = false;

  constructor(
    /** Waits between background chunks so new messages can arrive; injectable for tests. */
    private readonly yieldTurn: () => Promise<void> = nextTurn,
  ) {}

  /**
   * Runs `run` ahead of any background work still waiting or half done.
   *
   * @example const tokens = await scheduler.generation(requestId, async () => tokenize(text));
   */
  generation<T>(id: number, run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.generationQueue.push({ id, run, resolve: resolve as (value: unknown) => void, reject });
      void this.drain();
    });
  }

  /**
   * Runs `chunks` one step at a time, letting generation requests cut in between steps;
   * settles with the generator's return value.
   *
   * @example const logits = await scheduler.background(requestId, logitsInChunks(context));
   */
  background<T>(id: number, chunks: AsyncGenerator<void, T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.backgroundQueue.push({ id, chunks, cancelled: false, resolve: resolve as (value: unknown) => void, reject });
      void this.drain();
    });
  }

  /**
   * Drops request `id` (its page-side caller gave up): a waiting request never runs, and
   * background work already started stops at its next chunk. A generation request already
   * running finishes. Unknown ids are ignored, since the request may have just ended.
   *
   * @example scheduler.cancel(request.requestId);
   */
  cancel(id: number): void {
    const waiting = this.generationQueue.findIndex((request) => request.id === id);
    if (waiting !== -1) this.generationQueue.splice(waiting, 1)[0]!.reject(cancelledError(id));
    const background = this.backgroundQueue.find((request) => request.id === id);
    if (background) background.cancelled = true;
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.generationQueue.length > 0 || this.backgroundQueue.length > 0) {
        const generation = this.generationQueue.shift();
        if (generation) await runWhole(generation);
        else await this.runOneChunk(this.backgroundQueue[0]!);
      }
    } finally {
      this.draining = false;
    }
  }

  /** Runs the next chunk of `request`, or ends it if it was cancelled or has finished. */
  private async runOneChunk(request: BackgroundRequest): Promise<void> {
    if (request.cancelled) {
      this.backgroundQueue.shift();
      await request.chunks.return(undefined);
      request.reject(cancelledError(request.id));
      return;
    }
    try {
      const chunk = await request.chunks.next();
      if (chunk.done) {
        this.backgroundQueue.shift();
        request.resolve(chunk.value);
      }
    } catch (error) {
      this.backgroundQueue.shift();
      request.reject(asError(error));
    }
    await this.yieldTurn();
  }
}

async function runWhole(request: GenerationRequest): Promise<void> {
  try {
    request.resolve(await request.run());
  } catch (error) {
    request.reject(asError(error));
  }
}

function cancelledError(id: number): Error {
  return new Error(`request ${id} was cancelled by the page`);
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
