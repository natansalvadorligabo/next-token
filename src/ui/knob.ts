/**
 * The knob gesture: hold the knob at the end of the text and drag away to
 * choose how many Tokens to generate; release to start. A plain click
 * generates one Token. While generating, pressing the knob stops it.
 */
export interface KnobHandlers {
  isGenerating(): boolean;
  isEnabled(): boolean;
  stop(): void;
  /** Live count while dragging (for the counter and charging sound). */
  drag(count: number): void;
  /** Released: generate this many Tokens (0 = cancelled). */
  release(count: number): void;
  label(count: number): string;
}

const DEAD_ZONE = 10;
const PIXELS_PER_TOKEN = 6;
const MAX_TOKENS = 400;

export function countForDistance(distance: number): number {
  if (distance < DEAD_ZONE) return 1;
  return Math.min(MAX_TOKENS, 1 + Math.floor((distance - DEAD_ZONE) / PIXELS_PER_TOKEN));
}

export function attachKnob(container: HTMLElement, h: KnobHandlers): void {
  const layer = document.getElementById('drag-layer')!;
  const line = layer.querySelector('line')!;
  const bubble = document.getElementById('drag-count')!;

  container.addEventListener('pointerdown', (e) => {
    const knob = (e.target as HTMLElement).closest<HTMLButtonElement>('.knob');
    if (!knob || e.button !== 0) return;
    e.preventDefault();
    if (h.isGenerating()) {
      h.stop();
      return;
    }
    if (!h.isEnabled()) return;

    const rect = knob.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let count = 1;
    let dragging = false;
    knob.dataset.state = 'dragging';

    const move = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy);
      count = countForDistance(dist);
      if (dist >= DEAD_ZONE) dragging = true;
      if (!dragging) return;
      layer.classList.add('active');
      line.setAttribute('x1', String(cx));
      line.setAttribute('y1', String(cy));
      line.setAttribute('x2', String(ev.clientX));
      line.setAttribute('y2', String(ev.clientY));
      bubble.style.left = `${ev.clientX}px`;
      bubble.style.top = `${ev.clientY}px`;
      bubble.textContent = h.label(count);
      h.drag(count);
    };
    const finish = (cancelled: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      layer.classList.remove('active');
      delete knob.dataset.state;
      h.release(cancelled ? 0 : dragging ? count : 1);
    };
    const up = () => finish(false);
    const cancel = () => finish(true);
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') finish(true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
  });

  // Keyboard: Enter or Space generates one Token (or stops).
  container.addEventListener('keydown', (e) => {
    const knob = (e.target as HTMLElement).closest('.knob');
    if (!knob || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (h.isGenerating()) h.stop();
    else if (h.isEnabled()) h.release(1);
  });
}
