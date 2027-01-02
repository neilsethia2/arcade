/**
 * Swarm Strike: the rules of the 1981 diving-formation shooter, no drawing.
 *
 * Each stage, forty enemies fly in along swooping paths in five groups and
 * settle into a formation at the top: four commanders (two hits each),
 * sixteen mantas and twenty drones. The formation breathes in and out, and
 * enemies peel off to dive at you in curves, shooting as they come; drones
 * loop back round, everyone else flies off the bottom and drops back in
 * from the top. A commander can dive and fire a tractor beam: get caught
 * and your ship is carried off (a life lost). Shoot that commander while it
 * dives and your captured ship comes back to dock beside you: a dual
 * fighter, with twice the guns and twice the size. Every fourth stage is a
 * Challenging Stage: enemies fly patterns without shooting, for bonus
 * points. Two of your shots can be on screen at once (four as a dual).
 * Points: drones 50 (100 diving), mantas 80 (160), commanders 150 (400).
 * Extra ships at 20,000 and 70,000.
 */

export const WIDTH = 224;
export const HEIGHT = 288;
export const PLAYER_Y = 262;
const PLAYER_SPEED = 1.7;
const SHOT_SPEED = 6;
const ENEMY_SHOT_SPEED = 2.6;
const ENTRY_SPEED = 2.6;
const DIVE_SPEED = 2.2;
const SPACING = 16;
const FORMATION_TOP = 42;

export type Kind = "drone" | "manta" | "commander";
export type EnemyState = "waiting" | "entering" | "toSlot" | "formation" | "diving" | "beaming" | "gone";

export interface P {
  x: number;
  y: number;
}

export interface Enemy {
  id: number;
  kind: Kind;
  col: number;
  row: number;
  x: number;
  y: number;
  state: EnemyState;
  path: P[];
  at: number;
  /** Frames before it starts flying in. */
  delay: number;
  hp: number;
  /** A commander carrying a captured ship. */
  captive: boolean;
  /** Frames left beaming, or until its next shot. */
  timer: number;
  shots: number;
  angle: number;
  /** Diving down to beam, rather than to attack. */
  beamDive: boolean;
}

export interface Shot extends P {
  vx: number;
  vy: number;
}

export interface SwarmState {
  stage: number;
  challenge: boolean;
  enemies: Enemy[];
  playerX: number;
  dual: boolean;
  shots: Shot[];
  bombs: Shot[];
  score: number;
  lives: number;
  extras: number[];
  frame: number;
  breathe: number;
  /** Frames until the next enemy peels off to dive. */
  diveIn: number;
  /** Player explosion / respawn countdown, and the stage-start pause. */
  dead: number;
  capturing: { enemy: number; t: number } | null;
  /** A freed ship flying down to dock. */
  rescue: P | null;
  stageIn: number;
  hits: number;
  shotsFired: number;
  over: boolean;
  /** Challenging stage: enemies hit out of forty. */
  challengeHits: number;
}

export type SwarmEvent =
  | { kind: "shoot" }
  | { kind: "hit"; enemy: Kind; points: number; x: number; y: number; diving: boolean }
  | { kind: "damage"; x: number; y: number }
  | { kind: "dive" }
  | { kind: "beam" }
  | { kind: "captured" }
  | { kind: "rescued" }
  | { kind: "playerHit" }
  | { kind: "extra" }
  | { kind: "stage"; stage: number; challenge: boolean }
  | { kind: "challengeDone"; hits: number; bonus: number }
  | { kind: "over" };

// ---------------------------------------------------------------- paths

function bezier(a: P, b: P, c: P, d: P, steps: number): P[] {
  const points: P[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    points.push({ x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y });
  }
  return points;
}

function chain(points: P[]): P[] {
  // Control points in fours, sharing ends: a smooth swoop through all of them.
  const out: P[] = [points[0]];
  for (let i = 0; i + 3 < points.length; i += 3) out.push(...bezier(points[i], points[i + 1], points[i + 2], points[i + 3], 24));
  return out;
}

const mirrorX = (points: P[]) => points.map((p) => ({ x: WIDTH - p.x, y: p.y }));

