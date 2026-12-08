import { describe, expect, it } from 'vitest';
import { buildPieces, computeInfluence, countWords, type InfluenceEvent } from '../src/domain/influence';
import { GenerationSession } from '../src/domain/session';
import { FakeModel } from '../src/model/fakeModel';

function capitals() {
  return new FakeModel({
    bigrams: { of: { ' Spain': 1, ' France': 1, ' Italy': 1 } },
    keywords: { paris: { ' France': 4 }, madrid: { ' Spain': 2 } },
  });
}

async function collect(it: AsyncIterable<InfluenceEvent>) {
  const out: InfluenceEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe('Influence', () => {
  it('removing the word the model depends on yields the highest Influence', async () => {
    const port = capitals();
    const s = new GenerationSession(port, { temperature: 0 });
    await s.setSeed('I loved my trip to Paris and the food of');
    const [step] = await s.run(1);
    expect(step.chosen.text).toBe(' France');

    const pieces = buildPieces(s.unitsBefore(0));
    expect(pieces.every((p) => p.kind === 'word')).toBe(true);
    const events = await collect(computeInfluence(port, s.contextIdsBefore(0), step.chosen.id, pieces));

    const base = events.find((e) => e.type === 'base');
    expect(base && base.type === 'base' && base.prob).toBeCloseTo(step.chosenProb);
    const results = events.filter((e) => e.type === 'piece');
    expect(results).toHaveLength(pieces.length);
    const top = results.reduce((a, b) => (b.influence > a.influence ? b : a));
    expect(top.piece.text.trim()).toBe('Paris');
    expect(top.influence).toBeGreaterThan(0.3);
  });

  it('yields results progressively, one piece at a time', async () => {
    const port = capitals();
    const s = new GenerationSession(port);
    await s.setSeed('Paris and the food of');
    const pieces = buildPieces(s.unitsBefore(0));
    const target = (await port.tokenize(' France'))[0].id;
    const seen: number[] = [];
    for await (const e of computeInfluence(port, s.contextIdsBefore(0), target, pieces)) {
      if (e.type === 'piece') seen.push(e.index);
    }
    expect(seen.sort()).toEqual(pieces.map((_, i) => i));
  });

  it('stops when aborted', async () => {
    const port = capitals();
    const s = new GenerationSession(port);
    await s.setSeed('Paris and the food of');
    const pieces = buildPieces(s.unitsBefore(0));
    const controller = new AbortController();
    const seen: InfluenceEvent[] = [];
    await expect(async () => {
      for await (const e of computeInfluence(port, s.contextIdsBefore(0), 0, pieces, controller.signal)) {
        seen.push(e);
        if (seen.length === 2) controller.abort();
      }
    }).rejects.toThrow('Aborted');
    expect(seen).toHaveLength(2);
  });

  it('uses words up to ~80 words and sentences above that', async () => {
    const port = capitals();
    const s = new GenerationSession(port);
    const sentence = 'The river runs past the old mill. ';
    await s.setSeed(sentence.repeat(11)); // 77 words
    expect(countWords(s.seedTokens)).toBe(77);
    expect(buildPieces(s.unitsBefore(0)).every((p) => p.kind === 'word')).toBe(true);

    await s.setSeed(sentence.repeat(12)); // 84 words
    const pieces = buildPieces(s.unitsBefore(0));
    expect(pieces.every((p) => p.kind === 'sentence')).toBe(true);
    expect(pieces).toHaveLength(12);
    expect(pieces[0].text).toBe('The river runs past the old mill.');
  });

  it('counts each Noise block as a single piece', async () => {
    const port = capitals();
    const s = new GenerationSession(port);
    await s.setSeed('Paris and the food of');
    const noise = 'Bees visit flowers. They carry pollen home. Honey takes time. '.repeat(10);
    const a = await s.addNoise(noise);
    const b = await s.addNoise(noise);
    const pieces = buildPieces(s.unitsBefore(0));
    const noisePieces = pieces.filter((p) => p.kind === 'noise');
    expect(noisePieces).toHaveLength(2);
    expect(noisePieces[0]).toMatchObject({ start: 0, end: a.tokens.length, noiseId: a.id });
    expect(noisePieces[1]).toMatchObject({ start: a.tokens.length, end: a.tokens.length + b.tokens.length, noiseId: b.id });
    // The text after the Noise is now measured by sentence.
    expect(pieces.filter((p) => p.kind !== 'noise').every((p) => p.kind === 'sentence')).toBe(true);
  });

  it('reports the chosen Token’s probability with and without Noise', async () => {
    const port = capitals();
    const s = new GenerationSession(port, { temperature: 0 });
    await s.setSeed('Paris and the food of');
    await s.addNoise('I once lived in Madrid for a year. ');
    const [step] = await s.run(1);
    const events = await collect(
      computeInfluence(port, s.contextIdsBefore(0), step.chosen.id, buildPieces(s.unitsBefore(0))),
    );
    const withNoise = events.find((e) => e.type === 'base')!;
    const withoutNoise = events.find((e) => e.type === 'withoutNoise')!;
    expect(withNoise.type === 'base' && withNoise.prob).toBeCloseTo(step.chosenProb);
    expect(withoutNoise.type === 'withoutNoise' && withoutNoise.prob).toBeCloseTo(
      await port.probability(s.contextIdsBefore(0, { withoutNoise: true }), step.chosen.id),
    );
    expect((withoutNoise as { prob: number }).prob).toBeGreaterThan((withNoise as { prob: number }).prob);
  });
});
