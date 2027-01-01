import { describe, expect, it } from "vitest";
import { PERFECT, RANGE, START_SIZE, drop, newGame, slide, speedFor } from "./engine";

const fixed = () => 0.2;

describe("Stack Tower", () => {
  it("slides the block back and forth within the range", () => {
    const state = newGame(fixed);
    const key = state.moving!.axis;
    let lowest = Infinity;
    let highest = -Infinity;
    for (let i = 0; i < 600; i += 1) {
      slide(state, 1 / 60);
      lowest = Math.min(lowest, state.moving![key]);
      highest = Math.max(highest, state.moving![key]);
    }
    expect(lowest).toBeCloseTo(-RANGE, 0);
    expect(highest).toBeCloseTo(RANGE, 0);
  });

  it("a perfect drop cuts nothing and snaps on top", () => {
    const state = newGame(fixed);
    const moving = state.moving!;
    moving[moving.axis] = PERFECT / 2;
    const [event] = drop(state);
    expect(event).toMatchObject({ kind: "place", perfect: true, cut: null });
    const placed = state.blocks[1];
    expect(placed.w).toBe(START_SIZE);
    expect(placed.x).toBe(0);
    expect(placed.z).toBe(0);
  });

  it("an off-centre drop slices off the overhang and the rest stays", () => {
    const state = newGame(fixed);
    const moving = state.moving!;
    const axis = moving.axis;
    moving[axis] = 1;
    const [event] = drop(state);
    const placed = state.blocks[1];
    const size = axis === "x" ? placed.w : placed.d;
    expect(size).toBeCloseTo(START_SIZE - 1);
    expect(placed[axis]).toBeCloseTo(0.5);
    expect(event.kind === "place" && event.cut).toBeTruthy();
  });

  it("missing the tower completely ends the game", () => {
    const state = newGame(fixed);
    const moving = state.moving!;
    moving[moving.axis] = START_SIZE + 0.1;
    const [event] = drop(state);
    expect(event.kind).toBe("miss");
    expect(state.over).toBe(true);
  });

  it("alternates the slide direction between the two axes", () => {
    const state = newGame(fixed);
    const first = state.moving!.axis;
    state.moving![first] = 0;
    drop(state);
    expect(state.moving!.axis).not.toBe(first);
  });

  it("three perfect drops in a row start growing the block back", () => {
    const state = newGame(fixed);
    const moving = state.moving!;
    moving[moving.axis] = 1;
    drop(state);
    const small = state.blocks[1];
    let grew = false;
    for (let i = 0; i < 3; i += 1) {
      const next = state.moving!;
      const top = state.blocks[state.blocks.length - 1];
      next[next.axis] = top[next.axis];
      const [event] = drop(state);
      if (event.kind === "place" && event.grew) grew = true;
    }
    const last = state.blocks[state.blocks.length - 1];
    expect(grew).toBe(true);
    expect(last.w * last.d).toBeGreaterThan(small.w * small.d);
  });

  it("speeds up as the tower grows, up to a limit", () => {
    expect(speedFor(20)).toBeGreaterThan(speedFor(0));
    expect(speedFor(1000)).toBe(speedFor(2000));
  });
});
