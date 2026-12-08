import { describe, expect, it } from "vitest";
import type { GenerationStep } from "../generation/generation-session";
import { ContextMeter } from "../context-meter/context-meter";
import { FakeModel } from "../model/fake-model";
import type { LoadProgress } from "../model/model";
import { GenerationController } from "./generation-controller";
import type { ContextPiece, GenerationView } from "./generation-view";

/** Records what the controller asked the page to show. */
class SpyGenerationView implements GenerationView {
  progress: LoadProgress[] = [];
  context: readonly ContextPiece[] = [];
  candidates: GenerationStep | undefined;
  knobEnabled = false;
  loadFailed = false;

  showLoadProgress(progress: LoadProgress): void {
    this.progress.push(progress);
  }
  showLoadFailed(): void {
    this.loadFailed = true;
  }
  showContext(pieces: readonly ContextPiece[]): void {
    this.context = pieces;
  }
  showCandidates(step: GenerationStep | undefined): void {
    this.candidates = step;
  }
  enableKnob(enabled: boolean): void {
    this.knobEnabled = enabled;
  }
}

function skyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " was"],
    nextProbabilities: (): Record<string, number> => ({ " is": 0.8, " was": 0.2 }),
  });
}

describe("GenerationController", () => {
  it("shows the seed text before the model is ready, with the knob disabled", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);

    await controller.showSeed("The sky");

    expect(view.context).toEqual([{ text: "The sky", generated: false }]);
    expect(view.knobEnabled).toBe(false);
  });

  it("shows load progress, then enables the knob once the model is ready", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");

    await controller.loadModel();

    expect(view.progress.at(-1)).toEqual({ stage: "ready", backend: "wasm" });
    expect(view.knobEnabled).toBe(true);
  });

  it("a knob click appends one generated Token and shows its Candidates", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();

    await controller.generateOneToken();

    expect(view.context).toEqual([
      { text: "The sky", generated: false },
      { text: " is", generated: true },
    ]);
    expect(view.candidates?.chosen.token.text).toBe(" is");
    expect(view.knobEnabled).toBe(true);
  });

  it("measures the Context in Tokens once the session starts and after every generated Token", async () => {
    const meter = new ContextMeter(100);
    const counts: number[] = [];
    meter.subscribe((reading) => counts.push(reading.tokenCount));
    const controller = new GenerationController(skyModel(), new SpyGenerationView(), meter);
    await controller.showSeed("The sky");
    await controller.loadModel();

    await controller.generateOneToken();

    expect(counts).toEqual([2, 3]);
  });

  it("samples at the temperature the visitor chose, even before the model was ready", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view, undefined, { random: () => 0.9 });
    controller.changeTemperature(1);
    await controller.showSeed("The sky");
    await controller.loadModel();

    await controller.generateOneToken();

    expect(view.candidates?.chosen.token.text).toBe(" was"); // 0.9 lands past " is" (0.8).
  });

  it("at temperature 0, always generates the top Candidate", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view, undefined, { random: () => 0.9 });
    await controller.showSeed("The sky");
    await controller.loadModel();

    controller.changeTemperature(0);
    await controller.generateOneToken();

    expect(view.candidates?.chosen.token.text).toBe(" is");
  });
});
