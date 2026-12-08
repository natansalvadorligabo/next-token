import './style.css';
import { WebAudioSynth } from './audio/webAudioSynth';
import { buildPieces, computeInfluence, type Piece } from './domain/influence';
import { contextMeter } from './domain/meter';
import { type Backend, type LoadProgress, type ModelPort, isAbortError } from './domain/modelPort';
import { buildNoiseBlock } from './domain/noise';
import { applyTemperature } from './domain/sampling';
import { GenerationSession } from './domain/session';
import { SoundDirector } from './domain/soundDirector';
import { fakeCorpus, seedsFor, type Seed } from './i18n/seeds';
import { type Lang, STRINGS, type Strings } from './i18n/strings';
import { DEFAULT_MODEL_ID, MODELS, findModel, type ModelEntry } from './model/catalog';
import { FakeModel } from './model/fakeModel';
import { WorkerModel } from './model/workerModel';
import { bytes, esc, int, megabytes, pct, points, showWhitespace } from './ui/format';
import { ICONS } from './ui/icons';
import { attachKnob } from './ui/knob';

// ---------------------------------------------------------------- setup

const params = new URLSearchParams(location.search);
const FAKE = params.has('fake');

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type LoadState =
  | { status: 'idle' }
  | { status: 'loading'; progress: LoadProgress | null }
  | { status: 'ready'; backend: Backend; loadMs: number }
  | { status: 'error'; message: string };

interface InfluenceState {
  stepIndex: number;
  targetText: string;
  pieces: Piece[];
  values: Map<number, { influence: number; probWithout: number }>;
  base: number | null;
  withoutNoise: number | null;
  done: boolean;
  controller: AbortController;
}

const storedLang = localStorage.getItem('nt-lang');
const state = {
  lang: (storedLang === 'pt' || storedLang === 'en'
    ? storedLang
    : navigator.language.toLowerCase().startsWith('pt')
      ? 'pt'
      : 'en') as Lang,
  modelId: findModel(localStorage.getItem('nt-model') ?? DEFAULT_MODEL_ID).id,
  load: { status: 'idle' } as LoadState,
  seedId: 'capitals' as string | null,
  seedText: '',
  tokenized: false,
  selectedStep: null as number | null,
  influence: null as InfluenceState | null,
  noiseBusy: false,
  noiseShown: new Set<number>(),
  noiseVariant: 0,
  editing: false,
  lastRun: null as { tokens: number; ms: number } | null,
  benchmark: null as { tokens: number; ms: number } | null | 'running',
  mobileHold: false,
  dismissed: new Set<string>(),
  cached: new Set<string>(),
};

let t: Strings = STRINGS[state.lang];
const seeds = (): Seed[] => seedsFor(state.lang);
const currentModel = (): ModelEntry => findModel(state.modelId);

const port: ModelPort = FAKE
  ? FakeModel.fromCorpus(fakeCorpus('en') + ' ' + fakeCorpus('pt'), {
      delayMs: 35,
      keywords: { madrid: { ' Spain': 7 }, madri: { ' Espanha': 7 } },
    })
  : new WorkerModel();
const session = new GenerationSession(port, { temperature: 0.7 });
const synth = new WebAudioSynth();
new SoundDirector(session, synth, () => currentModel().contextWindow);

state.seedText = seeds()[0].text;

// ---------------------------------------------------------------- rendering

let pending = new Set<string>();
let frame = 0;
function schedule(...parts: string[]) {
  for (const p of parts) pending.add(p);
  if (!frame) frame = requestAnimationFrame(flush);
}
function flush() {
  frame = 0;
  const parts = pending;
  pending = new Set();
  const all = parts.has('all');
  if (all || parts.has('static')) renderStatic();
  if (all || parts.has('header')) renderHeader();
  if (all || parts.has('notices')) renderNotices();
  if (all || parts.has('seeds')) renderSeeds();
  if (all || parts.has('context')) renderContext();
  if (all || parts.has('candidates')) renderCandidates();
  if (all || parts.has('influence')) renderInfluence();
  if (all || parts.has('meter')) renderMeter();
  if (all || parts.has('controls')) renderControls();
  if (all || parts.has('diagnostics')) renderDiagnostics();
}

