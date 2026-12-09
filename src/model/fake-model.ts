import type { LoadProgress, Model, Token, TokenId } from "./model";

export interface FakeModelRules {
  /** Every Token the model knows, by text; a Token's id is its index here. */
  readonly vocabulary: readonly string[];
  /**
   * The next-token probabilities for a Context, given as Token texts.
   * Tokens left out get probability 0.
   */
  readonly nextProbabilities: (context: readonly string[]) => Readonly<Record<string, number>>;
}

/**
 * Deterministic stand-in for a real model in tests: a tiny vocabulary whose
 * probabilities are whatever the rules say for the Tokens in the Context.
 * Text is tokenized greedily by the longest vocabulary entry at each position.
 *
 * @example
 * const model = new FakeModel({
 *   vocabulary: ["The", " sky", " is"],
 *   nextProbabilities: (context) => (context.at(-1) === " sky" ? { " is": 1 } : {}),
 * });
 */
export class FakeModel implements Model {
  /** Whether dispose() was called, so tests can check a replaced model was freed. */
  disposed = false;

  constructor(private readonly rules: FakeModelRules) {}

  dispose(): void {
    this.disposed = true;
  }

  async *load(): AsyncIterable<LoadProgress> {
    yield { stage: "downloading", fraction: 0 };
    yield { stage: "downloading", fraction: 1 };
    yield { stage: "warming-up" };
    yield { stage: "ready", backend: "wasm" };
  }

  async tokenize(text: string): Promise<Token[]> {
    const tokens: Token[] = [];
    for (let position = 0; position < text.length; ) {
      const token = this.longestTokenAt(text, position);
      tokens.push(token);
      position += token.text.length;
    }
    return tokens;
  }

  async tokenTexts(ids: readonly TokenId[]): Promise<string[]> {
    return ids.map((id) => this.textOf(id));
  }

  async nextTokenLogits(context: readonly TokenId[], signal?: AbortSignal): Promise<Float32Array> {
    signal?.throwIfAborted();
    const probabilities = this.rules.nextProbabilities(context.map((id) => this.textOf(id)));
    const logits = new Float32Array(this.rules.vocabulary.length).fill(-Infinity);
    for (const [text, probability] of Object.entries(probabilities)) {
      logits[this.idOf(text)] = Math.log(probability);
    }
    return logits;
  }

  private longestTokenAt(text: string, position: number): Token {
    let best: Token | undefined;
    this.rules.vocabulary.forEach((entry, id) => {
      const fits = text.startsWith(entry, position) && entry.length > 0;
      if (fits && entry.length > (best?.text.length ?? 0)) best = { id, text: entry };
    });
    if (!best) {
      throw new Error(`expected text made of vocabulary Tokens, got "${text.slice(position)}"`);
    }
    return best;
  }

  private idOf(text: string): TokenId {
    const id = this.rules.vocabulary.indexOf(text);
    if (id === -1) throw new Error(`expected a vocabulary Token, got "${text}"`);
    return id;
  }

  private textOf(id: TokenId): string {
    const text = this.rules.vocabulary[id];
    if (text === undefined) {
      throw new Error(`expected a Token id below ${this.rules.vocabulary.length}, got ${id}`);
    }
    return text;
  }
}
