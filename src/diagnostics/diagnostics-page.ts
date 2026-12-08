/**
 * The diagnostics page (#diagnostics): loads the default model in its own worker, then
 * shows the backend, load time and Tokens per second of a benchmark run (issue #4).
 * It checks the speed goal on real machines and is not linked from the app.
 */
import { translate, type StringKey } from "../i18n/strings";
import type { LoadProgress } from "../model/model";
import { DEFAULT_MODEL } from "../model/model-list";
import { WorkerModel } from "../model/worker-model";
import { currentLanguage } from "../preferences/language";
import { LocalStoragePreferenceStore } from "../preferences/preference-store";
import { currentTheme } from "../preferences/theme";
import { defaultSeedText } from "../seeds/seed-texts";
import { PerformanceClock } from "./clock";
import { diagnosticsText, type DiagnosticsStringKey } from "./diagnostics-strings";
import { measureLoad, meetsSpeedGoal, runBenchmark, type BenchmarkReport } from "./speed-check";

/** Long enough for a steady rate, short enough to rerun often. */
const BENCHMARK_TOKEN_COUNT = 64;

const LOAD_STATUS: Record<LoadProgress["stage"], StringKey> = {
  downloading: "model.downloading",
  "warming-up": "model.warmingUp",
  ready: "model.ready",
};

const store = new LocalStoragePreferenceStore(window.localStorage);
const language = currentLanguage(store, navigator.languages);
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
document.documentElement.classList.toggle("dark", currentTheme(store, systemTheme) === "dark");
document.documentElement.lang = language;

const text = (key: DiagnosticsStringKey): string => diagnosticsText(language, key);

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error('expected an element with id "app" in index.html, found none');
root.innerHTML = pageHtml();
const find = (selector: string): HTMLElement => {
  const element = root.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`expected ${selector} on the diagnostics page, found none`);
  return element;
};

const clock = new PerformanceClock();
const worker = new Worker(new URL("../model/transformers-worker.ts", import.meta.url), { type: "module" });
const model = new WorkerModel(worker, DEFAULT_MODEL);
const runButton = find("#run") as HTMLButtonElement;
runButton.addEventListener("click", () => void benchmark());

find("#model").textContent = `${DEFAULT_MODEL.displayName} (${DEFAULT_MODEL.provider})`;
void load();

async function load(): Promise<void> {
  try {
    const report = await measureLoad(model, clock, (progress) => {
      const percent = progress.stage === "downloading" ? ` ${Math.round(progress.fraction * 100)}%` : "";
      find("#status").textContent = translate(language, LOAD_STATUS[progress.stage]) + percent;
    });
    find("#backend").textContent = report.backend === "webgpu" ? "WebGPU" : "WASM";
    find("#load-time").textContent = seconds(report.loadMilliseconds);
    if (report.backend === "wasm") find("#notice").textContent = translate(language, "model.wasmNotice");
    runButton.disabled = false;
  } catch (error) {
    find("#status").textContent = translate(language, "model.failed");
    throw error;
  }
}

async function benchmark(): Promise<void> {
  runButton.disabled = true;
  find("#status").textContent = text("diagnostics.running");
  try {
    showBenchmark(
      await runBenchmark(model, clock, { seedText: defaultSeedText(language), tokenCount: BENCHMARK_TOKEN_COUNT }),
    );
  } finally {
    runButton.disabled = false;
  }
}

function showBenchmark(report: BenchmarkReport): void {
  find("#first-token").textContent = `${Math.round(report.firstTokenMilliseconds)} ms`;
  find("#tokens-per-second").textContent = report.tokensPerSecond.toFixed(1);
  find("#status").textContent = text(meetsSpeedGoal(report.tokensPerSecond) ? "diagnostics.goalMet" : "diagnostics.goalMissed");
  // Plain JSON in the console, so a measurement is easy to paste into the issue.
  console.info(JSON.stringify({ model: DEFAULT_MODEL.repository, backend: find("#backend").textContent, ...report }));
}

function seconds(milliseconds: number): string {
  return `${(milliseconds / 1000).toFixed(1)} s`;
}

// A function, so the text lookups run once `language` is known.
function pageHtml(): string {
  const row = (id: string, key: DiagnosticsStringKey): string => `
    <dt class="text-muted-foreground">${text(key)}</dt>
    <dd id="${id}" class="text-right font-mono tabular-nums">–</dd>`;
  return `
  <main class="mx-auto max-w-xl px-4 py-8 sm:px-6">
    <a href="#" class="text-sm text-muted-foreground underline underline-offset-4">${text("diagnostics.back")}</a>
    <h1 class="mt-4 font-mono text-2xl font-semibold tracking-tight">${text("diagnostics.title")}</h1>
    <p class="mb-6 text-muted-foreground">${text("diagnostics.intro")}</p>
    <section class="rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
      <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
        ${row("model", "diagnostics.model")}
        ${row("backend", "diagnostics.backend")}
        ${row("load-time", "diagnostics.loadTime")}
        ${row("first-token", "diagnostics.firstToken")}
        ${row("tokens-per-second", "diagnostics.tokensPerSecond")}
      </dl>
      <p id="notice" class="mt-4 text-sm text-muted-foreground" aria-live="polite"></p>
      <div class="mt-6 flex items-center justify-between gap-4">
        <p id="status" class="text-sm" aria-live="polite">${text("diagnostics.notRun")}</p>
        <button id="run" type="button" disabled
          class="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40">
          ${text("diagnostics.run")}
        </button>
      </div>
    </section>
  </main>`;
}
