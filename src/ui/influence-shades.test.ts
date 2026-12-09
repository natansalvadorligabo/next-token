import { describe, expect, it } from "vitest";
import type { PieceInfluence } from "../influence/influence";
import { InfluenceShades } from "./influence-shades";

const wordResult: PieceInfluence = {
  piece: { start: 2, end: 4, text: " blue sky" },
  influence: 0.3,
  chosenProbability: 0.6,
};

describe("InfluenceShades", () => {
  it("shades every Token of a word by its drop, relative to the chosen Token's probability", () => {
    const shades = new InfluenceShades();

    shades.keep(wordResult);

    expect(shades.tokenShade(2)).toEqual({ value: 0.3, strength: expect.closeTo(0.5) });
    expect(shades.tokenShade(3)).toEqual({ value: 0.3, strength: expect.closeTo(0.5) });
    expect(shades.tokenShade(4)).toBeUndefined();
  });

  it("shades a Noise block as one piece, and keeps the probability with and without Noise", () => {
    const shades = new InfluenceShades();

    shades.keep({
      piece: { start: 0, end: 900, text: "lighthouse", noiseBlock: 7 },
      influence: -0.1,
      chosenProbability: 0.5,
      chosenProbabilityWithoutNoise: 0.7,
    });

    expect(shades.noiseShade(7)).toEqual({ value: -0.1, strength: 0 });
    expect(shades.tokenShade(0)).toBeUndefined();
    expect(shades.noiseEffect).toEqual({ withNoise: 0.5, withoutNoise: 0.7 });
  });

  it("starting another measurement cancels the one before and drops its shades", () => {
    const shades = new InfluenceShades();
    const first = shades.startMeasuring();
    shades.keep(wordResult);

    shades.startMeasuring();

    expect(first.aborted).toBe(true);
    expect(shades.tokenShade(2)).toBeUndefined();
  });

  it("clearing cancels the measurement and drops every shade and the Noise effect", () => {
    const shades = new InfluenceShades();
    const measuring = shades.startMeasuring();
    shades.keep({ ...wordResult, chosenProbabilityWithoutNoise: 0.9 });

    shades.clear();

    expect(measuring.aborted).toBe(true);
    expect(shades.tokenShade(2)).toBeUndefined();
    expect(shades.noiseEffect).toBeUndefined();
  });
});
