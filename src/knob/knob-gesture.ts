/** A pointer position on screen, in CSS pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * What the knob looks like: waiting for a press, being dragged to set a Token count,
 * or showing that the model is generating (where a press stops it).
 */
export type KnobState = "idle" | "dragging" | "generating";

/**
 * What a knob tells its subscribers (view, sound).
 * - `state`: the knob changed state.
 * - `drag`: the live Token count while dragging; `fraction` (0 to 1) is how far the
 *   drag is towards the maximum count, for feedback such as a charging sound.
 * - `release`: generate `count` Tokens (a click asks for one).
 * - `stop`: the knob was pressed while generating.
 */
export type KnobEvent =
  | { readonly type: "state"; readonly state: KnobState }
  | { readonly type: "drag"; readonly count: number; readonly fraction: number }
  | { readonly type: "release"; readonly count: number }
  | { readonly type: "stop" };

export type KnobListener = (event: KnobEvent) => void;

export interface KnobGestureOptions {
  /** Drag distance that adds one Token to the count. */
  readonly pixelsPerToken: number;
  readonly maxTokens: number;
  /** Movement below this distance still counts as a click, so a shaky tap asks for one Token. */
  readonly clickTolerance: number;
}

/**
 * The knob's hold-and-drag gesture, without the DOM: drag distance sets how many
 * Tokens to generate, a click asks for one, and a press while generating stops.
 * Feed it pointer positions; subscribe to its events.
 *
 * @example
 * const gesture = new KnobGesture({ pixelsPerToken: 6, maxTokens: 100, clickTolerance: 6 });
 * gesture.subscribe((event) => { if (event.type === "release") void generate(event.count); });
 * gesture.press({ x: 0, y: 0 }); gesture.move({ x: 60, y: 0 }); gesture.release(); // 10 Tokens
 */
export class KnobGesture {
  private readonly listeners = new Set<KnobListener>();
  private current: KnobState = "idle";
  private pressedAt: Point | undefined;
  private count = 1;

  constructor(private readonly options: KnobGestureOptions) {}

  get state(): KnobState {
    return this.current;
  }

  /**
   * Calls `listener` with every event from now on; returns a function that unsubscribes it.
   *
   * @example const unsubscribe = gesture.subscribe((event) => render(event));
   */
  subscribe(listener: KnobListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The pointer went down on the knob. */
  press(point: Point): void {
    if (this.current === "generating") {
      this.emit({ type: "stop" });
      return;
    }
    this.pressedAt = point;
    this.count = 1;
  }

  /** The pressed pointer moved. */
  move(point: Point): void {
    if (!this.pressedAt) return;
    const distance = Math.hypot(point.x - this.pressedAt.x, point.y - this.pressedAt.y);
    if (this.current === "idle" && distance < this.options.clickTolerance) return;
    this.changeState("dragging");
    const count = this.countFor(distance);
    if (count === this.count) return;
    this.count = count;
    this.emit({ type: "drag", count, fraction: count / this.options.maxTokens });
  }

  /** The pressed pointer was lifted: asks for the Tokens counted so far. */
  release(): void {
    if (!this.pressedAt) return;
    this.pressedAt = undefined;
    if (this.current === "dragging") this.changeState("idle");
    this.emit({ type: "release", count: this.count });
  }

  /** The press was interrupted (e.g. the browser took over the touch): asks for nothing. */
  cancel(): void {
    if (!this.pressedAt) return;
    this.pressedAt = undefined;
    if (this.current === "dragging") this.changeState("idle");
  }

  /** Shows whether the model is generating; while it is, a press stops it instead of dragging. */
  showGenerating(generating: boolean): void {
    if (generating) this.pressedAt = undefined;
    this.changeState(generating ? "generating" : "idle");
  }

  private countFor(distance: number): number {
    const count = Math.round(distance / this.options.pixelsPerToken);
    return Math.min(this.options.maxTokens, Math.max(1, count));
  }

  private changeState(state: KnobState): void {
    if (state === this.current) return;
    this.current = state;
    this.emit({ type: "state", state });
  }

  private emit(event: KnobEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
