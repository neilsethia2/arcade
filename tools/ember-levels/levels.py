from dsl import Level, W, H
LEVELS = []

def zigzag(L, floors=(22, 18, 14, 10, 6), top_ledge=True):
    """Bands at the given rows, alternating which side has the gap, with small ledges in the side shafts."""
    for i, r in enumerate(floors):
        if i % 2 == 0: L.band(r, 3, 31)
        else: L.band(r, 4, 32)
    # Ledges: right shaft below even floors, left shaft below odd floors.
    prev = 26
    for i, r in enumerate(floors):
        ledge = r + 2
        if i % 2 == 0: L.fill(33, ledge, 34, ledge)
        else: L.fill(1, ledge, 2, ledge)

# ---------------------------------------------------------------- 1
L = Level("Forest Gate", 45)
zigzag(L)
L.put(2, 25, "E"); L.put(4, 25, "T")
L.pool(26, 8, 9, "L"); L.pool(26, 14, 15, "W")
L.hill(20, 26, 1, 3)
L.put(8, 24, "r"); L.put(15, 24, "b"); L.put(22, 23, "r"); L.put(23, 23, "b")
L.pool(22, 22, 23, "W"); L.pool(22, 9, 10, "L")
L.put(23, 20, "r"); L.put(10, 20, "b")
L.pool(18, 15, 16, "G"); L.hill(23, 18, 1, 2)
L.put(15, 16, "r"); L.put(17, 16, "b")
L.pool(14, 20, 21, "L"); L.pool(14, 10, 11, "W")
L.put(20, 12, "b"); L.put(11, 12, "r")
L.hill(14, 10, 1, 3)
L.put(16, 7, "r"); L.put(17, 7, "b")
L.put(9, 5, "e"); L.put(11, 5, "t")
LEVELS.append(L)

if False:
    for L in LEVELS: L.show()

# ---------------------------------------------------------------- 2
L = Level("Push and Press", 80)
zigzag(L)
L.put(2, 25, "E"); L.put(4, 25, "T")
L.put(7, 25, "X")
L.button(12, 25, "purple")
L.hill(14, 22, 2, 4)
L.barrier(17, 23, 1, 3, 0, -3, "purple")
L.pool(26, 22, 23, "L"); L.pool(26, 27, 28, "W")
L.put(22, 24, "r"); L.put(28, 24, "b"); L.put(9, 23, "r"); L.put(10, 23, "b")
L.pool(22, 25, 26, "W"); L.pool(22, 8, 9, "L")
L.put(25, 20, "r"); L.put(8, 20, "b"); L.put(18, 19, "r"); L.put(17, 19, "b")
L.lever(8, 17, "yellow")
L.pool(18, 14, 15, "G")
L.hill(22, 14, 2, 4)
L.barrier(25, 15, 1, 3, 0, -3, "yellow")
L.put(14, 16, "r"); L.put(15, 16, "b")
L.button(19, 13, "green"); L.button(5, 13, "green")
L.hill(8, 10, 2, 4)
L.barrier(11, 11, 1, 3, 0, -3, "green")
L.put(25, 11, "b"); L.put(26, 11, "r"); L.put(15, 12, "r"); L.put(16, 12, "b")
L.pool(10, 21, 22, "G")
L.put(21, 8, "r"); L.put(22, 8, "b")
L.put(20, 5, "e"); L.put(22, 5, "t")
L.put(12, 4, "r"); L.put(28, 4, "b")
LEVELS.append(L)

# ---------------------------------------------------------------- 3
L = Level("Twin Halls", 90)
L.fill(17, 7, 18, 25)
for r in (22, 18, 14, 10):
    L.band(r, 4, 13); L.band(r, 22, 31)
L.band(6, 4, 31)
# Ledges alternate between each half's two side shafts.
for r, left in ((24, True), (20, False), (16, True), (12, False), (8, True)):
    if left: L.fill(1, r, 2, r); L.fill(33, r, 34, r)
    else: L.fill(15, r, 16, r); L.fill(19, r, 20, r)
