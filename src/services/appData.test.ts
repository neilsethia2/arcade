import { describe, expect, it } from "vitest";
import { GAMES } from "../games/meta";
import {
  MAX_PROFILES,
  addProfile,
  addToTally,
  countPlay,
  currentProfile,
  emptyAppData,
  gameStats,
  leaderboard,
  markOpened,
  nameProblem,
  profileData,
  recentGames,
  removeProfile,
  renameProfile,
  resetScores,
  sanitizeAppData,
  saveGameValue,
  saveCreations,
  setSkin,
  skinFor,
  submitScore,
  switchProfile,
  toggleFavourite,
  updateSettings,
  type AppData,
} from "./appData";

/** Two players, Neil then Arjun, with Arjun currently playing. */
function twoPlayers(): AppData {
  let data = addProfile(emptyAppData(), "Neil", "p1", 1000);
  data = addProfile(data, "Arjun", "p2", 2000);
  return data;
}

describe("players", () => {
  it("adds a player and switches to them", () => {
    const data = addProfile(emptyAppData(), "  Neil  ", "p1", 1000);
    expect(data.profiles).toHaveLength(1);
    expect(currentProfile(data)).toMatchObject({ id: "p1", name: "Neil", createdAt: 1000 });
  });

  it("gives each new player a different badge colour", () => {
    const data = twoPlayers();
    expect(data.profiles[0].color).not.toBe(data.profiles[1].color);
  });

  it("rejects empty and duplicate names, ignoring capitals", () => {
    const data = twoPlayers();
    expect(nameProblem(data, "   ")).toBe("empty");
    expect(nameProblem(data, "neil")).toBe("taken");
    expect(nameProblem(data, "Riya")).toBeNull();
    expect(addProfile(data, "NEIL", "p3", 3000)).toBe(data);
  });

  it("trims names that are too long", () => {
    const data = addProfile(emptyAppData(), "A very long name indeed, far too long", "p1", 0);
    expect(data.profiles[0].name).toBe("A very long name");
  });

  it("stops at the maximum number of players", () => {
    let data = emptyAppData();
    for (let i = 0; i < MAX_PROFILES; i++) data = addProfile(data, `Player ${i}`, `p${i}`, i);
    expect(nameProblem(data, "One more")).toBe("full");
    expect(addProfile(data, "One more", "extra", 99).profiles).toHaveLength(MAX_PROFILES);
  });

  it("switches player", () => {
    const data = switchProfile(twoPlayers(), "p1");
    expect(currentProfile(data)?.name).toBe("Neil");
    expect(switchProfile(data, "nobody")).toBe(data);
  });

  it("renames a player, allowing their own name with different capitals", () => {
    let data = twoPlayers();
    data = renameProfile(data, "p1", "NEIL");
    expect(data.profiles[0].name).toBe("NEIL");
    expect(renameProfile(data, "p1", "Arjun")).toBe(data);
  });

  it("removes a player with all their data and hands over to another", () => {
    let data = twoPlayers();
    data = submitScore(data, "p2", "snake", "classic", 50);
    data = removeProfile(data, "p2");
    expect(data.profiles.map((p) => p.name)).toEqual(["Neil"]);
    expect(data.byProfile.p2).toBeUndefined();
    expect(data.currentProfileId).toBe("p1");
  });

  it("has no current player once the last one is removed", () => {
    const data = removeProfile(addProfile(emptyAppData(), "Neil", "p1", 0), "p1");
    expect(currentProfile(data)).toBeNull();
  });
});

