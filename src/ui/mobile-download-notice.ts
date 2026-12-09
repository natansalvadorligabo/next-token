import type { StringKey } from "../i18n/strings";
import type { ModelEntry } from "../model/model-list";
import type { Language } from "../preferences/language";
import { downloadSizeLabel } from "./download-size";

export interface MobileDownloadNoticeActions {
  /** The visitor tapped "Load model". */
  onLoad: () => void;
  /** Interface text in the current language. */
  text: (key: StringKey) => string;
}

/** The card that asks a mobile visitor before the model downloads. */
export interface MobileDownloadNotice {
  /** Shows the card for the model that would download, with its size. */
  showModel(model: ModelEntry, language: Language): void;
  hide(): void;
}

// Labels carry data-i18n so showLanguage rewrites them; the model name is set through textContent.
const NOTICE_HTML = `
  <section role="note" class="mb-6 rounded-xl border border-amber-500/40 bg-amber-50 p-4 text-amber-950 shadow-sm sm:p-6 dark:bg-amber-400/10 dark:text-amber-50">
    <h2 class="mb-2 text-lg font-semibold" data-i18n="mobile.title"></h2>
    <p class="mb-2 font-mono tabular-nums"><strong id="mobile-model" class="font-sans"></strong> · <span id="mobile-size"></span></p>
    <p class="mb-4 leading-relaxed" data-i18n="mobile.body"></p>
    <button id="mobile-load" type="button" data-sound="control" data-i18n="mobile.load"
      class="min-h-11 rounded-md bg-primary px-5 font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-ring"></button>
  </section>
`;

/**
 * Renders the mobile download notice into `root`, hidden until `showModel`. It never blocks the
 * page: the visitor can read, edit the seed text and pick another model meanwhile (spec #1, story 8).
 *
 * @example const notice = mountMobileDownloadNotice(root, { onLoad: () => startLoading(), text });
 */
export function mountMobileDownloadNotice(root: HTMLElement, actions: MobileDownloadNoticeActions): MobileDownloadNotice {
  root.innerHTML = NOTICE_HTML;
  root.hidden = true;
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    element.textContent = actions.text(element.dataset.i18n as StringKey);
  }
  const find = (selector: string): HTMLElement => {
    const element = root.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`expected ${selector} in the mobile download notice, found none`);
    return element;
  };
  find("#mobile-load").addEventListener("click", actions.onLoad);
  return {
    showModel: (model, language) => {
      find("#mobile-model").textContent = model.displayName;
      find("#mobile-size").textContent = `${downloadSizeLabel(model.downloadBytes, language)} ${actions.text("model.downloadSize")}`;
      root.hidden = false;
    },
    hide: () => {
      root.hidden = true;
    },
  };
}
