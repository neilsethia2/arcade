import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAME_IDS, GAMES, SHELVES } from "./meta";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

describe("the list of games", () => {
  it("has full details for every game, each on a shelf", () => {
    for (const id of GAME_IDS) {
      const meta = GAMES[id];
      expect(meta.id).toBe(id);
      expect(meta.skins.length).toBeGreaterThanOrEqual(2);
      expect(meta.boards.length).toBeGreaterThanOrEqual(1);
      expect(SHELVES.map((shelf) => shelf.id)).toContain(meta.shelf);
    }
  });

  it("matches the games the Mac app's launch tour opens", () => {
    const swift = read("macos-app/App/SelfTest.swift");
    const listed = /private static let games = \[([^\]]*)\]/.exec(swift)?.[1] ?? "";
    expect(listed.split(",").map((part) => part.trim().replace(/"/g, ""))).toEqual([...GAME_IDS]);
  });

  it("matches the games the launch check looks for", () => {
    const script = read("scripts/self-test.sh");
    const listed = /ARCADE_GAMES="([^"]*)"/.exec(script)?.[1] ?? "";
    expect(listed.split(/\s+/)).toEqual([...GAME_IDS]);
  });
});
