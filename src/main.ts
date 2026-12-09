import "./styles.css";
import { ContextMeter } from "./context-meter/context-meter";
import { translate } from "./i18n/strings";
import { PrioritizedModel } from "./influence/prioritized-model";
import { KnobGesture } from "./knob/knob-gesture";
import { noiseText } from "./noise/noise-texts";
import { DEFAULT_MODEL } from "./model/model-list";
import { WorkerModel } from "./model/worker-model";
import { chooseLanguage, currentLanguage, type Language } from "./preferences/language";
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
import { mountMuteToggle } from "./ui/mute-toggle";
import { mountNoiseButton } from "./ui/noise-view";
import { mountSeedPicker } from "./ui/seed-picker";
import { DEFAULT_TEMPERATURE, mountTemperatureControl } from "./ui/temperature-control";

const store = new LocalStoragePreferenceStore(window.localStorage);
const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const systemTheme = (): Theme => (systemDarkQuery.matches ? "dark" : "light");
let language: Language = currentLanguage(store, navigator.languages);
let seedChoice: SeedChoice = { kind: "ready", id: seedTexts(language)[0]?.id ?? "" };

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
const worker = new Worker(new URL("./model/transformers-worker.ts", import.meta.url), { type: "module" });
const contextBarRoot = document.createElement("div");
generationRoot.before(contextBarRoot);
const contextBar = mountContextBarView(contextBarRoot, (key) => translate(language, key));
const contextMeter = new ContextMeter(DEFAULT_MODEL.contextWindow);
contextMeter.subscribe((reading) => contextBar.showReading(reading));
contextBar.showReading(contextMeter.reading);
// Influence asks at background priority, so generation steps always go first.
const model = new PrioritizedModel(new WorkerModel(worker, DEFAULT_MODEL));
const controller = new GenerationController(model, view, contextMeter, {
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
contextMeter.subscribe((reading) => soundCues.hearMeter(reading));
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

// The model starts downloading as soon as the page opens, so the first click responds at once.
showSeed();
void controller.loadModel();
