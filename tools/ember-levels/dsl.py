# A tiny level builder for Fireball and Water Girl. Maps are 36 x 27 tiles.
W, H = 36, 27

class Level:
    def __init__(self, name, par):
        self.name, self.par = name, par
        self.g = [["." for _ in range(W)] for _ in range(H)]
        self.objects = []
        self.fill(0, 0, W - 1, 0); self.fill(0, H - 1, W - 1, H - 1)
        self.fill(0, 0, 0, H - 1); self.fill(W - 1, 0, W - 1, H - 1)
    def put(self, c, r, ch):
        assert 0 <= c < W and 0 <= r < H, (c, r)
        self.g[r][c] = ch
    def fill(self, c0, r0, c1, r1, ch="#"):
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                self.put(c, r, ch)
    def band(self, r, c0, c1):
        self.fill(c0, r, c1, r)
    def pool(self, r, c0, c1, kind):
        self.fill(c0, r, c1, r, kind)
    # A thin diagonal band rising to the right: the first slope sits on floor y=floor at column c.
    def up_right(self, c, floor, n, solid_to=None):
        for i in range(n):
            col, row = c + i, floor - 1 - i
            self.put(col, row, "/")
            below = row + 1
            if solid_to is not None:
                for rr in range(below, solid_to + 1):
                    if self.g[rr][col] == ".": self.put(col, rr, "#")
            elif self.g[below][col] == ".":
                self.put(col, below, "F")
    # A thin diagonal band rising to the left: the foot is at column c on floor y=floor.
    def up_left(self, c, floor, n, solid_to=None):
        for i in range(n):
            col, row = c - i, floor - 1 - i
            self.put(col, row, "\\")
            below = row + 1
            if solid_to is not None:
                for rr in range(below, solid_to + 1):
                    if self.g[rr][col] == ".": self.put(col, rr, "#")
            elif self.g[below][col] == ".":
                self.put(col, below, "7")
    # A hill on a floor: up for h, flat for top tiles, down for h.
    def hill(self, c, floor, h, top):
        self.up_right(c, floor, h, solid_to=floor - 1)
        self.fill(c + h, floor - h, c + h + top - 1, floor - 1)
        self.up_left(c + 2 * h + top - 1, floor, h, solid_to=floor - 1)
    # A dip: slopes down into a lower floor and back up (the floor band gets a trough).
    def obj(self, **kw):
        self.objects.append(kw)
    def button(self, c, r, colour): self.obj(type="button", x=c, y=r, c=colour)
    def lever(self, c, r, colour, on=False, mirror=False):
        o = dict(type="lever", x=c, y=r, c=colour)
        if on: o["on"] = True
        if mirror: o["mirror"] = True
        self.objects.append(o)
    def barrier(self, c, r, w, h, dx, dy, colour): self.obj(type="barrier", x=c, y=r, w=w, h=h, dx=dx, dy=dy, c=colour)
    def plank(self, x, y, w, top): self.obj(type="plank", x=x, y=y, w=w, top=top)
    def pulley(self, a, b, lo, hi, top): self.obj(type="pulley", a=list(a), b=list(b), min=lo, max=hi, top=top)
    def fan(self, c, r, w, h, colour=None):
        o = dict(type="fan", x=c, y=r, w=w, h=h)
        if colour: o["c"] = colour
        self.objects.append(o)
    def rows(self):
        return ["".join(r) for r in self.g]
    def show(self):
        print(self.name)
        print("    " + "".join(str(c // 10) for c in range(W)))
        print("    " + "".join(str(c % 10) for c in range(W)))
        for i, r in enumerate(self.rows()):
            print(f"{i:>3} {r}")
        for o in self.objects: print("   ", o)
