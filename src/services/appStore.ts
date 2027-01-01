import { useSyncExternalStore } from "react";
import {
  currentProfile,
  emptyAppData,
  profileData,
  sanitizeAppData,
  type AppData,
  type Profile,
  type ProfileData,
} from "./appData";
import type { KeyValueStore } from "./storage";

/**
 * Holds the live copy of AppData, keeps the screen in step with it and
 * writes every change to storage.
 *
 * Components read with the hooks at the bottom and change things by
 * calling `mutate` with one of the functions from appData.ts:
 *
 *     mutate((data) => toggleFavourite(data, profileId, "snake"));
 */

const STORAGE_KEY = "data";

type Listener = () => void;

let data: AppData = emptyAppData();
let loaded = false;
let saveError: string | null = null;
let store: KeyValueStore | undefined;
let saving: Promise<void> = Promise.resolve();
const listeners = new Set<Listener>();

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reads saved data once at startup. The app does not draw anything until this has finished. */
export async function loadAppData(from: KeyValueStore): Promise<void> {
  store = from;
  try {
    data = sanitizeAppData(await from.get<unknown>(STORAGE_KEY, null));
  } catch (error) {
    data = emptyAppData();
    saveError = describe(error);
  }
  loaded = true;
  notify();
}

export function getAppData(): AppData {
  return data;
}

/**
 * Applies a change, updates the screen straight away and saves in the
 * background. Saves are queued one after another so an older save can
 * never land on top of a newer one.
 */
export function mutate(change: (current: AppData) => AppData): void {
  const next = change(data);
  if (next === data) return;
  data = next;
  notify();

  const target = store;
  if (!target) return;
  const snapshot = next;
  saving = saving
    .then(() => target.set(STORAGE_KEY, snapshot))
    .then(
      () => {
        if (saveError !== null) {
          saveError = null;
          notify();
        }
      },
      (error: unknown) => {
        saveError = describe(error);
        notify();
      },
    );
}

/** Resolves when every change made so far has been written. Used by tests. */
export function whenSaved(): Promise<void> {
  return saving;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// ---------- Hooks ----------

export function useAppData(): AppData {
  return useSyncExternalStore(subscribe, getAppData);
}

export function useIsLoaded(): boolean {
  return useSyncExternalStore(subscribe, () => loaded);
}

/** The reason the last save failed, or null when saving works. */
export function useSaveError(): string | null {
  return useSyncExternalStore(subscribe, () => saveError);
}

export function useCurrentProfile(): Profile | null {
  return currentProfile(useAppData());
}

export function useCurrentProfileData(): ProfileData {
  const current = useAppData();
  return profileData(current, current.currentProfileId);
}
