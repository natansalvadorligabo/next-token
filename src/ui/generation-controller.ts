import type { ContextMeter } from "../context-meter/context-meter";
import {
  GenerationSession,
  type Candidate,
  type GenerationListener,
  type GenerationOptions,
} from "../generation/generation-session";
import type { Model } from "../model/model";
import type { ContextPiece, GenerationView } from "./generation-view";
import { visibleTokens } from "./visible-tokens";

/**
 * Connects a Model and a GenerationView: loads the model with visible progress,
 * starts a Generation session on the seed text, and runs one step per knob click.
 *
 * @example
 * const controller = new GenerationController(model, view);
 * controller.showSeed(defaultSeedText(language));
 * await controller.loadModel();
 */
export class GenerationController {
  private session: GenerationSession | undefined;
  private seedText = "";
  /** The seed text the current session started from; differs from `seedText` until a restart. */
  private sessionSeedText = "";
  private ready = false;
  private generating = false;
  private options: GenerationOptions;
  private stopController: AbortController | undefined;
  /** A session restart on a seed text edited while generating, awaited by whoever started the generation. */
  private seedRestart: Promise<void> = Promise.resolve();
  /** The generation now running, so forcing can wait for it to stop. */
  private running: Promise<void> | undefined;
  /** The step the visitor picked; while unset, the selection follows the latest step. */
  private pinnedStep: number | undefined;
  private readonly listeners: GenerationListener[] = [];

  constructor(
    private readonly model: Model,
    private readonly view: GenerationView,
    /** Measured with the Context's size in Tokens whenever it changes. */
    private readonly meter?: ContextMeter,
    /** Temperature and random source for every session this controller starts. */
    options: GenerationOptions = {},
  ) {
    this.options = options;
  }

  /** Downloads and warms up the model, then starts a session on the current seed text. */
  async loadModel(): Promise<void> {
    try {
      for await (const progress of this.model.load()) this.view.showLoadProgress(progress);
    } catch (error) {
      this.view.showLoadFailed();
      throw error;
    }
    this.ready = true;
    await this.startSession();
  }

  /**
   * Replaces the Context with a seed text, dropping the generated text (a seed picked or
   * edited, a language switch). A running generation is stopped, and the new seed takes
   * over once its current step ends.
   */
  async showSeed(seedText: string): Promise<void> {
    this.seedText = seedText;
    this.view.showContext([{ text: seedText, generated: false }]);
    this.view.showNoiseBlocks([]); // A new seed starts the Context over, without Noise.
    if (this.generating) this.stopGeneration();
    else if (this.ready) await this.startSession();
  }

  /** One knob click: one Generation step. */
  async generateOneToken(): Promise<void> {
    await this.generateTokens(1);
  }

  /**
   * One knob drag: `count` Generation steps, each Token shown as it arrives.
   * Does nothing before the model is ready or while a generation is running.
   *
   * @example await controller.generateTokens(12);
   */
  async generateTokens(count: number): Promise<void> {
    const session = this.session;
    if (!session || this.generating || !this.hasContext()) return;
    this.pinnedStep = undefined;
    await this.run((signal) => session.generate(count, signal));
  }

  /**
   * Selects a past Generation step (a click on its Token): shows its Candidates and keeps
   * it selected until the next knob generation. Ignores a step that doesn't exist, and
   * clicks while a new seed text waits to take over.
   *
   * @example tokenSpan.onclick = () => controller.selectStep(piece.stepIndex);
   */
  selectStep(stepIndex: number): void {
    const session = this.session;
    if (!session?.steps[stepIndex] || this.sessionSeedText !== this.seedText) return;
    this.pinnedStep = stepIndex;
    this.showSession(session, this.seedText);
  }

  /** The selected Generation step: the one the visitor picked, or else the latest. */
  get selectedStep(): number | undefined {
    const latest = (this.session?.steps.length ?? 0) - 1;
    return this.pinnedStep ?? (latest >= 0 ? latest : undefined);
  }

  /**
   * Makes `candidate` a Forced token at the selected step and regenerates the Tokens after
   * it, stopping a running generation first. The forced step stays selected.
   *
   * @example candidateRow.onclick = () => controller.forceCandidate(candidate);
   */
  async forceCandidate(candidate: Candidate): Promise<void> {
    const session = this.session;
    const stepIndex = this.selectedStep;
    if (!session || stepIndex === undefined) return;
    this.stopGeneration();
    await this.running;
    await this.seedRestart;
    // A new seed text (or another generation) took over while this one was stopping.
    if (this.session !== session || this.generating) return;
    this.pinnedStep = stepIndex;
    await this.run((signal) => session.forceCandidate(stepIndex, candidate, signal));
  }

