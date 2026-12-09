import type { GenerationStep } from "../generation/generation-session";
import { FakeModel } from "../model/fake-model";
import type { LoadProgress } from "../model/model";
import type { ContextPiece, GenerationView, NoiseBlockPiece, NoiseEffect } from "./generation-view";

// Test doubles shared by the GenerationController tests, one file per responsibility.

/** Records what the controller asked the page to show. */
export class SpyGenerationView implements GenerationView {
  progress: LoadProgress[] = [];
  context: readonly ContextPiece[] = [];
  contextUpdates: (readonly ContextPiece[])[] = [];
  generatingStates: boolean[] = [];
  /** Lets a test act at the moment a Token appears, e.g. press stop. */
  onContextShown: (pieces: readonly ContextPiece[]) => void = () => {};
  candidates: GenerationStep | undefined;
  knobEnabled = false;
  loadFailed = false;

  showLoadProgress(progress: LoadProgress): void {
    this.progress.push(progress);
  }
  showLoadFailed(): void {
    this.loadFailed = true;
  }
  showContext(pieces: readonly ContextPiece[]): void {
    this.context = pieces;
    this.contextUpdates.push(pieces);
    this.onContextShown(pieces);
  }
  showGenerating(generating: boolean): void {
    this.generatingStates.push(generating);
  }
  showCandidates(step: GenerationStep | undefined): void {
    this.candidates = step;
  }
  selectedStep: number | undefined;
  showSelectedStep(stepIndex: number | undefined): void {
    this.selectedStep = stepIndex;
  }
  enableKnob(enabled: boolean): void {
    this.knobEnabled = enabled;
  }
  noiseBlocks: readonly NoiseBlockPiece[] = [];
  showNoiseBlocks(blocks: readonly NoiseBlockPiece[]): void {
    this.noiseBlocks = blocks;
  }
  noiseEffect: NoiseEffect | undefined;
  showNoiseEffect(effect: NoiseEffect | undefined): void {
    this.noiseEffect = effect;
  }
}

/** After the seed, " is" (0.8) or " was" (0.2), whatever came before. */
export function skyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " was"],
    nextProbabilities: (): Record<string, number> => ({ " is": 0.8, " was": 0.2 }),
  });
}
