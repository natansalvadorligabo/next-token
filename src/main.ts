import "./styles.css";
import { ContextMeter, type ContextMeterListener } from "./context-meter/context-meter";
import { translate } from "./i18n/strings";
import { PrioritizedModel } from "./influence/prioritized-model";
import { KnobGesture } from "./knob/knob-gesture";
import { noiseText } from "./noise/noise-texts";
import { MODELS, type ModelEntry } from "./model/model-list";
import { WorkerModel } from "./model/worker-model";
import { chooseLanguage, currentLanguage, type Language } from "./preferences/language";
import { acceptMobileDownload, shouldPreloadModel, type DeviceSignals } from "./preferences/mobile-download";
import { chooseModel, currentModel } from "./preferences/model-choice";
import { LocalStoragePreferenceStore } from "./preferences/preference-store";
import { currentTheme, toggleTheme, type Theme } from "./preferences/theme";
import { seedChoiceText, seedTexts, type SeedChoice } from "./seeds/seed-texts";
import { isSoundMuted, toggleMute } from "./sound/mute-preference";
import { listenForPointerSounds } from "./sound/pointer-sounds";
import { SoundCues } from "./sound/sound-cues";
import { resumeOnFirstGesture, WebAudioSynth } from "./sound/web-audio-synth";
import { mountAppShell, showLanguage, showTheme } from "./ui/app-shell";
import { mountContextBarView } from "./ui/context-bar-view";
import { GenerationController } from "./ui/generation-controller";
import { mountGenerationView, type GenerationView } from "./ui/generation-view";
import { mountMobileDownloadNotice } from "./ui/mobile-download-notice";
import { mountModelPicker } from "./ui/model-picker";
import { mountMuteToggle } from "./ui/mute-toggle";
import { mountNoiseButton } from "./ui/noise-view";
import { mountSeedPicker } from "./ui/seed-picker";
import { DEFAULT_TEMPERATURE, mountTemperatureControl } from "./ui/temperature-control";

const store = new LocalStoragePreferenceStore(window.localStorage);
const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const systemTheme = (): Theme => (systemDarkQuery.matches ? "dark" : "light");
let language: Language = currentLanguage(store, navigator.languages);
let seedChoice: SeedChoice = { kind: "ready", id: seedTexts(language)[0]?.id ?? "" };
let modelEntry: ModelEntry = currentModel(store);

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error('expected an element with id "app" in index.html, found none');

// Sound: cues decide what to play, the synth plays it once a gesture has unlocked audio.
const audioContext = new AudioContext();
resumeOnFirstGesture(audioContext, window);
const soundCues = new SoundCues(new WebAudioSynth(audioContext), { muted: isSoundMuted(store) });
// Hovers and clicks on anything marked data-sound: Tokens, Candidates and controls.
listenForPointerSounds(root, soundCues);

mountAppShell(root, {
  onToggleTheme: () => {
    const theme = toggleTheme(store, systemTheme());
    showTheme(theme);
    soundCues.hearInteraction({ type: "theme", dark: theme === "dark" });
  },
  onChooseLanguage: (chosen) => {
    soundCues.hearInteraction({ type: "language" });
    language = chosen;
    chooseLanguage(store, chosen);
    showSeed();
    modelPicker.showModels(MODELS, modelEntry, chosen); // Sizes use the language's decimal.
    if (!modelLoadStarted) mobileNotice.showModel(modelEntry, chosen);
    showLanguage(chosen);
  },
});

const generationRoot = root.querySelector<HTMLElement>("#generation");
if (!generationRoot) throw new Error('expected an element with id "generation" in the app shell, found none');

// About 6 px per Token: a comfortable drag on a phone still reaches dozens of Tokens.
const knob = new KnobGesture({ pixelsPerToken: 6, maxTokens: 100, clickTolerance: 6 });
knob.subscribe((event) => {
  if (event.type === "release") void controller.generateTokens(event.count);
  if (event.type === "stop") controller.stopGeneration();
});

// On mobile the model waits for the visitor's go-ahead (spec #1, story 8); until then this
// notice says what would download, and picking a model only changes what that is.
const mobileNoticeRoot = document.createElement("div");
generationRoot.before(mobileNoticeRoot);
const mobileNotice = mountMobileDownloadNotice(mobileNoticeRoot, {
  onLoad: () => {
    acceptMobileDownload(store);
    startModelLoad();
  },
  text: (key) => translate(language, key),
});

const modelRoot = document.createElement("div");
generationRoot.before(modelRoot);
const modelPicker = mountModelPicker(modelRoot, {
  onChooseModel: (chosen) => {
    if (chosen === modelEntry) return;
    modelEntry = chosen;
    chooseModel(store, chosen);
    modelPicker.showModels(MODELS, chosen, language);
    if (!modelLoadStarted) {
      mobileNotice.showModel(chosen, language);
      return;
    }
    contextMeter = contextMeterFor(chosen);
    void controller.switchModel(modelFor(chosen), contextMeter);
  },
  text: (key) => translate(language, key),
});
modelPicker.showModels(MODELS, modelEntry, language);

const seedRoot = document.createElement("div");
generationRoot.before(seedRoot);
const seedPicker = mountSeedPicker(seedRoot, {
  onChooseSeed: (choice) => {
    seedChoice = choice;
    showSeed();
  },
});

