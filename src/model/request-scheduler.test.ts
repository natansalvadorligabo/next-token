import { describe, expect, it } from "vitest";
import { RequestScheduler } from "./request-scheduler";

/** Lets every pending promise and timer callback run. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

/**
 * Background work in `chunkCount` chunks, each recorded in `log` as it runs; a chunk waits
 * for the test to release it when `gated` is set, like a forward pass on the GPU.
 */
class FakeChunkedWork {
  private gate: (() => void) | undefined;
  finishedCleanly = false;

  constructor(
    private readonly name: string,
    private readonly chunkCount: number,
    private readonly log: string[],
    private readonly gated = false,
  ) {}

  async *chunks(): AsyncGenerator<void, string> {
    try {
      for (let i = 0; i < this.chunkCount; i++) {
        this.log.push(`${this.name}:${i}`);
        if (this.gated) await new Promise<void>((resolve) => (this.gate = resolve));
        yield;
      }
      return this.name;
    } finally {
      this.finishedCleanly = true; // Where the worker frees its scratch KV cache.
    }
  }

  /** Lets the chunk now running finish. */
  release(): void {
    const open = this.gate;
    if (!open) throw new Error(`expected a chunk of ${this.name} running, got none`);
    this.gate = undefined;
    open();
  }
}

describe("RequestScheduler", () => {
  it("runs a generation request that arrives mid-way through background work before the next chunk", async () => {
    const log: string[] = [];
    const scheduler = new RequestScheduler();
    const occlusion = new FakeChunkedWork("background", 3, log, true);
    const background = scheduler.background(1, occlusion.chunks());
    await settle();

    const generation = scheduler.generation(2, async () => {
      log.push("generation");
      return "logits";
    });
    occlusion.release();
    await expect(generation).resolves.toBe("logits");
    await settle();
    occlusion.release();
    await settle();
    occlusion.release();

    await expect(background).resolves.toBe("background");
    expect(log).toEqual(["background:0", "generation", "background:1", "background:2"]);
  });

  it("runs generation requests in the order they came", async () => {
    const scheduler = new RequestScheduler();
    const log: string[] = [];

    await Promise.all(
      ["tokenize", "logits"].map((name, i) => scheduler.generation(i, async () => void log.push(name))),
    );

    expect(log).toEqual(["tokenize", "logits"]);
  });

  it("runs background requests one at a time, in the order they came", async () => {
    const log: string[] = [];
    const scheduler = new RequestScheduler();

    await Promise.all([
      scheduler.background(1, new FakeChunkedWork("first", 2, log).chunks()),
      scheduler.background(2, new FakeChunkedWork("second", 2, log).chunks()),
    ]);

    expect(log).toEqual(["first:0", "first:1", "second:0", "second:1"]);
  });

  it("stops cancelled background work at the next chunk, cleaning up after it", async () => {
    const log: string[] = [];
    const scheduler = new RequestScheduler();
    const occlusion = new FakeChunkedWork("background", 16, log, true);
    const background = scheduler.background(1, occlusion.chunks());
    await settle();

    scheduler.cancel(1);
    occlusion.release();

    await expect(background).rejects.toThrow(/cancelled/);
    expect(log).toEqual(["background:0"]);
    expect(occlusion.finishedCleanly).toBe(true);
  });

  it("drops a cancelled background request that hasn't started, without running it", async () => {
    const log: string[] = [];
    const scheduler = new RequestScheduler();
    const running = new FakeChunkedWork("running", 1, log, true);
    const first = scheduler.background(1, running.chunks());
    const second = scheduler.background(2, new FakeChunkedWork("waiting", 2, log).chunks());
    await settle();

    scheduler.cancel(2);
    running.release();

    await expect(first).resolves.toBe("running");
    await expect(second).rejects.toThrow(/cancelled/);
    expect(log).toEqual(["running:0"]);
  });

  it("passes a failing request's error on and goes on with the next one", async () => {
    const scheduler = new RequestScheduler();

    const failing = scheduler.generation(1, async () => {
      throw new Error("out of memory");
    });
    const next = scheduler.generation(2, async () => "fine");

    await expect(failing).rejects.toThrow("out of memory");
    await expect(next).resolves.toBe("fine");
  });
});
