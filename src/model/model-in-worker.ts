import type { ModelEntry } from "./model-list";
import { WorkerModel } from "./worker-model";

/**
 * The model `entry` in a worker of its own (transformers-worker.ts). Each model gets a fresh
 * worker, so disposing it (terminating the worker) frees all of its GPU and WASM memory.
 * Shared by the app and the diagnostics page.
 *
 * @example const model = modelInOwnWorker(currentModel(store));
 */
export function modelInOwnWorker(entry: ModelEntry): WorkerModel {
  const worker = new Worker(new URL("./transformers-worker.ts", import.meta.url), { type: "module" });
  return new WorkerModel(worker, entry);
}
