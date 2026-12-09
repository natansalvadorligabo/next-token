import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, GEMMA3_270M, LLAMA3_2_1B } from "../model/model-list";
import { InMemoryPreferenceStore } from "./in-memory-preference-store";
import { chooseModel, currentModel } from "./model-choice";

describe("model choice", () => {
  it("starts with the default model", () => {
    expect(currentModel(new InMemoryPreferenceStore())).toBe(DEFAULT_MODEL);
  });

  it("remembers the model the visitor chose", () => {
    const store = new InMemoryPreferenceStore();

    chooseModel(store, LLAMA3_2_1B);
    chooseModel(store, GEMMA3_270M);

    expect(currentModel(store)).toBe(GEMMA3_270M);
  });

  it("falls back to the default when the remembered model is no longer offered", () => {
    const store = new InMemoryPreferenceStore();
    store.write("next-token:model", "someone/retired-model-ONNX");

    expect(currentModel(store)).toBe(DEFAULT_MODEL);
  });
});