L.put(2, 25, "E"); L.put(33, 25, "T")
# Left half has water and goo (Fireball's side), the right half lava and goo.
L.pool(26, 7, 8, "W"); L.pool(26, 27, 28, "L")
L.pool(22, 8, 9, "W"); L.pool(22, 26, 27, "L")
L.pool(18, 7, 8, "G"); L.pool(18, 27, 28, "G")
# Red: Water Girl's button opens Fireball's gate.
L.hill(5, 10, 2, 4)
L.barrier(9, 11, 1, 3, 0, -3, "red")
L.button(26, 13, "red")
# Blue: Fireball's button slides a bridge across the gap in Water Girl's floor.
L.button(9, 7, "blue")
L.fill(24, 10, 26, 10, ".")
L.barrier(27, 10, 3, 1, -3, 0, "blue")
L.put(8, 24, "r"); L.put(12, 24, "r"); L.put(23, 24, "b"); L.put(27, 24, "b")
L.put(10, 20, "r"); L.put(25, 20, "b"); L.put(7, 16, "r"); L.put(28, 16, "b")
L.put(5, 12, "r"); L.put(30, 12, "b"); L.put(11, 7, "r"); L.put(24, 8, "b")
L.put(16, 5, "e"); L.put(19, 5, "t")
LEVELS.append(L)

# ---------------------------------------------------------------- 4
L = Level("Hanging Planks", 95)
L.band(22, 3, 31); L.band(14, 4, 32); L.band(10, 3, 31); L.band(6, 4, 32)
L.band(18, 3, 10)
L.fill(33, 24, 34, 24); L.fill(1, 16, 2, 16); L.fill(33, 12, 34, 12); L.fill(1, 8, 2, 8)
L.put(2, 25, "E"); L.put(4, 25, "T")
L.pool(26, 9, 10, "W"); L.pool(26, 15, 16, "L"); L.pool(26, 21, 22, "G")
# A goo lake under the planks; the planks climb from floor 22 up to the left ledge.
L.pool(22, 4, 22, "G")
L.plank(21.5, 20.3, 3, 14)
L.plank(17, 19.4, 3, 14)
L.plank(12.5, 18.6, 2.6, 14)
L.put(21, 18, "r"); L.put(17, 17, "b"); L.put(13, 16, "r"); L.put(12, 16, "b")
L.put(9, 24, "r"); L.put(16, 24, "b")
# Floor 14: a lever and a gate.
L.lever(7, 13, "yellow")
L.hill(19, 10, 2, 4)
L.barrier(22, 11, 1, 3, 0, -3, "yellow")
L.pool(14, 12, 13, "W"); L.pool(14, 26, 27, "L")
L.put(12, 11, "r"); L.put(27, 11, "b")
# Floor 10: two planks over goo, hanging from the top floor.
L.pool(10, 9, 17, "G")
L.plank(15.5, 9.2, 2.6, 6)
L.plank(11, 9.2, 2.6, 6)
L.put(15, 8, "b"); L.put(11, 8, "r")
L.put(15, 5, "e"); L.put(17, 5, "t")
L.put(24, 4, "r"); L.put(25, 4, "b")
LEVELS.append(L)

# ---------------------------------------------------------------- 5
L = Level("Pulley Lift", 100)
# A tall cavern at the bottom: Water Girl's stairs on the left, the pulley on the right.
L.band(18, 10, 32)
L.band(14, 3, 31); L.band(10, 4, 32); L.band(6, 3, 31)
L.fill(33, 16, 34, 16); L.fill(1, 12, 2, 12); L.fill(33, 8, 34, 8)
L.fill(6, 24, 7, 24); L.fill(2, 22, 3, 22); L.fill(6, 20, 7, 20)
# Only Water Girl can land at the top of the stairs.
L.pool(18, 10, 12, "W")
# Holes in the floor for the two pulley platforms.
L.fill(20, 18, 21, 18, "."); L.fill(26, 18, 27, 18, ".")
L.pulley((20, 25.6, 2), (26, 18, 2), -7.6, 0, 15)
L.put(29, 17, "X")
L.put(2, 25, "E"); L.put(4, 25, "T")
L.pool(26, 10, 11, "L"); L.pool(26, 14, 15, "W")
L.put(10, 24, "r"); L.put(15, 24, "b"); L.put(3, 20, "b"); L.put(7, 18, "b"); L.put(21, 23, "r")
L.put(17, 16, "r"); L.put(24, 16, "b")
# Floor 14: take turns on the purple buttons.
L.button(20, 13, "purple"); L.button(6, 13, "purple")
L.hill(9, 10, 2, 4)
L.barrier(12, 11, 1, 3, 0, -3, "purple")
L.pool(14, 25, 26, "L"); L.pool(14, 16, 17, "W")
L.put(25, 12, "b"); L.put(16, 12, "r")
L.pool(10, 22, 23, "G"); L.put(22, 8, "r"); L.put(23, 8, "b")
L.put(11, 5, "e"); L.put(13, 5, "t")
L.put(27, 4, "r"); L.put(28, 4, "b")
LEVELS.append(L)