function renderStatic() {
  document.documentElement.lang = state.lang === 'pt' ? 'pt-BR' : 'en';
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const v = t[el.dataset.i18n as keyof Strings];
    if (typeof v === 'string') el.textContent = v;
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
    const v = t[el.dataset.i18nAria as keyof Strings];
    if (typeof v === 'string') el.setAttribute('aria-label', v);
  }
}

function themeMode(): 'system' | 'light' | 'dark' {
  const v = localStorage.getItem('nt-theme');
  return v === 'light' || v === 'dark' ? v : 'system';
}

function renderHeader() {
  const select = $<HTMLSelectElement>('model-select');
  select.innerHTML = MODELS.map((m) => {
    const size = megabytes(m.sizeMB, state.lang);
    const cached = state.cached.has(m.id) ? ` · ✓ ${t.cached}` : '';
    return `<option value="${m.id}">${esc(m.name)} · ${esc(m.provider)} · ${size}${cached}</option>`;
  }).join('');
  select.value = state.modelId;
  select.title = t.model;
  select.disabled = state.load.status === 'loading' || FAKE;

  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
    b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang));
  }
  const mode = themeMode();
  const theme = $('theme-toggle');
  theme.innerHTML = mode === 'light' ? ICONS.sun : mode === 'dark' ? ICONS.moon : ICONS.monitor;
  const themeLabel = mode === 'light' ? t.themeLight : mode === 'dark' ? t.themeDark : t.themeSystem;
  theme.title = themeLabel;
  theme.setAttribute('aria-label', themeLabel);
  const mute = $('mute-toggle');
  mute.innerHTML = synth.muted ? ICONS.mute : ICONS.volume;
  mute.title = synth.muted ? t.unmute : t.mute;
  mute.setAttribute('aria-label', mute.title);
  mute.setAttribute('aria-pressed', String(synth.muted));
}

function renderNotices() {
  const m = currentModel();
  const out: string[] = [];
  if (FAKE) out.push(`<div class="notice notice-warn">${esc(t.fakeMode)}</div>`);
  if (state.mobileHold && state.load.status === 'idle') {
    out.push(`<div class="notice notice-warn"><span class="flex-1">${esc(t.mobileWarning(m.name, megabytes(m.sizeMB, state.lang)))}</span>
      <button type="button" class="btn btn-primary" data-action="mobile-load">${esc(t.mobileLoad)}</button></div>`);
  }
  const load = state.load;
  if (load.status === 'loading') {
    const p = load.progress;
    let text = t.loadingStart(m.name);
    let width = 0;
    let indeterminate = true;
    if (p?.phase === 'download' && p.totalBytes) {
      width = p.progress * 100;
      indeterminate = false;
      text = t.loadingDownload(m.name, Math.floor(width), bytes(p.loadedBytes ?? 0, state.lang), bytes(p.totalBytes, state.lang));
    } else if (p?.phase === 'warmup') {
      text = t.loadingWarmup(m.name);
    }
    out.push(`<div class="notice" role="status"><span>${esc(text)}</span>
      <div class="progress ${indeterminate ? 'progress-indeterminate' : ''}"><span style="width:${width.toFixed(1)}%"></span></div></div>`);
  }
  if (load.status === 'error') {
    out.push(`<div class="notice notice-warn" role="alert"><span class="flex-1">${esc(t.loadError(load.message))}</span>
      <button type="button" class="btn" data-action="retry">${esc(t.retry)}</button></div>`);
  }
  if (load.status === 'ready' && load.backend === 'wasm' && !state.dismissed.has('wasm')) {
    out.push(`<div class="notice notice-warn"><span class="flex-1">${esc(t.fallbackNotice)}</span>
      <button type="button" class="btn" data-action="dismiss" data-key="wasm">${esc(t.dismiss)}</button></div>`);
  }
  $('notices').innerHTML = out.join('');
}

