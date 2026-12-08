/** A source of the current time, in milliseconds, for measuring how long things take. */
export interface Clock {
  now(): number;
}

/** The browser's high-resolution clock. */
export class PerformanceClock implements Clock {
  now(): number {
    return performance.now();
  }
}
