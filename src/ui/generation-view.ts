import type { Candidate, GenerationStep } from "../generation/generation-session";
import type { StringKey } from "../i18n/strings";
import type { KnobGesture } from "../knob/knob-gesture";
import type { LoadProgress } from "../model/model";
import { bindKnob } from "./knob-view";
import { shadeByInfluence, type InfluenceShade } from "./influence-shading";
import { noiseBlockElement, type NoiseBlockPiece } from "./noise-view";

export type { InfluenceShade } from "./influence-shading";
export type { NoiseBlockPiece } from "./noise-view";

/** A run of Context text, marked as generated or not. */
export interface ContextPiece {
  readonly text: string;
  readonly generated: boolean;
  /** For a generated Token, the Generation step that picked it. */
  readonly stepIndex?: number;
  /** For a generated Token, whether it is a Forced token. */
  readonly forced?: boolean;
  /**
   * For a generated Token, the model's own probability for it (temperature 1), whatever the
   * temperature that picked it; its hover and click cues are pitched by it.
   */
  readonly probability?: number;
  /** The Influence of this piece's word on the selected Token, once measured. */
  readonly influence?: InfluenceShade;
}

/**
 * The chosen Token's probability with the whole Context and with every Noise block removed:
 * the model's own probability (temperature 1), not the temperature-adjusted one in its bar.
 */
export interface NoiseEffect {
  readonly withNoise: number;
  readonly withoutNoise: number;
}

export interface GenerationActions {
  /** The knob's gesture; subscribe to it to generate or stop. */
  knob: KnobGesture;
  /** Interface text in the current language. */
  text: (key: StringKey) => string;
  /** A click on a generated Token: select its Generation step. */
  onSelectStep: (stepIndex: number) => void;
  /** A click on a Candidate: force it at the selected Generation step. */
  onForceCandidate: (candidate: Candidate) => void;
  /** The visitor removed a Noise block from the Context. */
  onRemoveNoise: (id: number) => void;
}

/** The parts of the page that show the model loading, the Context and the Candidates. */
export interface GenerationView {
  showLoadProgress(progress: LoadProgress): void;
  showLoadFailed(): void;
  showContext(pieces: readonly ContextPiece[]): void;
  /** The Noise blocks, shown ahead of the seed as they sit in the Context. */
  showNoiseBlocks(blocks: readonly NoiseBlockPiece[]): void;
  /** How Noise changed the selected Token's probability; undefined hides it. */
  showNoiseEffect(effect: NoiseEffect | undefined): void;
  showCandidates(step: GenerationStep | undefined): void;
  /** Marks the generated Token of the selected Generation step, if any. */
  showSelectedStep(stepIndex: number | undefined): void;
  /** The knob works only once the model is ready. */
  enableKnob(enabled: boolean): void;
  /** Whether Tokens are being generated; while they are, the knob stops the generation. */
  showGenerating(generating: boolean): void;
}

// Text comes from translations (data-i18n, filled by showLanguage) or from the model via
// textContent, never through innerHTML, since Tokens are arbitrary text.
const VIEW_HTML = `
  <section id="model-load" hidden class="mb-6" aria-live="polite">
    <div class="mb-2 flex items-baseline justify-between text-sm text-muted-foreground">
      <span id="model-status" data-i18n="model.downloading"></span>
      <span id="model-percent" class="font-mono tabular-nums"></span>
    </div>
    <div class="h-1.5 overflow-hidden rounded-full bg-muted">
      <div id="model-bar" class="h-full w-0 rounded-full bg-primary transition-[width] duration-300"></div>
    </div>
    <p id="model-notice" class="mt-2 hidden text-sm text-muted-foreground"></p>
  </section>
  <section class="mb-6 rounded-xl border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
    <h2 class="mb-1 text-sm font-medium text-muted-foreground" data-i18n="context.title"></h2>
    <p class="mb-3 text-sm text-muted-foreground" data-i18n="context.hint"></p>
    <p class="text-[clamp(1.375rem,1rem+1.25vw,2.25rem)] leading-relaxed [overflow-wrap:anywhere]">
      <span id="noise-blocks" class="flex flex-wrap empty:hidden"></span><span id="context" class="whitespace-pre-wrap"></span>
      <span class="relative ml-1 inline-block translate-y-1 align-baseline">
        <button id="knob" type="button" disabled data-state="idle" data-sound="control" data-i18n-label="knob.generate"
          class="group inline-flex size-11 cursor-grab items-center justify-center rounded-full border-2 border-primary bg-background transition select-none hover:scale-110 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 data-[state=dragging]:scale-125 data-[state=dragging]:cursor-grabbing data-[state=dragging]:bg-primary/15 data-[state=generating]:animate-pulse data-[state=generating]:cursor-pointer">
          <span class="size-4 rounded-full bg-primary transition-all group-data-[state=generating]:rounded-sm"></span>
        </button>
        <span id="knob-counter" hidden
          class="pointer-events-none absolute right-0 bottom-full mb-2 rounded-md bg-primary px-2 py-0.5 font-mono text-sm whitespace-nowrap text-primary-foreground tabular-nums shadow">
          <span id="knob-count">1</span> <span data-i18n="knob.countUnit"></span>
        </span>
      </span>
    </p>
    <p id="influence-note" hidden class="mt-4 text-sm text-muted-foreground" data-i18n="influence.note"></p>
    <p id="noise-effect" hidden class="mt-2 flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
      <span data-i18n="influence.noiseEffect"></span>
      <span><strong id="noise-effect-with" class="font-mono text-base text-foreground tabular-nums"></strong> <span data-i18n="influence.withNoise"></span></span>
      <span aria-hidden="true">·</span>
      <span><strong id="noise-effect-without" class="font-mono text-base text-foreground tabular-nums"></strong> <span data-i18n="influence.withoutNoise"></span></span>
    </p>
  </section>
  <section class="rounded-xl border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
    <h2 class="mb-1 text-sm font-medium text-muted-foreground" data-i18n="candidates.title"></h2>
    <p class="mb-3 text-sm text-muted-foreground" data-i18n="candidates.hint"></p>
    <p id="candidates-empty" class="text-muted-foreground" data-i18n="candidates.empty"></p>
    <ol id="candidates" class="space-y-2"></ol>
  </section>
`;

