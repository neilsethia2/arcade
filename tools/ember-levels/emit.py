import json, sys
from levels import LEVELS as HAND, TREE as HAND_TREE
from dsl import Level

# Levels 12 to 50 come from the generator (gen.py + pick.py), each checked by the game's physics.
chosen = json.load(open("chosen.json"))
extra = [chosen[str(n)] for n in range(12, 51)]

class Made:
    def __init__(self, d):
        self.name, self.par, self._rows, self.objects = d["name"], d["parTime"], d["map"], d["objects"]
    def rows(self):
        return self._rows

LEVELS = list(HAND) + [Made(c["def"]) for c in extra]

# The level map: the first 11 as before at the bottom, then three to a row, winding upwards.
# Each new level opens from the one before it or the one before that, so one hard level can be skipped.
ROWS_NEW = (len(extra) + 2) // 3
LIFT = ROWS_NEW * 10
TREE_HEIGHT = 60 + LIFT
TREE = [(x, y + LIFT, after) for (x, y, after) in HAND_TREE]
for j in range(len(extra)):
    row, col = divmod(j, 3)
    xs = [25, 50, 75] if row % 2 == 0 else [75, 50, 25]
    i = len(HAND) + j
    after = [i - 1] if j == 0 else [i - 1, i - 2]
    TREE.append((xs[col], LIFT - row * 10 - 4, after))
out = ['''/**
 * Fireball and Water Girl's temple levels, easiest first. Maps are 36 tiles
 * wide and 27 tall (made with a small level-building script):
 *   #  stone              /  \\  floor slopes        F  7  ceiling slopes
 *   L  lava (Fireball only)   W  water (Water Girl only)   G  goo (deadly to both)
 *   E T  where Fireball and Water Girl start   e t  their doors
 *   r b  red and blue gems    X  a stone block   O  a stone ball
 * Buttons, levers, barriers, hanging planks, pulleys and fans are listed as
 * objects with tile positions. A button or lever works every barrier and fan
 * of its own colour. A button works while held down; a lever is pushed over by
 * walking into it (walking right turns it on, walking left turns it off).
 */

export type Colour = "red" | "blue" | "green" | "purple" | "yellow" | "white" | "orange";

export type ObjectDef =
  | { type: "button"; x: number; y: number; c: Colour }
  | { type: "lever"; x: number; y: number; c: Colour; on?: boolean; mirror?: boolean }
  | { type: "barrier"; x: number; y: number; w: number; h: number; dx: number; dy: number; c: Colour }
  | { type: "plank"; x: number; y: number; w: number; top: number }
  | { type: "pulley"; a: [number, number, number]; b: [number, number, number]; min: number; max: number; top: number }
  | { type: "fan"; x: number; y: number; w: number; h: number; c?: Colour };

export interface LevelDef {
  name: string;
  /** Finish in this many seconds for the speed star. */
  parTime: number;
  map: string[];
  objects: ObjectDef[];
}

/** Where each level sits on the level map, and which finished levels open it. */
export interface TreeNode {
  x: number;
  y: number;
  after: number[];
}

export const LEVELS: LevelDef[] = [''']
for L in LEVELS:
    out.append("  {")
    out.append(f"    name: {json.dumps(L.name)},")
    out.append(f"    parTime: {L.par},")
    out.append("    map: [")
    for r in L.rows(): out.append(f"      {json.dumps(r)},")
    out.append("    ],")
    out.append("    objects: [")
    for o in L.objects:
        parts = []
        for k, v in o.items():
            parts.append(f"{k}: {json.dumps(v)}")
        out.append("      { " + ", ".join(parts) + " },")
    out.append("    ],")
    out.append("  },")
out.append("];")
out.append("")
out.append("/** The level map's height in the same units as TreeNode.y (its width is 100). */")
out.append(f"export const TREE_HEIGHT = {TREE_HEIGHT};")
out.append("")
out.append("export const TREE: TreeNode[] = [")
for n in TREE:
    out.append(f"  {{ x: {n[0]}, y: {n[1]}, after: {json.dumps(n[2])} }},")
out.append("];")
open(sys.argv[1], "w").write("\n".join(out) + "\n")
sol = ['/** Solutions for levels 12 to 50, written by the level generator alongside each level (used by the tests). */',
       'import type { Move } from "./play";', '', 'export const MORE_SOLUTIONS: Move[][] = [']
for c in extra:
    sol.append("  " + json.dumps(c["moves"], separators=(",", ":")) + ",")
sol.append("];")
open(sys.argv[1].replace("levels.ts", "moreSolutions.ts"), "w").write("\n".join(sol) + "\n")
print("wrote", len(LEVELS), "levels")
