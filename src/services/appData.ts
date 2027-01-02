import { GAME_IDS, GAMES, type BoardDef, type GameId } from "../games/meta";

/**
 * Everything the arcade remembers, and the rules for changing it.
 *
 * All of it is one plain object (AppData) that is saved as a whole. Every
 * function here takes the current object and returns a new one, without
 * touching storage or the screen. That keeps the rules easy to test: see
 * appData.test.ts.
 *
 * Each player has their own settings, favourites and scores, so switching
 * player changes all three at once.
 */

export const THEMES = ["auto", "light", "dark"] as const;
export type ThemeChoice = (typeof THEMES)[number];

/** Accent colours a player can pick. Values are for the dark and light themes. */
export const ACCENTS = {
  blue: { label: "Blue", dark: "#0a84ff", light: "#007aff" },
  teal: { label: "Teal", dark: "#40c8e0", light: "#1f9db8" },
  green: { label: "Green", dark: "#30d158", light: "#1f9d45" },
  yellow: { label: "Yellow", dark: "#ffd60a", light: "#b88a00" },
  orange: { label: "Orange", dark: "#ff9f0a", light: "#e07800" },
  red: { label: "Red", dark: "#ff453a", light: "#e0302a" },
  pink: { label: "Pink", dark: "#ff5c8a", light: "#e0356a" },
  graphite: { label: "Graphite", dark: "#a1a1a6", light: "#6e6e73" },
} as const;
export type AccentId = keyof typeof ACCENTS;
export const ACCENT_IDS = Object.keys(ACCENTS) as AccentId[];

/** Colours for the round badge with a player's initial. */
export const AVATAR_COLORS = [
  "#0a84ff",
  "#30d158",
  "#ff9f0a",
  "#ff453a",
  "#ff5c8a",
  "#40c8e0",
  "#ffd60a",
  "#a1a1a6",
] as const;

export const MAX_PROFILES = 8;
export const MAX_NAME_LENGTH = 16;

