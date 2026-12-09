import type { StringKey } from "../i18n/strings";
import type { ModelEntry } from "../model/model-list";
import type { Language } from "../preferences/language";
import { downloadSizeLabel } from "./download-size";

export interface ModelPickerActions {
  /** The visitor picked a model; called with its entry. */
  onChooseModel: (model: ModelEntry) => void;
  /** Interface text in the current language. */
  text: (key: StringKey) => string;
}

/** The part of the page where the visitor picks a model. */
export interface ModelPicker {
  /** Shows every model with its provider and download size, marking the chosen one. */
  showModels(models: readonly ModelEntry[], chosen: ModelEntry, language: Language): void;
}

// Interface text is filled in by showLanguage (data-i18n); model names are set through
// textContent, never innerHTML.
const PICKER_HTML = `
  <section class="mb-6 rounded-xl border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
    <h2 class="mb-1 text-sm font-medium text-muted-foreground" data-i18n="model.title"></h2>
    <p class="mb-3 text-sm text-muted-foreground" data-i18n="model.hint"></p>
    <div id="model-choices" role="group" data-i18n-label="model.choose" class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"></div>
  </section>
`;

/**
 * Renders one button per model, each showing its name, provider and download size.
 *
 * @example const picker = mountModelPicker(element, { onChooseModel, text });
 */
export function mountModelPicker(root: HTMLElement, actions: ModelPickerActions): ModelPicker {
  root.innerHTML = PICKER_HTML;
  const choices = root.querySelector<HTMLElement>("#model-choices");
  if (!choices) throw new Error("expected #model-choices in the model picker, found none");

  return {
    showModels: (models, chosen, language) => {
      choices.replaceChildren(
        ...models.map((model) => modelButton(model, language, actions)),
      );
      for (const button of choices.querySelectorAll<HTMLButtonElement>("button")) {
        button.setAttribute("aria-pressed", String(button.dataset.repository === chosen.repository));
      }
    },
  };
}

function modelButton(model: ModelEntry, language: Language, actions: ModelPickerActions): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.repository = model.repository;
  button.dataset.sound = "control";
  button.className =
    "group flex flex-col items-start rounded-lg border px-4 py-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";
  const name = document.createElement("span");
  name.className = "font-medium";
  name.textContent = model.displayName;
  const provider = document.createElement("span");
  provider.className = "text-sm text-muted-foreground group-aria-pressed:text-primary-foreground/80";
  provider.textContent = model.provider;
  const size = document.createElement("span");
  size.className = "mt-1 font-mono text-xs text-muted-foreground tabular-nums group-aria-pressed:text-primary-foreground/80";
  size.textContent = `${downloadSizeLabel(model.downloadBytes, language)} ${actions.text("model.downloadSize")}`;
  button.append(name, provider, size);
  button.addEventListener("click", () => actions.onChooseModel(model));
  return button;
}
