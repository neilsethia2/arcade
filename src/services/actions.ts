import type { GameId } from "../games/meta";
import * as data from "./appData";
import { getAppData, mutate } from "./appStore";

/**
 * The things a person can do, as one-line functions for the screens to
 * call. Each looks up who is playing and applies the matching rule from
 * appData.ts through the store, which saves it.
 */

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `p-${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}

function currentId(): string | null {
  return getAppData().currentProfileId;
}

export function addPlayer(name: string): void {
  mutate((current) => data.addProfile(current, name, newId(), Date.now()));
}

export function renamePlayer(profileId: string, name: string): void {
  mutate((current) => data.renameProfile(current, profileId, name));
}

export function recolorPlayer(profileId: string, color: string): void {
  mutate((current) => data.recolorProfile(current, profileId, color));
}

export function removePlayer(profileId: string): void {
  mutate((current) => data.removeProfile(current, profileId));
}

export function switchPlayer(profileId: string): void {
  mutate((current) => data.switchProfile(current, profileId));
}

export function changeSettings(change: Partial<data.Settings>): void {
  const id = currentId();
  if (id) mutate((current) => data.updateSettings(current, id, change));
}

export function chooseSkin(game: GameId, skin: string): void {
  const id = currentId();
  if (id) mutate((current) => data.setSkin(current, id, game, skin));
}

export function toggleFavourite(game: GameId): void {
  const id = currentId();
  if (id) mutate((current) => data.toggleFavourite(current, id, game));
}

export function markOpened(game: GameId): void {
  const id = currentId();
  if (id) mutate((current) => data.markOpened(current, id, game, Date.now()));
}

export function countPlay(game: GameId): void {
  const id = currentId();
  if (id) mutate((current) => data.countPlay(current, id, game, Date.now()));
}

/** Records a result. Returns true if it is the player's new best on that table. */
export function submitScore(game: GameId, boardKey: string, value: number): boolean {
  const id = currentId();
  if (!id) return false;
  const before = getAppData();
  mutate((current) => data.submitScore(current, id, game, boardKey, value));
  return getAppData() !== before;
}

export function addToTally(game: GameId, boardKey: string, amount = 1): void {
  const id = currentId();
  if (id) mutate((current) => data.addToTally(current, id, game, boardKey, amount));
}

export function resetMyScores(): void {
  const id = currentId();
  if (id) mutate((current) => data.resetScores(current, id));
}

/** The current player's best on a table, or undefined if they have none. */
export function myBest(game: GameId, boardKey: string): number | undefined {
  const current = getAppData();
  return data.gameStats(current, current.currentProfileId, game).best[boardKey];
}

export function saveGameValue(game: GameId, key: string, value: number): void {
  const id = currentId();
  if (id) mutate((current) => data.saveGameValue(current, id, game, key, value));
}

/** A number the current player's game kept between sessions, or undefined. */
export function myGameValue(game: GameId, key: string): number | undefined {
  const current = getAppData();
  return data.gameStats(current, current.currentProfileId, game).saved?.[key];
}

/** Saves a game left part-way through for the current player, or forgets it when given null. */
export function suspendGame(game: GameId, snapshot: unknown): void {
  const id = currentId();
  if (id) mutate((current) => data.suspendGame(current, id, game, snapshot));
}

/** The current player's game left part-way through, if there is one. */
export function mySuspendedGame(game: GameId): unknown {
  const current = getAppData();
  return data.profileData(current, current.currentProfileId).suspended?.[game];
}

/** Saves what the current player made in a game (their own golf holes, say), or forgets it when given null. */
export function saveMyCreations(game: GameId, value: unknown): void {
  const id = currentId();
  if (id) mutate((current) => data.saveCreations(current, id, game, value));
}

/** What the current player has made in a game, if anything. */
export function myCreations(game: GameId): unknown {
  const current = getAppData();
  return data.profileData(current, current.currentProfileId).creations?.[game];
}
