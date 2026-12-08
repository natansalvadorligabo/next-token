import { describe, expect, it } from "vitest";
import { GenerationSession, type GenerationEvent } from "../generation/generation-session";
import { FakeModel } from "../model/fake-model";
import { SoundCues, tickPitch, type SoundCue, type Synth } from "./sound-cues";

/** Records every cue it was asked to play, instead of making sound. */
class SpySynth implements Synth {
  readonly cues: SoundCue[] = [];

  play(cue: SoundCue): void {
    this.cues.push(cue);
  }
}

/** A clock that only moves when the test says so, in milliseconds. */
class StubClock {
  private time = 0;
  readonly now = (): number => this.time;

  advance(milliseconds: number): void {
    this.time += milliseconds;
  }
}

/** After " sky" it prefers " is" (0.6), after " is" it prefers " blue" (0.7). */
function skyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " was", " blue", " grey", "."],
    nextProbabilities: (context): Record<string, number> => {
      const last = context.at(-1);
      if (last === " sky") return { " is": 0.6, " was": 0.4 };
      if (last === " is") return { " blue": 0.7, " grey": 0.3 };
      return { ".": 1 };
    },
  });
}

describe("SoundCues", () => {
  it("each Generation step plays a tick carrying the chosen Token's probability", async () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });
    // Temperature 1 keeps the model's own odds; random 0 always draws the top Candidate.
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 1, random: () => 0 });
    session.subscribe((event) => {
      clock.advance(100);
      cues.hearGeneration(event);
    });

    await session.generate(2);

    const ticks = synth.cues.filter((cue) => cue.type === "tick");
    expect(ticks.map((tick) => tick.probability)).toEqual([expect.closeTo(0.6), expect.closeTo(0.7)]);
  });

  it("a confident Token ticks higher than an uncertain one", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });

    cues.hearGeneration(stepWithProbability(0.9));
    clock.advance(1000);
    cues.hearGeneration(stepWithProbability(0.2));

    const [confident, uncertain] = synth.cues.filter((cue) => cue.type === "tick");
    expect(confident!.frequency).toBeGreaterThan(uncertain!.frequency);
  });
});

describe("tickPitch", () => {
  it("spans two octaves of A, from A3 for an unlikely Token to A5 for a certain one", () => {
    expect(tickPitch(0)).toBeCloseTo(220);
    expect(tickPitch(0.5)).toBeCloseTo(440);
    expect(tickPitch(1)).toBeCloseTo(880);
  });

  it("snaps to the A minor pentatonic scale, so any run of ticks sounds consonant", () => {
    // 0.1 of the way is the second note of the scale: C4, three semitones above A3.
    expect(tickPitch(0.1)).toBeCloseTo(261.63, 1);
  });
});

function stepWithProbability(probability: number): GenerationEvent {
  const chosen = { token: { id: 0, text: "x" }, probability };
  return { type: "step", step: { chosen, candidates: [chosen] } };
}
