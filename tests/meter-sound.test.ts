import { describe, expect, it } from 'vitest';
import { contextMeter, METER_LEVELS } from '../src/domain/meter';
import { buildNoiseBlock } from '../src/domain/noise';
import { applyTemperature } from '../src/domain/sampling';
import { GenerationSession } from '../src/domain/session';
import { SoundDirector, type Synth } from '../src/domain/soundDirector';
import { FakeModel } from '../src/model/fakeModel';

describe('Context meter', () => {
  it('fill is Context Tokens ÷ context window', () => {
    const m = contextMeter(4096, 32768);
    expect(m.fraction).toBeCloseTo(0.125);
    expect(m.percent).toBeCloseTo(12.5);
  });

  it('is green at 0% and fully red at exactly 15% of the window', () => {
    expect(contextMeter(0, 1000).hue).toBe(145);
    expect(contextMeter(0, 1000).redness).toBe(0);
    const red = contextMeter(150, 1000);
    expect(red.redness).toBe(1);
    expect(red.hue).toBe(0);
    expect(red.level).toBe(METER_LEVELS);
    expect(contextMeter(149, 1000).redness).toBeLessThan(1);
  });

  it('stays red beyond 15% and moves continuously before it', () => {
    expect(contextMeter(600, 1000).hue).toBe(0);
    const a = contextMeter(30, 1000).hue;
    const b = contextMeter(31, 1000).hue;
    expect(a).toBeGreaterThan(b);
    expect(a - b).toBeLessThan(2);
  });
});

describe('Temperature', () => {
  const cands = [
    { id: 0, text: 'a', logit: 2, prob: 0.6 },
    { id: 1, text: 'b', logit: 1, prob: 0.3 },
    { id: 2, text: 'c', logit: 0, prob: 0.1 },
  ];
  it('sharpens at low temperature and flattens at high temperature', () => {
    const low = applyTemperature(cands, 0.5);
    const high = applyTemperature(cands, 1.5);
    expect(low[0]).toBeGreaterThan(high[0]);
    expect(low[2]).toBeLessThan(high[2]);
    expect(applyTemperature(cands, 0)).toEqual([1, 0, 0]);
  });
});

describe('Sound', () => {
  class RecordingSynth implements Synth {
    ticks: number[] = [];
    cues: number[] = [];
    tick(p: number) {
      this.ticks.push(p);
    }
    charge() {}
    release() {}
    cue(level: number) {
      this.cues.push(level);
    }
  }

  it('each Generation step plays a tick carrying the chosen Token’s probability', async () => {
    const port = new FakeModel({ bigrams: { a: { ' b': 2, ' c': 1 }, b: { ' a': 3 }, c: { ' a': 1 } } });
    const s = new GenerationSession(port, { temperature: 0 });
    await s.setSeed('a');
    const synth = new RecordingSynth();
    new SoundDirector(s, synth, () => 1000);
    await s.run(5);
    expect(synth.ticks).toHaveLength(5);
    expect(synth.ticks).toEqual(s.steps.map((x) => x.chosenProb));
  });

  it('plays a cue each time the context bar colour advances a stage', async () => {
    const port = new FakeModel({ bigrams: { a: { ' a': 1 } } });
    const s = new GenerationSession(port, { temperature: 0 });
    await s.setSeed('a');
    const synth = new RecordingSynth();
    new SoundDirector(s, synth, () => 100); // red at 15 Tokens; a stage every 3 Tokens
    await s.run(16);
    expect(synth.cues).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('Noise', () => {
  it('builds a block of about the target size from paragraphs', async () => {
    const port = new FakeModel();
    const paragraphs = ['Bees visit many flowers every day.', 'Rivers carve valleys over time.'];
    const block = await buildNoiseBlock(port, paragraphs, 0, 100);
    expect(block.tokens.length).toBeGreaterThan(80);
    expect(block.tokens.length).toBeLessThanOrEqual(100);
    expect(block.text.endsWith('.\n\n')).toBe(true);
    const other = await buildNoiseBlock(port, paragraphs, 1, 100);
    expect(other.text.startsWith('Rivers')).toBe(true);
  });
});
