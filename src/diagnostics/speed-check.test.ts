import { describe, expect, it } from "vitest";
import { FakeModel } from "../model/fake-model";
import type { LoadProgress, Model, Token, TokenId } from "../model/model";
import type { Clock } from "./clock";
import { measureLoad, meetsSpeedGoal, runBenchmark } from "./speed-check";

/** A clock that only moves when told to. */
class ManualClock implements Clock {
  private milliseconds = 0;
  now(): number {
    return this.milliseconds;
  }
  advance(milliseconds: number): void {
    this.milliseconds += milliseconds;
  }
}

/** Wraps a FakeModel so that loading and each forward pass take a fixed time on `clock`. */
class SlowModel implements Model {
  constructor(
    private readonly model: Model,
    private readonly clock: ManualClock,
    private readonly timings: { load: number; forwardPass: (contextLength: number) => number },
  ) {}

  async *load(signal?: AbortSignal): AsyncIterable<LoadProgress> {
    for await (const progress of this.model.load(signal)) {
      if (progress.stage === "ready") this.clock.advance(this.timings.load);
      yield progress;
    }
  }
  tokenize(text: string): Promise<Token[]> {
    return this.model.tokenize(text);
  }
  tokenTexts(ids: readonly TokenId[]): Promise<string[]> {
    return this.model.tokenTexts(ids);
  }
  nextTokenLogits(context: readonly TokenId[], signal?: AbortSignal): Promise<Float32Array> {
    this.clock.advance(this.timings.forwardPass(context.length));
    return this.model.nextTokenLogits(context, signal);
  }
}

function skyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " blue"],
    nextProbabilities: (): Record<string, number> => ({ " blue": 0.9, " is": 0.1 }),
  });
}

describe("measureLoad", () => {
  it("reports the backend the model ended up on and how long loading took", async () => {
    const clock = new ManualClock();
    const model = new SlowModel(skyModel(), clock, { load: 4_200, forwardPass: () => 0 });

    const report = await measureLoad(model, clock);

    expect(report).toEqual({ backend: "wasm", loadMilliseconds: 4_200 });
  });
});

describe("runBenchmark", () => {
  it("times the first Token apart from the steady Tokens per second after it", async () => {
    const clock = new ManualClock();
    const seedLength = 2; // "The sky"
    const model = new SlowModel(skyModel(), clock, {
      load: 0,
      // Reading the seed is slow; every later pass reads just one new Token.
      forwardPass: (contextLength) => (contextLength === seedLength ? 300 : 50),
    });

    const report = await runBenchmark(model, clock, { seedText: "The sky", tokenCount: 5 });

    expect(report).toEqual({ tokenCount: 5, firstTokenMilliseconds: 300, tokensPerSecond: 20 });
  });
});

describe("meetsSpeedGoal", () => {
  it("is met from 20 Tokens per second up", () => {
    expect(meetsSpeedGoal(19.9)).toBe(false);
    expect(meetsSpeedGoal(20)).toBe(true);
    expect(meetsSpeedGoal(48)).toBe(true);
  });
});
