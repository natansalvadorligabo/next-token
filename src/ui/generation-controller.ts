import type { ContextMeter } from "../context-meter/context-meter";
import { GenerationSession, type GenerationOptions } from "../generation/generation-session";
import type { Model } from "../model/model";
import type { ContextPiece, GenerationView } from "./generation-view";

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
  private ready = false;
  private generating = false;
  private options: GenerationOptions;
  private stopController: AbortController | undefined;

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

  /** Replaces the Context with a seed text, starting over (e.g. on a language switch). */
  async showSeed(seedText: string): Promise<void> {
    this.seedText = seedText;
    this.view.showContext([{ text: seedText, generated: false }]);
    if (this.ready && !this.generating) await this.startSession();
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
    if (!this.session || this.generating) return;
    this.stopController = new AbortController();
    await this.session.generate(count, this.stopController.signal);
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

  private async startSession(): Promise<void> {
    const session = await GenerationSession.start(this.model, this.seedText, this.options);
    this.session = session;
    session.subscribe((event) => {
      if (event.type === "started") this.setGenerating(true);
      if (event.type === "finished" || event.type === "stopped") this.setGenerating(false);
      if (event.type === "step") this.showSession(session);
    });
    this.showSession(session);
    this.view.enableKnob(true);
  }

  private setGenerating(generating: boolean): void {
    this.generating = generating;
    // The knob stays enabled while generating, since pressing it then stops the generation.
    this.view.showGenerating(generating);
  }

  private showSession(session: GenerationSession): void {
    this.view.showContext(contextPieces(session));
    this.view.showCandidates(session.steps.at(-1));
    this.meter?.measure(session.context.length);
  }
}

function contextPieces(session: GenerationSession): ContextPiece[] {
  const seedLength = session.context.length - session.steps.length;
  const seed = session.context.slice(0, seedLength).map((token) => token.text).join("");
  const generated = session.steps.map((step) => ({ text: step.chosen.token.text, generated: true }));
  return [{ text: seed, generated: false }, ...generated];
}