describe("scores are kept per player", () => {
  it("records a first score", () => {
    const data = submitScore(twoPlayers(), "p1", "blocks", "score", 1200);
    expect(gameStats(data, "p1", "blocks").best.score).toBe(1200);
    expect(gameStats(data, "p2", "blocks").best.score).toBeUndefined();
  });

  it("keeps only the higher score on a points table", () => {
    let data = submitScore(twoPlayers(), "p1", "blocks", "score", 1200);
    const unchanged = submitScore(data, "p1", "blocks", "score", 900);
    expect(unchanged).toBe(data);
    data = submitScore(data, "p1", "blocks", "score", 1500);
    expect(gameStats(data, "p1", "blocks").best.score).toBe(1500);
  });

  it("keeps only the lower time on a time table", () => {
    let data = submitScore(twoPlayers(), "p1", "minesweeper", "beginner", 80);
    expect(submitScore(data, "p1", "minesweeper", "beginner", 95)).toBe(data);
    data = submitScore(data, "p1", "minesweeper", "beginner", 61);
    expect(gameStats(data, "p1", "minesweeper").best.beginner).toBe(61);
  });

  it("ignores scores for tables that do not exist, and nonsense values", () => {
    const data = twoPlayers();
    expect(submitScore(data, "p1", "snake", "made-up", 10)).toBe(data);
    expect(submitScore(data, "p1", "snake", "classic", Number.NaN)).toBe(data);
    expect(submitScore(data, "nobody", "snake", "classic", 10)).toBe(data);
  });

  it("adds up running totals such as wins", () => {
    let data = addToTally(twoPlayers(), "p1", "tictactoe", "hard", 1);
    data = addToTally(data, "p1", "tictactoe", "hard", 1);
    expect(gameStats(data, "p1", "tictactoe").best.hard).toBe(2);
  });

  it("ranks players on the leaderboard, best first, leaving out those with no score", () => {
    let data = addProfile(twoPlayers(), "Riya", "p3", 3000);
    data = submitScore(data, "p1", "snake", "classic", 120);
    data = submitScore(data, "p2", "snake", "classic", 340);
    const points = leaderboard(data, "snake", GAMES.snake.boards[0]);
    expect(points.map((row) => [row.profile.name, row.value])).toEqual([
      ["Arjun", 340],
      ["Neil", 120],
    ]);

    data = submitScore(data, "p1", "minesweeper", "beginner", 45);
    data = submitScore(data, "p3", "minesweeper", "beginner", 70);
    const times = leaderboard(data, "minesweeper", GAMES.minesweeper.boards[0]);
    expect(times.map((row) => row.profile.name)).toEqual(["Neil", "Riya"]);
  });

  it("clears one player's scores without touching anyone else or their settings", () => {
    let data = submitScore(twoPlayers(), "p1", "snake", "classic", 120);
    data = submitScore(data, "p2", "snake", "classic", 340);
    data = updateSettings(data, "p1", { theme: "light" });
    data = resetScores(data, "p1");
    expect(gameStats(data, "p1", "snake").best.classic).toBeUndefined();
    expect(gameStats(data, "p2", "snake").best.classic).toBe(340);
    expect(profileData(data, "p1").settings.theme).toBe("light");
  });
});

describe("recently played and favourites", () => {
  it("lists opened games, most recent first", () => {
    let data = twoPlayers();
    data = markOpened(data, "p1", "snake", 100);
    data = markOpened(data, "p1", "blocks", 300);
    data = markOpened(data, "p1", "tictactoe", 200);
    expect(recentGames(data, "p1")).toEqual(["blocks", "tictactoe", "snake"]);
    expect(recentGames(data, "p2")).toEqual([]);
  });

  it("counts games started", () => {
    let data = countPlay(twoPlayers(), "p1", "snake", 100);
    data = countPlay(data, "p1", "snake", 200);
    expect(gameStats(data, "p1", "snake")).toMatchObject({ plays: 2, lastPlayed: 200 });
  });

  it("adds and removes favourites", () => {
    let data = toggleFavourite(twoPlayers(), "p1", "snake");
    data = toggleFavourite(data, "p1", "blocks");
    expect(profileData(data, "p1").favourites).toEqual(["snake", "blocks"]);
    data = toggleFavourite(data, "p1", "snake");
    expect(profileData(data, "p1").favourites).toEqual(["blocks"]);
    expect(profileData(data, "p2").favourites).toEqual([]);
  });
});

