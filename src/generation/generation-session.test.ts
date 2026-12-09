import { describe, expect, it } from "vitest";
import { FakeModel } from "../model/fake-model";
import { GenerationSession, stepAtTemperature, type GenerationEvent } from "./generation-session";

/** Tiny model: after " sky" it prefers " is", after " is" it prefers " blue". */
function skyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " was", " blue", " grey", "."],
    nextProbabilities: (context): Record<string, number> => {
      const last = context.at(-1);
      if (last === " sky") return { " is": 0.6, " was": 0.3, " blue": 0.1 };
      if (last === " is") return { " blue": 0.7, " grey": 0.2, ".": 0.1 };
      return { ".": 1 };
    },
  });
}

function contextText(session: GenerationSession): string {
  return session.context.map((token) => token.text).join("");
}

describe("GenerationSession", () => {
  it("starts with the seed text as its Context", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");

    expect(contextText(session)).toBe("The sky");
    expect(session.steps).toEqual([]);
  });

  it("counts the seed Tokens apart from the Noise before them and the generated Tokens after", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    await session.addNoise("The sky is blue.");

    await session.generate(2);

    expect(session.seedLength).toBe(2);
  });

  it("one Generation step appends exactly one Token to the Context", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");

    await session.generate(1);

    expect(contextText(session)).toBe("The sky is");
    expect(session.steps).toHaveLength(1);
  });

  it("each Generation step exposes its Candidates sorted by probability", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 1 });

    await session.generate(1);

    const candidates = session.steps[0]!.candidates;
    expect(candidates.map((candidate) => candidate.token.text)).toEqual([" is", " was", " blue"]);
    expect(candidates.map((candidate) => candidate.probability)).toEqual([
      expect.closeTo(0.6),
      expect.closeTo(0.3),
      expect.closeTo(0.1),
    ]);
  });

  it("each Candidate also carries the model's own probability, whatever the temperature", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 0 });

    await session.generate(1);

    const { chosen, candidates } = session.steps[0]!;
    expect(candidates.map((candidate) => candidate.probability)).toEqual([1, 0, 0]);
    expect(candidates.map((candidate) => candidate.modelProbability)).toEqual([
      expect.closeTo(0.6),
      expect.closeTo(0.3),
      expect.closeTo(0.1),
    ]);
    expect(chosen.modelProbability).toBeCloseTo(0.6);
  });

  it("shows a past step's Candidates at another temperature: the same Tokens, re-weighted", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 0 });
    await session.generate(1);

    const reweighted = stepAtTemperature(session.steps[0]!, 1);

    expect(reweighted.candidates.map((candidate) => candidate.token.text)).toEqual([" is", " was", " blue"]);
    expect(reweighted.candidates.map((candidate) => candidate.probability)).toEqual([
      expect.closeTo(0.6),
      expect.closeTo(0.3),
      expect.closeTo(0.1),
    ]);
    expect(reweighted.chosen.probability).toBeCloseTo(0.6);
  });

  it("marks the chosen Candidate, with its probability", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 1, random: () => 0 });

    await session.generate(1);

    expect(session.steps[0]!.chosen.token.text).toBe(" is");
    expect(session.steps[0]!.chosen.probability).toBeCloseTo(0.6);
  });

  it("generating N Tokens runs N Generation steps, each seeing the Tokens before it", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");

    await session.generate(3);

    expect(contextText(session)).toBe("The sky is blue.");
    expect(session.steps).toHaveLength(3);
  });

  it("tells subscribers when generation starts, at each step, and when it finishes", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    const events: GenerationEvent[] = [];
    session.subscribe((event) => events.push(event));

    await session.generate(2);

    expect(events.map((event) => event.type)).toEqual(["started", "step", "step", "finished"]);
    const firstStep = events[1];
    expect(firstStep?.type === "step" && firstStep.step.chosen.token.text).toBe(" is");
  });

  it("stops cleanly when the signal is aborted, keeping the steps already taken", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    const stop = new AbortController();
    const events: GenerationEvent["type"][] = [];
    session.subscribe((event) => {
      events.push(event.type);
      if (event.type === "step") stop.abort();
    });

    await session.generate(3, stop.signal);

    expect(contextText(session)).toBe("The sky is");
    expect(events).toEqual(["started", "step", "stopped"]);
  });

  it("stops hearing events after unsubscribing", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    const events: GenerationEvent[] = [];
    const unsubscribe = session.subscribe((event) => events.push(event));

    unsubscribe();
    await session.generate(1);

    expect(events).toEqual([]);
  });

  it("shows at most 10 Candidates", async () => {
    const vocabulary = Array.from({ length: 30 }, (_, i) => ` w${i}`);
    const uniform = Object.fromEntries(vocabulary.map((text) => [text, 1 / vocabulary.length]));
    const model = new FakeModel({ vocabulary, nextProbabilities: () => uniform });
    const session = await GenerationSession.start(model, " w0");

    await session.generate(1);

    expect(session.steps[0]!.candidates).toHaveLength(10);
  });
});

