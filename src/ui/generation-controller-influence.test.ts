import { describe, expect, it } from "vitest";
import { ContextMeter } from "../context-meter/context-meter";
import { FakeModel } from "../model/fake-model";
import { GenerationController } from "./generation-controller";
import type { ContextPiece } from "./generation-view";
import { skyModel, SpyGenerationView } from "./generation-controller-doubles";

describe("GenerationController Noise", () => {
  async function readyController(view: SpyGenerationView, meter?: ContextMeter): Promise<GenerationController> {
    const controller = new GenerationController(skyModel(), view, meter);
    await controller.showSeed("The sky");
    await controller.loadModel();
    return controller;
  }

  it("shows an added Noise block as one marked block with its Token count, ahead of the seed", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);

    await controller.addNoise(" was is was");
    await controller.generateOneToken();

    expect(view.noiseBlocks).toEqual([{ id: expect.any(Number), tokenCount: 3 }]);
    expect(view.context).toEqual([
      { text: "The", generated: false },
      { text: " sky", generated: false },
      { text: " is", generated: true, stepIndex: 0, forced: false, probability: expect.closeTo(0.8) },
    ]);
  });

  it("counts Noise in the context bar, and stops counting it once removed", async () => {
    const meter = new ContextMeter(100);
    const counts: number[] = [];
    meter.subscribe((reading) => counts.push(reading.tokenCount));
    const view = new SpyGenerationView();
    const controller = await readyController(view, meter);

    await controller.addNoise(" was is was");
    controller.removeNoise(view.noiseBlocks[0]!.id);

    expect(counts).toEqual([2, 5, 2]);
    expect(view.noiseBlocks).toEqual([]);
  });

  it("counts the Noise blocks in the Context, for choosing the next block's text", async () => {
    const controller = await readyController(new SpyGenerationView());

    await controller.addNoise(" is");
    await controller.addNoise(" was");

    expect(controller.noiseBlockCount).toBe(2);
  });

  it("drops the Noise when a new seed text starts the Context over", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);
    await controller.addNoise(" was is was");

    await controller.showSeed("The");

    expect(view.noiseBlocks).toEqual([]);
    expect(controller.noiseBlockCount).toBe(0);
  });
});

/** " blue" depends on " sky": likely with it, unlikely without it. "The" barely matters. */
function dependentSkyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " blue", " green"],
    nextProbabilities: (context): Record<string, number> => {
      const blue = (context.includes(" sky") ? 0.8 : 0.1) + (context.includes("The") ? 0.05 : 0);
      return { " blue": blue, " green": 1 - blue };
    },
  });
}

async function influenceController(view: SpyGenerationView): Promise<GenerationController> {
  const controller = new GenerationController(dependentSkyModel(), view);
  await controller.showSeed("The sky is");
  await controller.loadModel();
  return controller;
}

function shadedCount(pieces: readonly ContextPiece[]): number {
  return pieces.filter((piece) => piece.influence !== undefined).length;
}

describe("GenerationController Influence", () => {
  it("clicking a generated Token shades the earlier words, most of all the one it depends on", async () => {
    const view = new SpyGenerationView();
    const controller = await influenceController(view);
    await controller.generateOneToken(); // " blue"

    await controller.selectStep(0);

    const influences = Object.fromEntries(view.context.map((piece) => [piece.text, piece.influence?.value]));
    expect(influences[" sky"]).toBeCloseTo(0.7);
    expect(influences["The"]).toBeCloseTo(0.05);
    expect(influences[" is"]).toBeCloseTo(0);
    expect(influences[" blue"]).toBeUndefined(); // The chosen Token itself.
    const sky = view.context.find((piece) => piece.text === " sky");
    expect(sky?.influence?.strength).toBeCloseTo(0.7 / 0.85);
  });

  it("shades the words one at a time as their Influence arrives", async () => {
    const view = new SpyGenerationView();
    const controller = await influenceController(view);
    await controller.generateOneToken();
    view.contextUpdates = [];

    await controller.selectStep(0);

    expect(view.contextUpdates.map(shadedCount)).toEqual([0, 1, 2, 3]);
  });

  it("a new generation clears the shading", async () => {
    const view = new SpyGenerationView();
    const controller = await influenceController(view);
    await controller.generateOneToken();
    await controller.selectStep(0);

    await controller.generateOneToken();

    expect(shadedCount(view.context)).toBe(0);
  });

  it("clicking another Token cancels the Influence still being measured", async () => {
    const view = new SpyGenerationView();
    const controller = await influenceController(view);
    await controller.generateTokens(2); // " blue blue"

    const first = controller.selectStep(1);
    await controller.selectStep(0);
    await first;

    expect(view.context.map((piece) => piece.influence !== undefined)).toEqual([true, true, true, false, false]);
  });

  it("shades the seed words behind a Noise block, and clears when Noise changes", async () => {
    const view = new SpyGenerationView();
    const controller = await influenceController(view);
    await controller.addNoise(" green");
    await controller.generateOneToken();

    await controller.selectStep(0);
    const sky = view.context.find((piece) => piece.text === " sky");
    expect(sky?.influence?.value).toBeCloseTo(0.7);

    await controller.addNoise(" green");
    expect(shadedCount(view.context)).toBe(0);
  });
});

/** " blue" depends on " sky"; each " noise" Token in the Context makes it a little less likely. */
function noisySkyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " blue", " green", " noise"],
    nextProbabilities: (context): Record<string, number> => {
      const noise = context.filter((text) => text === " noise").length;
      const blue = (context.includes(" sky") ? 0.8 : 0.1) - 0.05 * noise;
      return { " blue": blue, " green": 1 - blue };
    },
  });
}

describe("GenerationController Influence with Noise", () => {
  async function noisyController(view: SpyGenerationView): Promise<GenerationController> {
    const controller = new GenerationController(noisySkyModel(), view, undefined, { temperature: 0 });
    await controller.showSeed("The sky is");
    await controller.loadModel();
    await controller.addNoise(" noise");
    await controller.addNoise(" noise noise");
    await controller.generateOneToken(); // " blue"
    return controller;
  }

  it("shades each Noise block as one piece by its Influence", async () => {
    const view = new SpyGenerationView();
    const controller = await noisyController(view);

    await controller.selectStep(0);

    const [first, second] = view.noiseBlocks;
    expect(first?.influence?.value).toBeCloseTo(0.65 - 0.7);
    expect(second?.influence?.value).toBeCloseTo(0.65 - 0.75);
  });

  it("shows the chosen Token's probability with and without the Noise", async () => {
    const view = new SpyGenerationView();
    const controller = await noisyController(view);

    await controller.selectStep(0);

    expect(view.noiseEffect?.withNoise).toBeCloseTo(0.65);
    expect(view.noiseEffect?.withoutNoise).toBeCloseTo(0.8);
  });

  it("hides the probability without Noise and the Noise shading once a new generation starts", async () => {
    const view = new SpyGenerationView();
    const controller = await noisyController(view);
    await controller.selectStep(0);

    await controller.generateOneToken();

    expect(view.noiseEffect).toBeUndefined();
    expect(view.noiseBlocks.every((block) => block.influence === undefined)).toBe(true);
  });
});
