import type { PreferenceStore } from "../preferences/preference-store";

const MUTED_KEY = "next-token:muted";

/**
 * Whether the visitor turned sound off. Sound is on by default (spec #1).
 *
 * @example const cues = new SoundCues(synth, { muted: isSoundMuted(store) });
 */
export function isSoundMuted(store: PreferenceStore): boolean {
  return store.read(MUTED_KEY) === "true";
}

/**
 * Flips sound between on and muted, remembers it for the next visit, and returns whether it is now muted.
 *
 * @example muteButton.onclick = () => cues.changeMuted(toggleMute(store));
 */
export function toggleMute(store: PreferenceStore): boolean {
  const muted = !isSoundMuted(store);
  store.write(MUTED_KEY, String(muted));
  return muted;
}
