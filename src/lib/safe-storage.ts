// Some browsers (e.g. in-app browsers opened from email apps) throw on any
// localStorage access, and a full localStorage throws only on writes. Keep a
// failed write in memory and read memory first, so participants can still take
// the study; only resume-after-reload is lost.
const memory = new Map<string, string>();

export const safeStorage = {
  getItem(key: string): string | null {
    if (memory.has(key)) return memory.get(key)!;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },
  removeItem(key: string) {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      // Storage is blocked; the memory copy is already gone
    }
  },
};