/** The ways a group can fly in; each comes mirrored too. */
const ENTRIES: P[][] = [
  // Down from the top, a loop in the middle, then up to the formation.
  [{ x: 90, y: -16 }, { x: 80, y: 60 }, { x: 40, y: 150 }, { x: 80, y: 190 }, { x: 120, y: 220 }, { x: 160, y: 160 }, { x: 120, y: 120 }],
  // In from the bottom side, a wide arc across and up.
  [{ x: -16, y: 230 }, { x: 60, y: 200 }, { x: 130, y: 220 }, { x: 160, y: 170 }, { x: 190, y: 120 }, { x: 120, y: 80 }, { x: 80, y: 110 }],
  // A tight spiral from the top corner.
  [{ x: 30, y: -16 }, { x: 30, y: 80 }, { x: 150, y: 90 }, { x: 150, y: 160 }, { x: 150, y: 220 }, { x: 60, y: 220 }, { x: 70, y: 150 }],
];

/** Where a slot in the formation is right now (the formation breathes). */
export function slotAt(state: SwarmState, col: number, row: number): P {
  const spread = 1 + 0.12 * (0.5 - 0.5 * Math.cos(state.breathe));
  const sway = Math.sin(state.breathe * 0.5) * 6 * (1 - Math.min(1, state.breathe / 50));
  return { x: WIDTH / 2 + (col - 4.5) * SPACING * spread + sway, y: FORMATION_TOP + row * 18 * (1 + (spread - 1) * 0.5) };
}

// ---------------------------------------------------------------- stages

const SLOTS: Array<{ kind: Kind; col: number; row: number }> = [];
for (let col = 3; col <= 6; col += 1) SLOTS.push({ kind: "commander", col, row: 0 });
for (const row of [1, 2]) for (let col = 1; col <= 8; col += 1) SLOTS.push({ kind: "manta", col, row });
for (const row of [3, 4]) for (let col = 0; col <= 9; col += 1) SLOTS.push({ kind: "drone", col, row });

function buildStage(state: SwarmState, random: () => number) {
  state.challenge = state.stage % 4 === 3;
  // Five groups of eight, in a shuffled order; each group flies one path.
  const order = SLOTS.map((_, i) => i);
  // Keep commanders with the early groups and drones late, like the arcade, but shuffle within.
  const groups: number[][] = [[], [], [], [], []];
  const byKind = (kind: Kind) => order.filter((i) => SLOTS[i].kind === kind).sort(() => random() - 0.5);
  const all = [...byKind("commander"), ...byKind("manta"), ...byKind("drone")];
  all.forEach((slot, i) => groups[Math.floor(i / 8)].push(slot));
  state.enemies = [];
  let id = 0;
  groups.forEach((group, g) => {
    const template = ENTRIES[Math.floor(random() * ENTRIES.length)];
    const flipped = random() < 0.5;
    const base = chain(flipped ? mirrorX(template) : template);
    group.forEach((slotIndex, i) => {
      const slot = SLOTS[slotIndex];
      // In a Challenging Stage they fly the pattern and off the other side instead of settling.
      const path = state.challenge ? [...base, ...chain([base[base.length - 1], { x: base[base.length - 1].x, y: 40 }, { x: flipped ? -40 : WIDTH + 40, y: 20 }, { x: flipped ? -60 : WIDTH + 60, y: 0 }])] : base;
      state.enemies.push({
        id: id++,
        kind: slot.kind,
        col: slot.col,
        row: slot.row,
        x: path[0].x,
        y: path[0].y,
        state: "waiting",
        path,
        at: 0,
        delay: g * 110 + i * 9,
        hp: slot.kind === "commander" ? 2 : 1,
        captive: false,
        timer: 0,
        shots: 0,
        angle: Math.PI / 2,
        beamDive: false,
      });
    });
  });
  state.breathe = 0;
  state.diveIn = 240;
  state.challengeHits = 0;
}

export function newGame(random: () => number = Math.random): SwarmState {
  const state: SwarmState = {
    stage: 1,
    challenge: false,
    enemies: [],
    playerX: WIDTH / 2,
    dual: false,
    shots: [],
    bombs: [],
    score: 0,
    lives: 3,
    extras: [20_000, 70_000],
    frame: 0,
    breathe: 0,
    diveIn: 240,
    dead: 0,
    capturing: null,
    rescue: null,
    stageIn: 120,
    hits: 0,
    shotsFired: 0,
    over: false,
    challengeHits: 0,
  };
  buildStage(state, random);
  return state;
}

/** The player's ship (or ships) as rectangles. */
export function playerBoxes(state: SwarmState): Array<{ x: number; y: number; w: number; h: number }> {
  const one = (x: number) => ({ x: x - 7, y: PLAYER_Y - 7, w: 14, h: 14 });
  return state.dual ? [one(state.playerX - 8), one(state.playerX + 8)] : [one(state.playerX)];
}