describe("settings are kept per player", () => {
  it("changes one player's theme, accent and sound only", () => {
    const data = updateSettings(twoPlayers(), "p1", { theme: "dark", accent: "orange", sound: false });
    expect(profileData(data, "p1").settings).toMatchObject({ theme: "dark", accent: "orange", sound: false });
    expect(profileData(data, "p2").settings).toMatchObject({ theme: "auto", accent: "blue", sound: true });
  });

  it("remembers a look for each game and falls back to the default", () => {
    let data = twoPlayers();
    expect(skinFor(profileData(data, "p1").settings, "snake")).toBe("lcd");
    data = setSkin(data, "p1", "snake", "neon");
    expect(skinFor(profileData(data, "p1").settings, "snake")).toBe("neon");
    data = setSkin(data, "p1", "snake", "no-such-look");
    expect(skinFor(profileData(data, "p1").settings, "snake")).toBe("lcd");
  });
});

describe("loading saved data", () => {
  it("round-trips through JSON unchanged", () => {
    let data = twoPlayers();
    data = submitScore(data, "p1", "blocks", "score", 1200);
    data = toggleFavourite(data, "p2", "snake");
    data = updateSettings(data, "p2", { theme: "dark" });
    expect(sanitizeAppData(JSON.parse(JSON.stringify(data)))).toEqual(data);
  });

  it("keeps every level's stars and time for a 50-level game after a restart", () => {
    let data = twoPlayers();
    for (let i = 0; i < 50; i += 1) {
      data = saveGameValue(data, "p1", "ember", `lv${i}`, 3);
      data = saveGameValue(data, "p1", "ember", `lt${i}`, 40 + i);
    }
    const loaded = sanitizeAppData(JSON.parse(JSON.stringify(data)));
    expect(Object.keys(gameStats(loaded, "p1", "ember").saved ?? {})).toHaveLength(100);
    expect(gameStats(loaded, "p1", "ember").saved?.lt49).toBe(89);
  });

  it("starts empty when there is nothing saved or the file is nonsense", () => {
    for (const junk of [null, undefined, 42, "hello", [], { profiles: "no" }]) {
      expect(sanitizeAppData(junk)).toEqual(emptyAppData());
    }
  });

  it("drops broken entries but keeps the good ones", () => {
    const data = sanitizeAppData({
      profiles: [
        { id: "p1", name: "Neil", color: "#fff", createdAt: 5 },
        { id: "", name: "No id" },
        { id: "p1", name: "Duplicate id" },
        { id: "p4", name: "   " },
        "not a player",
      ],
      currentProfileId: "ghost",
      byProfile: {
        p1: {
          settings: { theme: "sepia", accent: "orange", sound: "yes", skins: { snake: "neon", chess: "x" } },
          favourites: ["snake", "chess", 7],
          stats: {
            snake: { plays: 3, lastPlayed: 10, best: { classic: 90, bogus: 5, fast: "lots" } },
            chess: { plays: 1 },
          },
        },
      },
    });
    expect(data.profiles.map((p) => p.name)).toEqual(["Neil"]);
    expect(data.currentProfileId).toBe("p1");
    const neil = profileData(data, "p1");
    expect(neil.settings).toMatchObject({ theme: "auto", accent: "orange", sound: true });
    expect(neil.settings.skins).toEqual({ snake: "neon" });
    expect(neil.favourites).toEqual(["snake"]);
    expect(neil.stats.snake).toEqual({ plays: 3, lastPlayed: 10, best: { classic: 90 } });
    expect(Object.keys(neil.stats)).toEqual(["snake"]);
  });
});

describe("things players make", () => {
  it("keeps each player's creations separately, survives a reload, and can forget them", () => {
    let data = twoPlayers();
    data = saveCreations(data, "p1", "golf", { holes: [{ name: "Neil's hole" }] });
    expect(profileData(data, "p1").creations?.golf).toEqual({ holes: [{ name: "Neil's hole" }] });
    expect(profileData(data, "p2").creations?.golf).toBeUndefined();
    const reloaded = sanitizeAppData(JSON.parse(JSON.stringify(data)));
    expect(profileData(reloaded, "p1").creations?.golf).toEqual({ holes: [{ name: "Neil's hole" }] });
    data = saveCreations(data, "p1", "golf", null);
    expect(profileData(data, "p1").creations?.golf).toBeUndefined();
  });

  it("refuses creations that are far too big", () => {
    const data = saveCreations(twoPlayers(), "p1", "golf", { junk: "x".repeat(300_000) });
    expect(profileData(data, "p1").creations?.golf).toBeUndefined();
  });
});

