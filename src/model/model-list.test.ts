import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, MODELS } from "./model-list";

describe("model list", () => {
  it("offers Qwen3, both Gemma 3 sizes and Llama 3.2, each labelled with its provider", () => {
    expect(MODELS.map((model) => `${model.displayName} (${model.provider})`)).toEqual([
      "Qwen3 0.6B (Alibaba)",
      "Gemma 3 1B (Google)",
      "Llama 3.2 1B (Meta)",
      "Gemma 3 270M (Google)",
    ]);
  });

  it("keeps Qwen3 0.6B as the default, as decided in diagnostics (#4)", () => {
    expect(DEFAULT_MODEL.displayName).toBe("Qwen3 0.6B");
    expect(MODELS).toContain(DEFAULT_MODEL);
  });

  it("knows each model's download size and context window", () => {
    expect(MODELS.map((model) => [model.downloadBytes, model.contextWindow])).toEqual([
      [579_000_000, 40_960],
      [784_000_000, 32_768],
      [1_101_000_000, 131_072],
      [293_000_000, 32_768],
    ]);
  });

  it("gives each model its own repository, so a remembered choice finds it again", () => {
    expect(new Set(MODELS.map((model) => model.repository)).size).toBe(MODELS.length);
  });
});