/** A random source that always returns `value`, so sampling is repeatable. */
function fixedRandom(value: number): () => number {
  return () => value;
}

describe("GenerationSession temperature", () => {
  it("at temperature 1, samples the chosen Candidate by its probability", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", {
      temperature: 1,
      random: fixedRandom(0.95), // Past " is" (0.6) and " was" (0.3), into " blue" (0.1).
    });

    await session.generate(1);

    expect(session.steps[0]!.chosen.token.text).toBe(" blue");
    expect(session.steps[0]!.chosen.probability).toBeCloseTo(0.1);
  });

  it("at temperature 0, always picks the top Candidate, which gets all the probability", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", {
      temperature: 0,
      random: fixedRandom(0.99),
    });

    await session.generate(2);

    expect(contextText(session)).toBe("The sky is blue");
    expect(session.steps[0]!.candidates.map((candidate) => candidate.token.text)).toEqual([" is", " was", " blue"]);
    expect(session.steps[0]!.candidates.map((candidate) => candidate.probability)).toEqual([1, 0, 0]);
  });

  it("below 1, sharpens the Candidates' probabilities toward the top one", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 0.5 });

    await session.generate(1);

    // At 0.5 each probability is squared, then renormalized: 0.36, 0.09, 0.01 over 0.46.
    expect(session.steps[0]!.candidates.map((candidate) => candidate.probability)).toEqual([
      expect.closeTo(0.7826),
      expect.closeTo(0.1957),
      expect.closeTo(0.0217),
    ]);
  });

  it("a new temperature applies from the next Generation step", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", {
      temperature: 0,
      random: fixedRandom(0.95),
    });
    await session.generate(1);

    session.changeTemperature(1);
    await session.generate(1);

    expect(contextText(session)).toBe("The sky is."); // 0.95 lands past " blue" (0.7) and " grey" (0.2).
    expect(session.steps[0]!.chosen.probability).toBe(1);
  });

  it("refuses a negative temperature", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");

    expect(() => session.changeTemperature(-0.1)).toThrow("expected a temperature of 0 or more, got -0.1");
  });
});

/** After " sky" it prefers " is", unless Noise about cats is anywhere in the Context. */
function distractibleModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " was", " Cats", " purr", "."],
    nextProbabilities: (context): Record<string, number> => {
      if (context.at(-1) !== " sky") return { ".": 1 };
      return context.includes(" purr") ? { " is": 0.5, " was": 0.5 } : { " is": 0.9, " was": 0.1 };
    },
  });
}

describe("GenerationSession Noise", () => {
  it("adds a Noise block before the seed, so the model reads it but still continues the seed", async () => {
    const session = await GenerationSession.start(distractibleModel(), "The sky", { temperature: 1, random: () => 0 });

    await session.addNoise(" Cats purr.");
    await session.generate(1);

    expect(contextText(session)).toBe(" Cats purr.The sky is");
    expect(session.steps[0]!.chosen.probability).toBeCloseTo(0.5);
  });

  it("keeps each Noise block identifiable, in the order added, and removes one by its id", async () => {
    const session = await GenerationSession.start(distractibleModel(), "The sky", { temperature: 1, random: () => 0 });
    const cats = await session.addNoise(" Cats purr.");
    const dots = await session.addNoise("..");

    expect(session.noiseBlocks.map((block) => block.tokens.length)).toEqual([3, 2]);
    session.removeNoise(cats.id);
    await session.generate(1);

    expect(session.noiseBlocks).toEqual([dots]);
    expect(contextText(session)).toBe("..The sky is");
    expect(session.steps[0]!.chosen.probability).toBeCloseTo(0.9);
  });

  it("forcing a Candidate with Noise present replaces the generated Token and keeps the Noise", async () => {
    const session = await GenerationSession.start(distractibleModel(), "The sky", { temperature: 1, random: () => 0 });
    await session.addNoise(" Cats purr.");
    await session.generate(1);

    await session.forceCandidate(0, session.steps[0]!.candidates[1]!);

    expect(contextText(session).startsWith(" Cats purr.The sky was")).toBe(true);
    expect(session.noiseBlocks).toHaveLength(1);
  });

  it("refuses to remove a Noise block it doesn't have", async () => {
    const session = await GenerationSession.start(distractibleModel(), "The sky");

    expect(() => session.removeNoise(7)).toThrow("expected the id of a Noise block in the Context, got 7");
  });
});
