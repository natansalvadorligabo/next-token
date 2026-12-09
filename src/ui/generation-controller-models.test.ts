import { describe, expect, it } from "vitest";
import { ContextMeter } from "../context-meter/context-meter";
import { FakeModel } from "../model/fake-model";
import { GenerationController } from "./generation-controller";
import { skyModel, SpyGenerationView } from "./generation-controller-doubles";

describe("GenerationController switching models", () => {
  /** A second model with another vocabulary, so its Tokens tell which model produced them. */
  function seaModel(): FakeModel {
    return new FakeModel({
      vocabulary: ["The", " s", "ky", " deep"],
      nextProbabilities: (): Record<string, number> => ({ " deep": 1 }),
    });
  }

  async function readyController(view: SpyGenerationView, model: FakeModel): Promise<GenerationController> {
    const controller = new GenerationController(model, view);
    await controller.showSeed("The sky");
    await controller.loadModel();
    return controller;
  }

  it("frees the old model, shows the new one loading, and keeps the seed text, read by the new model", async () => {
    const view = new SpyGenerationView();
    const oldModel = skyModel();
    const controller = await readyController(view, oldModel);
    await controller.generateOneToken();
    view.progress = [];

    await controller.switchModel(seaModel());

    expect(oldModel.disposed).toBe(true);
    expect(view.progress.map((progress) => progress.stage)).toEqual(["downloading", "downloading", "warming-up", "ready"]);
    expect(view.context).toEqual([
      { text: "The", generated: false },
      { text: " s", generated: false },
      { text: "ky", generated: false },
    ]);
    expect(view.candidates).toBeUndefined();
  });

  it("generates with the new model after the switch", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view, skyModel());

    await controller.switchModel(seaModel());
    await controller.generateOneToken();

    expect(view.context.at(-1)).toMatchObject({ text: " deep", generated: true, stepIndex: 0 });
  });

  it("disables the knob while the new model loads", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view, skyModel());
    const knobWhileLoading: boolean[] = [];
    const showProgress = view.showLoadProgress.bind(view);
    view.showLoadProgress = (progress): void => {
      knobWhileLoading.push(view.knobEnabled);
      showProgress(progress);
    };

    await controller.switchModel(seaModel());

    expect(knobWhileLoading).toEqual([false, false, false, false]);
    expect(view.knobEnabled).toBe(true);
  });

  it("stops a running generation before freeing the old model", async () => {
    const view = new SpyGenerationView();
    const oldModel = skyModel();
    const controller = await readyController(view, oldModel);

    const generation = controller.generateTokens(10);
    await controller.switchModel(seaModel());
    await generation;

    expect(oldModel.disposed).toBe(true);
    expect(view.generatingStates.at(-1)).toBe(false);
    expect(view.context.some((piece) => piece.generated)).toBe(false);
  });

  it("drops the Noise and the Influence shading, which belonged to the old model's Tokens", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view, skyModel());
    await controller.addNoise("The sky");
    await controller.generateOneToken();
    await controller.selectStep(0);

    await controller.switchModel(seaModel());

    expect(view.noiseBlocks).toEqual([]);
    expect(view.noiseEffect).toBeUndefined();
    expect(view.context.some((piece) => piece.influence !== undefined)).toBe(false);
  });

  it("measures the new session on the new model's context meter", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view, new ContextMeter(100));
    await controller.showSeed("The sky");
    await controller.loadModel();
    const newMeter = new ContextMeter(50);
    const counts: number[] = [];
    newMeter.subscribe((reading) => counts.push(reading.tokenCount));

    await controller.switchModel(seaModel(), newMeter);

    expect(counts).toEqual([3]);
  });

  it("a second switch while the first new model still loads keeps only the last one, without a failure", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view, skyModel());
    const abandoned = seaModel();

    const first = controller.switchModel(abandoned);
    await controller.switchModel(skyModel());
    await first;

    expect(abandoned.disposed).toBe(true);
    expect(view.loadFailed).toBe(false);
    expect(view.context.map((piece) => piece.text)).toEqual(["The", " sky"]);
  });
});
