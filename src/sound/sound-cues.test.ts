import { describe, expect, it } from "vitest";
import { ContextMeter } from "../context-meter/context-meter";
import { GenerationSession, type GenerationEvent } from "../generation/generation-session";
import { NextTokenDistribution } from "../generation/next-token-distribution";
import { KnobGesture } from "../knob/knob-gesture";
import { FakeModel } from "../model/fake-model";
import { SoundCues, chimePitch, type SoundCue, type Synth } from "./sound-cues";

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
  it("each Generation step plays a chime carrying the model's own probability, even at temperature 0", async () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });
    // At temperature 0 the chosen Token's bar shows 100%, but the pitch still carries the model's confidence.
    const session = await GenerationSession.start(skyModel(), "The sky", { temperature: 0 });
    session.subscribe((event) => {
      clock.advance(100);
      cues.hearGeneration(event);
    });

    await session.generate(2);

    const chimes = synth.cues.filter((cue) => cue.type === "step-chime");
    expect(chimes.map((chime) => chime.probability)).toEqual([expect.closeTo(0.6), expect.closeTo(0.7)]);
  });

  it("a confident Token chimes higher than an uncertain one", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });

    cues.hearGeneration(stepWithProbability(0.9));
    clock.advance(1000);
    cues.hearGeneration(stepWithProbability(0.2));

    const [confident, uncertain] = synth.cues.filter((cue) => cue.type === "step-chime");
    expect(confident!.frequency).toBeGreaterThan(uncertain!.frequency);
  });

  it("skips chimes that come too close together, so fast generation stays calm", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now, minChimeGap: 80 });

    for (let i = 0; i < 8; i++) {
      cues.hearGeneration(stepWithProbability(0.5));
      clock.advance(20); // 50 Tokens per second
    }

    // Steps arrive at 0, 20, ..., 140 ms: only those at 0 and 80 ms get a chime.
    expect(synth.cues.filter((cue) => cue.type === "step-chime")).toHaveLength(2);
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

      expect(synth.cues).toEqual([{ type: "unmute" }, { type: "step-chime", probability: 1, frequency: 880 }]);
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

describe("SoundCues hearing the pointer", () => {
  it("hovering a generated Token replays its chime's pitch, from where it sits on screen", () => {
    const synth = new SpySynth();
    const cues = new SoundCues(synth);

    cues.hearHover({ target: "token", probability: 1, pan: -0.5 });

    expect(synth.cues).toEqual([{ type: "hover", target: "token", frequency: 880, level: 1, pan: -0.5 }]);
  });

  it("sweeping fast across Tokens plays fewer, softer cues: a glissando, not a burst", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now, minHoverGap: 40 });

    clock.advance(1000);
    for (let i = 0; i < 10; i++) {
      cues.hearHover({ target: "token", probability: i / 10, pan: 0 });
      clock.advance(10); // a Token every 10 ms
    }

    // Hovers arrive at 0, 10, ..., 90 ms: only those at 0, 40 and 80 ms sound.
    const levels = synth.cues.map((cue) => (cue.type === "hover" ? cue.level : undefined));
    expect(levels).toHaveLength(3);
    expect(levels[0]).toBe(1);
    expect(levels[1]).toBeLessThan(0.5);
    expect(levels[2]).toBeLessThan(0.5);
  });

  it("a hover after a pause sounds at full level again", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now, minHoverGap: 40 });

    cues.hearHover({ target: "candidate", probability: 0.5, pan: 0 });
    clock.advance(50);
    cues.hearHover({ target: "candidate", probability: 0.5, pan: 0 });
    clock.advance(1000);
    cues.hearHover({ target: "candidate", probability: 0.5, pan: 0 });

    expect(synth.cues.at(-1)).toMatchObject({ type: "hover", level: 1 });
  });

  it("a word shaded by Influence sounds higher the more Influence it has", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });

    cues.hearHover({ target: "token", influence: 0.9, pan: 0 });
    clock.advance(1000);
    cues.hearHover({ target: "token", probability: 0.9, influence: 0.1, pan: 0 });

    const [strong, weak] = synth.cues.map((cue) => (cue.type === "hover" ? cue.frequency : undefined));
    expect(strong).toBeGreaterThan(weak!);
  });

  it("a seed Token, with no probability or Influence, gets an unpitched tap", () => {
    const synth = new SpySynth();
    const cues = new SoundCues(synth);

    cues.hearHover({ target: "token", pan: 0.25 });

    expect(synth.cues).toEqual([{ type: "hover", target: "token", level: 1, pan: 0.25 }]);
  });

  it("plays no hover cues while muted", () => {
    const synth = new SpySynth();
    const cues = new SoundCues(synth, { muted: true });

    cues.hearHover({ target: "control", pan: 0 });

    expect(synth.cues).toEqual([]);
  });
});

