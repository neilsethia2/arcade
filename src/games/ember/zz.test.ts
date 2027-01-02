import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { loadLevel, step, HALF_W, tileAt, liftBox, type Who, type EmberState } from "./engine";
const DT = 1 / 60;
const idle = { left: false, right: false, jump: false };
function danger(state: EmberState, who: Who, d: number) {
  const h = state.heroes.find((x) => x.who === who)!;
  for (const reach of [0.45, 0.9, 1.3]) { const x = h.x + d * (HALF_W + reach); const c = tileAt(state, Math.floor(x), Math.floor(h.y + 0.05)); const bad = c === "G" || (who === "ember" ? c === "W" : c === "L"); const cov = state.lifts.some((l) => { const b = liftBox(l); return x > b.x && x < b.x + b.w && Math.abs(b.y - h.y) < 0.3; }); if (bad && !cov) return true; }
  const edge = h.x + d * (HALF_W + 0.35); const below = tileAt(state, Math.floor(edge), Math.floor(h.y + 0.05)); const held = state.lifts.some((l) => { const b = liftBox(l); return edge > b.x && edge < b.x + b.w && Math.abs(b.y - h.y) < 0.3; });
  return below === "." && !held && Math.floor(h.y + 0.05) < state.height - 2 && tileAt(state, Math.floor(edge), Math.floor(h.y + 1.05)) !== "#";
}
it("trace", () => {
  const level = Number(process.env.LV ?? 1);
  const moves = JSON.parse(process.env.MOVES ?? "[]");
  const state = loadLevel(level);
  const log: string[] = [];
  for (const [who, target] of moves) {
    if (who === "wait") { for (let t = 0; t < target; t += DT) step(state, { ember: idle, tide: idle }, DT); continue; }
    let stuck = 0; let lastX = state.heroes.find((h) => h.who === who)!.x;
    for (let t = 0, f = 0; t < 20 && !state.lost; t += DT, f++) {
      const h = state.heroes.find((x) => x.who === who)!;
      const gap = target - h.x; if (Math.abs(gap) < 0.1 && h.grounded) break;
      const d = Math.sign(gap); const blocked = Math.abs(h.x - lastX) < 0.002 && stuck++ > 3; const jump = h.grounded && (blocked || danger(state, who, d)); if (jump) stuck = 0; lastX = h.x;
      const ev = step(state, { ember: who === "ember" ? { left: d < 0, right: d > 0, jump } : idle, tide: who === "tide" ? { left: d < 0, right: d > 0, jump } : idle }, DT);
      if (f % 6 === 0 || ev.length || jump) log.push(`${who} t${t.toFixed(2)} x${h.x.toFixed(2)} y${h.y.toFixed(2)} g${h.grounded ? 1 : 0} vy${h.vy.toFixed(1)} ${jump ? "JUMP" : ""} ${ev.map((e) => e.kind + ("liquid" in e ? e.liquid : "")).join(",")}`);
    }
  }
  writeFileSync("/tmp/ember.log", log.join("\n"));
});
