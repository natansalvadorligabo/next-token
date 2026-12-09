import { describe, expect, it } from "vitest";
import type { Candidate, GenerationEvent, GenerationStep } from "../generation/generation-session";
import { ContextMeter } from "../context-meter/context-meter";
import { FakeModel } from "../model/fake-model";
import type { LoadProgress } from "../model/model";
import { GenerationController } from "./generation-controller";
import type { ContextPiece, GenerationView, NoiseBlockPiece, NoiseEffect } from "./generation-view";

/** Records what the controller asked the page to show. */
class SpyGenerationView implements GenerationView {
  progress: LoadProgress[] = [];
  context: readonly ContextPiece[] = [];
  contextUpdates: (readonly ContextPiece[])[] = [];
  generatingStates: boolean[] = [];
  /** Lets a test act at the moment a Token appears, e.g. press stop. */
  onContextShown: (pieces: readonly ContextPiece[]) => void = () => {};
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
    this.contextUpdates.push(pieces);
    this.onContextShown(pieces);
  }
  showGenerating(generating: boolean): void {
    this.generatingStates.push(generating);
  }
  showCandidates(step: GenerationStep | undefined): void {
    this.candidates = step;
  }
  selectedStep: number | undefined;
  showSelectedStep(stepIndex: number | undefined): void {
    this.selectedStep = stepIndex;
  }
  enableKnob(enabled: boolean): void {
    this.knobEnabled = enabled;
  }
  noiseBlocks: readonly NoiseBlockPiece[] = [];
  showNoiseBlocks(blocks: readonly NoiseBlockPiece[]): void {
    this.noiseBlocks = blocks;
  }
  noiseEffect: NoiseEffect | undefined;
  showNoiseEffect(effect: NoiseEffect | undefined): void {
    this.noiseEffect = effect;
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
      { text: "The", generated: false },
      { text: " sky", generated: false },
      { text: " is", generated: true, stepIndex: 0, forced: false, probability: expect.closeTo(0.8) },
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

  it("moving the temperature redraws the Candidate bars of the step on screen at the new temperature", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view, undefined, { temperature: 0 });
    await controller.showSeed("The sky");
    await controller.loadModel();
    await controller.generateOneToken();
    expect(view.candidates?.candidates.map((candidate) => candidate.probability)).toEqual([1, 0]);

    controller.changeTemperature(1);

    expect(view.candidates?.candidates.map((candidate) => candidate.probability)).toEqual([
      expect.closeTo(0.8),
      expect.closeTo(0.2),
    ]);
    expect(view.candidates?.chosen.token.text).toBe(" is");
  });

  it("a drag to N Tokens runs N Generation steps, showing each Token as it arrives", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();

    await controller.generateTokens(4);

    expect(view.context.filter((piece) => piece.generated)).toHaveLength(4);
    expect(view.contextUpdates.map((pieces) => pieces.length)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("shows the knob generating while Tokens are produced, and idle after", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();

    await controller.generateTokens(3);

    expect(view.generatingStates).toEqual([true, false]);
  });

  it("stopping aborts cleanly, keeping the Tokens produced so far", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();
    view.onContextShown = (pieces): void => {
      if (pieces.filter((piece) => piece.generated).length === 2) controller.stopGeneration();
    };

    await controller.generateTokens(10);

    expect(view.context.filter((piece) => piece.generated)).toHaveLength(2);
    expect(view.generatingStates).toEqual([true, false]);
  });

  it("can generate again after a stop", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();
    view.onContextShown = (): void => controller.stopGeneration();
    await controller.generateTokens(10);
    view.onContextShown = (): void => {};

    await controller.generateTokens(2);

    expect(view.context.filter((piece) => piece.generated)).toHaveLength(3);
  });

  it("once the model is ready, shows the seed text as Tokens", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");

    await controller.loadModel();

    expect(view.context).toEqual([
      { text: "The", generated: false },
      { text: " sky", generated: false },
    ]);
  });

  it("editing the seed text resets the generated text and its Candidates", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();
    await controller.generateOneToken();

    await controller.showSeed("The sky was");

    expect(view.context).toEqual([
      { text: "The", generated: false },
      { text: " sky", generated: false },
      { text: " was", generated: false },
    ]);
    expect(view.candidates).toBeUndefined();
  });

  it("editing the seed text while generating stops the generation and starts over from the new seed", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();

    const generation = controller.generateTokens(10);
    await controller.showSeed("The");
    await generation;

    expect(view.context).toEqual([{ text: "The", generated: false }]);
    expect(view.candidates).toBeUndefined();
    expect(view.generatingStates.at(-1)).toBe(false);
  });

  it("keeps the knob disabled while the seed text is empty, since the model needs a Context", async () => {
    const view = new SpyGenerationView();
    const controller = new GenerationController(skyModel(), view);
    await controller.showSeed("The sky");
    await controller.loadModel();

    await controller.showSeed("");

    expect(view.context).toEqual([]);
    expect(view.knobEnabled).toBe(false);
  });

  it("passes every session's Generation events to its subscribers, across a new seed text", async () => {
    const controller = new GenerationController(skyModel(), new SpyGenerationView());
    const events: GenerationEvent["type"][] = [];
    controller.subscribe((event) => events.push(event.type));
    await controller.showSeed("The sky");
    await controller.loadModel();

    await controller.generateOneToken();
    await controller.showSeed("The");
    await controller.generateOneToken();

    expect(events).toEqual(["started", "step", "finished", "started", "step", "finished"]);
  });
});

