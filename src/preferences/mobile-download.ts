import type { PreferenceStore } from "./preference-store";

/** What the browser tells about the device, read once at startup. */
export interface DeviceSignals {
  /** `navigator.userAgentData.mobile`; undefined where the browser has no UA hints (Safari, Firefox). */
  readonly mobileHint: boolean | undefined;
  /** Whether the primary pointer is a finger (`(pointer: coarse)`). */
  readonly coarsePointer: boolean;
  /** The screen's shorter side in CSS pixels, so a narrowed desktop window doesn't count. */
  readonly screenShortSide: number;
}

/** A touch screen whose shorter side is below this is a phone's or a small tablet's. */
const SMALL_SCREEN_SIDE = 600;

const ACCEPTED_KEY = "next-token:mobile-download-accepted";

/**
 * Whether the visitor is on a phone or tablet, where a model download costs mobile data and runs
 * slowly: the browser says it is mobile, or a finger drives a small screen. A touch laptop, or a
 * small window on a computer, counts as a computer and preloads.
 *
 * @example isMobileDevice({ mobileHint: navigator.userAgentData?.mobile, coarsePointer, screenShortSide })
 */
export function isMobileDevice(signals: DeviceSignals): boolean {
  return signals.mobileHint === true || (signals.coarsePointer && signals.screenShortSide < SMALL_SCREEN_SIDE);
}

/**
 * Whether to download the model as soon as the page opens (spec #1, stories 1 and 8): always on
 * a desktop; on mobile only once the visitor has accepted the download, so a repeat visit with
 * the model cached doesn't ask again.
 *
 * @example if (shouldPreloadModel(store, signals)) void controller.loadModel(); else showMobileNotice();
 */
export function shouldPreloadModel(store: PreferenceStore, signals: DeviceSignals): boolean {
  return !isMobileDevice(signals) || store.read(ACCEPTED_KEY) === "true";
}

/**
 * Remembers that the visitor chose to download a model on this mobile device.
 *
 * @example loadButton.onclick = () => { acceptMobileDownload(store); void controller.loadModel(); };
 */
export function acceptMobileDownload(store: PreferenceStore): void {
  store.write(ACCEPTED_KEY, "true");
}
