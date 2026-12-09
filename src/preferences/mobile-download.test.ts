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

  it("is a small touch screen, even without a mobile hint (an iPhone in Safari)", () => {
    expect(isMobileDevice({ mobileHint: undefined, coarsePointer: true, screenShortSide: 390 })).toBe(true);
  });

  it("is not a touch laptop, whose screen is a computer's", () => {
    expect(isMobileDevice({ mobileHint: false, coarsePointer: true, screenShortSide: 900 })).toBe(false);
  });

  it("is not a small screen driven by a mouse", () => {
    expect(isMobileDevice({ mobileHint: undefined, coarsePointer: false, screenShortSide: 390 })).toBe(false);
  });
});

describe("preloading the model on open", () => {
  it("preloads on a desktop", () => {
    expect(shouldPreloadModel(new InMemoryPreferenceStore(), DESKTOP)).toBe(true);
  });

  it("waits for the visitor on a phone", () => {
    expect(shouldPreloadModel(new InMemoryPreferenceStore(), PHONE)).toBe(false);
  });

  it("preloads on a touch laptop", () => {
    const touchLaptop = { mobileHint: false, coarsePointer: true, screenShortSide: 1080 };

    expect(shouldPreloadModel(new InMemoryPreferenceStore(), touchLaptop)).toBe(true);
  });

  it("preloads on a phone once the visitor has accepted the download on an earlier visit", () => {
    const store = new InMemoryPreferenceStore();

    acceptMobileDownload(store);

    expect(shouldPreloadModel(store, PHONE)).toBe(true);
  });
});