function renderSeeds() {
  $('seed-chips').innerHTML = seeds()
    .map(
      (s) =>
        `<button type="button" class="chip" data-seed="${s.id}" aria-pressed="${s.id === state.seedId}">${esc(s.title)}</button>`,
    )
    .join('');
  $('seed-editor').classList.toggle('hidden', !state.editing);
  $('seed-editor').classList.toggle('flex', state.editing);
  $('edit-seed').setAttribute('aria-pressed', String(state.editing));
}

/** Influence shading per Context Token index, from the pieces measured so far. */
function influenceByToken(): Map<number, { value: number; piece: Piece; probWithout: number }> {
  const map = new Map<number, { value: number; piece: Piece; probWithout: number }>();
  const inf = state.influence;
  if (!inf || inf.base === null) return map;
  inf.pieces.forEach((piece, i) => {
    const v = inf.values.get(i);
    if (!v) return;
    for (let k = piece.start; k < piece.end; k++) map.set(k, { value: v.influence, piece, probWithout: v.probWithout });
  });
  return map;
}

function intensity(influence: number, base: number): number {
  if (base <= 0) return 0;
  return Math.max(0, Math.min(1, influence / base));
}

function influenceTitle(v: { value: number; probWithout: number }): string {
  const base = state.influence?.base ?? 0;
  return t.influenceValue(points(v.value, state.lang), pct(base, state.lang), pct(v.probWithout, state.lang));
}

function renderContext() {
  const el = $('context');
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  const ready = state.load.status === 'ready' && state.tokenized;
  const generating = session.isRunning;
  const inf = state.influence;
  const shading = influenceByToken();
  const measuring = new Set<number>();
  if (inf && !inf.done) inf.pieces.forEach((p, i) => !inf.values.has(i) && measuring.add(p.start));

  const parts: string[] = [];
  let offset = 0;
  for (const block of session.noise) {
    const shown = state.noiseShown.has(block.id);
    const s = shading.get(offset);
    const style = s && inf?.base ? ` style="--inf:${intensity(s.value, inf.base).toFixed(3)}" title="${esc(influenceTitle(s))}"` : '';
    parts.push(`<div class="noise-block ${s ? 'shaded' : ''}"${style} data-noise="${block.id}">
      <div class="flex flex-wrap items-center gap-2">
        <span class="noise-tag">${esc(t.noise)}</span>
        <span class="text-muted-foreground">${esc(t.noiseTokens(int(block.tokens.length, state.lang)))}</span>
        <span class="ml-auto flex gap-1">
          <button type="button" class="btn h-8 px-2 text-sm" data-action="toggle-noise" data-id="${block.id}" aria-expanded="${shown}">${esc(shown ? t.hideNoise : t.showNoise)}</button>
          <button type="button" class="icon-btn size-8" data-action="remove-noise" data-id="${block.id}" title="${esc(t.removeNoise)}" aria-label="${esc(t.removeNoise)}">${ICONS.x}</button>
        </span>
      </div>
      ${shown ? `<div class="noise-text">${esc(block.text)}</div>` : ''}
    </div>`);
    offset += block.tokens.length;
  }

  const run: string[] = [];
  if (!state.tokenized) {
    run.push(`<span>${esc(state.seedText)}</span>`);
  } else {
    let i = offset;
    for (const tok of session.seedTokens) {
      run.push(tokenSpan(tok.text, i, null, shading, measuring));
      i++;
    }
    const selected = state.selectedStep ?? session.steps.length - 1;
    for (const step of session.steps) {
      const cls = ['gen', step.forced ? 'forced' : '', step.index === selected ? 'selected' : '', inf?.stepIndex === step.index ? 'target' : '']
        .filter(Boolean)
        .join(' ');
      run.push(tokenSpan(step.chosen.text, i, { step: step.index, cls }, shading, measuring));
      i++;
    }
  }
  const label = generating ? t.knobStop : t.knobLabel;
  run.push(
    `<button type="button" class="knob" ${generating ? 'data-state="generating"' : ''} ${!ready && !generating ? 'disabled' : ''} aria-label="${esc(label)}" title="${esc(label)}">${generating ? ICONS.stop : ICONS.play}</button>`,
  );
  parts.push(`<div class="text-run">${run.join('')}</div>`);
  el.innerHTML = parts.join('');
  if (nearBottom || generating) el.scrollTop = el.scrollHeight;
}

