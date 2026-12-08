import "./styles.css";
import { chooseLanguage, currentLanguage } from "./preferences/language";
import { LocalStoragePreferenceStore } from "./preferences/preference-store";
import { currentTheme, toggleTheme, type Theme } from "./preferences/theme";
import { mountAppShell, showLanguage, showTheme } from "./ui/app-shell";

const store = new LocalStoragePreferenceStore(window.localStorage);
const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const systemTheme = (): Theme => (systemDarkQuery.matches ? "dark" : "light");

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error('expected an element with id "app" in index.html, found none');

mountAppShell(root, {
  onToggleTheme: () => showTheme(toggleTheme(store, systemTheme())),
  onChooseLanguage: (language) => {
    chooseLanguage(store, language);
    showLanguage(language);
  },
});

showTheme(currentTheme(store, systemTheme()));
showLanguage(currentLanguage(store, navigator.languages));

// Without a remembered choice, keep following the system as it changes.
systemDarkQuery.addEventListener("change", () => showTheme(currentTheme(store, systemTheme())));
