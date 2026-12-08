import { translate, type StringKey } from "../i18n/strings";
import { LANGUAGES, type Language } from "../preferences/language";
import type { Theme } from "../preferences/theme";

export interface AppShellActions {
  onToggleTheme: () => void;
  onChooseLanguage: (language: Language) => void;
}

const LANGUAGE_NAMES: Record<Language, string> = { en: "English", "pt-BR": "Português (BR)" };

const SHELL_HTML = `
  <header class="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
    <h1 class="font-mono text-lg font-semibold tracking-tight">next-token</h1>
    <div class="flex items-center gap-2">
      <label class="sr-only" for="language" data-i18n="language.label"></label>
      <select id="language" class="h-9 rounded-md border bg-background px-2 text-sm">
        ${LANGUAGES.map((language) => `<option value="${language}">${LANGUAGE_NAMES[language]}</option>`).join("")}
      </select>
      <button id="theme-toggle" type="button" data-i18n-label="theme.toggle"
        class="inline-flex size-9 items-center justify-center rounded-md border bg-background text-base hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
      </button>
    </div>
  </header>
  <main class="mx-auto max-w-5xl px-4 pb-12 sm:px-6">
    <p class="mb-6 text-2xl font-medium tracking-tight sm:text-3xl" data-i18n="app.tagline"></p>
    <section class="rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
      <p class="text-muted-foreground" data-i18n="app.placeholder"></p>
    </section>
  </main>
`;

/**
 * Renders the page frame (header, theme toggle, language switch) into `root`.
 *
 * @example mountAppShell(document.querySelector("#app")!, { onToggleTheme, onChooseLanguage });
 */
export function mountAppShell(root: HTMLElement, actions: AppShellActions): void {
  root.innerHTML = SHELL_HTML;
  root.querySelector("#theme-toggle")?.addEventListener("click", actions.onToggleTheme);
  const languageSelect = root.querySelector<HTMLSelectElement>("#language");
  languageSelect?.addEventListener("change", () => {
    actions.onChooseLanguage(languageSelect.value as Language);
  });
}

/** Shows the given theme on the page and on the toggle's icon. */
export function showTheme(theme: Theme): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
  const toggle = document.querySelector("#theme-toggle");
  if (toggle) toggle.textContent = theme === "dark" ? "☀" : "☾";
}

/** Rewrites every translatable text on the page in the given language. */
export function showLanguage(language: Language): void {
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
    element.textContent = translate(language, element.dataset.i18n as StringKey);
  }
  for (const element of document.querySelectorAll<HTMLElement>("[data-i18n-label]")) {
    const label = translate(language, element.dataset.i18nLabel as StringKey);
    element.setAttribute("aria-label", label);
    element.title = label;
  }
  const languageSelect = document.querySelector<HTMLSelectElement>("#language");
  if (languageSelect) languageSelect.value = language;
}
