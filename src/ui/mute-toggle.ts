import type { StringKey } from "../i18n/strings";

const SPEAKER = `<path d="M11 5 6 9H3v6h3l5 4z"/>`;
const SOUND_ON_ICON = `<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SPEAKER}<path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;
const MUTED_ICON = `<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SPEAKER}<path d="m16 9 6 6"/><path d="m22 9-6 6"/></svg>`;

/** The header button that turns sound off and on. */
export interface MuteToggle {
  showMuted(muted: boolean): void;
}

/**
 * Puts a mute button just before `sibling` (e.g. the theme toggle) and calls `onToggle` when pressed.
 *
 * @example
 * const toggle = mountMuteToggle(themeToggle, { onToggle, text: (key) => translate(language, key) });
 * toggle.showMuted(isSoundMuted(store));
 */
export function mountMuteToggle(
  sibling: Element,
  actions: { onToggle: () => void; text: (key: StringKey) => string },
): MuteToggle {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.sound = "control";
  button.className =
    "inline-flex size-11 items-center justify-center rounded-md border bg-background hover:bg-accent sm:size-10 focus-visible:outline-2 focus-visible:outline-ring";
  button.addEventListener("click", actions.onToggle);
  sibling.before(button);
  return {
    showMuted: (muted) => {
      // The label says what pressing does; tagged so a language switch (showLanguage) rewrites it.
      const label: StringKey = muted ? "sound.unmute" : "sound.mute";
      button.dataset.i18nLabel = label;
      button.setAttribute("aria-label", actions.text(label));
      button.title = actions.text(label);
      button.innerHTML = muted ? MUTED_ICON : SOUND_ON_ICON;
    },
  };
}
