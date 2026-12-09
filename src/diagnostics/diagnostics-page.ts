/**
 * The diagnostics page (#diagnostics): loads the visitor's model (the one remembered from the
 * app, or picked here) in its own worker, then shows the backend, load time and Tokens per
 * second of a benchmark run (issue #4). It checks the speed goal on real machines and is not
 * linked from the app.
 */
import { translate, type StringKey } from "../i18n/strings";
import type { LoadProgress } from "../model/model";
import { modelInOwnWorker } from "../model/model-in-worker";
import { MODELS, type ModelEntry } from "../model/model-list";
import type { WorkerModel } from "../model/worker-model";
import { startPage } from "../page-start";
import { chooseModel, currentModel } from "../preferences/model-choice";
import { defaultSeedText } from "../seeds/seed-texts";
import { showLanguage } from "../ui/app-shell";
import { mountModelPicker } from "../ui/model-picker";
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

const { store, language } = startPage();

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
let entry: ModelEntry = currentModel(store);
let model: WorkerModel = modelInOwnWorker(entry);
const runButton = find("#run") as HTMLButtonElement;
runButton.addEventListener("click", () => void benchmark());

const modelPicker = mountModelPicker(find("#model-picker"), {
  onChooseModel: switchModel,
  text: (key) => translate(language, key),
});
modelPicker.showModels(MODELS, entry, language);
showLanguage(language); // Fills in the picker's translated text.
void load();

/** Benchmarks another model: frees the current one, remembers the choice for the app too, and loads it. */
function switchModel(chosen: ModelEntry): void {
  if (chosen === entry) return;
  entry = chosen;
  chooseModel(store, chosen);
  modelPicker.showModels(MODELS, chosen, language);
  model.dispose();
  model = modelInOwnWorker(chosen);
  for (const id of ["#backend", "#load-time", "#first-token", "#tokens-per-second"]) find(id).textContent = "–";
  find("#notice").textContent = "";
  void load();
}

async function load(): Promise<void> {
  const loading = model;
  runButton.disabled = true;
  find("#model").textContent = `${entry.displayName} (${entry.provider})`;
  try {
    const report = await measureLoad(loading, clock, (progress) => {
      if (loading !== model) return;
      const percent = progress.stage === "downloading" ? ` ${Math.round(progress.fraction * 100)}%` : "";
      find("#status").textContent = translate(language, LOAD_STATUS[progress.stage]) + percent;
    });
    if (loading !== model) return;
    find("#backend").textContent = report.backend === "webgpu" ? "WebGPU" : "WASM";
    find("#load-time").textContent = seconds(report.loadMilliseconds);
    if (report.backend === "wasm") find("#notice").textContent = translate(language, "model.wasmNotice");
    runButton.disabled = false;
  } catch (error) {
    if (loading !== model) return; // Freed by a switch to another model.
    find("#status").textContent = translate(language, "model.failed");
    throw error;
  }
}

async function benchmark(): Promise<void> {
  const benchmarked = model;
  const benchmarkedEntry = entry;
  runButton.disabled = true;
  find("#status").textContent = text("diagnostics.running");
  try {
    const report = await runBenchmark(benchmarked, clock, {
      seedText: defaultSeedText(language),
      tokenCount: BENCHMARK_TOKEN_COUNT,
    });
    if (benchmarked === model) showBenchmark(report, benchmarkedEntry);
  } catch (error) {
    if (benchmarked === model) throw error; // Otherwise freed by a switch to another model.
  } finally {
    if (benchmarked === model) runButton.disabled = false;
  }
}

function showBenchmark(report: BenchmarkReport, benchmarked: ModelEntry): void {
  find("#first-token").textContent = `${Math.round(report.firstTokenMilliseconds)} ms`;
  find("#tokens-per-second").textContent = report.tokensPerSecond.toFixed(1);
  find("#status").textContent = text(meetsSpeedGoal(report.tokensPerSecond) ? "diagnostics.goalMet" : "diagnostics.goalMissed");
  // Plain JSON in the console, so a measurement is easy to paste into the issue.
  console.info(JSON.stringify({ model: benchmarked.repository, backend: find("#backend").textContent, ...report }));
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
    <div id="model-picker"></div>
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