function tokenSpan(
  text: string,
  index: number,
  gen: { step: number; cls: string } | null,
  shading: ReturnType<typeof influenceByToken>,
  measuring: Set<number>,
): string {
  const s = shading.get(index);
  const base = state.influence?.base ?? 0;
  const classes = ['tok', gen?.cls ?? '', s ? 'shaded' : '', measuring.has(index) ? 'measuring' : ''].filter(Boolean).join(' ');
  const attrs = [`class="${classes}"`, `data-i="${index}"`];
  if (gen) attrs.push(`data-step="${gen.step}"`, 'role="button"', 'tabindex="0"');
  if (s) attrs.push(`style="--inf:${intensity(s.value, base).toFixed(3)}"`, `title="${esc(influenceTitle(s))}"`);
  return `<span ${attrs.join(' ')}>${esc(text)}</span>`;
}

function renderCandidates() {
  const el = $('candidates');
  const steps = session.steps;
  if (steps.length === 0) {
    el.innerHTML = `<p class="text-muted-foreground">${esc(t.candidatesEmpty)}</p>`;
    return;
  }
  const index = Math.min(state.selectedStep ?? steps.length - 1, steps.length - 1);
  const step = steps[index];
  const adjusted = applyTemperature(step.candidates, session.temperature);
  const shown = step.candidates.map((c, i) => ({ c, p: adjusted[i] })).slice(0, 8);
  if (!shown.some((x) => x.c.id === step.chosen.id)) {
    const i = step.candidates.findIndex((c) => c.id === step.chosen.id);
    if (i >= 0) shown.push({ c: step.candidates[i], p: adjusted[i] });
  }
  const showRaw = Math.abs(session.temperature - 1) > 0.01;
  el.innerHTML = `
    <p class="text-muted-foreground mb-2 text-sm">${esc(t.stepOf(index + 1, steps.length))}</p>
    <div class="flex flex-col gap-0.5" role="list">
      ${shown
        .map(({ c, p }) => {
          const chosen = c.id === step.chosen.id;
          const tag = chosen ? (step.forced ? t.forced : t.chosen) : '';
          const title = `${showWhitespace(c.text)} · ${pct(p, state.lang)}${showRaw ? ` (${t.modelProb(pct(c.prob, state.lang))})` : ''}${tag ? ` · ${tag}` : ''}`;
          return `<button type="button" role="listitem" class="cand ${chosen ? 'chosen' : ''} ${chosen && step.forced ? 'forced' : ''}" data-cand="${c.id}" data-step="${index}" title="${esc(title)}">
            <span class="cand-token">${esc(showWhitespace(c.text))}</span>
            <span class="cand-bar"><span style="width:${(p * 100).toFixed(2)}%"></span></span>
            <span class="cand-pct">${pct(p, state.lang)}</span>
          </button>`;
        })
        .join('')}
    </div>
    <p class="text-muted-foreground mt-3 text-sm">${esc(t.forceHint)}</p>`;
}