  /** Runs a generation that the knob can stop, then lets a seed edited meanwhile take over. */
  private async run(generation: (signal: AbortSignal) => Promise<void>): Promise<void> {
    this.stopController = new AbortController();
    this.running = generation(this.stopController.signal);
    await this.running;
    await this.seedRestart;
  }

  /** Stops a running generation after its current step; the Tokens so far stay in the Context. */
  stopGeneration(): void {
    this.stopController?.abort();
  }

  /**
   * Sets the temperature for the following Generation steps, in this session and any later one.
   *
   * @example temperatureSlider.oninput = () => controller.changeTemperature(slider.valueAsNumber);
   */
  changeTemperature(temperature: number): void {
    this.session?.changeTemperature(temperature);
    this.options = { ...this.options, temperature };
  }

  /**
   * Calls `listener` with the Generation events of this session and every later one
   * (e.g. after a new seed text), so a subscriber such as sound needn't follow sessions.
   *
   * @example controller.subscribe((event) => cues.hearGeneration(event));
   */
  subscribe(listener: GenerationListener): void {
    this.listeners.push(listener);
    this.session?.subscribe(listener);
  }

  /** How many Noise blocks the Context holds now. */
  get noiseBlockCount(): number {
    return this.session?.noiseBlocks.length ?? 0;
  }

  /**
   * Adds a Noise block to the Context; the context bar and the following Generation steps
   * take it in. Does nothing before the model is ready.
   *
   * @example await controller.addNoise(noiseText(language, seedChoice, controller.noiseBlockCount));
   */
  async addNoise(text: string): Promise<void> {
    const session = this.session;
    if (!session) return;
    await session.addNoise(text);
    if (session === this.session) this.showSession(session, this.seedText);
  }

  /** Takes one Noise block out of the Context. */
  removeNoise(id: number): void {
    if (!this.session) return;
    this.session.removeNoise(id);
    this.showSession(this.session, this.seedText);
  }

  private async startSession(): Promise<void> {
    const seedText = this.seedText;
    const session = await GenerationSession.start(this.model, seedText, this.options);
    this.session = session;
    this.sessionSeedText = seedText;
    this.pinnedStep = undefined;
    for (const listener of this.listeners) session.subscribe(listener);
    session.subscribe((event) => {
      if (event.type === "started") this.setGenerating(true);
      if (event.type === "step" || event.type === "forced") this.showSession(session, seedText);
      if (event.type === "finished" || event.type === "stopped") this.endGeneration(seedText);
    });
    this.showSession(session, seedText);
    this.view.enableKnob(this.hasContext());
  }

  /** The model needs at least one Token of Context to choose the next one. */
  private hasContext(): boolean {
    return (this.session?.context.length ?? 0) > 0;
  }

  private endGeneration(sessionSeedText: string): void {
    this.setGenerating(false);
    if (this.seedText !== sessionSeedText) this.seedRestart = this.startSession();
  }

  private setGenerating(generating: boolean): void {
    this.generating = generating;
    // The knob stays enabled while generating, since pressing it then stops the generation.
    this.view.showGenerating(generating);
  }

  private showSession(session: GenerationSession, seedText: string): void {
    this.view.showNoiseBlocks(
      session.noiseBlocks.map((block) => ({ id: block.id, tokenCount: block.tokens.length })),
    );
    this.view.showContext(contextPieces(session, seedText));
    const selected = this.selectedStep;
    this.view.showCandidates(selected === undefined ? undefined : session.steps[selected]);
    this.view.showSelectedStep(selected);
    this.meter?.measure(session.context.length);
  }
}

/** The seed and generated text; Noise blocks are shown apart, as one block each. */
function contextPieces(session: GenerationSession, seedText: string): ContextPiece[] {
  const noiseLength = session.noiseBlocks.reduce((total, block) => total + block.tokens.length, 0);
  const seedTokens = session.context.slice(noiseLength, session.context.length - session.steps.length);
  const seed = visibleTokens(seedTokens, seedText).map((text) => ({ text, generated: false }));
  const generated = session.steps.map((step, stepIndex) => ({
    text: step.chosen.token.text,
    generated: true,
    stepIndex,
    forced: step.forced ?? false,
  }));
  return [...seed, ...generated];
}
