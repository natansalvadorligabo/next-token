import { describe, expect, it } from "vitest";
import type { Candidate } from "../generation/generation-session";
import { FakeModel } from "../model/fake-model";
import { GenerationController } from "./generation-controller";
import { SpyGenerationView } from "./generation-controller-doubles";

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
