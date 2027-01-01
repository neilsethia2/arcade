import { getNativeStorageBridge, type NativeStorageBridge } from "./native";

/**
 * The lowest layer of saved data: a simple "name and value" store.
 *
 * Nothing above this file knows where data physically lives. There are
 * three places, tried in this order:
 *
 * 1. "native": a file kept by the Mac app. This is the real one. It
 *    survives quitting the app and installing updates.
 * 2. "localStorage": used when previewing in a normal browser tab during
 *    development.
 * 3. "memory": last resort, lost when the page closes.
 */
export interface KeyValueStore {
  /** Which backend is in use, shown on the diagnostics screen. */
  readonly backend: StorageBackend;
  get<T>(key: string, fallback: T): Promise<T>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export type StorageBackend = "native" | "localStorage" | "memory";

const PREFIX = "arcade:";

/** Backed by the Mac app, which keeps the values in a file. Values travel as JSON text. */
export function createNativeStore(bridge: NativeStorageBridge): KeyValueStore {
  return {
    backend: "native",
    async get<T>(key: string, fallback: T): Promise<T> {
      const raw = await bridge.postMessage({ op: "get", key: PREFIX + key });
      if (typeof raw !== "string") return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        // Corrupt entry: behave as if nothing was saved rather than crash a game.
        return fallback;
      }
    },
    async set<T>(key: string, value: T): Promise<void> {
      await bridge.postMessage({ op: "set", key: PREFIX + key, value: JSON.stringify(value) });
    },
    async remove(key: string): Promise<void> {
      await bridge.postMessage({ op: "remove", key: PREFIX + key });
    },
  };
}

/** The subset of the DOM Storage interface we need, so tests can pass a fake. */
export interface StringStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Backed by window.localStorage. Values are stored as JSON text. */
export function createLocalStorageStore(storage: StringStorage): KeyValueStore {
  return {
    backend: "localStorage",
    async get<T>(key: string, fallback: T): Promise<T> {
      const raw = storage.getItem(PREFIX + key);
      if (raw === null) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        // Corrupt entry: behave as if nothing was saved rather than crash a game.
        return fallback;
      }
    },
    async set<T>(key: string, value: T): Promise<void> {
      storage.setItem(PREFIX + key, JSON.stringify(value));
    },
    async remove(key: string): Promise<void> {
      storage.removeItem(PREFIX + key);
    },
  };
}

/** Keeps data only until the page closes. Last resort if nothing else works. */
export function createMemoryStore(): KeyValueStore {
  const data = new Map<string, unknown>();
  return {
    backend: "memory",
    async get<T>(key: string, fallback: T): Promise<T> {
      return data.has(key) ? (data.get(key) as T) : fallback;
    },
    async set<T>(key: string, value: T): Promise<void> {
      data.set(key, value);
    },
    async remove(key: string): Promise<void> {
      data.delete(key);
    },
  };
}

function detectStore(): KeyValueStore {
  const bridge = getNativeStorageBridge();
  if (bridge) return createNativeStore(bridge);

  try {
    const storage = globalThis.localStorage;
    const probe = PREFIX + "__probe__";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return createLocalStorageStore(storage);
  } catch {
    return createMemoryStore();
  }
}

let shared: KeyValueStore | undefined;

/** The one store the whole app shares. */
export function getStore(): KeyValueStore {
  shared ??= detectStore();
  return shared;
}
