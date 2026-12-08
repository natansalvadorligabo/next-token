/** Where visitor preferences (theme, language, mute) are remembered between visits. */
export interface PreferenceStore {
  read(key: string): string | null;
  write(key: string, value: string): void;
}

/**
 * PreferenceStore backed by the browser's localStorage.
 * Storage can throw (private mode, quota), so failures fall back to "not remembered".
 *
 * @example const store = new LocalStoragePreferenceStore(window.localStorage);
 */
export class LocalStoragePreferenceStore implements PreferenceStore {
  constructor(private readonly storage: Storage) {}

  read(key: string): string | null {
    try {
      return this.storage.getItem(key);
    } catch {
      return null;
    }
  }

  write(key: string, value: string): void {
    try {
      this.storage.setItem(key, value);
    } catch {
      // Not remembering a preference is acceptable; breaking the page is not.
    }
  }
}
