import { describe, expect, it } from "vitest";
import { ContextMeter } from "../context-meter/context-meter";
import { GenerationSession, type GenerationEvent } from "../generation/generation-session";
import { KnobGesture } from "../knob/knob-gesture";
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

  it("skips ticks that come too close together, so fast generation stays calm", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now, minTickGap: 80 });

    for (let i = 0; i < 8; i++) {
      cues.hearGeneration(stepWithProbability(0.5));
      clock.advance(20); // 50 Tokens per second
    }

    // Steps arrive at 0, 20, ..., 140 ms: only those at 0 and 80 ms get a tick.
    expect(synth.cues.filter((cue) => cue.type === "tick")).toHaveLength(2);
  });

  it("dragging the knob plays a charging tone that follows the drag and ends on release", () => {
    const synth = new SpySynth();
    const gesture = new KnobGesture({ pixelsPerToken: 10, maxTokens: 10, clickTolerance: 5 });
    const cues = new SoundCues(synth);
    gesture.subscribe((event) => cues.hearKnob(event));

    gesture.press({ x: 0, y: 0 });
    gesture.move({ x: 20, y: 0 });
    gesture.move({ x: 50, y: 0 });
    gesture.release();

    expect(synth.cues).toEqual([
      { type: "charge", fraction: 0 },
      { type: "charge", fraction: 0.2 },
      { type: "charge", fraction: 0.5 },
      { type: "charge-end" },
    ]);
  });

  it("a click on the knob plays no charging tone", () => {
    const synth = new SpySynth();
    const gesture = new KnobGesture({ pixelsPerToken: 10, maxTokens: 10, clickTolerance: 5 });
    const cues = new SoundCues(synth);
    gesture.subscribe((event) => cues.hearKnob(event));

    gesture.press({ x: 0, y: 0 });
    gesture.release();
    gesture.showGenerating(true);
    gesture.showGenerating(false);

    expect(synth.cues).toEqual([]);
  });

  describe("when muted", () => {
    it("plays nothing for generation, the knob or the context bar", () => {
      const synth = new SpySynth();
      const cues = new SoundCues(synth, { muted: true });
      const meter = new ContextMeter(1_000);
      meter.subscribe((reading) => cues.hearMeter(reading));

      cues.hearGeneration(stepWithProbability(0.9));
      cues.hearKnob({ type: "state", state: "dragging" });
      cues.hearKnob({ type: "drag", count: 5, fraction: 0.5 });
      meter.measure(150);

      expect(synth.cues).toEqual([]);
    });

    it("muting mid-drag fades the charging tone out", () => {
      const synth = new SpySynth();
      const cues = new SoundCues(synth);

      cues.hearKnob({ type: "state", state: "dragging" });
      cues.changeMuted(true);
      cues.hearKnob({ type: "drag", count: 5, fraction: 0.5 });

      expect(synth.cues).toEqual([{ type: "charge", fraction: 0 }, { type: "charge-end" }]);
    });

    it("unmuting plays the next cues again", () => {
      const synth = new SpySynth();
      const cues = new SoundCues(synth, { muted: true });

      cues.changeMuted(false);
      cues.hearGeneration(stepWithProbability(1));

      expect(synth.cues).toEqual([{ type: "tick", probability: 1, frequency: 880 }]);
    });
  });

  describe("as the context bar's colour advances toward red", () => {
    /** Window of 1,000 Tokens: fully red at 150 Tokens, a quarter of the way at 37.5. */
    function meterWithCues(): { meter: ContextMeter; synth: SpySynth } {
      const synth = new SpySynth();
      const cues = new SoundCues(synth);
      const meter = new ContextMeter(1_000);
      meter.subscribe((reading) => cues.hearMeter(reading));
      return { meter, synth };
    }

    it("plays a soft cue each time the colour passes another quarter of the way to red", () => {
      const { meter, synth } = meterWithCues();

      for (let tokens = 0; tokens <= 200; tokens += 10) meter.measure(tokens);

      expect(synth.cues).toEqual([
        { type: "meter", colourProgress: 0.25 },
        { type: "meter", colourProgress: 0.5 },
        { type: "meter", colourProgress: 0.75 },
        { type: "meter", colourProgress: 1 },
      ]);
    });

    it("plays one cue for the furthest quarter when the Context jumps past several at once", () => {
      const { meter, synth } = meterWithCues();

      meter.measure(10);
      meter.measure(120); // e.g. a Noise block

      expect(synth.cues).toEqual([{ type: "meter", colourProgress: 0.75 }]);
    });

    it("stays silent when the Context shrinks, and cues again when it grows back", () => {
      const { meter, synth } = meterWithCues();

      meter.measure(80);
      meter.measure(5); // a new seed text
      meter.measure(40);

      expect(synth.cues).toEqual([
        { type: "meter", colourProgress: 0.5 },
        { type: "meter", colourProgress: 0.25 },
      ]);
    });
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
