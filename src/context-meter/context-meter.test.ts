import { describe, expect, it } from "vitest";
import { ContextMeter, contextMeterReading } from "./context-meter";

const GREEN = "oklch(0.72 0.19 145)";
const RED = "oklch(0.63 0.24 27)";

describe("contextMeterReading", () => {
  it("fills the bar with the share of the context window the Context uses", () => {
    expect(contextMeterReading(1_000, 40_000).fill).toBe(0.025);
  });

  it("is green with no colour progress at 0% of the window", () => {
    const reading = contextMeterReading(0, 40_000);

    expect(reading.colour).toBe(GREEN);
    expect(reading.colourProgress).toBe(0);
  });

  it("is fully red at exactly 15% of the window", () => {
    const reading = contextMeterReading(6_000, 40_000);

    expect(reading.colour).toBe(RED);
    expect(reading.colourProgress).toBe(1);
  });

  it("stays red beyond 15% of the window", () => {
    const reading = contextMeterReading(30_000, 40_000);

    expect(reading.colour).toBe(RED);
    expect(reading.colourProgress).toBe(1);
    expect(reading.fill).toBe(0.75);
  });

  it("is halfway between green and red at 7.5% of the window", () => {
    const reading = contextMeterReading(3_000, 40_000);

    expect(reading.colourProgress).toBe(0.5);
    expect(reading.colour).toBe("oklch(0.675 0.215 86)");
  });
});

describe("ContextMeter", () => {
  it("tells subscribers the new reading whenever the Context size is measured", () => {
    const meter = new ContextMeter(40_000);
    const progress: number[] = [];
    meter.subscribe((reading) => progress.push(reading.colourProgress));

    meter.measure(0);
    meter.measure(3_000);
    meter.measure(6_000);

    expect(progress).toEqual([0, 0.5, 1]);
    expect(meter.reading.tokenCount).toBe(6_000);
  });

  it("stops telling a subscriber once it unsubscribes", () => {
    const meter = new ContextMeter(40_000);
    const counts: number[] = [];
    const unsubscribe = meter.subscribe((reading) => counts.push(reading.tokenCount));

    meter.measure(10);
    unsubscribe();
    meter.measure(20);

    expect(counts).toEqual([10]);
  });
});
