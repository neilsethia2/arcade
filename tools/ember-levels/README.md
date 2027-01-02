# Fireball and Water Girl level scripts

These Python scripts write `src/games/ember/levels.ts` and `src/games/ember/moreSolutions.ts`.

* `dsl.py` is a small helper for drawing a 36 x 27 tile map.
* `levels.py` draws levels 1 to 11 by hand (their solutions are in `solutions.ts`).
* `gen.py` builds levels from tested floor pieces and writes a scripted solution for each.
* `pick.py` makes several candidates for each of levels 12 to 50, runs every one through the game's
  own physics (`src/games/ember/zzgen.test.ts`), and keeps the hardest one that can be finished both
  the normal way round and mirrored. The choices are saved in `chosen.json`.
* `emit.py` writes the TypeScript files from `levels.py` and `chosen.json`.

Run from this folder:

```
python3 emit.py ../../src/games/ember/levels.ts
```

To pick levels 12 to 50 again, delete `chosen.json`, run `python3 pick.py`, then `emit.py`.
The normal test run (`npm test`) plays every level again on each build.
