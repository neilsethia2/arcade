"""Finds a level that passes the physics check for each new slot (levels 12 to 50)."""
import json, subprocess, sys, os
from gen import build, to_def
NAMES = ["Moss Steps", "Ember Run", "Tidewater", "Lever Hall", "Goo Garden", "Stone Bridge", "Windway", "Vine Ladder",
         "Twin Keys", "Sunken Court", "Root Maze", "Lantern Walk", "Ash and Rain", "Serpent Steps", "Iron Gates",
         "Cloud Shafts", "Mud Lake", "Chain Bridge", "Hidden Locks", "Jade Stair", "Owl Tower", "Drowned Hall",
         "Fire Walk", "Rain Cellar", "Puzzle Box", "Storm Lift", "Crumbling Path", "Gatekeeper", "Moon Gate",
         "Thorn Way", "Twin Rivers", "Keyholes", "Long Drop", "Deep Roots", "Last Light", "Sky Steps",
         "Emerald Vault", "The Gauntlet", "Temple Crown"]
SOLO = {16, 19, 44, 46}                  # like the guide: no levers or buttons, just jumping
slots = list(range(12, 51))
chosen = json.load(open("chosen.json")) if os.path.exists("chosen.json") else {}
used = {v["seed"] for v in chosen.values()}
batch = 0
while any(str(n) not in chosen for n in slots) and batch < 12:
    cands = []
    for n in slots:
        if str(n) in chosen: continue
        j = n - 12
        diff = 0.45 + 0.55 * j / 38
        for t in range(10):
            seed = 1000 * n + batch * 10 + t
            L, mv = build(NAMES[j], seed, diff, n in SOLO)
            if L:
                cands.append({"seed": seed, "slot": n, "def": to_def(L), "moves": mv, "pieces": L.pieces})
    json.dump(cands, open("/tmp/pick.json", "w"))
    subprocess.run("npx vitest run src/games/ember/zzgen.test.ts", shell=True, cwd=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."),
                   env={**os.environ, "CANDS": "/tmp/pick.json", "OUT": "/tmp/pick-out.json"}, capture_output=True)
    res = {r["seed"]: r for r in json.load(open("/tmp/pick-out.json"))}
    # For each slot keep the passing level with the most pieces in it (the hardest one that works).
    best = {}
    for c in cands:
        r = res[c["seed"]]
        if str(c["slot"]) in chosen: continue
        if r["normal"]["won"] and r["mirror"]["won"] and r["normal"]["time"] < 380:
            c["def"]["parTime"] = int(round(max(r["normal"]["time"], r["mirror"]["time"]) * 0.8 / 5) * 5)
            c["botTime"] = r["normal"]["time"]
            objects = len(c["def"]["objects"])
            score = c["pieces"] * 2 + objects + (c["slot"] - 12) * 0  # ties broken by objects
            if c["slot"] not in best or score > best[c["slot"]][0]:
                best[c["slot"]] = (score, c)
    for slot, (_, c) in best.items():
        chosen[str(slot)] = c
    batch += 1
    print("batch", batch, "have", len(chosen))
json.dump(chosen, open("chosen.json", "w"))
