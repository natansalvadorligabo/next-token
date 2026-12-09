import type { StringKey } from "../i18n/strings";
import { shadeByInfluence, type InfluenceShade } from "./influence-shading";

/** A Noise block as the Context shows it: collapsed to one marked block, not ~1,000 Token outlines. */
export interface NoiseBlockPiece {
  readonly id: number;
  readonly tokenCount: number;
  /** The whole block's Influence on the selected Token, once measured. */
  readonly influence?: InfluenceShade;
}

/**
 * One collapsed Noise block with its Token count and a button that removes it. Its labels carry
 * data-i18n so a language switch rewrites them.
 *
 * @example context.prepend(noiseBlockElement(piece, text, (id) => controller.removeNoise(id)));
 */
export function noiseBlockElement(
  piece: NoiseBlockPiece,
  text: (key: StringKey) => string,
  onRemove: (id: number) => void,
): HTMLElement {
  const block = document.createElement("span");
  block.className =
    "mr-2 mb-2 inline-flex items-center gap-2 rounded-md border border-dashed border-muted-foreground/60 bg-muted px-2 py-0.5 align-middle font-sans text-sm text-muted-foreground";
  const name = labelled("span", "noise.block", text);
  name.className = "font-medium";
  const count = document.createElement("span");
  count.className = "font-mono tabular-nums";
  // Read at render time so the number follows the page language (set by showLanguage).
  count.textContent = piece.tokenCount.toLocaleString(document.documentElement.lang || undefined);
  const unit = labelled("span", "noise.tokens", text);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "inline-flex size-8 items-center justify-center rounded-sm text-base leading-none hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";
  remove.dataset.i18nLabel = "noise.remove";
  remove.setAttribute("aria-label", text("noise.remove"));
  remove.title = text("noise.remove");
  remove.textContent = "×";
  remove.dataset.sound = "control";
  remove.addEventListener("click", () => onRemove(piece.id));
  block.append(name, count, unit, remove);
  if (piece.influence) shadeByInfluence(block, piece.influence, text);
  return block;
}

/**
 * The Add Noise button with a one-line explanation, rendered into `root`.
 *
 * @example mountNoiseButton(noiseRoot, { onAddNoise: () => controller.addNoise(nextNoise()), text });
 */
export function mountNoiseButton(
  root: HTMLElement,
  actions: { onAddNoise: () => void; text: (key: StringKey) => string },
): void {
  const section = document.createElement("section");
  section.className = "mb-6 flex flex-wrap items-center gap-3";
  const button = labelled("button", "noise.add", actions.text) as HTMLButtonElement;
  button.type = "button";
  button.dataset.sound = "control";
  button.className =
    "min-h-11 rounded-md border bg-card px-4 text-sm font-medium shadow-sm sm:min-h-10 transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";
  button.addEventListener("click", actions.onAddNoise);
  const hint = labelled("p", "noise.hint", actions.text);
  hint.className = "text-sm text-muted-foreground";
  section.append(button, hint);
  root.replaceChildren(section);
}

function labelled(tag: string, key: StringKey, text: (key: StringKey) => string): HTMLElement {
  const element = document.createElement(tag);
  element.dataset.i18n = key;
  element.textContent = text(key);
  return element;
}
