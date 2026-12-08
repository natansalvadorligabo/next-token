import { describe, expect, it } from 'vitest';
import { GenerationSession, type GenerationStep } from '../src/domain/session';
import { FakeModel } from '../src/model/fakeModel';

function model(delayMs = 0) {
  return new FakeModel({
    vocabulary: [' the', ' cat', ' sat', ' on', ' mat', '.', ' dog', ' ran'],
    bigrams: {
      the: { ' cat': 3, ' dog': 2, ' mat': 1 },
      cat: { ' sat': 3, ' ran': 1 },
      dog: { ' ran': 3 },
      sat: { ' on': 4 },
      ran: { ' on': 2, '.': 2 },
      on: { ' the': 4 },
      mat: { '.': 4 },
      '.': { ' the': 3 },
    },
    delayMs,
  });
}

async function session(opts: { temperature?: number; delayMs?: number } = {}) {
  const s = new GenerationSession(model(opts.delayMs), { temperature: opts.temperature ?? 0 });
  await s.setSeed('The');
  return s;
}

describe('Generation session', () => {
  it('one click is one Generation step that appends one Token to the Context', async () => {
    const s = await session();
    const before = s.contextLength;
    const steps = await s.run(1);
    expect(steps).toHaveLength(1);
    expect(s.steps).toHaveLength(1);
    expect(s.contextLength).toBe(before + 1);
    expect(s.contextIds.at(-1)).toBe(steps[0].chosen.id);
  });

  it('exposes each step’s Candidates sorted by probability, highest first', async () => {
    const s = await session();
    await s.run(4);
    for (const step of s.steps) {
      const probs = step.candidates.map((c) => c.prob);
      expect(probs).toEqual([...probs].sort((a, b) => b - a));
      expect(step.candidates.length).toBeGreaterThan(1);
    }
  });

  it('dragging to N produces N Generation steps, streamed one at a time', async () => {
    const s = await session();
    const seen: number[] = [];
    s.on('step', (step) => seen.push(step.index));
    for await (const step of s.generate(7)) {
      expect(s.steps.at(-1)).toBe(step);
    }
    expect(s.steps).toHaveLength(7);
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('temperature 0 always picks the top Candidate', async () => {
    const s = new GenerationSession(model(), { temperature: 0, random: () => 0.999 });
    await s.setSeed('The');
    await s.run(12);
    for (const step of s.steps) expect(step.chosen.id).toBe(step.candidates[0].id);
    expect(s.steps.map((x) => x.chosen.text).join('')).toBe(' cat sat on the cat sat on the cat sat on the');
  });

  it('a higher temperature samples beyond the top Candidate', async () => {
    const s = new GenerationSession(model(), { temperature: 1.5, random: () => 0.97 });
    await s.setSeed('The');
    await s.run(6);
    expect(s.steps.some((step) => step.chosen.id !== step.candidates[0].id)).toBe(true);
  });

  it('forcing a Candidate replaces the Token and recomputes the following steps', async () => {
    const s = await session();
    await s.run(4); // " cat sat on the"
    expect(s.steps.map((x) => x.chosen.text)).toEqual([' cat', ' sat', ' on', ' the']);
    const dog = s.steps[0].candidates.find((c) => c.text === ' dog')!;
    await s.force(0, dog.id);
    expect(s.steps).toHaveLength(4);
    expect(s.steps[0].chosen.text).toBe(' dog');
    expect(s.steps[0].forced).toBe(true);
    expect(s.steps.slice(1).every((x) => !x.forced)).toBe(true);
    expect(s.steps.map((x) => x.chosen.text)).toEqual([' dog', ' ran', ' on', ' the']);
    expect(s.steps.map((x) => x.index)).toEqual([0, 1, 2, 3]);
  });

  it('stopping aborts cleanly and keeps the Tokens produced so far', async () => {
    const s = await session({ delayMs: 5 });
    const controller = new AbortController();
    const running: boolean[] = [];
    s.on('running', (r) => running.push(r));
    let produced = 0;
    for await (const _ of s.generate(50, controller.signal)) {
      if (++produced === 3) controller.abort();
    }
    expect(s.steps).toHaveLength(3);
    expect(s.isRunning).toBe(false);
    expect(running).toEqual([true, false]);
    // The session can generate again afterwards.
    await s.run(2);
    expect(s.steps).toHaveLength(5);
  });

  it('stop() ends a running generation mid-call', async () => {
    const s = await session({ delayMs: 20 });
    const run = s.run(100);
    await new Promise((r) => setTimeout(r, 70));
    await s.stop();
    const steps = await run;
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.length).toBeLessThan(100);
    expect(s.steps).toHaveLength(steps.length);
  });

  it('editing the seed resets the generated text', async () => {
    const s = await session();
    await s.run(3);
    await s.setSeed('A dog');
    expect(s.steps).toHaveLength(0);
    expect(s.seedTokens.map((t) => t.text)).toEqual(['A', ' dog']);
  });

  it('Noise blocks sit in front of the seed and can be removed', async () => {
    const s = await session();
    await s.run(2);
    const block = await s.addNoise('Tides rise and fall twice a day. ');
    expect(s.noise).toHaveLength(1);
    expect(s.contextLength).toBe(block.tokens.length + 1 + 2);
    expect(s.contextIds.slice(0, block.tokens.length)).toEqual(block.tokens.map((t) => t.id));
    expect(s.steps).toHaveLength(2);
    await s.run(1);
    expect(s.steps).toHaveLength(3);
    await s.removeNoise(block.id);
    expect(s.noise).toHaveLength(0);
    expect(s.contextLength).toBe(1 + 3);
  });

  it('emits a step event for every Generation step with the chosen Token’s probability', async () => {
    const s = await session();
    const events: GenerationStep[] = [];
    s.on('step', (e) => events.push(e));
    await s.run(3);
    expect(events.map((e) => e.chosenProb)).toEqual(s.steps.map((x) => x.candidates[0].prob));
  });
});
