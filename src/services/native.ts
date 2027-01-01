/**
 * The bridge to the Mac app.
 *
 * The arcade is a web app shown inside the Safari Arcade Mac app. The Mac
 * app gives the page two message channels:
 *
 * - "arcadeStorage" reads and writes saved data, which the app keeps in a
 *   file at ~/Library/Application Support/Safari Arcade/storage.json.
 * - "arcadeWindow" lets the page tell the app whether the light or dark
 *   theme is in use, so the window's title bar matches.
 *
 * Neither exists when the page is opened in an ordinary browser during
 * development, and the rest of the code copes with that.
 */

export type NativeStorageRequest =
  | { op: "get"; key: string }
  | { op: "set"; key: string; value: string }
  | { op: "remove"; key: string };

export interface NativeStorageBridge {
  /** Resolves with the app's reply, or rejects with the app's error message. */
  postMessage(request: NativeStorageRequest): Promise<unknown>;
}

export type WindowAppearance = "auto" | "light" | "dark";

interface NativeWindowBridge {
  postMessage(request: { appearance: WindowAppearance }): unknown;
}

interface WebKitGlobal {
  webkit?: {
    messageHandlers?: {
      arcadeStorage?: NativeStorageBridge;
      arcadeWindow?: NativeWindowBridge;
    };
  };
}

function handlers() {
  return (globalThis as WebKitGlobal).webkit?.messageHandlers;
}

/** Returns the storage bridge when running inside the Mac app, otherwise undefined. */
export function getNativeStorageBridge(): NativeStorageBridge | undefined {
  return handlers()?.arcadeStorage;
}

export function isRunningInNativeApp(): boolean {
  return getNativeStorageBridge() !== undefined;
}

/** Asks the Mac app to give its window a light or dark title bar. Does nothing in a browser. */
export function setNativeWindowAppearance(appearance: WindowAppearance): void {
  try {
    handlers()?.arcadeWindow?.postMessage({ appearance });
  } catch (error) {
    console.warn("Safari Arcade: could not set the window appearance", error);
  }
}
