import { DEFAULT_MODEL, MODELS, type ModelEntry } from "../model/model-list";
import type { PreferenceStore } from "./preference-store";

const MODEL_KEY = "next-token:model";

/**
 * The model to load: the visitor's remembered choice, otherwise the default.
 * A remembered model that is no longer offered falls back to the default.
 *
 * @example const entry = currentModel(store);
 */
export function currentModel(store: PreferenceStore): ModelEntry {
  const repository = store.read(MODEL_KEY);
  return MODELS.find((model) => model.repository === repository) ?? DEFAULT_MODEL;
}

/**
 * Remembers the visitor's model choice for later visits.
 *
 * @example chooseModel(store, GEMMA3_270M);
 */
export function chooseModel(store: PreferenceStore, model: ModelEntry): void {
  store.write(MODEL_KEY, model.repository);
}
