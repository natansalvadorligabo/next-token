import { describe, expect, it } from "vitest";
import { FakeModel } from "../model/fake-model";
import type { Model, RequestPriority, TokenId } from "../model/model";
import { measureInfluence, type PieceInfluence } from "./influence";
import { wordPieces } from "./pieces";

/** " blue" depends on " sky": likely with it, unlikely without it. " The" barely matters. */
function skyModel(): FakeModel {
  return new FakeModel({
    vocabulary: ["The", " sky", " is", " blue", " green"],
    nextProbabilities: (context) => {
      const blue = (context.includes(" sky") ? 0.8 : 0.1) + (context.includes("The") ? 0.05 : 0);
      return { " blue": blue, " green": 1 - blue };
    },
  });
}

async function collect(results: AsyncIterable<PieceInfluence>): Promise<PieceInfluence[]> {
  const all: PieceInfluence[] = [];
  for await (const result of results) all.push(result);
  return all;
}

describe("measureInfluence", () => {
  it("gives the highest Influence to the word the chosen Token depends on", async () => {
    const model = skyModel();
    const context = await model.tokenize("The sky is");
    const [blue] = await model.tokenize(" blue");

    const results = await collect(measureInfluence(model, { context, chosen: blue!.id, pieces: wordPieces }));

    const strongest = results.reduce((best, result) => (result.influence > best.influence ? result : best));
    expect(strongest.piece.text).toBe(" sky");
    expect(strongest.influence).toBeCloseTo(0.85 - 0.15);
    expect(results.find((result) => result.piece.text === " is")?.influence).toBeCloseTo(0);
  });

  it("reports the chosen Token's probability with the whole Context alongside each result", async () => {
    const model = skyModel();
    const context = await model.tokenize("The sky is");
    const [blue] = await model.tokenize(" blue");

    const results = await collect(measureInfluence(model, { context, chosen: blue!.id, pieces: wordPieces }));

    expect(results.map((result) => result.piece.text)).toEqual(["The", " sky", " is"]);
    expect(results.every((result) => Math.abs(result.chosenProbability - 0.85) < 1e-6)).toBe(true);
  });

  it("asks the model at background priority, so generation goes first", async () => {
    const model = new PrioritySpyModel(skyModel());
    const context = await model.tokenize("The sky is");

    await collect(measureInfluence(model, { context, chosen: 3, pieces: wordPieces }));

    expect(new Set(model.priorities)).toEqual(new Set(["background"]));
  });

  it("stops yielding once its signal is aborted", async () => {
    const model = skyModel();
    const context = await model.tokenize("The sky is");
    const stop = new AbortController();
    const seen: PieceInfluence[] = [];

    const measuring = (async () => {
      for await (const result of measureInfluence(model, { context, chosen: 3, pieces: wordPieces }, stop.signal)) {
        seen.push(result);
        stop.abort();
      }
    })();

    await expect(measuring).rejects.toThrow();
    expect(seen).toHaveLength(1);
  });
});

/** Records the priority of every logits request. */
class PrioritySpyModel {
  readonly priorities: RequestPriority[] = [];
  constructor(private readonly inner: Model) {}
  load = (): ReturnType<Model["load"]> => this.inner.load();
  tokenize = (text: string): ReturnType<Model["tokenize"]> => this.inner.tokenize(text);
  tokenTexts = (ids: readonly TokenId[]): ReturnType<Model["tokenTexts"]> => this.inner.tokenTexts(ids);
  nextTokenLogits = (
    context: readonly TokenId[],
    signal?: AbortSignal,
    priority: RequestPriority = "generation",
  ): Promise<Float32Array> => {
    this.priorities.push(priority);
    return this.inner.nextTokenLogits(context, signal, priority);
  };
}
