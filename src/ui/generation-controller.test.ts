import { describe, expect, it } from "vitest";
import type { GenerationStep } from "../generation/generation-session";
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
});