export function fire(state: SwarmState): SwarmEvent[] {
  if (state.dead > 0 || state.capturing || state.over || state.stageIn > 0) return [];
  const limit = state.dual ? 4 : 2;
  if (state.shots.length + (state.dual ? 2 : 1) > limit) return [];
  const guns = state.dual ? [state.playerX - 8, state.playerX + 8] : [state.playerX];
  for (const x of guns) state.shots.push({ x, y: PLAYER_Y - 8, vx: 0, vy: -SHOT_SPEED });
  state.shotsFired += 1;
  return [{ kind: "shoot" }];
}

const inFormation = (enemy: Enemy) => enemy.state === "formation";
const alive = (enemy: Enemy) => enemy.state !== "gone" && enemy.state !== "waiting";

function startDive(state: SwarmState, enemy: Enemy, random: () => number, beam = false) {
  const side = enemy.x < WIDTH / 2 ? -1 : 1;
  const target = state.playerX + (random() - 0.5) * 60;
  if (beam) {
    // A commander swoops down to the middle of the screen and stops there to beam.
    const stop = { x: Math.max(30, Math.min(WIDTH - 30, state.playerX)), y: 150 };
    enemy.path = chain([{ x: enemy.x, y: enemy.y }, { x: enemy.x + side * 40, y: enemy.y - 30 }, { x: stop.x, y: 60 }, stop]);
  } else if (enemy.kind === "drone") {
    // Drones swoop down and loop back up to their place.
    enemy.path = chain([
      { x: enemy.x, y: enemy.y },
      { x: enemy.x + side * 40, y: enemy.y - 30 },
      { x: target - side * 80, y: 140 },
      { x: target, y: 200 },
      { x: target + side * 60, y: 250 },
      { x: target + side * 70, y: 170 },
      { x: enemy.x, y: 110 },
    ]);
  } else {
    enemy.path = chain([
      { x: enemy.x, y: enemy.y },
      { x: enemy.x + side * 40, y: enemy.y - 30 },
      { x: target - side * 60, y: 160 },
      { x: target, y: 230 },
      { x: target + side * 30, y: 280 },
      { x: target + side * 20, y: 310 },
      { x: target, y: HEIGHT + 20 },
    ]);
  }
  enemy.at = 0;
  enemy.state = "diving";
  enemy.shots = state.challenge ? 0 : 1 + Math.floor(random() * 2) + (state.stage > 4 ? 1 : 0);
  enemy.timer = 30 + Math.floor(random() * 40);
  enemy.timer += beam ? 9999 : 0;
  if (beam) enemy.captive = false;
  enemy.beamDive = beam;
}

function follow(enemy: Enemy, speed: number): boolean {
  let left = speed;
  while (left > 0 && enemy.at < enemy.path.length - 1) {
    const next = enemy.path[Math.floor(enemy.at) + 1];
    const dx = next.x - enemy.x;
    const dy = next.y - enemy.y;
    const d = Math.hypot(dx, dy);
    if (d <= left) {
      enemy.x = next.x;
      enemy.y = next.y;
      enemy.at = Math.floor(enemy.at) + 1;
      left -= d;
    } else {
      enemy.x += (dx / d) * left;
      enemy.y += (dy / d) * left;
      enemy.angle = Math.atan2(dy, dx);
      left = 0;
    }
  }
  return enemy.at >= enemy.path.length - 1;
}

function award(state: SwarmState, points: number, events: SwarmEvent[]) {
  state.score += points;
  while (state.extras.length && state.score >= state.extras[0]) {
    state.extras.shift();
    state.lives += 1;
    events.push({ kind: "extra" });
  }
}

function loseShip(state: SwarmState, events: SwarmEvent[]) {
  events.push({ kind: "playerHit" });
  state.bombs = [];
  if (state.dual) {
    // A dual fighter just loses one of its two ships.
    state.dual = false;
    return;
  }
  state.lives -= 1;
  state.dead = 150;
  state.shots = [];
}

