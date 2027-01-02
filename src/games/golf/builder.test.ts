import { describe, expect, it } from "vitest";
import { GRID_W, cleanDesign, designProblem, designToHole, emptyDesign, paint, suggestPar } from "./builder";
import { newRound, shoot, step, type GolfEvent } from "./engine";

function roll(state: ReturnType<typeof newRound>, seconds = 15): GolfEvent[] {
  const events: GolfEvent[] = [];
  for (let t = 0; t < seconds && state.moving; t += 1 / 60) events.push(...step(state, 1 / 60));
  return events;
}

describe("Course Builder", () => {
  it("the starter hole is playable, with walls all round it", () => {
    const design = emptyDesign("a", "Test");
    expect(designProblem(design)).toBe(null);
    const hole = designToHole(design);
    expect(hole.cells!.length).toBe(20 * 4);
    // Four long straight walls round a rectangle.
    expect(hole.extraWalls!.length).toBe(4);
  });

  it("a built hole plays like any other: the ball bounces off its walls and drops in its cup", () => {
    const hole = designToHole(emptyDesign("a", "Test"));
    const state = newRound(Math.random, [hole]);
    shoot(state, -Math.PI / 2, 0.6);
    expect(roll(state, 1).map((e) => e.kind)).toContain("wall");
    expect(state.ball.y).toBeGreaterThan(5);
    const putt = newRound(Math.random, [hole]);
    putt.ball.x = hole.cup.x - 2;
    putt.ball.y = hole.cup.y;
    shoot(putt, 0, 0.22);
    expect(roll(putt).map((e) => e.kind)).toContain("sunk");
  });

  it("painted sand, water and slopes become hazards", () => {
    let design = emptyDesign("a", "Test");
    design = paint(design, 10, 6, "s");
    design = paint(design, 12, 6, "w");
    design = paint(design, 14, 6, ">");
    const hole = designToHole(design);
    expect(hole.sand).toHaveLength(1);
    expect(hole.water).toHaveLength(1);
    expect(hole.slopes[0].push.x).toBeGreaterThan(0);
  });

  it("says what's wrong with a hole that can't be played", () => {
    let design = emptyDesign("a", "Test");
    expect(designProblem({ ...design, tee: null })).toMatch(/tee/);
    // Painting over the cup's square removes the cup.
    design = paint(design, 20, 6, ".");
    expect(design.cup).toBe(null);
    // A solid wall right across cuts the tee off from the cup.
    let cut = emptyDesign("b", "Cut");
    for (let y = 5; y <= 8; y += 1) cut = paint(cut, 12, y, "x");
    expect(designProblem(cut)).toMatch(/no way/);
  });

  it("suggests a higher par for a longer, twistier hole", () => {
    const short = emptyDesign("a", "Short");
    // A U: along the bottom, up the right side and back along the top.
    let long = { ...emptyDesign("b", "Long"), squares: ".".repeat(GRID_W * 14) };
    for (let x = 2; x < 22; x += 1) for (const y of [0, 1, 2, 11, 12, 13]) long = paint(long, x, y, "c");
    for (let y = 0; y < 14; y += 1) for (let x = 19; x < 22; x += 1) long = paint(long, x, y, "c");
    long = { ...long, tee: { x: 3.5, y: 1.5 }, cup: { x: 3.5, y: 12.5 } };
    expect(designProblem(long)).toBe(null);
    expect(suggestPar(long)).toBeGreaterThan(suggestPar(short));
  });

  it("only loads sensible saved designs", () => {
    expect(cleanDesign(null)).toBe(null);
    expect(cleanDesign({ id: "a", name: "x", squares: "zzz" })).toBe(null);
    const good = cleanDesign(JSON.parse(JSON.stringify(emptyDesign("a", "Keep me"))));
    expect(good?.name).toBe("Keep me");
    expect(good?.squares.length).toBe(GRID_W * 14);
  });
});
