"""Builds Fireball and Water Girl levels from tested floor pieces, with a scripted solution for each.

A level is the usual zigzag tower: the ground floor (row 26) and floors at rows 22, 18, 14, 10 and
the top floor at row 6 with the doors. Heroes go right along the ground, climb the right shaft, go left
along floor 22, climb the left shaft, and so on. Each floor holds one or more pieces (pools, waves,
stepping stones over goo, hanging planks, lever gates, button gates that need both heroes, goo
bridges held open by a partner, blocks on buttons, a rolling ball), and each shaft is either a ledge
or a fan (sometimes a fan that only runs once a lever is pulled).

Pieces are written for a floor walked left to right ("canonical"), then flipped for floors walked
right to left. Every level's solution is checked by the game's own physics before it is kept.
"""
import json, random, sys
from dsl import Level, W, H

ROWS = [26, 22, 18, 14, 10, 6]          # floor k's band row (26 = the ground)
DIRS = [1, -1, 1, -1, 1, -1]            # which way floor k is walked
BANDS = {22: (3, 31), 18: (4, 32), 14: (3, 31), 10: (4, 32), 6: (3, 31)}
# Fans proven in "Air Shafts", by the upper floor's row: (x, y, w, h).
FANS_RIGHT = {22: (32, 20.6, 3, 5.4), 14: (33, 12.6, 2, 6.8), 6: (33, 4.6, 2, 6.8)}
# The left fan to floor 18 stops above the ground, so the start isn't inside it.
FANS_LEFT = {18: (1, 16.6, 2, 6.4), 10: (1, 8.6, 2, 6)}
LO, HI = 6, 29                          # columns pieces may use on a floor
KINDS = "LWG"


class Floor:
    """Writes one floor's pieces in canonical (left-to-right) columns, flipping when needed."""

    def __init__(self, L, k):
        self.L, self.k, self.r, self.d = L, k, ROWS[k], DIRS[k]
        self.taken = set()               # canonical columns already used

    def c(self, col):                    # canonical column -> real column
        return col if self.d > 0 else 35 - col

    def x(self, x):                      # canonical x -> real x (continuous)
        return x if self.d > 0 else 36 - x

    def free(self, c0, c1):
        return all(LO <= col <= HI and col not in self.taken for col in range(c0, c1 + 1))

    def take(self, c0, c1):
        self.taken.update(range(c0, c1 + 1))

    # tiles
    def put(self, col, row, ch):
        self.L.put(self.c(col), row, ch)

    def pool(self, c0, c1, kind):
        a, b = sorted((self.c(c0), self.c(c1)))
        self.L.pool(self.r, a, b, kind)

    def hill(self, c0, h, top):
        width = 2 * h + top
        real = c0 if self.d > 0 else 35 - (c0 + width - 1)
        self.L.hill(real, self.r, h, top)

    def gem(self, col, row, who):
        if self.L.g[row][self.c(col)] == ".":
            self.put(col, row, who)

    # objects
    def button(self, col, colour):
        self.L.button(self.c(col), self.r - 1, colour)

    def lever(self, col, colour):
        self.L.lever(self.c(col), self.r - 1, colour, mirror=self.d < 0)

    def barrier(self, col, row, w, h, dx, dy, colour):
        real = col if self.d > 0 else 36 - col - w
        self.L.barrier(real, row, w, h, dx * self.d, dy, colour)

    def plank(self, x, y, w, top):
        self.L.plank(self.x(x), y, w, top)

    def mv(self, moves):
        """Flips a canonical move list for this floor."""
        out = []
        for m in moves:
            if m[0] in ("walk", "hop", "leap"):
                out.append([m[0], m[1], round(self.x(m[2]), 3)])
            elif m[0] == "jump":
                out.append(["jump", m[1], m[2] * self.d, m[3]])
            else:
                out.append(list(m))
        return out


def ceiling(r):
    return 0 if r == 6 else r - 4


# ------------------------------------------------------------------ pieces
# Each returns (used_end_column, piece) where piece is ("solo", fn(who)->moves) or ("coop", moves)
# or None if it does not fit. Moves are canonical.

