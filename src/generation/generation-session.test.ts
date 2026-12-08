import { describe, expect, it } from "vitest";
import { FakeModel } from "../model/fake-model";
import { GenerationSession, type GenerationEvent } from "./generation-session";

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

  it("one Generation step appends exactly one Token to the Context", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");

    await session.generate(1);

    expect(contextText(session)).toBe("The sky is");
    expect(session.steps).toHaveLength(1);
  });

  it("each Generation step exposes its Candidates sorted by probability", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");

    await session.generate(1);

    const candidates = session.steps[0]!.candidates;
    expect(candidates.map((candidate) => candidate.token.text)).toEqual([" is", " was", " blue"]);
    expect(candidates.map((candidate) => candidate.probability)).toEqual([
      expect.closeTo(0.6),
      expect.closeTo(0.3),
      expect.closeTo(0.1),
    ]);
  });

  it("marks the chosen Candidate, with its probability", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");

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
