import type { ModelPort, Token } from './modelPort';

export const NOISE_TOKENS = 1000;

/**
 * Build one Noise block of roughly `target` Tokens from a list of unrelated
 * paragraphs. `variant` rotates the paragraphs so repeated blocks differ.
 * The block is cut at a sentence end near the target and ends with a blank
 * line, so the seed text that follows starts cleanly.
 */
export async function buildNoiseBlock(
  port: ModelPort,
  paragraphs: readonly string[],
  variant = 0,
  target = NOISE_TOKENS,
): Promise<{ text: string; tokens: Token[] }> {
  if (paragraphs.length === 0) throw new Error('No Noise paragraphs');
  const rotated = paragraphs.map((_, i) => paragraphs[(i + variant) % paragraphs.length]);
  let text = rotated.join('\n\n');
  let tokens = await port.tokenize(text);
  for (let rounds = 0; tokens.length < target && rounds < 8; rounds++) {
    text += '\n\n' + rotated.join('\n\n');
    tokens = await port.tokenize(text);
  }
  // Cut at the last sentence end at or before the target.
  let cut = Math.min(tokens.length, target - 2);
  for (let i = cut; i > target * 0.8; i--) {
    if (/[.!?]\s*$/.test(tokens[i - 1].text)) {
      cut = i;
      break;
    }
  }
  const body = tokens
    .slice(0, cut)
    .map((t) => t.text)
    .join('')
    .trim();
  const finalText = body + '\n\n';
  return { text: finalText, tokens: await port.tokenize(finalText) };
}
