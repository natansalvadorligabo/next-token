import type { ContextMeter } from "../context-meter/context-meter";
import {
  GenerationSession,
  stepAtTemperature,
  type Candidate,
  type GenerationListener,
  type GenerationOptions,
} from "../generation/generation-session";
import { measureInfluence, type PieceInfluence } from "../influence/influence";
import { influencePieces } from "../influence/pieces";
import type { Model } from "../model/model";
import type { ContextPiece, GenerationView, InfluenceShade, NoiseEffect } from "./generation-view";
import { visibleTokenRuns } from "./visible-tokens";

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
  /** Stops the Influence being measured for the selected step. */
  private influenceStop: AbortController | undefined;
  /** The Influence shade of each Context Token measured so far, by its index in the Context. */
  private readonly shades = new Map<number, InfluenceShade>();
  /** The Influence shade of each Noise block measured so far, by its id. */
  private readonly noiseShades = new Map<number, InfluenceShade>();
  /** The selected Token's probability with and without Noise, once measured. */
  private noiseEffect: NoiseEffect | undefined;

  constructor(
    /** The model in use; replaced by switchModel. */
    private model: Model,
    private readonly view: GenerationView,
    /** Measured with the Context's size in Tokens whenever it changes; replaced along with the model. */
    private meter?: ContextMeter,
    /** Temperature and random source for every session this controller starts. */
    options: GenerationOptions = {},
  ) {
    this.options = options;
  }

  /**
   * Downloads and warms up the model, then starts a session on the current seed text.
   * A load overtaken by another model (switchModel) ends quietly, even if it fails.
   */
  async loadModel(): Promise<void> {
    const model = this.model;
    try {
      for await (const progress of model.load()) {
        if (model !== this.model) return;
        this.view.showLoadProgress(progress);
      }
    } catch (error) {
      if (model !== this.model) return;
      this.view.showLoadFailed();
      throw error;
    }
    if (model !== this.model) return;
    this.ready = true;
    await this.startSession();
  }

  /**
   * Swaps in another model (the visitor picked one): stops any generation and Influence,
   * frees the old model, then loads the new one with visible progress and starts the
   * Context over from the same seed text, read into the new model's Tokens. Noise is
   * dropped with the rest of the old Context. `meter` is the new model's context meter,
   * since its window differs.
   *
   * @example await controller.switchModel(new PrioritizedModel(new WorkerModel(worker, GEMMA3_1B)), new ContextMeter(GEMMA3_1B.contextWindow));
   */
  async switchModel(model: Model, meter: ContextMeter | undefined = this.meter): Promise<void> {
    const previous = this.model;
    this.model = model;
    this.ready = false;
    this.view.enableKnob(false);
    this.clearInfluence();
    this.stopGeneration();
    await this.untilGenerationEnds();
    previous.dispose?.();
    if (model !== this.model) return; // Another switch took over while this one waited.
    this.meter = meter;
    this.session = undefined;
    this.pinnedStep = undefined;
    this.showSeedOnly();
    await this.loadModel();
  }

  /** Waits for a stopped generation, and any session restart after it, to finish. */
  private async untilGenerationEnds(): Promise<void> {
    await this.running?.catch(() => undefined);
    await this.seedRestart.catch(() => undefined);
  }

  /** Shows the seed text alone, before the model has read it into Tokens. */
  private showSeedOnly(): void {
    this.view.showContext([{ text: this.seedText, generated: false }]);
    this.view.showNoiseBlocks([]);
    this.view.showNoiseEffect(undefined);
    this.view.showCandidates(undefined);
    this.view.showSelectedStep(undefined);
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
    this.clearInfluence();
    await this.run((signal) => session.generate(count, signal));
  }

  /**
   * Selects a past Generation step (a click on its Token): shows its Candidates and keeps
   * it selected until the next knob generation. Also shades every earlier word by its
   * Influence on that step's Token, word by word as results arrive; the returned promise
   * settles once all are in, or once another click or a generation cancels them.
   * Ignores a step that doesn't exist, and clicks while a new seed text waits to take over.
   *
   * @example tokenSpan.onclick = () => void controller.selectStep(piece.stepIndex);
   */
  async selectStep(stepIndex: number): Promise<void> {
    const session = this.session;
    if (!session?.steps[stepIndex] || this.sessionSeedText !== this.seedText) return;
    this.clearInfluence();
    this.pinnedStep = stepIndex;
    this.showSession(session, this.seedText);
    await this.showInfluence(session, stepIndex);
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
    this.clearInfluence();
    await this.run((signal) => session.forceCandidate(stepIndex, candidate, signal));
  }

  /**
   * Measures the Influence of each Piece before step `stepIndex` (words, or sentences in a long
   * Context, and each Noise block whole), showing each as it arrives.
   */
  private async showInfluence(session: GenerationSession, stepIndex: number): Promise<void> {
    const stop = new AbortController();
    this.influenceStop = stop;
    const request = {
      context: session.context.slice(0, firstGeneratedIndex(session) + stepIndex),
      chosen: session.steps[stepIndex]!.chosen.token.id,
      pieces: influencePieces(session.noiseBlocks),
    };
    try {
      for await (const result of measureInfluence(this.model, request, stop.signal)) {
        this.keepInfluence(result);
        this.showSession(session, this.seedText);
      }
    } catch (error) {
      if (!stop.signal.aborted) throw error;
    }
  }

  /** Remembers one Influence result for the following renders. */
  private keepInfluence(result: PieceInfluence): void {
    const shade = shadeOf(result);
    const { piece } = result;
    if (piece.noiseBlock !== undefined) this.noiseShades.set(piece.noiseBlock, shade);
    else for (let i = piece.start; i < piece.end; i++) this.shades.set(i, shade);
    if (result.chosenProbabilityWithoutNoise !== undefined) {
      this.noiseEffect = { withNoise: result.chosenProbability, withoutNoise: result.chosenProbabilityWithoutNoise };
    }
  }

  /** Cancels any Influence being measured and removes the shading on the next render. */
  private clearInfluence(): void {
    this.influenceStop?.abort();
    this.influenceStop = undefined;
    this.shades.clear();
    this.noiseShades.clear();
    this.noiseEffect = undefined;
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
   * Sets the temperature for the following Generation steps, in this session and any later one,
   * and redraws the Candidate bars of the step on screen at it (spec #1, story 27).
   *
   * @example temperatureSlider.oninput = () => controller.changeTemperature(slider.valueAsNumber);
   */
  changeTemperature(temperature: number): void {
    this.options = { ...this.options, temperature };
    if (!this.session) return;
    this.session.changeTemperature(temperature);
    this.showSelectedCandidates(this.session);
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
    if (session !== this.session) return;
    this.clearInfluence(); // Measured on the Context before the Noise came in.
    this.showSession(session, this.seedText);
  }

  /** Takes one Noise block out of the Context. */
  removeNoise(id: number): void {
    if (!this.session) return;
    this.session.removeNoise(id);
    this.clearInfluence();
    this.showSession(this.session, this.seedText);
  }

  private async startSession(): Promise<void> {
    const seedText = this.seedText;
    const model = this.model;
    let session: GenerationSession;
    try {
      session = await GenerationSession.start(model, seedText, this.options);
    } catch (error) {
      if (model !== this.model) return; // The model was swapped out and freed while reading the seed.
      throw error;
    }
    if (model !== this.model) return;
    this.session = session;
    this.sessionSeedText = seedText;
    this.pinnedStep = undefined;
    this.clearInfluence();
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
    // Not while another model loads: that load starts the session on the new seed itself.
    if (this.seedText !== sessionSeedText && this.ready) this.seedRestart = this.startSession();
  }

  private setGenerating(generating: boolean): void {
    this.generating = generating;
    // The knob stays enabled while generating, since pressing it then stops the generation.
    this.view.showGenerating(generating);
  }

  private showSession(session: GenerationSession, seedText: string): void {
    this.view.showNoiseBlocks(
      session.noiseBlocks.map((block) => {
        const influence = this.noiseShades.get(block.id);
        return { id: block.id, tokenCount: block.tokens.length, ...(influence && { influence }) };
      }),
    );
    this.view.showNoiseEffect(this.noiseEffect);
    this.view.showContext(contextPieces(session, seedText, this.shades));
    this.showSelectedCandidates(session);
    this.view.showSelectedStep(this.selectedStep);
    this.meter?.measure(session.context.length);
  }

  /** The selected step's Candidates, their bars at the temperature now set. */
  private showSelectedCandidates(session: GenerationSession): void {
    const step = this.selectedStep === undefined ? undefined : session.steps[this.selectedStep];
    this.view.showCandidates(step && stepAtTemperature(step, session.currentTemperature));
  }
}

/**
 * The seed and generated text; Noise blocks are shown apart, as one block each.
 * `shades` holds the Influence shade of Context Tokens by their index in the Context.
 */
function contextPieces(
  session: GenerationSession,
  seedText: string,
  shades: ReadonlyMap<number, InfluenceShade>,
): ContextPiece[] {
  const generatedStart = firstGeneratedIndex(session);
  let tokenIndex = generatedStart - session.seedLength;
  const seed = visibleTokenRuns(session.context.slice(tokenIndex, generatedStart), seedText).map((run) => {
    const influence = shades.get(tokenIndex);
    tokenIndex += run.tokenCount;
    return { text: run.text, generated: false, ...(influence && { influence }) };
  });
  const generated = session.steps.map((step, stepIndex) => {
    const influence = shades.get(generatedStart + stepIndex);
    return {
      text: step.chosen.token.text,
      generated: true,
      stepIndex,
      forced: step.forced ?? false,
      probability: step.chosen.modelProbability,
      ...(influence && { influence }),
    };
  });
  return [...seed, ...generated];
}

/** Where the generated Tokens start in the Context: after the Noise blocks and the seed. */
function firstGeneratedIndex(session: GenerationSession): number {
  const noiseLength = session.noiseBlocks.reduce((total, block) => total + block.tokens.length, 0);
  return noiseLength + session.seedLength;
}

/** Shading strength is the drop relative to the chosen Token's probability, so it stays put as results arrive. */
function shadeOf(result: PieceInfluence): InfluenceShade {
  const share = result.chosenProbability > 0 ? result.influence / result.chosenProbability : 0;
  return { value: result.influence, strength: Math.min(Math.max(share, 0), 1) };
}
