import type { LoadProgress, RequestPriority, TokenId } from "./model";
import type { ModelEntry } from "./model-list";

/** Messages the page sends to the model worker. Every request carries an id for its reply. */
export type WorkerRequest =
  | { readonly requestId: number; readonly kind: "load"; readonly entry: ModelEntry }
  | { readonly requestId: number; readonly kind: "tokenize"; readonly text: string }
  | { readonly requestId: number; readonly kind: "token-texts"; readonly ids: readonly TokenId[] }
  | {
      readonly requestId: number;
      readonly kind: "next-token-logits";
      readonly context: readonly TokenId[];
      readonly priority: RequestPriority;
    };

/** Messages the model worker sends back. A request ends with exactly one `done` or `failed`. */
export type WorkerReply =
  | { readonly requestId: number; readonly kind: "progress"; readonly progress: LoadProgress }
  | { readonly requestId: number; readonly kind: "done"; readonly value: unknown }
  | { readonly requestId: number; readonly kind: "failed"; readonly message: string };
