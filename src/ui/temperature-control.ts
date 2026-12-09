import type { StringKey } from "../i18n/strings";

/** Where the slider starts: some variety, while still mostly following the model. */
export const DEFAULT_TEMPERATURE = 0.7;
const MAX_TEMPERATURE = 1.5;

export interface TemperatureActions {
  onChange: (temperature: number) => void;
  /** Interface text in the current language. */
  text: (key: StringKey) => string;
}

// Labels are tagged with data-i18n, so showLanguage rewrites them on a language switch.
const CONTROL_HTML = `
  <section class="mt-6 rounded-xl border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
    <div class="mb-3 flex items-baseline justify-between">
      <label for="temperature" class="text-sm font-medium text-muted-foreground" data-i18n="temperature.title"></label>
      <output id="temperature-value" for="temperature" class="font-mono text-sm tabular-nums"></output>
    </div>
    <input id="temperature" type="range" min="0" max="${MAX_TEMPERATURE}" step="0.1" value="${DEFAULT_TEMPERATURE}"
      class="w-full accent-primary" />
    <div class="mt-1 flex justify-between text-sm text-muted-foreground">
      <span data-i18n="temperature.mostLikely"></span>
      <span data-i18n="temperature.creative"></span>
    </div>
  </section>
`;

/**
 * Renders the temperature slider, from "always the most likely" to "creative", into `root`.
 *
 * @example mountTemperatureControl(container, { onChange: (t) => controller.changeTemperature(t), text });
 */
export function mountTemperatureControl(root: HTMLElement, actions: TemperatureActions): void {
  root.innerHTML = CONTROL_HTML;
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    element.textContent = actions.text(element.dataset.i18n as StringKey);
  }
  const slider = root.querySelector<HTMLInputElement>("#temperature");
  const value = root.querySelector<HTMLOutputElement>("#temperature-value");
  if (!slider || !value) throw new Error("expected #temperature and #temperature-value in the control, found none");
  const show = (): void => {
    value.textContent = slider.valueAsNumber.toFixed(1);
  };
  slider.addEventListener("input", () => {
    show();
    actions.onChange(slider.valueAsNumber);
  });
  show();
}