def p_pools(f, s, rng, n=None):
    n = n or rng.randint(2, 3)
    gap = rng.choice([3, 3, 4])
    end = s + n * (2 + gap) - gap - 1
    if not f.free(s, end + 1):
        return None
    col = s
    for i in range(n):
        kind = rng.choice(KINDS)
        f.pool(col, col + 1, kind)
        who = "b" if kind == "L" else "r" if kind == "W" else rng.choice("rb")
        f.gem(col, f.r - 2, who)
        col += 2 + gap
    f.take(s, end + 1)
    return end + 1, ("solo", lambda w: [["hop", w, end + 2.5]])


def p_waves(f, s, rng):
    n = rng.randint(2, 4)
    end = s + 4 * n - 1
    if not f.free(s, end + 1):
        return None
    c = s
    for i in range(n):
        f.hill(c, 1, 1)
        if i % 2 == 0:
            f.gem(c + 1, f.r - 3, "r" if i % 4 == 0 else "b")
        f.pool(c + 3, c + 3, rng.choice(KINDS))
        c += 4
    f.take(s, end + 1)
    return end + 1, ("solo", lambda w: [["hop", w, end + 2.5]])


def p_hill(f, s, rng):
    top = rng.choice([2, 3])
    end = s + 2 + top - 1
    if not f.free(s, end + 1):
        return None
    f.hill(s, 1, top)
    f.gem(s + 1 + top // 2, f.r - 3, rng.choice("rb"))
    f.take(s, end + 1)
    return end + 1, ("solo", lambda w: [["hop", w, end + 2.5]])


def p_stones(f, s, rng):
    # The whole floor: a goo lake with stepping stones (from "Serpent Path").
    if f.k == 5 or s > LO or not f.free(7, 28):
        return None
    f.pool(8, 27, "G")
    for c in (10, 12, 15, 17, 20, 22, 25):
        f.put(c, f.r, "#")
    for c, who in ((12, "r"), (17, "b"), (22, "r"), (15, "b")):
        f.gem(c, f.r - 2, who)
    f.take(LO, HI)
    leaps = [10.5, 12.5, 15.5, 17.5, 20.5, 22.5, 25.5, 28.6]
    return HI, ("solo", lambda w: [["walk", w, 7.5]] + [["leap", w, x] for x in leaps])


def p_planks(f, s, rng):
    # Two hanging planks over goo (from "Temple Heart"), shifted to start at s.
    o = s - 9
    if o < -3 or not f.free(s, s + 11):
        return None
    f.pool(10 + o, 18 + o, "G")
    top = ceiling(f.r)
    f.plank(13 + o, f.r - 0.8, 2.6, top)
    f.plank(16.8 + o, f.r - 0.8, 2.6, top)
    f.gem(12 + o, f.r - 2, "b")
    f.gem(17 + o, f.r - 2, "r")
    f.take(s, s + 11)
    return s + 11, ("solo", lambda w: [["walk", w, 9.5 + o], ["leap", w, 12.6 + o], ["walk", w, 13.9 + o], ["leap", w, 16.6 + o], ["walk", w, 17.8 + o], ["leap", w, 19.8 + o]])


def gate(f, g, colour, above):
    """A barrier across floor f at canonical column g, lifting into a hill on the floor above."""
    r = f.r
    f.barrier(g, r - 3, 1, 3, 0, -3, colour)
    if f.k < 5:
        real_g = f.c(g)
        above.append((f.k + 1, real_g))


def gate_ok(f, g):
    """The hill a gate lifts into must sit clear of the shafts on the floor above."""
    real = f.c(g)
    return f.k == 5 or 11 <= real <= 24


def p_lever_gate(f, s, rng, colours, above):
    g = s + 6
    if not f.free(s, g + 1) or not colours or not gate_ok(f, g):
        return None
    colour = colours.pop()
    f.lever(s + 1, colour)
    gate(f, g, colour, above)
    f.take(s, g + 1)
    return g + 1, ("solo", lambda w: [["hop", w, s + 2.6], ["wait", 1.2], ["hop", w, g + 2.5]])


def p_button_gate(f, s, rng, colours, above):
    g, b2 = s + 7, s + 13
    if not f.free(s, b2 + 1) or not colours or not gate_ok(f, g):
        return None
    colour = colours.pop()
    f.button(s + 1, colour)
    f.button(b2, colour)
    gate(f, g, colour, above)
    f.take(s, b2 + 1)
    moves = [["hop", "ember", s + 1.5], ["wait", 1.2], ["hop", "tide", b2 + 0.5], ["wait", 1.2], ["hop", "ember", b2 + 2.5], ["hop", "tide", b2 + 2.5]]
    return b2 + 1, ("coop", moves)


def p_bridge(f, s, rng, colours, above):
    # A goo pit bridged by a slab while a partner stands on a button (from "Serpent Path").
    q = s + 4
    if f.k in (0,) or not f.free(s, q + 11) or not colours:
        return None
    colour = colours.pop()
    f.pool(q, q + 3, "G")
    f.barrier(q + 4, f.r, 4, 1, -4, 0, colour)
    f.button(q - 4, colour)
    f.button(q + 10, colour)
    f.gem(q + 1, f.r - 2, "r")
    f.gem(q + 2, f.r - 2, "b")
    f.take(s, q + 11)
    moves = [["hop", "ember", q - 3.5], ["wait", 1.5], ["hop", "tide", q + 10.5], ["wait", 1.0], ["hop", "ember", q + 12.5], ["hop", "tide", q + 12.5]]
    return q + 11, ("coop", moves)


SOLO = [p_pools, p_pools, p_waves, p_waves, p_hill, p_planks, p_planks]
HAZARD = [p_pools, p_waves, p_planks]
GATED = [p_lever_gate, p_button_gate, p_bridge]


def ground_block(L, rng, colours, above):
    """Ground floor opening with a block to push onto a button (from "Push and Press")."""
    colour = colours.pop()
    L.put(7, 25, "X")
    L.button(12, 25, colour)
    L.barrier(17, 23, 1, 3, 0, -3, colour)
    above.append((1, 17))
    moves = [["walk", "ember", 11], ["wait", 1], ["jump", "ember", 1, 0.5], ["walk", "tide", 10.5], ["jump", "tide", 1, 0.5]]
    return 19, moves


def build(name, seed, difficulty, solo_only=False):
    """difficulty 0..1: more pieces per floor, more teamwork, more fans."""
    rng = random.Random(seed)
    L = Level(name, 0)
    for r, (a, b) in BANDS.items():
        L.band(r, a, b)
    L.put(2, 25, "E")
    L.put(4, 25, "T")
    colours = ["red", "blue", "green", "purple", "yellow", "white", "orange"]
    rng.shuffle(colours)
    above = []                           # (floor, real column) needing a hill for a gate below
    moves = []
    pieces_total = 0
    floors = [Floor(L, k) for k in range(6)]
    # Which shafts are fans. Two fans stacked in the same shaft would lift a hero past a whole floor,
    # so fans on the same side are never next to each other.
    fan_at = [False] * 5
    for k in rng.sample(range(5), 5):
        if rng.random() < 0.25 + 0.45 * difficulty and not (k >= 2 and fan_at[k - 2]) and not (k <= 2 and fan_at[k + 2]):
            fan_at[k] = True

    for k in range(6):
        f = floors[k]
        # Hills that lift gates from the floor below.
        for (fk, real_g) in [a for a in above if a[0] == k]:
            cg = f.c(real_g)
            c0 = cg - 3 if f.d > 0 else cg - 4
            if f.k == 5:
                c0 = cg - 3 if f.d > 0 else cg - 4
            f.hill(c0, 2, 4)
            f.take(c0 - 1, c0 + 8)
        solo = {"ember": [], "tide": []}

        def flush():
            for who in ("ember", "tide"):
                moves.extend(solo[who])
                solo[who].clear()

        s = LO
        if k == 0:
            if not solo_only and rng.random() < 0.35 + 0.3 * difficulty:
                end, opening = ground_block(L, rng, colours, above)
                f.take(LO, end)
                moves.extend(opening)
                s = end + 2
        # A coloured fan at this floor's exit needs a lever early on the floor.
        exit_fan = k < 5 and fan_at[k]
        fan_colour = None
        if exit_fan and not solo_only and rng.random() < 0.5 and colours and f.free(s, s + 3):
            fan_colour = colours.pop()
            f.lever(s + 1, fan_colour)
            f.take(s, s + 3)
            for who in ("ember", "tide"):
                solo[who] += f.mv([["hop", who, s + 2.6]])
            s += 4
        want = 1 + (1 if rng.random() < 0.4 + 0.6 * difficulty else 0) + (1 if rng.random() < difficulty - 0.3 else 0) + (1 if solo_only else 0)
        placed = 0
        hazard = False
        tries = 0
        while placed < want and tries < 30:
            tries += 1
            while s <= HI and not f.free(s, s):
                s += 1
            if s > HI - 3:
                break
            roll = rng.random()
            if roll < 0.2 + 0.35 * difficulty and k < 5 and not solo_only:
                fn_used = rng.choice(GATED)
                got = fn_used(f, s, rng, colours, above)
            elif roll < 0.35 and k < 5 and placed == 0 and s <= LO + 1:
                fn_used = p_stones
                got = p_stones(f, s, rng)
            else:
                fn_used = rng.choice(SOLO)
                got = fn_used(f, s, rng)
            if not got:
                continue
            end, piece = got
            if fn_used in HAZARD or fn_used is p_stones:
                hazard = True
            placed += 1
            pieces_total += 1
            if piece[0] == "solo":
                for who in ("ember", "tide"):
                    solo[who] += f.mv(piece[1](who))
            else:
                flush()
                moves.extend(f.mv(piece[1]))
            s = end + 2
        # Every floor gets at least one hazard, and hard levels fill spare room with more pools.
        # They sit after the floor's pieces, so the hop to the shaft crosses them.
        fill_tries = 0
        while (not hazard or (difficulty > 0.6 and fill_tries < 6)) and fill_tries < 12:
            fill_tries += 1
            spots = [c for c in range(max(s, LO), HI - 3) if f.free(c, c + 5)]
            if not spots:
                break
            got = p_pools(f, spots[0] + rng.randint(0, 1), rng, 1)
            if got:
                hazard = True
                pieces_total += 1
                s = got[0] + 2
        # Extra pools are crossed by the same hop that crosses the rest of the floor.
        if k < 5:
            # The shaft up to the next floor.
            up = ROWS[k + 1]
            if exit_fan:
                table = FANS_RIGHT if f.d > 0 else FANS_LEFT
                x, y, w_, h_ = table[up]
                L.fan(x, y, w_, h_, fan_colour)
                if f.d > 0:
                    climb = lambda w: [["hop", w, 33.6], ["wait", 1.5], ["walk", w, 30]]
                else:
                    climb = lambda w: [["hop", w, 3.5], ["walk", w, 1.6], ["wait", 1.5], ["walk", w, 5]]
            else:
                if f.d > 0:
                    L.fill(33, up + 2, 34, up + 2)
                    climb = lambda w: [["hop", w, 31], ["hop", w, 30.9], ["walk", w, 31.7], ["jump", w, 1, 0.5], ["jump", w, -1, 0.5]]
                else:
                    L.fill(1, up + 2, 2, up + 2)
                    climb = lambda w: [["hop", w, 5], ["hop", w, 5.1], ["walk", w, 4.3], ["jump", w, -1, 0.5], ["jump", w, 1, 0.5]]
            for who in ("ember", "tide"):
                solo[who] += climb(who)
            flush()
        else:
            # Doors at the far end of the top floor.
            dc = max(s, HI - 5)
            dc = min(dc, HI - 3)
            f.put(dc, 5, "e")
            f.put(dc + 2, 5, "t")
            solo["ember"].append(f.mv([["hop", "ember", dc + 0.5]])[0])
            solo["tide"].append(f.mv([["hop", "tide", dc + 2.5]])[0])
            flush()
    L.par = 60 + 12 * pieces_total
    L.pieces = pieces_total
    # Tidy: the ledge rows sit in shafts; make sure nothing overwrote a start or door.
    text = "".join(L.rows())
    for mark in "ETet":
        if text.count(mark) != 1:
            return None, None
    return L, moves


def to_def(L):
    return {"name": L.name, "parTime": L.par, "map": L.rows(), "objects": L.objects}


if __name__ == "__main__":
    # gen.py out.json start_seed count difficulty
    out, seed0, count, diff = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4])
    cands = []
    for i in range(count):
        L, mv = build(f"cand{seed0 + i}", seed0 + i, diff)
        if L:
            cands.append({"seed": seed0 + i, "def": to_def(L), "moves": mv, "pieces": L.pieces})
    json.dump(cands, open(out, "w"))
    print("candidates", len(cands))