function renderInfluence() {
  const el = $('influence');
  const inf = state.influence;
  if (!inf) {
    el.innerHTML = `<p class="text-muted-foreground">${esc(t.influenceEmpty)}</p>`;
    return;
  }
  const measured = inf.values.size;
  const total = inf.pieces.length;
  const unit = inf.pieces.some((p) => p.kind === 'sentence') ? t.unitSentences : t.unitWords;
  const status = inf.done ? t.influenceDone(measured, unit) : t.influenceProgress(measured, total);
  const rows: string[] = [];
  if (inf.base !== null) {
    rows.push(`<p class="font-medium">${esc(t.influenceFor(`“${inf.targetText.trim() || showWhitespace(inf.targetText)}”`, pct(inf.base, state.lang)))}</p>`);
  }
  if (inf.base !== null && session.noise.length > 0) {
    const bar = (label: string, p: number | null) => `
      <div class="grid grid-cols-[7.5rem_1fr_3.6rem] items-center gap-2">
        <span class="text-sm">${esc(label)}</span>
        <span class="cand-bar"><span style="width:${((p ?? 0) * 100).toFixed(2)}%;background:var(--influence);opacity:1"></span></span>
        <span class="cand-pct text-sm">${p === null ? '…' : pct(p, state.lang)}</span>
      </div>`;
    rows.push(`<div class="mt-2 flex flex-col gap-1.5">${bar(t.withNoise, inf.base)}${bar(t.withoutNoise, inf.withoutNoise)}</div>`);
  }
  const top = [...inf.values.entries()]
    .sort((a, b) => b[1].influence - a[1].influence)
    .slice(0, 5)
    .filter(([, v]) => v.influence > 0);
  if (top.length > 0) {
    rows.push(`<ol class="mt-3 flex flex-col gap-1.5">${top
      .map(([i, v]) => {
        const piece = inf.pieces[i];
        const label = piece.kind === 'noise' ? `[${t.noise}]` : piece.text.trim();
        return `<li class="grid grid-cols-[1fr_auto] items-center gap-2">
          <span class="truncate rounded px-1.5" style="background:color-mix(in oklch, var(--influence) ${(intensity(v.influence, inf.base ?? 0) * 75).toFixed(0)}%, transparent)">${esc(label)}</span>
          <span class="text-sm tabular-nums">${points(v.influence, state.lang)}</span>
        </li>`;
      })
      .join('')}</ol>`);
  }
  rows.push(`<p class="text-muted-foreground mt-3 text-sm" role="status">${esc(status)}</p>`);
  rows.push(`<p id="hover-readout" class="mt-1 min-h-[1.25rem] text-sm">${esc(t.hoverHint)}</p>`);
  el.innerHTML = rows.join('');
}

function renderMeter() {
  const m = contextMeter(session.contextLength, currentModel().contextWindow);
  const p = m.percent < 10 ? m.percent.toFixed(2) : m.percent.toFixed(1);
  $('meter').innerHTML = `
    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
      <span class="label">${esc(t.contextBar)}</span>
      <span class="text-sm tabular-nums"><strong>${esc(t.tokensOf(int(m.tokens, state.lang), int(m.window, state.lang), `${p.replace('.', state.lang === 'pt' ? ',' : '.')}%`))}</strong></span>
    </div>
    <div class="meter-track" role="meter" aria-valuemin="0" aria-valuemax="${m.window}" aria-valuenow="${m.tokens}" aria-label="${esc(t.contextBar)}">
      <div class="meter-fill" style="width:${(m.fraction * 100).toFixed(3)}%;background:${m.color}"></div>
      <div class="meter-mark"></div>
    </div>
    <p class="text-muted-foreground text-xs">${esc(t.compactHint)}</p>`;
}

function renderControls() {
  const noise = $<HTMLButtonElement>('add-noise');
  noise.innerHTML = `${ICONS.plus.replace('<svg', '<svg class="size-4"')}${esc(state.noiseBusy ? t.addingNoise : t.addNoise)}`;
  noise.disabled = state.noiseBusy || !state.tokenized;
  $('stop').classList.toggle('hidden', !session.isRunning);
  const temp = $<HTMLInputElement>('temperature');
  temp.value = String(session.temperature);
  $('temperature-value').textContent = temperatureLabel();
}

function temperatureLabel(): string {
  return session.temperature.toLocaleString(state.lang === 'pt' ? 'pt-BR' : 'en', { minimumFractionDigits: 2 });
}

