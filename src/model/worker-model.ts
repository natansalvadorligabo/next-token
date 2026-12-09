import type { LoadProgress, Model, RequestPriority, Token, TokenId } from "./model";
import type { ModelEntry } from "./model-list";
import type { ModelRequest, WorkerReply, WorkerRequest } from "./worker-protocol";

/** A request before it is given its id. */
type WithoutId<R> = R extends ModelRequest ? Omit<R, "requestId"> : never;
type RequestBody = WithoutId<ModelRequest>;

/** The slice of a Web Worker that WorkerModel talks to. */
export interface ModelWorker {
  postMessage(message: WorkerRequest): void;
  addEventListener(type: "message", listener: (event: MessageEvent<WorkerReply>) => void): void;
  terminate(): void;
}

interface PendingRequest {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly onProgress?: (progress: LoadProgress) => void;
}

/**
 * The Model port on the page's side: forwards every call to the model worker
 * (transformers-worker.ts), so the forward passes never block the interface.
 * Aborting a call settles it at once and tells the worker to cancel it: a request still
 * waiting there never runs, and background work stops at its next chunk.
 *
 * @example
 * const worker = new Worker(new URL("./transformers-worker.ts", import.meta.url), { type: "module" });
 * const model = new WorkerModel(worker, DEFAULT_MODEL);
 */
export class WorkerModel implements Model {
  private nextRequestId = 0;
  private readonly pending = new Map<number, PendingRequest>();
  private disposed = false;

  constructor(
    private readonly worker: ModelWorker,
    private readonly entry: ModelEntry,
  ) {
    worker.addEventListener("message", (event: MessageEvent<WorkerReply>) => this.receive(event.data));
  }

  async *load(signal?: AbortSignal): AsyncIterable<LoadProgress> {
    const reports: LoadProgress[] = [];
    let wake = (): void => {};
    let finished = false;
    const loaded = this.request({ kind: "load", entry: this.entry }, signal, (progress) => {
      reports.push(progress);
      wake();
    }).finally(() => {
      finished = true;
      wake();
    });
    loaded.catch(() => {}); // Rethrown below, after the reports already queued.
    while (!finished || reports.length > 0) {
      const report = reports.shift();
      if (report) yield report;
      else await new Promise<void>((resolve) => (wake = resolve));
    }
    await loaded;
  }

  async tokenize(text: string): Promise<Token[]> {
    return (await this.request({ kind: "tokenize", text })) as Token[];
  }

  async tokenTexts(ids: readonly TokenId[]): Promise<string[]> {
    return (await this.request({ kind: "token-texts", ids })) as string[];
  }

  async nextTokenLogits(
    context: readonly TokenId[],
    signal?: AbortSignal,
    priority: RequestPriority = "generation",
  ): Promise<Float32Array> {
    return (await this.request({ kind: "next-token-logits", context, priority }, signal)) as Float32Array;
  }

  /** Terminates the worker, which frees its GPU and WASM memory at once, and fails every waiting request. */
  dispose(): void {
    this.disposed = true;
    this.worker.terminate();
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const request of waiting) request.reject(this.disposedError());
  }

  private disposedError(): Error {
    return new Error(`expected a live model, but ${this.entry.displayName} was disposed`);
  }

  private request(
    body: RequestBody,
    signal?: AbortSignal,
    onProgress?: (progress: LoadProgress) => void,
  ): Promise<unknown> {
    signal?.throwIfAborted();
    if (this.disposed) return Promise.reject(this.disposedError());
    const requestId = this.nextRequestId++;
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject, onProgress });
      signal?.addEventListener(
        "abort",
        () => {
          if (!this.pending.delete(requestId)) return; // Already answered.
          this.worker.postMessage({ kind: "cancel", requestId });
          reject(signal.reason);
        },
        { once: true },
      );
      this.worker.postMessage({ ...body, requestId });
    });
  }

  private receive(reply: WorkerReply): void {
    const request = this.pending.get(reply.requestId);
    if (!request) return;
    if (reply.kind === "progress") return request.onProgress?.(reply.progress);
    this.pending.delete(reply.requestId);
    if (reply.kind === "done") request.resolve(reply.value);
    else request.reject(new Error(reply.message));
  }
}
