import { describe, expect, it } from "vitest";
import { FakeModel } from "../model/fake-model";
import type { LoadProgress, Model, RequestPriority, Token, TokenId } from "../model/model";
import { PrioritizedModel } from "./prioritized-model";

/**
 * A FakeModel whose logits calls wait until the test releases them, recording the order
 * in which calls reach it and the priority each carried.
 */
class GatedModel implements Model {
  readonly started: string[] = [];
  /** The signal each call was given, by name. */
  readonly signals = new Map<string, AbortSignal>();
  private readonly gates = new Map<string, () => void>();
  private readonly fake = new FakeModel({ vocabulary: ["a", "b"], nextProbabilities: () => ({ a: 1 }) });

  load(): AsyncIterable<LoadProgress> {
    return this.fake.load();
  }
  tokenize(text: string): Promise<Token[]> {
    return this.fake.tokenize(text);
  }
  tokenTexts(ids: readonly TokenId[]): Promise<string[]> {
    return this.fake.tokenTexts(ids);
  }
  async nextTokenLogits(
    context: readonly TokenId[],
    signal?: AbortSignal,
    priority: RequestPriority = "generation",
  ): Promise<Float32Array> {
    const name = `${priority}:${context.join("")}`;
    this.started.push(name);
    if (signal) this.signals.set(name, signal);
    await new Promise<void>((resolve, reject) => {
      this.gates.set(name, resolve);
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    return this.fake.nextTokenLogits(context, signal);
  }

  /** Lets the call named `priority:ids` finish. */
  release(name: string): void {
    const open = this.gates.get(name);
    if (!open) throw new Error(`expected a started call named ${name}, got ${[...this.gates.keys()].join(", ")}`);
    open();
  }
}

/** Lets every pending promise and timer callback run. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

describe("PrioritizedModel", () => {
  it("holds a background request while a generation request is running", async () => {
    const inner = new GatedModel();
    const model = new PrioritizedModel(inner);

    const generation = model.nextTokenLogits([0]);
    const background = model.nextTokenLogits([1], undefined, "background");
    await settle();
    expect(inner.started).toEqual(["generation:0"]);

    inner.release("generation:0");
    await generation;
    await settle();
    expect(inner.started).toEqual(["generation:0", "background:1"]);
    inner.release("background:1");
    await background;
  });

  it("lets a generation request that arrives while background ones wait go first", async () => {
    const inner = new GatedModel();
    const model = new PrioritizedModel(inner);
    const first = model.nextTokenLogits([0]);
    const background = model.nextTokenLogits([1], undefined, "background");

    inner.release("generation:0");
    await first;
    const second = model.nextTokenLogits([0, 0]);
    await settle();

    expect(inner.started).toEqual(["generation:0", "generation:00"]);
    inner.release("generation:00");
    await second;
    await settle();
    inner.release("background:1");
    await background;
  });

  it("passes a background request's signal on, so aborting it reaches the model mid-request", async () => {
    const inner = new GatedModel();
    const model = new PrioritizedModel(inner);
    const stop = new AbortController();
    const background = model.nextTokenLogits([1], stop.signal, "background");
    await settle();

    stop.abort();

    await expect(background).rejects.toThrow();
    expect(inner.signals.get("background:1")?.aborted).toBe(true);
  });

  it("drops a waiting background request when its signal is aborted, without running it", async () => {
    const inner = new GatedModel();
    const model = new PrioritizedModel(inner);
    const stop = new AbortController();
    const generation = model.nextTokenLogits([0]);
    const background = model.nextTokenLogits([1], stop.signal, "background");

    stop.abort();

    await expect(background).rejects.toThrow();
    inner.release("generation:0");
    await generation;
    await settle();
    expect(inner.started).toEqual(["generation:0"]);
  });

  it("disposing frees the model it wraps", () => {
    const inner = new FakeModel({ vocabulary: ["a"], nextProbabilities: () => ({ a: 1 }) });

    new PrioritizedModel(inner).dispose();

    expect(inner.disposed).toBe(true);
  });
});