function renderDiagnostics() {
  const load = state.load;
  const rate = (r: { tokens: number; ms: number } | null) =>
    r && r.ms > 0 ? `${t.tokensPerSecond((r.tokens / (r.ms / 1000)).toFixed(1))} (${r.tokens} · ${(r.ms / 1000).toFixed(2)} s)` : t.none;
  const bench = state.benchmark;
  $('diagnostics-body').innerHTML = `
    <dl class="stat-grid">
      <dt>${esc(t.backend)}</dt><dd>${load.status === 'ready' ? load.backend.toUpperCase() : t.none}</dd>
      <dt>${esc(t.model)}</dt><dd>${esc(`${currentModel().name} (${currentModel().provider}) · ${currentModel().repo}`)}</dd>
      <dt>${esc(t.loadTime)}</dt><dd>${load.status === 'ready' ? `${(load.loadMs / 1000).toFixed(1)} s` : t.none}</dd>
      <dt>${esc(t.lastRun)}</dt><dd>${rate(state.lastRun)}</dd>
      <dt>${esc(t.benchmark)}</dt><dd>${bench === 'running' ? esc(t.benchmarking) : rate(bench)}</dd>
    </dl>
    <div class="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" class="btn" data-action="benchmark" ${load.status !== 'ready' || bench === 'running' || session.isRunning ? 'disabled' : ''}>${esc(t.benchmark)}</button>
      <span>${esc(t.goal)}</span>
    </div>`;
}

// ---------------------------------------------------------------- actions