export function step(state: SwarmState, move: number, random: () => number = Math.random): SwarmEvent[] {
  const events: SwarmEvent[] = [];
  if (state.over) return events;
  state.frame += 1;

  if (state.stageIn > 0) {
    state.stageIn -= 1;
    if (state.stageIn === 60) events.push({ kind: "stage", stage: state.stage, challenge: state.challenge });
    return events;
  }

  if (state.dead > 0) {
    state.dead -= 1;
    if (state.dead === 0) {
      if (state.lives <= 0) {
        state.over = true;
        events.push({ kind: "over" });
        return events;
      }
      state.playerX = WIDTH / 2;
    }
  } else if (!state.capturing) {
    const half = state.dual ? 16 : 8;
    state.playerX = Math.max(half, Math.min(WIDTH - half, state.playerX + move * PLAYER_SPEED));
  }

  // The formation breathes once everyone has arrived.
  const arrived = state.enemies.every((enemy) => enemy.state !== "waiting" && enemy.state !== "entering");
  state.breathe += arrived ? 0.025 : 0.012;

  // A freed ship drifts down to dock beside the player.
  if (state.rescue) {
    state.rescue.x += (state.playerX + 16 - state.rescue.x) * 0.06;
    state.rescue.y += 1.6;
    if (state.rescue.y >= PLAYER_Y) {
      state.rescue = null;
      if (state.dead === 0) {
        state.dual = true;
        events.push({ kind: "rescued" });
      }
    }
  }

  // Enemies.
  for (const enemy of state.enemies) {
    switch (enemy.state) {
      case "waiting":
        enemy.delay -= 1;
        if (enemy.delay <= 0) enemy.state = "entering";
        break;
      case "entering":
        if (follow(enemy, ENTRY_SPEED)) {
          if (state.challenge) enemy.state = "gone";
          else enemy.state = "toSlot";
        }
        break;
      case "toSlot": {
        const slot = slotAt(state, enemy.col, enemy.row);
        const dx = slot.x - enemy.x;
        const dy = slot.y - enemy.y;
        const d = Math.hypot(dx, dy);
        if (d < ENTRY_SPEED) {
          enemy.x = slot.x;
          enemy.y = slot.y;
          enemy.state = "formation";
          enemy.angle = -Math.PI / 2;
        } else {
          enemy.x += (dx / d) * ENTRY_SPEED;
          enemy.y += (dy / d) * ENTRY_SPEED;
          enemy.angle = Math.atan2(dy, dx);
        }
        break;
      }
      case "formation": {
        const slot = slotAt(state, enemy.col, enemy.row);
        enemy.x = slot.x;
        enemy.y = slot.y;
        break;
      }
      case "diving": {
        const beamDive = enemy.beamDive;
        const done = follow(enemy, DIVE_SPEED + Math.min(1, state.stage * 0.08));
        // Shots on the way down, aimed roughly at the player.
        if (!beamDive && enemy.shots > 0 && enemy.y > 80 && enemy.y < 200) {
          enemy.timer -= 1;
          if (enemy.timer <= 0) {
            enemy.shots -= 1;
            enemy.timer = 25 + Math.floor(random() * 30);
            const dx = state.playerX - enemy.x;
            const dy = PLAYER_Y - enemy.y;
            const d = Math.hypot(dx, dy);
            state.bombs.push({ x: enemy.x, y: enemy.y + 6, vx: (dx / d) * ENEMY_SHOT_SPEED * 0.6, vy: ENEMY_SHOT_SPEED });
          }
        }
        if (done) {
          if (beamDive) {
            enemy.state = "beaming";
            enemy.timer = 200;
            events.push({ kind: "beam" });
          } else {
            // Off the bottom: drop back in from above, to its place.
            if (enemy.y > HEIGHT) {
              enemy.y = -16;
              enemy.x = slotAt(state, enemy.col, enemy.row).x;
            }
            enemy.state = "toSlot";
          }
        }
        break;
      }
      case "beaming": {
        enemy.timer -= 1;
        // The beam: a cone under the commander reaching the player's row.
        const reach = enemy.timer < 170 && enemy.timer > 30;
        if (reach && !state.capturing && state.dead === 0 && !state.dual && Math.abs(state.playerX - enemy.x) < 20) {
          state.capturing = { enemy: enemy.id, t: 0 };
          events.push({ kind: "captured" });
        }
        if (state.capturing?.enemy === enemy.id) {
          state.capturing.t += 1;
          enemy.timer = Math.max(enemy.timer, 2);
          if (state.capturing.t > 110) {
            state.capturing = null;
            enemy.captive = true;
            state.lives -= 1;
            state.dead = 150;
            state.shots = [];
            enemy.timer = 0;
          }
        }
        if (enemy.timer <= 0 && state.capturing?.enemy !== enemy.id) {
          enemy.state = "toSlot";
          enemy.beamDive = false;
        }
        break;
      }
      default:
    }
  }

  // Someone peels off to dive every so often (faster in later stages).
  if (!state.challenge && arrived && state.dead === 0 && !state.capturing) {
    state.diveIn -= 1;
    if (state.diveIn <= 0) {
      const ready = state.enemies.filter(inFormation);
      if (ready.length) {
        const enemy = ready[Math.floor(random() * ready.length)];
        const beam = enemy.kind === "commander" && !enemy.captive && !state.dual && !state.rescue && random() < 0.5 && !state.enemies.some((e) => e.state === "beaming" || e.captive);
        startDive(state, enemy, random, beam);
        events.push({ kind: "dive" });
        // A commander often brings its manta escorts along.
        if (enemy.kind === "commander" && !beam) {
          const escorts = ready.filter((e) => e.kind === "manta" && e.row === 1 && Math.abs(e.col - enemy.col) <= 1).slice(0, 2);
          for (const escort of escorts) startDive(state, escort, random);
        }
      }
      state.diveIn = Math.max(30, 110 - state.stage * 8) + Math.floor(random() * 60);
    }
  }

  // Your shots.
  for (const shot of state.shots) shot.y += shot.vy;
  state.shots = state.shots.filter((shot) => {
    if (shot.y < -8) return false;
    for (const enemy of state.enemies) {
      if (!alive(enemy)) continue;
      if (Math.abs(shot.x - enemy.x) > 7 || Math.abs(shot.y - enemy.y) > 7) continue;
      const diving = enemy.state === "diving" || enemy.state === "beaming";
      if (enemy.kind === "commander" && enemy.hp > 1) {
        enemy.hp -= 1;
        events.push({ kind: "damage", x: enemy.x, y: enemy.y });
        return false;
      }
      enemy.state = "gone";
      const points = state.challenge ? 100 : enemy.kind === "drone" ? (diving ? 100 : 50) : enemy.kind === "manta" ? (diving ? 160 : 80) : diving ? 400 : 150;
      award(state, points, events);
      state.hits += 1;
      if (state.challenge) state.challengeHits += 1;
      events.push({ kind: "hit", enemy: enemy.kind, points, x: enemy.x, y: enemy.y, diving });
      // Shooting a commander that's carrying your ship frees it, if it was out diving.
      if (enemy.captive) {
        if (diving && !state.dual) state.rescue = { x: enemy.x, y: enemy.y - 12 };
        enemy.captive = false;
      }
      if (state.capturing?.enemy === enemy.id) state.capturing = null;
      return false;
    }
    return true;
  });

  // Enemy shots and enemies crashing into you.
  for (const bomb of state.bombs) {
    bomb.x += bomb.vx;
    bomb.y += bomb.vy;
  }
  state.bombs = state.bombs.filter((bomb) => bomb.y < HEIGHT + 8);
  if (state.dead === 0 && !state.capturing) {
    const boxes = playerBoxes(state);
    const hitBy = (x: number, y: number, r: number) => boxes.some((box) => x + r > box.x && x - r < box.x + box.w && y + r > box.y && y - r < box.y + box.h);
    const bomb = state.bombs.find((b) => hitBy(b.x, b.y, 1.5));
    const rammer = state.enemies.find((enemy) => (enemy.state === "diving" || enemy.state === "entering") && hitBy(enemy.x, enemy.y, 6));
    if (bomb || rammer) {
      if (rammer) {
        rammer.state = "gone";
        events.push({ kind: "hit", enemy: rammer.kind, points: 0, x: rammer.x, y: rammer.y, diving: true });
      }
      loseShip(state, events);
    }
  }

  // Stage cleared.
  if (state.enemies.every((enemy) => enemy.state === "gone")) {
    if (state.challenge) {
      const bonus = state.challengeHits === 40 ? 10_000 : state.challengeHits * 100;
      award(state, bonus, events);
      events.push({ kind: "challengeDone", hits: state.challengeHits, bonus });
    }
    state.stage += 1;
    state.shots = [];
    state.bombs = [];
    buildStage(state, random);
    state.stageIn = 150;
  }
  return events;
}

/** Shots that hit, as a percentage, for the end-of-game results. */
export function accuracy(state: SwarmState): number {
  return state.shotsFired ? Math.round((state.hits / (state.shotsFired * (state.dual ? 2 : 1))) * 100) : 0;
}
