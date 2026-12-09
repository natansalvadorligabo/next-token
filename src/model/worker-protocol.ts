import type { LoadProgress, RequestPriority, TokenId } from "./model";
import type { ModelEntry } from "./model-list";

/** Messages the page sends to the model worker. */
export type WorkerRequest = ModelRequest | CancelRequest;

/** A request the model answers. Every one carries an id for its reply. */
export type ModelRequest =
  | { readonly requestId: number; readonly kind: "load"; readonly entry: ModelEntry }
  | { readonly requestId: number; readonly kind: "tokenize"; readonly text: string }
  | { readonly requestId: number; readonly kind: "token-texts"; readonly ids: readonly TokenId[] }
  | {
      readonly requestId: number;
      readonly kind: "next-token-logits";
      readonly context: readonly TokenId[];
      readonly priority: RequestPriority;
    };

/**
 * The page gave up on request `requestId` (its signal was aborted). Gets no reply of its own:
 * the cancelled request ends with `failed`, which the page has stopped waiting for.
 */
export interface CancelRequest {
  readonly requestId: number;
  readonly kind: "cancel";
}

/** Messages the model worker sends back. A request ends with exactly one `done` or `failed`. */
export type WorkerReply =
  | { readonly requestId: number; readonly kind: "progress"; readonly progress: LoadProgress }
  | { readonly requestId: number; readonly kind: "done"; readonly value: unknown }
  | { readonly requestId: number; readonly kind: "failed"; readonly message: string };