async function loadModel() {
  const entry = currentModel();
  state.load = { status: 'loading', progress: null };
  state.tokenized = false;
  cancelInfluence();
  await session.stop();
  schedule('all');
  try {
    const result = await port.load({ id: entry.id }, (progress) => {
      if (state.load.status === 'loading') state.load = { status: 'loading', progress };
      schedule('notices');
    });
    if (state.modelId !== entry.id) return;
    state.load = { status: 'ready', ...result };
    state.cached.add(entry.id);
    if (session.seedTokens.length === 0 && session.noise.length === 0) await session.setSeed(state.seedText);
    else await session.retokenize();
    state.tokenized = true;
    state.selectedStep = null;
  } catch (e) {
    console.error(e);
    state.load = { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
  schedule('all');
}

async function generate(count: number) {
  if (count <= 0 || session.isRunning || !state.tokenized) return;
  synth.unlock();
  state.selectedStep = null;
  const started = performance.now();
  let produced = 0;
  try {
    for await (const _ of session.generate(count)) produced++;
  } catch (e) {
    console.error(e);
  }
  state.lastRun = { tokens: produced, ms: performance.now() - started };
  schedule('diagnostics', 'controls', 'context');
}

async function benchmark() {
  if (state.load.status !== 'ready' || session.isRunning) return;
  state.benchmark = 'running';
  schedule('diagnostics');
  const ids = session.contextIds;
  const n = 32;
  const started = performance.now();
  try {
    for (let i = 0; i < n; i++) {
      const [top] = await port.next(ids, 1);
      ids.push(top.id);
    }
    state.benchmark = { tokens: n, ms: performance.now() - started };
  } catch (e) {
    console.error(e);
    state.benchmark = null;
  }
  schedule('diagnostics');
}

function cancelInfluence() {
  state.influence?.controller.abort();
  state.influence = null;
}

async function startInfluence(stepIndex: number) {
  cancelInfluence();
  const step = session.steps[stepIndex];
  if (!step) return;
  const pieces = buildPieces(session.unitsBefore(stepIndex));
  const inf: InfluenceState = {
    stepIndex,
    targetText: step.chosen.text,
    pieces,
    values: new Map(),
    base: null,
    withoutNoise: null,
    done: false,
    controller: new AbortController(),
  };
  state.influence = inf;
  schedule('context', 'influence');
  try {
    for await (const e of computeInfluence(port, session.contextIdsBefore(stepIndex), step.chosen.id, pieces, inf.controller.signal)) {
      if (state.influence !== inf) return;
      if (e.type === 'base') inf.base = e.prob;
      else if (e.type === 'withoutNoise') inf.withoutNoise = e.prob;
      else inf.values.set(e.index, { influence: e.influence, probWithout: e.probWithout });
      schedule('context', 'influence');
    }
    inf.done = true;
    schedule('context', 'influence');
  } catch (e) {
    if (!isAbortError(e)) console.error(e);
  }
}

async function addNoise() {
  if (state.noiseBusy || !state.tokenized) return;
  state.noiseBusy = true;
  schedule('controls');
  try {
    const seed = seeds().find((s) => s.id === state.seedId) ?? seeds()[0];
    const block = await buildNoiseBlock(port, seed.noise, state.noiseVariant++);
    cancelInfluence();
    await session.addNoise(block.text, block.tokens);
  } catch (e) {
    console.error(e);
  } finally {
    state.noiseBusy = false;
    schedule('controls', 'context', 'meter', 'influence');
  }
}

async function chooseSeed(id: string) {
  const seed = seeds().find((s) => s.id === id);
  if (!seed) return;
  state.seedId = id;
  state.editing = false;
  await applySeed(seed.text);
}

async function applySeed(text: string) {
  state.seedText = text;
  state.selectedStep = null;
  cancelInfluence();
  schedule('all');
  if (state.load.status !== 'ready') return;
  await session.clearNoise();
  await session.setSeed(text);
}

async function setLang(lang: Lang) {
  if (lang === state.lang) return;
  const oldSeed = state.seedId;
  state.lang = lang;
  t = STRINGS[lang];
  localStorage.setItem('nt-lang', lang);
  const seed = seeds().find((s) => s.id === oldSeed);
  if (seed) await chooseSeed(seed.id);
  schedule('all');
}

// ---------------------------------------------------------------- events

session.on('step', () => schedule('context', 'candidates', 'meter'));
session.on('change', () => {
  if (state.influence) {
    const step = session.steps[state.influence.stepIndex];
    if (!step || step.chosen.text !== state.influence.targetText) cancelInfluence();
  }
  if (state.selectedStep !== null && state.selectedStep >= session.steps.length) state.selectedStep = null;
  schedule('context', 'candidates', 'meter', 'influence', 'controls');
});
session.on('running', () => schedule('context', 'controls', 'diagnostics'));

attachKnob($('context'), {
  isGenerating: () => session.isRunning,
  isEnabled: () => state.tokenized && state.load.status === 'ready',
  stop: () => void session.stop(),
  drag: (n) => {
    synth.unlock();
    synth.charge(n);
  },
  release: (n) => {
    synth.release();
    void generate(n);
  },
  label: (n) => t.willGenerate(n),
});

$('context').addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const action = target.closest<HTMLElement>('[data-action]');
  if (action) {
    const id = Number(action.dataset.id);
    if (action.dataset.action === 'remove-noise') {
      cancelInfluence();
      state.noiseShown.delete(id);
      void session.removeNoise(id);
    } else if (action.dataset.action === 'toggle-noise') {
      if (state.noiseShown.has(id)) state.noiseShown.delete(id);
      else state.noiseShown.add(id);
      schedule('context');
    }
    return;
  }
  const tok = target.closest<HTMLElement>('.tok.gen');
  if (tok) selectStep(Number(tok.dataset.step));
});
$('context').addEventListener('keydown', (e) => {
  const tok = (e.target as HTMLElement).closest<HTMLElement>('.tok.gen');
  if (tok && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    selectStep(Number(tok.dataset.step));
  }
});
$('context').addEventListener('mouseover', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[title].shaded');
  const readout = document.getElementById('hover-readout');
  if (readout) readout.textContent = el ? `${el.textContent?.trim().slice(0, 40) || t.noise}: ${el.title}` : t.hoverHint;
});

function selectStep(index: number) {
  state.selectedStep = index;
  schedule('context', 'candidates');
  void startInfluence(index);
}