# ---------------------------------------------------------------- 6
L = Level("Rolling Stone", 100)
zigzag(L)
# Start on a terrace with a stone ball; push it down the slope into the notch with the green button.
L.fill(1, 24, 6, 25)
L.up_left(8, 26, 2, solid_to=25)
L.fill(10, 24, 10, 25)
L.button(9, 25, "green")
L.put(2, 23, "E"); L.put(3, 23, "T"); L.put(5, 23, "O")
L.hill(23, 22, 2, 4)
L.barrier(27, 23, 1, 3, 0, -3, "green")
L.pool(26, 15, 16, "W"); L.pool(26, 19, 20, "L")
L.put(15, 24, "r"); L.put(20, 24, "b"); L.put(27, 19, "r"); L.put(26, 19, "b")
# Floor 22: pools. Floor 18: a lever opens the yellow gate.
L.pool(22, 17, 18, "L"); L.pool(22, 9, 10, "W")
L.put(17, 20, "b"); L.put(10, 20, "r")
L.lever(14, 17, "yellow")
L.pool(18, 8, 9, "G")
L.hill(21, 14, 2, 4)
L.barrier(24, 15, 1, 3, 0, -3, "yellow")
L.put(8, 16, "r"); L.put(9, 16, "b")
# Floor 14: a second ball on the hump; roll it left against the stopper onto the orange button.
L.put(25, 11, "O")
L.put(11, 13, "#")
L.button(12, 13, "orange")
L.hill(15, 10, 1, 2)
L.barrier(23, 7, 1, 3, 0, -3, "orange")
L.fill(22, 4, 24, 5)
L.pool(14, 6, 7, "W")
L.put(6, 11, "r"); L.put(28, 11, "b")
L.pool(10, 9, 10, "L"); L.pool(10, 27, 28, "W")
L.put(9, 8, "b"); L.put(28, 8, "r")
L.put(13, 5, "e"); L.put(15, 5, "t")
L.put(18, 4, "r"); L.put(28, 3, "b")
LEVELS.append(L)

# ---------------------------------------------------------------- 7
L = Level("Air Shafts", 100)
for i, r in enumerate((22, 18, 14, 10, 6)):
    if i % 2 == 0: L.band(r, 3, 31)
    else: L.band(r, 4, 32)
L.put(2, 25, "E"); L.put(4, 25, "T")
# Fans instead of ledges. Right shaft from the ground is always on.
L.fan(32, 20.6, 3, 5.4)
L.pool(26, 9, 10, "L"); L.pool(26, 14, 15, "W"); L.pool(26, 21, 22, "G")
L.put(9, 24, "r"); L.put(14, 24, "b"); L.put(21, 23, "r"); L.put(22, 23, "b")
# Floor 22: a yellow lever (pushed left) starts the left fan.
L.lever(24, 21, "yellow", mirror=True)
L.fan(1, 16.6, 2, 9.4, "yellow")
L.pool(22, 16, 17, "W"); L.pool(22, 8, 9, "L")
L.put(16, 20, "r"); L.put(8, 20, "b")
# Floor 18: hold the red button so the other can ride the red fan; a second red button waits at the top.
L.button(24, 17, "red")
L.fan(33, 12.6, 2, 6.8, "red")
L.button(28, 13, "red")
L.pool(18, 12, 13, "G"); L.pool(18, 18, 19, "L")
L.put(12, 16, "r"); L.put(13, 16, "b")
# Floor 14 and 10.
L.fan(1, 8.6, 2, 6)
L.pool(14, 20, 21, "W"); L.pool(14, 10, 11, "L"); L.pool(14, 15, 16, "G")
L.put(20, 12, "r"); L.put(10, 12, "b")
L.lever(8, 9, "green")
L.fan(33, 4.6, 2, 6.8, "green")
L.pool(10, 16, 17, "G"); L.pool(10, 24, 25, "W")
L.put(16, 8, "r"); L.put(17, 8, "b")
L.put(14, 5, "e"); L.put(16, 5, "t")
L.put(25, 4, "r"); L.put(26, 4, "b")
LEVELS.append(L)

