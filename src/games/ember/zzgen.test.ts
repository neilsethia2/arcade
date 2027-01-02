import { it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { LEVELS } from "./engine";
import { playLevel, type Move } from "./play";

/** Tries generated level candidates (see the level-building scripts). Skipped unless CANDS is set. */
it.skipIf(!process.env.CANDS)("try level candidates", () => {
  const cands = JSON.parse(readFileSync(process.env.CANDS!, "utf8")) as Array<{ seed: number; def: (typeof LEVELS)[number]; moves: Move[] }>;
  const saved = LEVELS[0];
  const results = [];
  for (const cand of cands) {
    LEVELS[0] = cand.def;
    const out: Record<string, unknown> = { seed: cand.seed };
    for (const mirrored of [false, true]) {
      const log: string[] = [];
      const { state } = playLevel(0, cand.moves, mirrored, process.env.LOG ? log : undefined);
      out[mirrored ? "mirror" : "normal"] = { won: state.won, lost: state.lost, time: Math.round(state.time), heroes: state.heroes.map((h) => [h.who, +h.x.toFixed(2), +h.y.toFixed(2)]) };
      if (process.env.LOG && !mirrored) out.log = log.slice(-40);
    }
    results.push(out);
  }
  LEVELS[0] = saved;
  writeFileSync(process.env.OUT ?? "/tmp/cands-out.json", JSON.stringify(results, null, 1));
}, 600000);
