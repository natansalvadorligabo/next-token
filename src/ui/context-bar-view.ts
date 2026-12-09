import type { ContextMeterReading } from "../context-meter/context-meter";
import type { StringKey } from "../i18n/strings";

// Labels carry data-i18n so showLanguage rewrites them on a language switch.
const BAR_HTML = `
  <section class="mb-6 rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
      <h2 class="font-medium text-muted-foreground" data-i18n="contextBar.title"></h2>
      <p class="font-mono tabular-nums">
        <span id="context-bar-count"></span>
        <span data-i18n="contextBar.tokens"></span>
        · <span id="context-bar-percent"></span>
      </p>
    </div>
    <div id="context-bar-track" role="meter" aria-valuemin="0" aria-valuemax="100"
      class="h-3 overflow-hidden rounded-full bg-muted">
      <div id="context-bar-fill" class="h-full rounded-full transition-[width,background-color] duration-200"></div>
    </div>
  </section>
`;

/** The context bar: share of the model's context window in use, with the exact Token count. */
export interface ContextBarView {
  showReading(reading: ContextMeterReading): void;
}

/**
 * Renders the context bar into `root`.
 *
 * @example
 * const bar = mountContextBarView(barRoot, (key) => translate(language, key));
 * meter.subscribe((reading) => bar.showReading(reading));
 */
export function mountContextBarView(root: HTMLElement, text: (key: StringKey) => string): ContextBarView {
  root.innerHTML = BAR_HTML;
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    element.textContent = text(element.dataset.i18n as StringKey);
  }
  const find = (selector: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`expected ${selector} in the context bar, found none`);
    return element;
  };
  return {
    showReading: (reading) => {
      // Read at render time so numbers follow the page language (set by showLanguage).
      const locale = document.documentElement.lang || undefined;
      const percent = reading.fill * 100;
      find("#context-bar-count").textContent =
        `${reading.tokenCount.toLocaleString(locale)} / ${reading.contextWindow.toLocaleString(locale)}`;
      find("#context-bar-percent").textContent =
        `${percent.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
      find("#context-bar-track").setAttribute("aria-valuenow", percent.toFixed(1));
      const fill = find("#context-bar-fill");
      fill.style.width = `${percent}%`;
      fill.style.backgroundColor = reading.colour;
    },
  };
}
