import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GAME_IDS, GAMES, SHELVES } from "./meta";

/**
 * The Mac app's menu bar icon lists the games, grouped by shelf. Swift can't
 * read meta.ts, so the list lives in macos-app/App/GameList.swift. This test
 * fails if that file falls out of step with meta.ts. To rewrite it:
 *
 *     UPDATE_GAME_LIST=1 npx vitest run src/games/gameList.test.ts
 */
const file = fileURLToPath(new URL("../../macos-app/App/GameList.swift", import.meta.url));

function swiftString(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function expected(): string {
  const shelves = SHELVES.map((shelf) => {
    const games = GAME_IDS.filter((id) => GAMES[id].shelf === shelf.id)
      .map((id) => `            GameEntry(id: ${swiftString(id)}, name: ${swiftString(GAMES[id].name)}),`)
      .join("\n");
    return `        GameShelf(title: ${swiftString(shelf.title)}, games: [\n${games}\n        ]),`;
  }).join("\n");
  return `// Written by src/games/gameList.test.ts from src/games/meta.ts. Don't edit by hand:
// run  UPDATE_GAME_LIST=1 npx vitest run src/games/gameList.test.ts  instead.

struct GameEntry: Identifiable {
    let id: String
    let name: String
}

struct GameShelf: Identifiable {
    let title: String
    let games: [GameEntry]
    var id: String { title }
}

enum GameList {
    static let shelves: [GameShelf] = [
${shelves}
    ]
}
`;
}

describe("Mac menu bar game list", () => {
  it("matches the games in meta.ts", () => {
    if (process.env.UPDATE_GAME_LIST) writeFileSync(file, expected());
    expect(readFileSync(file, "utf8")).toBe(expected());
  });
});
