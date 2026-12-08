import { describe, expect, it } from "vitest";
import { InMemoryPreferenceStore } from "../preferences/in-memory-preference-store";
import { isSoundMuted, toggleMute } from "./mute-preference";

describe("mute preference", () => {
  it("sound is on by default", () => {
    expect(isSoundMuted(new InMemoryPreferenceStore())).toBe(false);
  });

  it("toggling mutes, remembers it, and toggling again turns sound back on", () => {
    const store = new InMemoryPreferenceStore();

    expect(toggleMute(store)).toBe(true);
    expect(isSoundMuted(store)).toBe(true);
    expect(toggleMute(store)).toBe(false);
    expect(isSoundMuted(store)).toBe(false);
  });

  it("an unrecognised stored value leaves sound on", () => {
    const store = new InMemoryPreferenceStore();
    store.write("next-token:muted", "maybe");

    expect(isSoundMuted(store)).toBe(false);
  });
});