def waves(L, floor, c0, c1, pools, gems=True):
    """Little hills with one-tile valleys between them; each valley holds a pool."""
    c, i = c0, 0
    while c + 3 <= c1:
        L.hill(c, floor, 1, 1)
        if gems and i % 2 == 0: L.put(c + 1, floor - 3, "r" if i % 4 == 0 else "b")
        v = c + 3
        if v <= c1:
            L.pool(floor, v, v, pools[i % len(pools)])
        c += 4; i += 1

# ---------------------------------------------------------------- 8
L = Level("Serpent Path", 110)
zigzag(L)
L.put(2, 25, "E"); L.put(4, 25, "T")
waves(L, 26, 6, 29, ["W", "L", "G"])
waves(L, 22, 6, 29, ["L", "G", "W"])
# Floor 18: stepping stones across a goo lake.
L.pool(18, 8, 27, "G")
for c in (10, 12, 15, 17, 20, 22, 25): L.put(c, 18, "#")
L.put(12, 16, "r"); L.put(17, 16, "b"); L.put(22, 16, "r"); L.put(15, 16, "b")
waves(L, 14, 6, 29, ["G", "W", "L", "G"])
# Floor 10: hold a purple button so the other can cross the goo on the bridge, then swap.
L.pool(10, 15, 18, "G")
L.barrier(19, 10, 4, 1, -4, 0, "purple")
L.button(11, 9, "purple"); L.button(25, 9, "purple")
L.put(16, 8, "r"); L.put(17, 8, "b")
L.put(18, 5, "e"); L.put(20, 5, "t")
L.put(8, 4, "b"); L.put(28, 4, "r")
LEVELS.append(L)

# ---------------------------------------------------------------- 9
L = Level("Colour Locks", 120)
L.band(22, 3, 31); L.band(18, 4, 32); L.band(14, 3, 31); L.band(10, 4, 32); L.band(6, 3, 31)
L.fill(33, 24, 34, 24); L.fill(1, 20, 2, 20); L.fill(33, 16, 34, 16); L.fill(33, 8, 34, 8)
L.put(5, 25, "E"); L.put(7, 25, "T")
# Ground: the blue gate; the left fan carries one of you up to the blue button.
L.fan(1, 20.6, 2, 5.4)
L.hill(15, 22, 2, 4)
L.barrier(18, 23, 1, 3, 0, -3, "blue")
L.button(26, 21, "blue")
L.pool(26, 11, 12, "W"); L.pool(26, 23, 24, "L")
L.put(11, 24, "r"); L.put(24, 24, "b")
L.pool(22, 8, 9, "W"); L.put(8, 20, "r"); L.put(23, 20, "b")
# Floor 18: red buttons either side of the red gate; a purple lever.
L.button(8, 17, "red"); L.button(22, 17, "red")
L.hill(11, 14, 2, 4)
L.barrier(14, 15, 1, 3, 0, -3, "red")
L.lever(27, 17, "purple")
L.pool(18, 18, 19, "G"); L.put(18, 16, "r"); L.put(19, 16, "b")
# Floor 14: the purple gate, and green buttons for the green fan in the left shaft.
L.hill(19, 10, 2, 4)
L.barrier(22, 11, 1, 3, 0, -3, "purple")
L.button(8, 13, "green")
L.fan(1, 8.6, 2, 6.8, "green")
L.button(6, 9, "green")
L.pool(14, 27, 28, "L"); L.put(27, 12, "b"); L.put(12, 12, "r")
# Floor 10: a yellow lever raises the portcullis in front of the doors.
L.lever(14, 9, "yellow")
L.pool(10, 9, 10, "G"); L.put(9, 8, "r"); L.put(10, 8, "b")
L.barrier(20, 3, 1, 3, 0, -3, "yellow")
L.put(8, 5, "e"); L.put(10, 5, "t")
L.put(26, 4, "r"); L.put(27, 4, "b")
LEVELS.append(L)