describe("SoundCues hearing interactions", () => {
  it("selecting a Token plays its pitch; forcing a Candidate plays the Candidate's", () => {
    const synth = new SpySynth();
    const cues = new SoundCues(synth);

    cues.hearInteraction({ type: "select-token", probability: 1, pan: -0.5 });
    cues.hearInteraction({ type: "force-candidate", probability: 0, pan: 0.5 });

    expect(synth.cues).toEqual([
      { type: "select", frequency: 880, pan: -0.5 },
      { type: "force", frequency: 220, pan: 0.5 },
    ]);
  });

  it("adding and removing Noise, and the theme and language toggles, each have their own cue", () => {
    const synth = new SpySynth();
    const cues = new SoundCues(synth);

    cues.hearInteraction({ type: "add-noise" });
    cues.hearInteraction({ type: "remove-noise" });
    cues.hearInteraction({ type: "theme", dark: true });
    cues.hearInteraction({ type: "language" });

    expect(synth.cues).toEqual([
      { type: "noise", added: true },
      { type: "noise", added: false },
      { type: "theme", dark: true },
      { type: "language" },
    ]);
  });

  it("plays no interaction cues while muted, and a short welcome when sound comes back on", () => {
    const synth = new SpySynth();
    const cues = new SoundCues(synth, { muted: true });

    cues.hearInteraction({ type: "add-noise" });
    cues.changeMuted(false);

    expect(synth.cues).toEqual([{ type: "unmute" }]);
  });
});

describe("SoundCues hearing Influence arrive", () => {
  it("each word shaded by Influence as its result arrives plays a blip, higher the stronger", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });

    cues.hearInfluence([undefined, undefined, undefined]);
    clock.advance(200);
    cues.hearInfluence([0.2, undefined, undefined]);
    clock.advance(200);
    cues.hearInfluence([0.2, undefined, 1]);
    clock.advance(200);
    cues.hearInfluence([0.2, undefined, 1]); // re-rendered for another reason

    expect(synth.cues).toEqual([
      { type: "influence", strength: 0.2, frequency: chimePitch(0.2) },
      { type: "influence", strength: 1, frequency: 880 },
    ]);
  });

  it("results arriving in a rush play one blip, for the strongest, instead of a burst", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });

    cues.hearInfluence([0.1, 0.6, 0.3]);
    clock.advance(10);
    cues.hearInfluence([0.1, 0.6, 0.3, 0.9]);

    expect(synth.cues).toEqual([{ type: "influence", strength: 0.6, frequency: chimePitch(0.6) }]);
  });

  it("shading cleared and measured again for another Token plays again; nothing while muted", () => {
    const synth = new SpySynth();
    const clock = new StubClock();
    const cues = new SoundCues(synth, { now: clock.now });

    cues.hearInfluence([0.5]);
    clock.advance(500);
    cues.hearInfluence([undefined]);
    clock.advance(500);
    cues.hearInfluence([0.5]);
    cues.changeMuted(true);
    clock.advance(500);
    cues.hearInfluence([0.5, 0.5]);

    expect(synth.cues.filter((cue) => cue.type === "influence")).toHaveLength(2);
  });
});

describe("chimePitch", () => {
  it("spans two octaves of A, from A3 for an unlikely Token to A5 for a certain one", () => {
    expect(chimePitch(0)).toBeCloseTo(220);
    expect(chimePitch(0.5)).toBeCloseTo(440);
    expect(chimePitch(1)).toBeCloseTo(880);
  });

  it("snaps to the A minor pentatonic scale, so any run of chimes sounds consonant", () => {
    // 0.1 of the way is the second note of the scale: C4, three semitones above A3.
    expect(chimePitch(0.1)).toBeCloseTo(261.63, 1);
  });
});

/** A step whose chosen Token the model gave `modelProbability`, shown at temperature 0. */
function stepWithProbability(modelProbability: number): GenerationEvent {
  const chosen = { token: { id: 0, text: "x" }, probability: 1, modelProbability };
  const distribution = NextTokenDistribution.fromLogits(Float32Array.of(0));
  return { type: "step", step: { chosen, candidates: [chosen], distribution } };
}