const STATUS_TEXT: Record<LoadProgress["stage"], StringKey> = {
  downloading: "model.downloading",
  "warming-up": "model.warmingUp",
  ready: "model.ready",
};

/**
 * Renders the model status, Context with its knob, and Candidates into `root`.
 *
 * @example
 * const view = mountGenerationView(document.querySelector("#generation")!, {
 *   knob, text, onSelectStep: (i) => controller.selectStep(i), onForceCandidate: (c) => controller.forceCandidate(c),
 * });
 */
export function mountGenerationView(root: HTMLElement, actions: GenerationActions): GenerationView {
  root.innerHTML = VIEW_HTML;
  const find = (selector: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`expected ${selector} in the generation view, found none`);
    return element;
  };
  // Sets the text now and tags it, so a later language switch rewrites it too.
  const label = (selector: string, key: StringKey): void => {
    const element = find(selector);
    element.dataset.i18n = key;
    element.textContent = actions.text(key);
  };
  const knob = find("#knob") as HTMLButtonElement;
  bindKnob({ knob, counter: find("#knob-counter"), count: find("#knob-count") }, actions.knob, actions.text);

  return {
    // Hidden until a load starts, which on mobile waits for the visitor.
    showLoadProgress: (progress) => {
      find("#model-load").hidden = false;
      showLoadProgress(find, label, progress);
    },
    showLoadFailed: () => {
      find("#model-load").hidden = false;
      label("#model-status", "model.failed");
      find("#model-percent").textContent = "";
    },
    showNoiseBlocks: (blocks) =>
      find("#noise-blocks").replaceChildren(
        ...blocks.map((block) => noiseBlockElement(block, actions.text, actions.onRemoveNoise)),
      ),
    showNoiseEffect: (effect) => showNoiseEffect(find, effect),
    showContext: (pieces) => {
      find("#context").replaceChildren(...pieces.map((piece) => shadedByInfluence(contextSpan(piece, actions), piece, actions)));
      find("#influence-note").hidden = !pieces.some((piece) => piece.influence !== undefined);
    },
    showCandidates: (step) => {
      find("#candidates-empty").hidden = step !== undefined;
      const rows = (step?.candidates ?? []).map((candidate) => candidateRow(candidate, step!, actions));
      find("#candidates").replaceChildren(...rows);
    },
    showSelectedStep: (stepIndex) => showSelectedStep(find("#context"), stepIndex),
    enableKnob: (enabled) => {
      knob.disabled = !enabled;
    },
    showGenerating: (generating) => actions.knob.showGenerating(generating),
  };
}

function showLoadProgress(
  find: (selector: string) => HTMLElement,
  label: (selector: string, key: StringKey) => void,
  progress: LoadProgress,
): void {
  const fraction = progress.stage === "downloading" ? progress.fraction : 1;
  find("#model-bar").style.width = `${Math.round(fraction * 100)}%`;
  find("#model-percent").textContent = progress.stage === "downloading" ? `${Math.round(fraction * 100)}%` : "";
  label("#model-status", STATUS_TEXT[progress.stage]);
  // Decided per load, since a model picked later may land on another backend.
  const onWasm = progress.stage === "ready" && progress.backend === "wasm";
  if (onWasm) label("#model-notice", "model.wasmNotice");
  find("#model-notice").classList.toggle("hidden", !onWasm);
}

// Each Token gets a faint outline, so the visitor sees the model reads word fragments.
const TOKEN_CLASS = "rounded-sm shadow-[inset_0_0_0_1px_var(--color-border)]";

/** How a Forced token stands out from the model's own choices, in the text and the Candidates. */
const FORCED_CLASSES = "bg-amber-200 text-amber-950 dark:bg-amber-400/25 dark:text-amber-100";

