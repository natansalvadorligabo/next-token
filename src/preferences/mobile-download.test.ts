import { describe, expect, it } from "vitest";
import { InMemoryPreferenceStore } from "./in-memory-preference-store";
import { acceptMobileDownload, isMobileDevice, shouldPreloadModel, type DeviceSignals } from "./mobile-download";

const DESKTOP: DeviceSignals = { mobileHint: false, coarsePointer: false, screenShortSide: 1080 };
const PHONE: DeviceSignals = { mobileHint: true, coarsePointer: true, screenShortSide: 390 };

describe("mobile device", () => {
  it("is not a desktop with a mouse and a large screen", () => {
    expect(isMobileDevice(DESKTOP)).toBe(false);
  });

  it("is a browser that says it is mobile", () => {
    expect(isMobileDevice({ ...DESKTOP, mobileHint: true })).toBe(true);
  });

  it("is a device driven by touch, even without a mobile hint (an iPad in Safari)", () => {
    expect(isMobileDevice({ mobileHint: undefined, coarsePointer: true, screenShortSide: 820 })).toBe(true);
  });

  it("is a small screen, even with a mouse", () => {
    expect(isMobileDevice({ mobileHint: undefined, coarsePointer: false, screenShortSide: 390 })).toBe(true);
  });
});

describe("preloading the model on open", () => {
  it("preloads on a desktop", () => {
    expect(shouldPreloadModel(new InMemoryPreferenceStore(), DESKTOP)).toBe(true);
  });

  it("waits for the visitor on a phone", () => {
    expect(shouldPreloadModel(new InMemoryPreferenceStore(), PHONE)).toBe(false);
  });

  it("preloads on a phone once the visitor has accepted the download on an earlier visit", () => {
    const store = new InMemoryPreferenceStore();

    acceptMobileDownload(store);

    expect(shouldPreloadModel(store, PHONE)).toBe(true);
  });
});