/** Shows the chosen seed text in the current language and starts the Context over from it. */
function showSeed(): void {
  const text = seedChoiceText(seedChoice, language);
  seedPicker.showSeeds(seedTexts(language), seedChoice, text);
  void controller.showSeed(text);
}

const generationView = mountGenerationView(generationRoot, {
  knob,
  text: (key) => translate(language, key),
  onSelectStep: (stepIndex) => void controller.selectStep(stepIndex),
  onForceCandidate: (candidate) => void controller.forceCandidate(candidate),
  onRemoveNoise: (id) => {
    soundCues.hearInteraction({ type: "remove-noise" });
    controller.removeNoise(id);
  },
});
// Influence arrives piece by piece through the Noise blocks and the Context, shown in that
// order on every render; each newly shaded piece gets a blip.
let noiseShades: (number | undefined)[] = [];
const view: GenerationView = {
  ...generationView,
  showNoiseBlocks: (blocks) => {
    generationView.showNoiseBlocks(blocks);
    noiseShades = blocks.map((block) => block.influence?.strength);
  },
  showContext: (pieces) => {
    generationView.showContext(pieces);
    soundCues.hearInfluence([...noiseShades, ...pieces.map((piece) => piece.influence?.strength)]);
  },
};

/**
 * A model in its own worker. Each model gets a fresh worker, so disposing the old one
 * (terminating its worker) frees all of its GPU and WASM memory.
 */
function modelFor(entry: ModelEntry): PrioritizedModel {
  const worker = new Worker(new URL("./model/transformers-worker.ts", import.meta.url), { type: "module" });
  // Influence asks at background priority, so generation steps always go first.
  return new PrioritizedModel(new WorkerModel(worker, entry));
}

const contextBarRoot = document.createElement("div");
generationRoot.before(contextBarRoot);
const contextBar = mountContextBarView(contextBarRoot, (key) => translate(language, key));
/** Everything that follows the context bar's readings, carried over to each model's new meter. */
const meterListeners: ContextMeterListener[] = [(reading) => contextBar.showReading(reading)];

/** A context meter over `entry`'s context window, already followed by every meter listener. */
function contextMeterFor(entry: ModelEntry): ContextMeter {
  const meter = new ContextMeter(entry.contextWindow);
  for (const listener of meterListeners) meter.subscribe(listener);
  contextBar.showReading(meter.reading);
  return meter;
}

/** Follows the readings of the current context meter and of every later model's. */
function followEveryMeter(listener: ContextMeterListener): void {
  meterListeners.push(listener);
  contextMeter.subscribe(listener);
}

let contextMeter = contextMeterFor(modelEntry);
/** The model the controller was built with; on mobile the visitor may pick another before loading. */
const initialModelEntry = modelEntry;
const controller = new GenerationController(modelFor(modelEntry), view, contextMeter, {
  temperature: DEFAULT_TEMPERATURE,
});

// Next to the context bar, which is what the Noise fills.
const noiseRoot = document.createElement("div");
generationRoot.before(noiseRoot);
mountNoiseButton(noiseRoot, {
  onAddNoise: () => {
    soundCues.hearInteraction({ type: "add-noise" });
    void controller.addNoise(noiseText(language, seedChoice, controller.noiseBlockCount));
  },
  text: (key) => translate(language, key),
});

// Its own container after the generation view, so the slider sits next to the Candidates.
const temperatureRoot = document.createElement("div");
generationRoot.after(temperatureRoot);
mountTemperatureControl(temperatureRoot, {
  onChange: (temperature) => controller.changeTemperature(temperature),
  text: (key) => translate(language, key),
});

controller.subscribe((event) => soundCues.hearGeneration(event));
knob.subscribe((event) => soundCues.hearKnob(event));
followEveryMeter((reading) => soundCues.hearMeter(reading));
const themeToggle = root.querySelector("#theme-toggle");
if (!themeToggle) throw new Error('expected an element with id "theme-toggle" in the app shell, found none');
const muteToggle = mountMuteToggle(themeToggle, {
  onToggle: () => {
    const muted = toggleMute(store);
    soundCues.changeMuted(muted);
    muteToggle.showMuted(muted);
  },
  text: (key) => translate(language, key),
});
muteToggle.showMuted(isSoundMuted(store));

showTheme(currentTheme(store, systemTheme()));
showLanguage(language);

// Without a remembered choice, keep following the system as it changes.
systemDarkQuery.addEventListener("change", () => showTheme(currentTheme(store, systemTheme())));

let modelLoadStarted = false;

/** Downloads the chosen model, swapping it in first if the visitor picked another while waiting. */
function startModelLoad(): void {
  modelLoadStarted = true;
  mobileNotice.hide();
  if (modelEntry === initialModelEntry) {
    void controller.loadModel();
    return;
  }
  contextMeter = contextMeterFor(modelEntry);
  void controller.switchModel(modelFor(modelEntry), contextMeter);
}

/** What the browser tells about the device, to tell a phone or tablet from a computer. */
function deviceSignals(): DeviceSignals {
  // userAgentData is Chromium-only and not yet in TypeScript's DOM types.
  const userAgentData = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData;
  return {
    mobileHint: userAgentData?.mobile,
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    screenShortSide: Math.min(window.screen.width, window.screen.height),
  };
}

showSeed();
// On a computer the model starts downloading as soon as the page opens, so the first click
// responds at once. On mobile it waits for the visitor, unless they accepted on an earlier visit.
if (shouldPreloadModel(store, deviceSignals())) startModelLoad();
else mobileNotice.showModel(modelEntry, language);
