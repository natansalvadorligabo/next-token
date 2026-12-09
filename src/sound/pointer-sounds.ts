import type { Hover, HoverTarget, Interaction, SoundCues } from "./sound-cues";

/** How far from the centre a cue can pan: never hard to one side, which sounds like a broken speaker. */
const PAN_WIDTH = 0.8;

const HOVER_TARGETS: readonly string[] = ["token", "candidate", "control"] satisfies readonly HoverTarget[];

/**
 * What the page says about an element that can sound: its `data-sound` kind ("token",
 * "candidate" or "control"), `data-probability` and `data-influence`, and where it sits.
 */
export interface SoundTarget {
  readonly sound?: string;
  readonly probability?: string;
  readonly influence?: string;
  /** The element's horizontal centre, in px from the window's left edge. */
  readonly centreX: number;
  readonly viewportWidth: number;
}

/**
 * The hover cue for the pointer entering `target`, or undefined when it shouldn't sound:
 * touch pointers (a finger scrolling past Tokens) and elements not marked as sounding.
 *
 * @example hoverOf({ sound: "token", probability: "0.5", centreX: 500, viewportWidth: 1000 }, "mouse")
 * // { target: "token", pan: 0, probability: 0.5 }
 */
export function hoverOf(target: SoundTarget, pointerType: string): Hover | undefined {
  if (pointerType === "touch" || !isHoverTarget(target.sound)) return undefined;
  const probability = numberOrUndefined(target.probability);
  const influence = numberOrUndefined(target.influence);
  return {
    target: target.sound,
    pan: panOf(target),
    ...(probability !== undefined && { probability }),
    ...(influence !== undefined && { influence }),
  };
}

/**
 * The interaction cue for a click on `target`: selecting a generated Token or forcing a
 * Candidate. Other clicks have their own cues where they're handled, or none.
 *
 * @example interactionOf({ sound: "candidate", probability: "0.2", centreX: 0, viewportWidth: 800 })
 */
export function interactionOf(target: SoundTarget): Interaction | undefined {
  const probability = numberOrUndefined(target.probability);
  if (probability === undefined) return undefined;
  if (target.sound === "token") return { type: "select-token", probability, pan: panOf(target) };
  if (target.sound === "candidate") return { type: "force-candidate", probability, pan: panOf(target) };
  return undefined;
}

/**
 * Plays hover and click cues for every element under `root` marked with `data-sound`.
 * Hover sounds once per element entered, not again for its children.
 *
 * @example listenForPointerSounds(document.body, soundCues);
 */
export function listenForPointerSounds(root: HTMLElement, cues: Pick<SoundCues, "hearHover" | "hearInteraction">): void {
  let hovered: HTMLElement | null = null;
  root.addEventListener("pointerover", (event) => {
    const element = soundingElement(event.target);
    if (element === hovered) return;
    hovered = element;
    const hover = element && hoverOf(soundTargetOf(element), event.pointerType);
    if (hover) cues.hearHover(hover);
  });
  // Capture: a click often re-renders what was clicked, and a detached element has no position to pan by.
  root.addEventListener(
    "click",
    (event) => {
      const element = soundingElement(event.target);
      const interaction = element && interactionOf(soundTargetOf(element));
      if (interaction) cues.hearInteraction(interaction);
    },
    { capture: true },
  );
}

function soundingElement(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>("[data-sound]") : null;
}

function soundTargetOf(element: HTMLElement): SoundTarget {
  const box = element.getBoundingClientRect();
  return {
    ...element.dataset,
    centreX: box.left + box.width / 2,
    viewportWidth: document.documentElement.clientWidth,
  };
}

function isHoverTarget(sound: string | undefined): sound is HoverTarget {
  return sound !== undefined && HOVER_TARGETS.includes(sound);
}

function panOf(target: SoundTarget): number {
  if (target.viewportWidth <= 0) return 0;
  const position = (target.centreX / target.viewportWidth) * 2 - 1;
  return Math.max(-1, Math.min(1, position)) * PAN_WIDTH;
}

function numberOrUndefined(text: string | undefined): number | undefined {
  if (text === undefined || text === "") return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}
