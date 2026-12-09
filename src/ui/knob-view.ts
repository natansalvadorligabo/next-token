import type { StringKey } from "../i18n/strings";
import type { KnobGesture, KnobState } from "../knob/knob-gesture";

/** The parts of the page the knob gesture drives. */
export interface KnobElements {
  readonly knob: HTMLButtonElement;
  /** Shown only while dragging. */
  readonly counter: HTMLElement;
  /** The live Token count inside the counter. */
  readonly count: HTMLElement;
}

const LABEL: Record<KnobState, StringKey> = {
  idle: "knob.generate",
  dragging: "knob.generate",
  generating: "knob.stop",
};

/**
 * Feeds the knob button's pointer events (mouse, pen and touch) into `gesture`,
 * and shows the gesture's state and live Token count on the page.
 *
 * @example bindKnob({ knob, counter, count }, gesture, (key) => translate(language, key));
 */
export function bindKnob(elements: KnobElements, gesture: KnobGesture, text: (key: StringKey) => string): void {
  const { knob } = elements;
  knob.style.touchAction = "none"; // Otherwise a touch drag scrolls the page instead.
  knob.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    knob.setPointerCapture(event.pointerId);
    gesture.press({ x: event.clientX, y: event.clientY });
  });
  knob.addEventListener("pointermove", (event) => gesture.move({ x: event.clientX, y: event.clientY }));
  knob.addEventListener("pointerup", () => gesture.release());
  knob.addEventListener("pointercancel", () => gesture.cancel());
  // Pointer events cover mouse, pen and touch; a click with detail 0 came from the keyboard.
  knob.addEventListener("click", (event) => {
    if (event.detail !== 0) return;
    gesture.press({ x: 0, y: 0 });
    gesture.release();
  });

  gesture.subscribe((event) => {
    if (event.type === "state") showKnobState(elements, event.state, text);
    if (event.type === "drag") elements.count.textContent = String(event.count);
  });
  showKnobState(elements, gesture.state, text);
}

function showKnobState(elements: KnobElements, state: KnobState, text: (key: StringKey) => string): void {
  const { knob, counter, count } = elements;
  knob.dataset.state = state;
  // Tagged so a language switch (showLanguage) rewrites the label too.
  knob.dataset.i18nLabel = LABEL[state];
  knob.setAttribute("aria-label", text(LABEL[state]));
  knob.title = text(LABEL[state]);
  counter.hidden = state !== "dragging";
  if (state === "dragging") count.textContent = "1";
}
