import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL } from "./model-list";
import { WorkerModel, type ModelWorker } from "./worker-model";
import type { WorkerReply, WorkerRequest } from "./worker-protocol";

/** Stands in for the model worker: records requests, and answers only when the test says. */
class FakeModelWorker implements ModelWorker {
  readonly requests: WorkerRequest[] = [];
  terminated = false;
  private listener: (event: MessageEvent<WorkerReply>) => void = () => {};

  postMessage(message: WorkerRequest): void {
    this.requests.push(message);
  }
  addEventListener(_type: "message", listener: (event: MessageEvent<WorkerReply>) => void): void {
    this.listener = listener;
  }
  terminate(): void {
    this.terminated = true;
  }

  answer(reply: WorkerReply): void {
    this.listener(new MessageEvent("message", { data: reply }));
  }
}

describe("WorkerModel", () => {
  it("forwards a request to the worker and resolves with its answer", async () => {
    const worker = new FakeModelWorker();
    const model = new WorkerModel(worker, DEFAULT_MODEL);

    const texts = model.tokenTexts([1]);
    worker.answer({ requestId: worker.requests[0]!.requestId, kind: "done", value: [" sky"] });

    await expect(texts).resolves.toEqual([" sky"]);
  });

  it("aborting a request tells the worker to cancel it, so background work stops between chunks", async () => {
    const worker = new FakeModelWorker();
    const model = new WorkerModel(worker, DEFAULT_MODEL);
    const stop = new AbortController();
    const logits = model.nextTokenLogits([1, 2], stop.signal, "background");

    stop.abort();

    await expect(logits).rejects.toThrow();
    const requestId = worker.requests[0]!.requestId;
    expect(worker.requests[1]).toEqual({ kind: "cancel", requestId });
  });

  it("disposing terminates the worker, freeing its memory, and fails the requests still waiting", async () => {
    const worker = new FakeModelWorker();
    const model = new WorkerModel(worker, DEFAULT_MODEL);
    const texts = model.tokenTexts([1]);

    model.dispose();

    expect(worker.terminated).toBe(true);
    await expect(texts).rejects.toThrow(/disposed/);
  });

  it("fails a request made after disposing, instead of waiting on a worker that is gone", async () => {
    const worker = new FakeModelWorker();
    const model = new WorkerModel(worker, DEFAULT_MODEL);

    model.dispose();

    await expect(model.tokenize("The sky")).rejects.toThrow(/disposed/);
    expect(worker.requests).toEqual([]);
  });

  it("disposing during a load ends the load with an error", async () => {
    const worker = new FakeModelWorker();
    const model = new WorkerModel(worker, DEFAULT_MODEL);
    const loading = (async () => {
      for await (const _ of model.load());
    })();

    model.dispose();

    await expect(loading).rejects.toThrow(/disposed/);
  });
});
