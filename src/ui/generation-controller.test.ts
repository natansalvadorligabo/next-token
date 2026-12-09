import { describe, expect, it } from "vitest";
import type { GenerationEvent } from "../generation/generation-session";
import { ContextMeter } from "../context-meter/context-meter";
import { GenerationController } from "./generation-controller";
import { skyModel, SpyGenerationView } from "./generation-controller-doubles";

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