$('candidates').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-cand]');
  if (!btn) return;
  const stepIndex = Number(btn.dataset.step);
  const id = Number(btn.dataset.cand);
  const step = session.steps[stepIndex];
  if (!step || step.chosen.id === id) return;
  synth.unlock();
  cancelInfluence();
  state.selectedStep = stepIndex;
  void session.force(stepIndex, id).catch((err) => console.error(err));
});

$('seed-chips').addEventListener('click', (e) => {
  const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-seed]');
  if (chip) void chooseSeed(chip.dataset.seed!);
});
$('edit-seed').addEventListener('click', () => {
  state.editing = !state.editing;
  $<HTMLTextAreaElement>('seed-input').value = state.seedText;
  schedule('seeds');
  if (state.editing) requestAnimationFrame(() => $('seed-input').focus());
});
$('apply-seed').addEventListener('click', () => {
  const text = $<HTMLTextAreaElement>('seed-input').value;
  if (!text.trim()) return;
  state.editing = false;
  const match = seeds().find((s) => s.text === text);
  state.seedId = match?.id ?? null;
  void applySeed(text);
});
$('cancel-seed').addEventListener('click', () => {
  state.editing = false;
  schedule('seeds');
});

$('add-noise').addEventListener('click', () => void addNoise());
$('stop').addEventListener('click', () => void session.stop());
$<HTMLInputElement>('temperature').addEventListener('input', (e) => {
  session.temperature = Number((e.target as HTMLInputElement).value);
  $('temperature-value').textContent = temperatureLabel();
  schedule('candidates');
});

$('model-select').addEventListener('change', (e) => {
  state.modelId = (e.target as HTMLSelectElement).value;
  localStorage.setItem('nt-model', state.modelId);
  state.mobileHold = false;
  void loadModel();
});
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
  b.addEventListener('click', () => void setLang(b.dataset.lang as Lang));
}
$('theme-toggle').addEventListener('click', () => {
  const next = { system: 'light', light: 'dark', dark: 'system' } as const;
  const mode = next[themeMode()];
  if (mode === 'system') localStorage.removeItem('nt-theme');
  else localStorage.setItem('nt-theme', mode);
  applyTheme();
  schedule('header');
});
$('mute-toggle').addEventListener('click', () => {
  synth.unlock();
  synth.setMuted(!synth.muted);
  schedule('header');
});
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!el) return;
  switch (el.dataset.action) {
    case 'mobile-load':
      state.mobileHold = false;
      void loadModel();
      break;
    case 'retry':
      void loadModel();
      break;
    case 'dismiss':
      state.dismissed.add(el.dataset.key!);
      schedule('notices');
      break;
    case 'benchmark':
      void benchmark();
      break;
  }
});
// Unlock audio on the first interaction anywhere (browser autoplay rules).
window.addEventListener('pointerdown', () => synth.unlock(), { once: true, capture: true });

const systemDark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const mode = themeMode();
  document.documentElement.classList.toggle('dark', mode === 'dark' || (mode === 'system' && systemDark.matches));
}
systemDark.addEventListener('change', applyTheme);

async function detectCachedModels() {
  if (FAKE || !('caches' in window)) return;
  try {
    const cache = await caches.open('transformers-cache');
    const urls = (await cache.keys()).map((r) => r.url);
    for (const m of MODELS) if (urls.some((u) => u.includes(`/${m.repo}/`) && u.includes('.onnx'))) state.cached.add(m.id);
    schedule('header');
  } catch {
    /* Cache storage unavailable: nothing to show. */
  }
}

function isMobile(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (matchMedia('(pointer: coarse)').matches && innerWidth < 820);
}

// ---------------------------------------------------------------- start

applyTheme();
schedule('all');
void detectCachedModels().then(() => {
  // Preload the default model on page open, except on phones (unless it is
  // already cached), where the visitor first sees the download size.
  if (isMobile() && !FAKE && !state.cached.has(state.modelId)) {
    state.mobileHold = true;
    schedule('notices');
  } else {
    void loadModel();
  }
});
