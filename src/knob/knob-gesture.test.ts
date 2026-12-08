import { describe, expect, it } from "vitest";
import { KnobGesture, type KnobEvent } from "./knob-gesture";

function recordedGesture(): { gesture: KnobGesture; events: KnobEvent[] } {
  const gesture = new KnobGesture({ pixelsPerToken: 10, maxTokens: 50, clickTolerance: 5 });
  const events: KnobEvent[] = [];
  gesture.subscribe((event) => events.push(event));
  return { gesture, events };
}

describe("KnobGesture", () => {
  it("a click without movement asks for one Token", () => {
    const { gesture, events } = recordedGesture();

    gesture.press({ x: 0, y: 0 });
    gesture.release();

    expect(events).toContainEqual({ type: "release", count: 1 });
  });

  it("dragging away asks for one Token per step of distance, in any direction", () => {
    const { gesture, events } = recordedGesture();

    gesture.press({ x: 100, y: 100 });
    gesture.move({ x: 100 - 30, y: 100 + 40 }); // 50 px away
    gesture.release();

    expect(events.at(-1)).toEqual({ type: "release", count: 5 });
  });

  it("never asks for more than the maximum Token count", () => {
    const { gesture, events } = recordedGesture();

    gesture.press({ x: 0, y: 0 });
    gesture.move({ x: 2000, y: 0 });
    gesture.release();

    expect(events.at(-1)).toEqual({ type: "release", count: 50 });
  });

  it("reports the live count and how far the drag is towards the maximum", () => {
    const { gesture, events } = recordedGesture();

    gesture.press({ x: 0, y: 0 });
    gesture.move({ x: 100, y: 0 });
    gesture.move({ x: 250, y: 0 });

    expect(events.filter((event) => event.type === "drag")).toEqual([
      { type: "drag", count: 10, fraction: 0.2 },
      { type: "drag", count: 25, fraction: 0.5 },
    ]);
  });

  it("a small wobble while pressing is still a click, not a drag", () => {
    const { gesture, events } = recordedGesture();

    gesture.press({ x: 0, y: 0 });
    gesture.move({ x: 3, y: 2 });
    gesture.release();

    expect(events).toEqual([{ type: "release", count: 1 }]);
    expect(gesture.state).toBe("idle");
  });

  it("is dragging while held past the click tolerance, and idle again on release", () => {
    const { gesture, events } = recordedGesture();

    gesture.press({ x: 0, y: 0 });
    gesture.move({ x: 40, y: 0 });
    const stateWhileHeld = gesture.state;
    gesture.release();

    expect(stateWhileHeld).toBe("dragging");
    expect(events.filter((event) => event.type === "state")).toEqual([
      { type: "state", state: "dragging" },
      { type: "state", state: "idle" },
    ]);
  });

  it("a cancelled drag asks for no Tokens", () => {
    const { gesture, events } = recordedGesture();

    gesture.press({ x: 0, y: 0 });
    gesture.move({ x: 40, y: 0 });
    gesture.cancel();
    gesture.release();

    expect(events.some((event) => event.type === "release")).toBe(false);
    expect(gesture.state).toBe("idle");
  });

  it("while generating, a press asks to stop instead of starting a drag", () => {
    const { gesture, events } = recordedGesture();
    gesture.showGenerating(true);

    gesture.press({ x: 0, y: 0 });
    gesture.move({ x: 40, y: 0 });
    gesture.release();

    expect(gesture.state).toBe("generating");
    expect(events).toEqual([{ type: "state", state: "generating" }, { type: "stop" }]);
  });

  it("returns to idle when generation ends", () => {
    const { gesture } = recordedGesture();
    gesture.showGenerating(true);

    gesture.showGenerating(false);

    expect(gesture.state).toBe("idle");
  });
});
