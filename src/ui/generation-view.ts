import type { Candidate, GenerationStep } from "../generation/generation-session";
import type { StringKey } from "../i18n/strings";
import type { KnobGesture } from "../knob/knob-gesture";
import type { LoadProgress } from "../model/model";
import { bindKnob } from "./knob-view";

/** A run of Context text, marked as generated or not. */
export interface ContextPiece {
  readonly text: string;
  readonly generated: boolean;
}

export interface GenerationActions {
  /** The knob's gesture; subscribe to it to generate or stop. */
  knob: KnobGesture;
  /** Interface text in the current language. */
  text: (key: StringKey) => string;
}

/** The parts of the page that show the model loading, the Context and the Candidates. */
export interface GenerationView {
  showLoadProgress(progress: LoadProgress): void;
  showLoadFailed(): void;
  showContext(pieces: readonly ContextPiece[]): void;
  showCandidates(step: GenerationStep | undefined): void;
  /** The knob works only once the model is ready. */
  enableKnob(enabled: boolean): void;
  /** Whether Tokens are being generated; while they are, the knob stops the generation. */
  showGenerating(generating: boolean): void;
}

// Text comes from translations (data-i18n, filled by showLanguage) or from the model via
// textContent, never through innerHTML, since Tokens are arbitrary text.
const VIEW_HTML = `
  <section class="mb-6" aria-live="polite">
    <div class="mb-2 flex items-baseline justify-between text-sm text-muted-foreground">
      <span id="model-status" data-i18n="model.downloading"></span>
      <span id="model-percent" class="font-mono tabular-nums"></span>
    </div>
    <div class="h-1.5 overflow-hidden rounded-full bg-muted">
      <div id="model-bar" class="h-full w-0 rounded-full bg-primary transition-[width] duration-300"></div>
    </div>
    <p id="model-notice" class="mt-2 hidden text-sm text-muted-foreground"></p>
  </section>
  <section class="mb-6 rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
    <h2 class="mb-1 text-sm font-medium text-muted-foreground" data-i18n="context.title"></h2>
    <p class="mb-3 text-sm text-muted-foreground" data-i18n="context.hint"></p>
    <p class="text-2xl leading-relaxed sm:text-3xl">
      <span id="context" class="whitespace-pre-wrap"></span>
      <span class="relative ml-1 inline-block translate-y-1 align-baseline">
        <button id="knob" type="button" disabled data-state="idle" data-i18n-label="knob.generate"
          class="group inline-flex size-9 cursor-grab items-center justify-center rounded-full border-2 border-primary bg-background transition select-none hover:scale-110 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 data-[state=dragging]:scale-125 data-[state=dragging]:cursor-grabbing data-[state=dragging]:bg-primary/15 data-[state=generating]:animate-pulse data-[state=generating]:cursor-pointer">
          <span class="size-3 rounded-full bg-primary transition-all group-data-[state=generating]:rounded-sm"></span>
        </button>
        <span id="knob-counter" hidden
          class="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-md bg-primary px-2 py-0.5 font-mono text-sm whitespace-nowrap text-primary-foreground tabular-nums shadow">
          <span id="knob-count">1</span> <span data-i18n="knob.countUnit"></span>
        </span>
      </span>
    </p>
  </section>
  <section class="rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
    <h2 class="mb-3 text-sm font-medium text-muted-foreground" data-i18n="candidates.title"></h2>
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
 * @example const view = mountGenerationView(document.querySelector("#generation")!, { knob, text });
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
    showLoadProgress: (progress) => showLoadProgress(find, label, progress),
    showLoadFailed: () => {
      label("#model-status", "model.failed");
      find("#model-percent").textContent = "";
    },
    showContext: (pieces) => find("#context").replaceChildren(...pieces.map(contextSpan)),
    showCandidates: (step) => {
      find("#candidates-empty").hidden = step !== undefined;
      find("#candidates").replaceChildren(...(step?.candidates ?? []).map((candidate) => candidateRow(candidate, step!)));
    },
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
  if (progress.stage === "ready" && progress.backend === "wasm") {
    label("#model-notice", "model.wasmNotice");
    find("#model-notice").classList.remove("hidden");
  }
}

// Each Token gets a faint outline, so the visitor sees the model reads word fragments.
const TOKEN_CLASS = "rounded-sm shadow-[inset_0_0_0_1px_var(--color-border)]";

function contextSpan(piece: ContextPiece): HTMLSpanElement {
  const span = document.createElement("span");
  span.textContent = piece.text;
  span.className = piece.generated ? `${TOKEN_CLASS} bg-accent text-accent-foreground` : TOKEN_CLASS;
  return span;
}

function candidateRow(candidate: Candidate, step: GenerationStep): HTMLLIElement {
  const isChosen = candidate.token.id === step.chosen.token.id;
  const percent = `${(candidate.probability * 100).toFixed(1)}%`;
  const row = document.createElement("li");
  row.className = `grid grid-cols-[minmax(6rem,10rem)_1fr_4rem] items-center gap-3 rounded-md px-2 py-1 ${
    isChosen ? "bg-accent font-semibold" : ""
  }`;
  const text = document.createElement("span");
  text.className = "truncate font-mono whitespace-pre";
  text.textContent = JSON.stringify(candidate.token.text); // Quotes make leading spaces visible.
  const track = document.createElement("span");
  track.className = "h-3 overflow-hidden rounded-full bg-muted";
  const bar = document.createElement("span");
  bar.className = `block h-full rounded-full ${isChosen ? "bg-primary" : "bg-muted-foreground/50"}`;
  bar.style.width = percent;
  track.append(bar);
  const value = document.createElement("span");
  value.className = "text-right font-mono text-sm tabular-nums";
  value.textContent = percent;
  row.append(text, track, value);
  return row;
}
