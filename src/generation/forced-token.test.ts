import { describe, expect, it } from "vitest";
import { FakeModel } from "../model/fake-model";
import { GenerationSession, type GenerationEvent } from "./generation-session";

/** After " is" the sky is " blue"; after " was" it is " grey"; anything else ends the sentence. */
function skyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " was", " blue", " grey", "."],
    nextProbabilities: (context): Record<string, number> => {
      const last = context.at(-1);
      if (last === " sky") return { " is": 0.6, " was": 0.3, " blue": 0.1 };
      if (last === " is") return { " blue": 0.7, " grey": 0.2, ".": 0.1 };
      if (last === " was") return { " grey": 0.9, ".": 0.1 };
      return { ".": 1 };
    },
  });
}

function contextText(session: GenerationSession): string {
  return session.context.map((token) => token.text).join("");
}

function candidateAt(session: GenerationSession, stepIndex: number, text: string) {
  const candidate = session.steps[stepIndex]?.candidates.find((entry) => entry.token.text === text);
  if (!candidate) throw new Error(`expected "${text}" among the Candidates of step ${stepIndex}`);
  return candidate;
}

describe("Forced tokens", () => {
  it("forcing a Candidate replaces the Token and regenerates as many Tokens as followed it", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    await session.generate(3); // "The sky is blue."

    await session.forceCandidate(0, candidateAt(session, 0, " was"));

    expect(contextText(session)).toBe("The sky was grey.");
    expect(session.steps.map((step) => step.chosen.token.text)).toEqual([" was", " grey", "."]);
  });

  it("marks only the Forced token's step as forced, keeping that step's Candidates", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 1, random: () => 0 });
    await session.generate(2);
    const candidatesBefore = session.steps[0]!.candidates;

    await session.forceCandidate(0, candidateAt(session, 0, " was"));

    expect(session.steps.map((step) => step.forced ?? false)).toEqual([true, false]);
    expect(session.steps[0]!.candidates).toEqual(candidatesBefore);
    expect(session.steps[0]!.chosen.probability).toBeCloseTo(0.3);
  });

  it("forcing the last step regenerates nothing after it", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    await session.generate(2); // "The sky is blue"

    await session.forceCandidate(1, candidateAt(session, 1, " grey"));

    expect(contextText(session)).toBe("The sky is grey");
  });

  it("tells subscribers it started, which step was forced, each regenerated step, then that it finished", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    await session.generate(3);
    const events: GenerationEvent[] = [];
    session.subscribe((event) => events.push(event));

    await session.forceCandidate(0, candidateAt(session, 0, " was"));

    expect(events.map((event) => event.type)).toEqual(["started", "forced", "step", "step", "finished"]);
    expect(events[1]).toMatchObject({ type: "forced", stepIndex: 0 });
  });

  it("regenerating after a Forced token stops cleanly when aborted", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    await session.generate(3);
    const stop = new AbortController();
    session.subscribe((event) => {
      if (event.type === "step") stop.abort();
    });

    await session.forceCandidate(0, candidateAt(session, 0, " was"), stop.signal);

    expect(contextText(session)).toBe("The sky was grey");
  });

  it("refuses a Token that wasn't a Candidate at that step", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    await session.generate(1);

    const stranger = { token: { id: 6, text: "." }, probability: 0, modelProbability: 0 };
    await expect(session.forceCandidate(0, stranger)).rejects.toThrow(
      'expected one of the Candidates of step 0, got "."',
    );
  });

  it("refuses a step that doesn't exist", async () => {
    const session = await GenerationSession.start(skyModel(), "The sky");
    await session.generate(1);

    await expect(session.forceCandidate(1, candidateAt(session, 0, " was"))).rejects.toThrow(
      "expected a Generation step from 0 to 0, got 1",
    );
  });
});