/** Sets a translated aria-label and title now, tagged so a language switch rewrites them. */
function labelWith(element: HTMLElement, key: StringKey, text: (key: StringKey) => string): void {
  element.dataset.i18nLabel = key;
  element.setAttribute("aria-label", text(key));
  element.title = text(key);
}

function contextSpan(piece: ContextPiece, actions: GenerationActions): HTMLElement {
  const stepIndex = piece.stepIndex;
  if (!piece.generated || stepIndex === undefined) {
    const span = document.createElement("span");
    span.textContent = piece.text;
    span.className = TOKEN_CLASS;
    span.dataset.sound = "token";
    return span;
  }
  // A button, so a generated Token can be picked with the keyboard as well as the pointer.
  const token = document.createElement("button");
  token.type = "button";
  token.textContent = piece.text;
  token.dataset.step = String(stepIndex);
  // Read by the hover and click cues (src/sound/pointer-sounds.ts).
  token.dataset.sound = "token";
  if (piece.probability !== undefined) token.dataset.probability = String(piece.probability);
  token.className = `${TOKEN_CLASS} cursor-pointer whitespace-pre-wrap transition hover:ring-2 hover:ring-ring focus-visible:outline-2 focus-visible:outline-ring data-[selected]:ring-2 data-[selected]:ring-primary ${
    piece.forced ? `${FORCED_CLASSES} underline decoration-dotted underline-offset-4` : "bg-accent text-accent-foreground"
  }`;
  labelWith(token, "context.selectToken", actions.text);
  token.addEventListener("click", () => actions.onSelectStep(stepIndex));
  return token;
}

function shadedByInfluence(element: HTMLElement, piece: ContextPiece, actions: GenerationActions): HTMLElement {
  if (!piece.influence) return element;
  shadeByInfluence(element, piece.influence, actions.text);
  // Pitches the word's hover cue (src/sound/pointer-sounds.ts).
  element.dataset.influence = String(piece.influence.strength);
  return element;
}

function showNoiseEffect(find: (selector: string) => HTMLElement, effect: NoiseEffect | undefined): void {
  find("#noise-effect").hidden = effect === undefined;
  if (!effect) return;
  find("#noise-effect-with").textContent = `${(effect.withNoise * 100).toFixed(1)}%`;
  find("#noise-effect-without").textContent = `${(effect.withoutNoise * 100).toFixed(1)}%`;
}

function showSelectedStep(context: HTMLElement, stepIndex: number | undefined): void {
  for (const token of context.querySelectorAll<HTMLElement>("[data-step]")) {
    token.toggleAttribute("data-selected", token.dataset.step === String(stepIndex));
  }
}

function candidateRow(candidate: Candidate, step: GenerationStep, actions: GenerationActions): HTMLLIElement {
  const isChosen = candidate.token.id === step.chosen.token.id;
  const isForced = isChosen && step.forced === true;
  const percent = `${(candidate.probability * 100).toFixed(1)}%`;
  const row = document.createElement("li");
  const pick = document.createElement("button");
  pick.type = "button";
  pick.className = `grid w-full cursor-pointer min-h-11 grid-cols-[minmax(5rem,10rem)_1fr_4.5rem] items-center gap-2 rounded-md px-2 py-1.5 text-left sm:gap-3 transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring ${
    isForced ? `${FORCED_CLASSES} font-semibold` : isChosen ? "bg-accent font-semibold" : ""
  }`;
  labelWith(pick, "candidates.force", actions.text);
  pick.dataset.sound = "candidate";
  // The model's own probability, so its pitch carries confidence at any temperature, as a Token's does.
  pick.dataset.probability = String(candidate.modelProbability);
  pick.addEventListener("click", () => actions.onForceCandidate(candidate));
  const text = document.createElement("span");
  text.className = "truncate font-mono whitespace-pre";
  text.textContent = JSON.stringify(candidate.token.text); // Quotes make leading spaces visible.
  if (isForced) text.append(" ", forcedBadge(actions));
  const track = document.createElement("span");
  track.className = "h-3 overflow-hidden rounded-full bg-muted";
  const bar = document.createElement("span");
  bar.className = `block h-full rounded-full ${
    isForced ? "bg-amber-500" : isChosen ? "bg-primary" : "bg-muted-foreground/50"
  }`;
  bar.style.width = percent;
  track.append(bar);
  const value = document.createElement("span");
  value.className = "text-right font-mono text-sm tabular-nums";
  value.textContent = percent;
  pick.append(text, track, value);
  row.append(pick);
  return row;
}

function forcedBadge(actions: GenerationActions): HTMLSpanElement {
  const badge = document.createElement("span");
  badge.className = "rounded-sm px-1 font-sans text-xs font-medium tracking-wide uppercase";
  badge.dataset.i18n = "candidates.forced";
  badge.textContent = actions.text("candidates.forced");
  return badge;
}
