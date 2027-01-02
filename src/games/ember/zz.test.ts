import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { playLevel } from "./play";
import { SOLUTIONS } from "./solutions";
it.skipIf(!process.env.LV)("trace a level", () => {
  const level = Number(process.env.LV);
  const log: string[] = [];
  const { state } = playLevel(level, SOLUTIONS[level], process.env.MIRROR === "1", log);
  log.push(`won ${state.won} lost ${state.lost} gems ${state.gems.filter((g) => g.taken).length}/${state.gems.length} time ${state.time.toFixed(1)}`);
  writeFileSync("/tmp/fw.log", log.join("\n"));
});
