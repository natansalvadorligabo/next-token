import { GenerationSession } from "../generation/generation-session";
import type { Backend, LoadProgress, Model } from "../model/model";
import type { Clock } from "./clock";

/** Generation speed the app aims for on a WebGPU laptop (spec #1, user story 17). */
export const SPEED_GOAL_TOKENS_PER_SECOND = 20;

/**
 * Whether a measured rate reaches the speed goal.
 *
 * @example meetsSpeedGoal(report.tokensPerSecond) // true at 20 Tokens/s or more
 */
export function meetsSpeedGoal(tokensPerSecond: number): boolean {
  return tokensPerSecond >= SPEED_GOAL_TOKENS_PER_SECOND;
}

/** How a model load went: where the model runs and how long it took to be ready. */
export interface LoadReport {
  readonly backend: Backend;
  /** From the start of the load to the model being warmed up and ready. */
  readonly loadMilliseconds: number;
}

/**
 * Loads the model and times it, passing every progress report to `onProgress`.
 *
 * @example const { backend, loadMilliseconds } = await measureLoad(model, new PerformanceClock());
 */
export async function measureLoad(
  model: Model,
  clock: Clock,
  onProgress: (progress: LoadProgress) => void = () => {},
): Promise<LoadReport> {
  const start = clock.now();
  for await (const progress of model.load()) {
    onProgress(progress);
    if (progress.stage === "ready") {
      return { backend: progress.backend, loadMilliseconds: clock.now() - start };
    }
  }
  throw new Error("expected the model load to end with a ready report, got none");
}

export interface BenchmarkOptions {
  readonly seedText: string;
  /** How many Tokens to generate; at least 2, so there is a steady rate to measure. */
  readonly tokenCount: number;
}

/** How fast a benchmark run generated. */
export interface BenchmarkReport {
  readonly tokenCount: number;
  /** Until the first Token: includes reading the whole seed text. */
  readonly firstTokenMilliseconds: number;
  /** The steady rate after the first Token, the one the speed goal is about. */
  readonly tokensPerSecond: number;
}

/**
 * Generates `tokenCount` Tokens from the seed text through a Generation session, as the
 * app does, and times them. The model must already be loaded.
 *
 * @example const { tokensPerSecond } = await runBenchmark(model, clock, { seedText, tokenCount: 64 });
 */
export async function runBenchmark(
  model: Model,
  clock: Clock,
  { seedText, tokenCount }: BenchmarkOptions,
): Promise<BenchmarkReport> {
  if (tokenCount < 2) throw new Error(`expected a benchmark of at least 2 Tokens, got ${tokenCount}`);
  const session = await GenerationSession.start(model, seedText);
  const stepTimes: number[] = [];
  session.subscribe((event) => {
    if (event.type === "step") stepTimes.push(clock.now());
  });
  const start = clock.now();
  await session.generate(tokenCount);
  const firstStep = stepTimes[0] ?? start;
  const lastStep = stepTimes.at(-1) ?? start;
  return {
    tokenCount: stepTimes.length,
    firstTokenMilliseconds: firstStep - start,
    tokensPerSecond: ((stepTimes.length - 1) * 1000) / (lastStep - firstStep),
  };
}
