import type { SeedChoice, SeedText } from "../seeds/seed-texts";

export interface SeedPickerActions {
  /** The visitor picked a ready seed text or changed the text; called with the new choice. */
  onChooseSeed: (choice: SeedChoice) => void;
}

/** The part of the page where the visitor picks or edits the seed text. */
export interface SeedPicker {
  /** Shows the ready seed texts and the current choice's text in the editor. */
  showSeeds(seeds: readonly SeedText[], choice: SeedChoice, text: string): void;
}

/** Long enough to let a word be typed whole, short enough to feel live. */
const EDIT_DELAY_MS = 300;

// Interface text is filled in by showLanguage (data-i18n); seed titles and texts are set
// through textContent and value, never innerHTML.
const PICKER_HTML = `
  <section class="mb-6 rounded-xl border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
    <h2 class="mb-1 text-sm font-medium text-muted-foreground" data-i18n="seed.title"></h2>
    <p class="mb-3 text-sm text-muted-foreground" data-i18n="seed.hint"></p>
    <div id="seed-choices" role="group" data-i18n-label="seed.choose" class="mb-3 flex flex-wrap gap-2"></div>
    <textarea id="seed-editor" rows="3" spellcheck="false" data-i18n-label="seed.edit"
      class="w-full resize-y rounded-md border bg-background px-3 py-2 text-base leading-relaxed focus-visible:outline-2 focus-visible:outline-ring"></textarea>
  </section>
`;

/**
 * Renders the ready seed texts as buttons above an editable copy of the seed text.
 *
 * @example const picker = mountSeedPicker(element, { onChooseSeed });
 */
export function mountSeedPicker(root: HTMLElement, actions: SeedPickerActions): SeedPicker {
  root.innerHTML = PICKER_HTML;
  const choices = root.querySelector<HTMLElement>("#seed-choices");
  const editor = root.querySelector<HTMLTextAreaElement>("#seed-editor");
  if (!choices || !editor) throw new Error("expected #seed-choices and #seed-editor in the seed picker, found none");

  let editTimer: ReturnType<typeof setTimeout> | undefined;
  editor.addEventListener("input", () => {
    clearTimeout(editTimer);
    markChosen(choices, undefined);
    editTimer = setTimeout(() => actions.onChooseSeed({ kind: "own", text: editor.value }), EDIT_DELAY_MS);
  });

  return {
    showSeeds: (seeds, choice, text) => {
      clearTimeout(editTimer);
      choices.replaceChildren(
        ...seeds.map((seed) =>
          seedButton(seed, () => actions.onChooseSeed({ kind: "ready", id: seed.id })),
        ),
      );
      markChosen(choices, choice.kind === "ready" ? choice.id : undefined);
      if (editor.value !== text) editor.value = text;
    },
  };
}

function seedButton(seed: SeedText, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.seedId = seed.id;
  button.dataset.sound = "control";
  button.textContent = seed.title;
  button.className =
    "min-h-11 rounded-full border px-4 py-1 text-sm sm:min-h-10 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";
  button.addEventListener("click", onClick);
  return button;
}

function markChosen(choices: HTMLElement, chosenId: string | undefined): void {
  for (const button of choices.querySelectorAll<HTMLButtonElement>("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.seedId === chosenId));
  }
}
