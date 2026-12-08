import type { Token } from "../model/model";

const REPLACEMENT = "�";

/** Consecutive Tokens shown as one piece: a whole Token, or the byte pieces of one character. */
interface TokenRun {
  readonly texts: readonly string[];
  readonly byteSplit: boolean;
}

/**
 * The Tokens' texts as the visitor should see them, one piece per Token. A character the
 * tokenizer split over several Tokens (some emoji, rarer accents) decodes to U+FFFD Token by
 * Token, so its pieces are merged into one; with the source text, the real character is shown.
 *
 * @example visibleTokens(seedTokens, seedText) // ["I", " love", " 🍕"]
 */
export function visibleTokens(tokens: readonly Token[], sourceText?: string): string[] {
  const runs = tokenRuns(tokens);
  const pieces: string[] = [];
  let source = sourceText;
  let position = 0;
  runs.forEach((run, i) => {
    const recovered = source === undefined ? undefined : recoverRun(run, runs[i + 1], source, position);
    if (recovered === undefined) source = undefined; // Out of step with the source: stop using it.
    const piece = recovered ?? collapsed(run);
    position += piece.length;
    pieces.push(piece);
  });
  return pieces;
}

function tokenRuns(tokens: readonly Token[]): TokenRun[] {
  const runs: { texts: string[]; byteSplit: boolean }[] = [];
  for (const token of tokens) {
    const byteSplit = token.text.includes(REPLACEMENT);
    const last = runs.at(-1);
    if (byteSplit && last?.byteSplit) last.texts.push(token.text);
    else runs.push({ texts: [token.text], byteSplit });
  }
  return runs;
}

/** The run's text as written in the source, or undefined when the source doesn't match. */
function recoverRun(run: TokenRun, next: TokenRun | undefined, source: string, position: number): string | undefined {
  if (!run.byteSplit) {
    const [text = ""] = run.texts;
    return source.startsWith(text, position) ? text : undefined;
  }
  const end = next ? source.indexOf(next.texts.join(""), position) : source.length;
  return end > position ? source.slice(position, end) : undefined;
}

function collapsed(run: TokenRun): string {
  return run.texts.join("").replace(/�+/g, REPLACEMENT);
}