# ---------------------------------------------------------------- 10
L = Level("Chain Tower", 120)
L.band(22, 3, 31); L.band(18, 4, 31)
L.fill(33, 24, 34, 24); L.fill(1, 20, 2, 20)
L.put(2, 25, "E"); L.put(4, 25, "T")
L.put(8, 25, "X"); L.button(13, 25, "purple")
L.hill(15, 22, 2, 4)
L.barrier(18, 23, 1, 3, 0, -3, "purple")
L.pool(26, 22, 23, "L"); L.pool(26, 27, 28, "W")
L.put(22, 24, "r"); L.put(27, 24, "b")
L.pool(22, 23, 24, "W"); L.pool(22, 8, 9, "L"); L.put(23, 20, "r"); L.put(8, 20, "b")
# Floor 18: low planks across a goo lake, then a staircase of planks hanging from the roof.
L.pool(18, 9, 23, "G")
L.plank(12, 17.2, 2.6, 0); L.plank(16.5, 17.2, 2.6, 0); L.plank(21, 17.2, 2.6, 0)
L.plank(28, 16.2, 2.6, 0); L.plank(23.5, 14.4, 2.6, 0); L.plank(19, 12.6, 2.6, 0); L.plank(14.5, 10.8, 2.6, 0); L.plank(10, 9.0, 2.6, 0)
L.fill(4, 7, 8, 7)
L.put(12, 16, "b"); L.put(21, 16, "r"); L.put(23, 13, "b"); L.put(19, 11, "r"); L.put(15, 9, "b"); L.put(10, 7, "r")
L.put(5, 6, "e"); L.put(7, 6, "t")
LEVELS.append(L)

# ---------------------------------------------------------------- 11
L = Level("Temple Heart", 140)
L.band(22, 3, 31); L.band(18, 4, 32); L.band(14, 3, 31); L.band(10, 4, 32); L.band(6, 3, 31)
L.fill(33, 24, 34, 24); L.fill(33, 16, 34, 16); L.fill(1, 12, 2, 12); L.fill(33, 8, 34, 8)
L.put(2, 25, "E"); L.put(4, 25, "T")
# Ground: block on the purple button.
L.put(9, 25, "X"); L.button(14, 25, "purple")
L.hill(17, 22, 2, 4)
L.barrier(20, 23, 1, 3, 0, -3, "purple")
L.pool(26, 25, 26, "L"); L.pool(26, 29, 30, "W")
L.put(25, 24, "r"); L.put(30, 24, "b")
# Floor 22: a yellow lever (pushed left) starts the fan in the left shaft.
L.lever(26, 21, "yellow", mirror=True)
L.fan(1, 16.6, 2, 9.4, "yellow")
L.pool(22, 13, 14, "W"); L.pool(22, 8, 9, "G")
L.put(13, 20, "r"); L.put(8, 20, "b")
# Floor 18: low planks over goo, then red buttons either side of the red gate.
L.pool(18, 10, 18, "G")
L.plank(13, 17.2, 2.6, 14); L.plank(16.8, 17.2, 2.6, 14)
L.button(22, 17, "red"); L.button(30, 17, "red")
L.hill(23, 14, 2, 4)
L.barrier(26, 15, 1, 3, 0, -3, "red")
L.put(12, 16, "b"); L.put(17, 16, "r")
# Floor 14: roll the ball from the hump against the stopper onto the orange button.
L.put(26, 11, "O")
L.put(9, 13, "#"); L.button(10, 13, "orange")
L.pool(14, 5, 6, "G")
L.put(14, 12, "r"); L.put(15, 12, "b")
# Floor 10: the orange gate; a green lever raises the portcullis by the doors.
L.barrier(20, 7, 1, 3, 0, -3, "orange")
L.fill(19, 4, 21, 5)
L.lever(8, 9, "green")
L.pool(10, 14, 15, "G"); L.pool(10, 25, 26, "L")
L.put(14, 8, "b"); L.put(25, 8, "r")
L.barrier(12, 3, 1, 3, 0, -3, "green")
L.put(6, 5, "e"); L.put(8, 5, "t")
L.put(27, 4, "r"); L.put(28, 4, "b")
LEVELS.append(L)

# Level map: (x, y) in a 100 x 60 box, and which levels open each one.
TREE = [(50, 55, []), (50, 46, [0]), (50, 37, [1]), (50, 28, [2]), (34, 24, [3]), (20, 16, [4]), (50, 19, [3]), (50, 10, [6]), (70, 20, [3]), (28, 5, [5, 7]), (72, 6, [8, 9])]
if __name__ == "__main__":
    for L in LEVELS: L.show()