export interface Profile {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface Settings {
  theme: ThemeChoice;
  accent: AccentId;
  sound: boolean;
  /** Which look each game uses, by game id. */
  skins: Partial<Record<GameId, string>>;
}

export interface GameStats {
  /** How many games were started. */
  plays: number;
  /** When the game was last opened, in milliseconds since 1970, or null. */
  lastPlayed: number | null;
  /** Best result on each score table, by table key. */
  best: Record<string, number>;
  /** Numbers a game keeps between sessions, such as a Blackjack chip balance. */
  saved?: Record<string, number>;
}

export interface ProfileData {
  settings: Settings;
  favourites: GameId[];
  stats: Partial<Record<GameId, GameStats>>;
  /** Games left part-way through, to carry on next time (each game decides what it saves). */
  suspended?: Partial<Record<GameId, unknown>>;
  /** Things a player has made in a game, such as their own Mini Golf holes (each game decides the shape). */
  creations?: Partial<Record<GameId, unknown>>;
}

export interface AppData {
  version: 1;
  profiles: Profile[];
  currentProfileId: string | null;
  byProfile: Record<string, ProfileData>;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "auto",
  accent: "blue",
  sound: true,
  skins: {},
};

export function emptyAppData(): AppData {
  return { version: 1, profiles: [], currentProfileId: null, byProfile: {} };
}

function emptyProfileData(): ProfileData {
  return { settings: { ...DEFAULT_SETTINGS, skins: {} }, favourites: [], stats: {} };
}

function emptyStats(): GameStats {
  return { plays: 0, lastPlayed: null, best: {} };
}

// ---------- Reading ----------

export function currentProfile(data: AppData): Profile | null {
  return data.profiles.find((profile) => profile.id === data.currentProfileId) ?? null;
}

export function profileData(data: AppData, profileId: string | null): ProfileData {
  return (profileId && data.byProfile[profileId]) || emptyProfileData();
}

export function gameStats(data: AppData, profileId: string | null, game: GameId): GameStats {
  return profileData(data, profileId).stats[game] ?? emptyStats();
}

export function skinFor(settings: Settings, game: GameId): string {
  const chosen = settings.skins[game];
  const available = GAMES[game].skins;
  return available.some((skin) => skin.id === chosen) ? (chosen as string) : available[0].id;
}

/** Games the player has opened, most recent first. */
export function recentGames(data: AppData, profileId: string | null): GameId[] {
  const stats = profileData(data, profileId).stats;
  return GAME_IDS.filter((game) => stats[game]?.lastPlayed != null).sort(
    (a, b) => (stats[b]?.lastPlayed ?? 0) - (stats[a]?.lastPlayed ?? 0),
  );
}

export interface LeaderboardRow {
  profile: Profile;
  value: number;
}

/** Every player's best on one score table, best first. Players with no score are left out. */
export function leaderboard(data: AppData, game: GameId, board: BoardDef): LeaderboardRow[] {
  const rows: LeaderboardRow[] = [];
  for (const profile of data.profiles) {
    const value = data.byProfile[profile.id]?.stats[game]?.best[board.key];
    if (typeof value === "number") rows.push({ profile, value });
  }
  rows.sort((a, b) => (board.order === "high" ? b.value - a.value : a.value - b.value));
  return rows;
}

export function isBetter(board: BoardDef, value: number, previous: number | undefined): boolean {
  if (previous === undefined) return true;
  return board.order === "high" ? value > previous : value < previous;
}

// ---------- Changing ----------

function withProfileData(
  data: AppData,
  profileId: string,
  change: (current: ProfileData) => ProfileData,
): AppData {
  if (!data.profiles.some((profile) => profile.id === profileId)) return data;
  return {
    ...data,
    byProfile: { ...data.byProfile, [profileId]: change(profileData(data, profileId)) },
  };
}

function withStats(
  data: AppData,
  profileId: string,
  game: GameId,
  change: (current: GameStats) => GameStats,
): AppData {
  return withProfileData(data, profileId, (current) => ({
    ...current,
    stats: { ...current.stats, [game]: change(current.stats[game] ?? emptyStats()) },
  }));
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
}

export type NameProblem = "empty" | "taken" | "full";

/** Says why a name cannot be used, or null if it is fine. */
export function nameProblem(data: AppData, name: string, ignoreId?: string): NameProblem | null {
  const cleaned = cleanName(name);
  if (cleaned === "") return "empty";
  const lower = cleaned.toLowerCase();
  if (data.profiles.some((p) => p.id !== ignoreId && p.name.toLowerCase() === lower)) return "taken";
  if (ignoreId === undefined && data.profiles.length >= MAX_PROFILES) return "full";
  return null;
}

/** Adds a player and switches to them. Returns the data unchanged if the name is not usable. */
export function addProfile(data: AppData, name: string, id: string, now: number): AppData {
  if (nameProblem(data, name) !== null) return data;
  const used = new Set(data.profiles.map((profile) => profile.color));
  const color =
    AVATAR_COLORS.find((candidate) => !used.has(candidate)) ??
    AVATAR_COLORS[data.profiles.length % AVATAR_COLORS.length];
  const profile: Profile = { id, name: cleanName(name), color, createdAt: now };
  return {
    ...data,
    profiles: [...data.profiles, profile],
    currentProfileId: id,
    byProfile: { ...data.byProfile, [id]: emptyProfileData() },
  };
}

export function renameProfile(data: AppData, profileId: string, name: string): AppData {
  if (nameProblem(data, name, profileId) !== null) return data;
  return {
    ...data,
    profiles: data.profiles.map((profile) =>
      profile.id === profileId ? { ...profile, name: cleanName(name) } : profile,
    ),
  };
}

export function recolorProfile(data: AppData, profileId: string, color: string): AppData {
  return {
    ...data,
    profiles: data.profiles.map((profile) => (profile.id === profileId ? { ...profile, color } : profile)),
  };
}

/** Removes a player and all their scores. If they were playing, the first remaining player takes over. */
export function removeProfile(data: AppData, profileId: string): AppData {
  if (!data.profiles.some((profile) => profile.id === profileId)) return data;
  const profiles = data.profiles.filter((profile) => profile.id !== profileId);
  const byProfile = { ...data.byProfile };
  delete byProfile[profileId];
  const currentProfileId =
    data.currentProfileId === profileId ? (profiles[0]?.id ?? null) : data.currentProfileId;
  return { ...data, profiles, byProfile, currentProfileId };
}

export function switchProfile(data: AppData, profileId: string): AppData {
  if (!data.profiles.some((profile) => profile.id === profileId)) return data;
  return { ...data, currentProfileId: profileId };
}

export function updateSettings(data: AppData, profileId: string, change: Partial<Settings>): AppData {
  return withProfileData(data, profileId, (current) => ({
    ...current,
    settings: { ...current.settings, ...change },
  }));
}

export function setSkin(data: AppData, profileId: string, game: GameId, skin: string): AppData {
  return withProfileData(data, profileId, (current) => ({
    ...current,
    settings: { ...current.settings, skins: { ...current.settings.skins, [game]: skin } },
  }));
}

export function toggleFavourite(data: AppData, profileId: string, game: GameId): AppData {
  return withProfileData(data, profileId, (current) => ({
    ...current,
    favourites: current.favourites.includes(game)
      ? current.favourites.filter((id) => id !== game)
      : [...current.favourites, game],
  }));
}

/** Notes that a game was opened, for "recently played". */
export function markOpened(data: AppData, profileId: string, game: GameId, now: number): AppData {
  return withStats(data, profileId, game, (stats) => ({ ...stats, lastPlayed: now }));
}

/** Counts one started game. */
export function countPlay(data: AppData, profileId: string, game: GameId, now: number): AppData {
  return withStats(data, profileId, game, (stats) => ({
    ...stats,
    plays: stats.plays + 1,
    lastPlayed: now,
  }));
}

/** Records a result if it beats the player's best on that table. Otherwise returns the data unchanged. */
export function submitScore(
  data: AppData,
  profileId: string,
  game: GameId,
  boardKey: string,
  value: number,
): AppData {
  const board = GAMES[game].boards.find((candidate) => candidate.key === boardKey);
  if (!board || !Number.isFinite(value)) return data;
  if (!isBetter(board, value, gameStats(data, profileId, game).best[boardKey])) return data;
  return withStats(data, profileId, game, (stats) => ({
    ...stats,
    best: { ...stats.best, [boardKey]: value },
  }));
}

/** Adds to a running total kept on a score table, such as wins against the computer. */
export function addToTally(
  data: AppData,
  profileId: string,
  game: GameId,
  boardKey: string,
  amount: number,
): AppData {
  if (!GAMES[game].boards.some((board) => board.key === boardKey)) return data;
  return withStats(data, profileId, game, (stats) => ({
    ...stats,
    best: { ...stats.best, [boardKey]: (stats.best[boardKey] ?? 0) + amount },
  }));
}

/** Keeps a number for a game between sessions (for example the chips on the Blackjack table). */
export function saveGameValue(data: AppData, profileId: string, game: GameId, key: string, value: number): AppData {
  if (!Number.isFinite(value) || gameStats(data, profileId, game).saved?.[key] === value) return data;
  return withStats(data, profileId, game, (stats) => ({ ...stats, saved: { ...stats.saved, [key]: value } }));
}

/** Keeps a game that was left part-way through, or forgets it when `snapshot` is null. */
export function suspendGame(data: AppData, profileId: string, game: GameId, snapshot: unknown): AppData {
  return withProfileData(data, profileId, (current) => {
    const suspended = { ...current.suspended };
    if (snapshot === null || snapshot === undefined) {
      if (!(game in suspended)) return current;
      delete suspended[game];
    } else {
      suspended[game] = snapshot;
    }
    return { ...current, suspended };
  });
}

/** How many numbers one game may keep for a player (level stars, best times, settings). */
export const MAX_SAVED_VALUES = 240;

/** The largest a game's saved creations may be, so one player's designs can't fill the storage. */
export const CREATIONS_LIMIT = 200_000;

/** Keeps what a player made in a game (their own golf holes, say), or forgets it when `value` is null. */
export function saveCreations(data: AppData, profileId: string, game: GameId, value: unknown): AppData {
  if (value !== null && value !== undefined && JSON.stringify(value).length > CREATIONS_LIMIT) return data;
  return withProfileData(data, profileId, (current) => {
    const creations = { ...current.creations };
    if (value === null || value === undefined) delete creations[game];
    else creations[game] = value;
    return { ...current, creations };
  });
}

/** Clears one player's scores but keeps their settings and favourites. */
export function resetScores(data: AppData, profileId: string): AppData {
  return withProfileData(data, profileId, (current) => ({ ...current, stats: {} }));
}

// ---------- Loading ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks data read from disk and repairs what it can. Saved files can be
 * edited by hand or come from an older version, so nothing in them is
 * trusted: anything that does not look right is dropped rather than
 * allowed to crash the app later.
 */
export function sanitizeAppData(raw: unknown): AppData {
  if (!isRecord(raw) || !Array.isArray(raw.profiles)) return emptyAppData();

  const profiles: Profile[] = [];
  for (const candidate of raw.profiles) {
    if (!isRecord(candidate)) continue;
    const { id, name, color, createdAt } = candidate;
    if (typeof id !== "string" || id === "" || typeof name !== "string") continue;
    if (cleanName(name) === "" || profiles.some((profile) => profile.id === id)) continue;
    profiles.push({
      id,
      name: cleanName(name),
      color: typeof color === "string" ? color : AVATAR_COLORS[profiles.length % AVATAR_COLORS.length],
      createdAt: typeof createdAt === "number" ? createdAt : 0,
    });
    if (profiles.length === MAX_PROFILES) break;
  }

  const storedByProfile = isRecord(raw.byProfile) ? raw.byProfile : {};
  const byProfile: Record<string, ProfileData> = {};
  for (const profile of profiles) {
    byProfile[profile.id] = sanitizeProfileData(storedByProfile[profile.id]);
  }

  const currentProfileId =
    typeof raw.currentProfileId === "string" && profiles.some((p) => p.id === raw.currentProfileId)
      ? raw.currentProfileId
      : (profiles[0]?.id ?? null);

  return { version: 1, profiles, currentProfileId, byProfile };
}

function sanitizeProfileData(raw: unknown): ProfileData {
  const result = emptyProfileData();
  if (!isRecord(raw)) return result;

  if (isRecord(raw.settings)) {
    const { theme, accent, sound, skins } = raw.settings;
    if (THEMES.includes(theme as ThemeChoice)) result.settings.theme = theme as ThemeChoice;
    if (typeof accent === "string" && accent in ACCENTS) result.settings.accent = accent as AccentId;
    if (typeof sound === "boolean") result.settings.sound = sound;
    if (isRecord(skins)) {
      for (const game of GAME_IDS) {
        const skin = skins[game];
        if (typeof skin === "string") result.settings.skins[game] = skin;
      }
    }
  }

  if (Array.isArray(raw.favourites)) {
    result.favourites = GAME_IDS.filter((game) => (raw.favourites as unknown[]).includes(game));
  }

  if (isRecord(raw.suspended)) {
    const suspended: Partial<Record<GameId, unknown>> = {};
    for (const game of GAME_IDS) {
      const saved = raw.suspended[game];
      // The game itself checks a saved game closely when it loads one; here, just keep it sensible in size.
      if (isRecord(saved) && JSON.stringify(saved).length < 50_000) suspended[game] = saved;
    }
    if (Object.keys(suspended).length > 0) result.suspended = suspended;
  }

  if (isRecord(raw.creations)) {
    const creations: Partial<Record<GameId, unknown>> = {};
    for (const game of GAME_IDS) {
      const made = raw.creations[game];
      // The game checks each creation closely when it loads it; here, just keep it sensible in size.
      if (isRecord(made) && JSON.stringify(made).length <= CREATIONS_LIMIT) creations[game] = made;
    }
    if (Object.keys(creations).length > 0) result.creations = creations;
  }

  if (isRecord(raw.stats)) {
    for (const game of GAME_IDS) {
      const stored = raw.stats[game];
      if (!isRecord(stored)) continue;
      const stats = emptyStats();
      if (typeof stored.plays === "number" && stored.plays >= 0) stats.plays = Math.floor(stored.plays);
      if (typeof stored.lastPlayed === "number") stats.lastPlayed = stored.lastPlayed;
      if (isRecord(stored.best)) {
        for (const board of GAMES[game].boards) {
          const value = stored.best[board.key];
          if (typeof value === "number" && Number.isFinite(value)) stats.best[board.key] = value;
        }
      }
      if (isRecord(stored.saved)) {
        const saved: Record<string, number> = {};
        // Room for every level's stars and best time in Fireball and Water Girl (50 levels x 2), with spare.
        for (const [key, value] of Object.entries(stored.saved).slice(0, MAX_SAVED_VALUES)) {
          if (typeof value === "number" && Number.isFinite(value)) saved[key] = value;
        }
        if (Object.keys(saved).length > 0) stats.saved = saved;
      }
      result.stats[game] = stats;
    }
  }

  return result;
}
