import type { PreferenceStore } from "./preference-store";

/** Fake PreferenceStore for tests: keeps values in a Map instead of localStorage. */
export class InMemoryPreferenceStore implements PreferenceStore {
  private readonly values = new Map<string, string>();

  read(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  write(key: string, value: string): void {
    this.values.set(key, value);
  }
}