/** After " is" the sky is " blue"; after " was" it is " grey"; anything else ends the sentence. */
function branchingSkyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " was", " blue", " grey", "."],
    nextProbabilities: (context): Record<string, number> => {
      const last = context.at(-1);
      if (last === " sky") return { " is": 0.6, " was": 0.4 };
      if (last === " is") return { " blue": 1 };
      if (last === " was") return { " grey": 1 };
      return { ".": 1 };
    },
  });
}

async function readyController(view: SpyGenerationView): Promise<GenerationController> {
  const controller = new GenerationController(branchingSkyModel(), view);
  await controller.showSeed("The sky");
  await controller.loadModel();
  return controller;
}

function candidateShown(view: SpyGenerationView, text: string): Candidate {
  const candidate = view.candidates?.candidates.find((entry) => entry.token.text === text);
  if (!candidate) throw new Error(`expected "${text}" among the Candidates shown`);
  return candidate;
}

function generatedTexts(view: SpyGenerationView): string[] {
  return view.context.filter((piece) => piece.generated).map((piece) => piece.text);
}

describe("GenerationController step selection and Forced tokens", () => {
  it("follows the latest Generation step while generating", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);

    await controller.generateTokens(3);

    expect(view.selectedStep).toBe(2);
    expect(view.candidates?.chosen.token.text).toBe(".");
  });

  it("selecting a past Generation step shows that step's Candidates", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);
    await controller.generateTokens(3);

    controller.selectStep(0);

    expect(view.selectedStep).toBe(0);
    expect(view.candidates?.chosen.token.text).toBe(" is");
    expect(view.candidates?.candidates.map((candidate) => candidate.token.text)).toEqual([" is", " was"]);
  });

  it("tags each generated Token with its Generation step, so the page can select it", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);

    await controller.generateTokens(2);

    expect(view.context.filter((piece) => piece.generated).map((piece) => piece.stepIndex)).toEqual([0, 1]);
  });

  it("forcing a Candidate replaces the selected step's Token and regenerates the rest", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);
    await controller.generateTokens(3); // "The sky is blue."
    controller.selectStep(0);

    await controller.forceCandidate(candidateShown(view, " was"));

    expect(generatedTexts(view)).toEqual([" was", " grey", "."]);
    const forced = view.context.filter((piece) => piece.generated).map((piece) => piece.forced ?? false);
    expect(forced).toEqual([true, false, false]);
  });

  it("keeps the forced step selected, showing the Forced token as chosen", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);
    await controller.generateTokens(3);
    controller.selectStep(0);

    await controller.forceCandidate(candidateShown(view, " was"));

    expect(view.selectedStep).toBe(0);
    expect(view.candidates?.chosen.token.text).toBe(" was");
    expect(view.candidates?.forced).toBe(true);
  });

  it("shows the knob generating while it regenerates after a Forced token", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);
    await controller.generateTokens(2);
    controller.selectStep(0);
    view.generatingStates = [];

    await controller.forceCandidate(candidateShown(view, " was"));

    expect(view.generatingStates).toEqual([true, false]);
  });

  it("forcing while a generation runs stops it first, then regenerates what was there", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);
    let forcing: Promise<void> | undefined;
    view.onContextShown = (pieces): void => {
      if (pieces.filter((piece) => piece.generated).length !== 2) return;
      view.onContextShown = (): void => {};
      controller.selectStep(0);
      forcing = controller.forceCandidate(candidateShown(view, " was"));
    };

    await controller.generateTokens(10);
    await forcing;

    expect(generatedTexts(view)).toEqual([" was", " grey"]);
    expect(view.generatingStates).toEqual([true, false, true, false]);
  });

  it("a new knob generation goes back to following the latest step", async () => {
    const view = new SpyGenerationView();
    const controller = await readyController(view);
    await controller.generateTokens(2);
    controller.selectStep(0);

    await controller.generateTokens(1);

    expect(view.selectedStep).toBe(2);
  });
});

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
