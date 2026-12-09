import { describe, expect, it } from "vitest";
import { hoverOf, interactionOf, type SoundTarget } from "./pointer-sounds";

/** A Token with probability 0.5 at the centre of a 1,000 px wide window. */
function tokenTarget(overrides: Partial<SoundTarget> = {}): SoundTarget {
  return { sound: "token", probability: "0.5", centreX: 500, viewportWidth: 1_000, ...overrides };
}

describe("hoverOf", () => {
  it("reads a Token's probability and Influence from the page", () => {
    expect(hoverOf(tokenTarget({ influence: "0.25" }), "mouse")).toEqual({
      target: "token",
      pan: 0,
      probability: 0.5,
      influence: 0.25,
    });
  });

  it("pans by where the element sits, never hard to one side", () => {
    const left = hoverOf(tokenTarget({ centreX: 0 }), "mouse");
    const right = hoverOf(tokenTarget({ centreX: 1_000 }), "pen");

    expect(left?.pan).toBeLessThan(-0.5);
    expect(left?.pan).toBeGreaterThan(-1);
    expect(right?.pan).toBeGreaterThan(0.5);
    expect(right?.pan).toBeLessThan(1);
  });

  it("a seed Token or a control has no probability", () => {
    expect(hoverOf({ sound: "control", centreX: 500, viewportWidth: 1_000 }, "mouse")).toEqual({ target: "control", pan: 0 });
  });

  it("stays silent for touch, so scrolling on a phone makes no sound", () => {
    expect(hoverOf(tokenTarget(), "touch")).toBeUndefined();
  });

  it("stays silent for anything not marked as sounding", () => {
    expect(hoverOf(tokenTarget({ sound: undefined }), "mouse")).toBeUndefined();
    expect(hoverOf(tokenTarget({ sound: "banner" }), "mouse")).toBeUndefined();
  });
});

describe("interactionOf", () => {
  it("a click on a generated Token selects it; on a Candidate forces it", () => {
    expect(interactionOf(tokenTarget({ probability: "0.9" }))).toEqual({ type: "select-token", probability: 0.9, pan: 0 });
    expect(interactionOf(tokenTarget({ sound: "candidate" }))).toEqual({ type: "force-candidate", probability: 0.5, pan: 0 });
  });

  it("a click on a seed Token or a control has no interaction cue of its own", () => {
    expect(interactionOf(tokenTarget({ probability: undefined }))).toBeUndefined();
    expect(interactionOf(tokenTarget({ sound: "control" }))).toBeUndefined();
  });
});
