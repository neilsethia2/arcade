/**
 * Noodle Arena: a growing-worm battle in a round arena, no drawing.
 *
 * Steer your noodle round the arena eating glowing pellets to grow. Hold
 * boost to go fast, at the cost of shedding length as pellets behind you.
 * Touch another noodle's body with your head and you're out; make another
 * noodle run its head into your body and it bursts into a trail of pellets
 * for you to eat. The arena's edge is deadly too. Computer noodles each get
 * a random skill: some wander and blunder, some hunt pellets carefully, and
 * the best ones will boost round you to cut you off. Your score is your
 * length when you're finally caught.
 */

export const ARENA = 1400;
export const START_LENGTH = 60;
const SPEED = 150;
const BOOST = 290;
const SPACING = 7;
const TURN = 3.6;
const PELLETS = 650;
const BOTS = 14;
const BOOST_COST = 14;
const GRID = 80;

export const NAMES = ["Wiggles", "Sir Slurp", "Zigzag", "Noodlebug", "Captain Coil", "Spaghetto", "Loopy", "Squiggle", "Fizz", "Twister", "Dash", "Mango", "Blip", "Ramen Rex", "Slinky", "Pixel", "Bolt", "Whirl", "Nibbles", "Comet"];
export const COLOURS = ["#ff4f7a", "#ffd23f", "#3dff8a", "#35c8ff", "#b05aff", "#ff8a1f", "#ff5ad8", "#8aff3a", "#5a8aff", "#ff3b3b", "#3affd8", "#ffa0c8"];

export interface P {
  x: number;
  y: number;
}

export interface Worm {
  id: number;
  name: string;
  colour: string;
  player: boolean;
  /** 0 clumsy to 1 sharp (computer noodles only). */
  skill: number;
  head: P;
  angle: number;
  /** Where the head has been, newest first; the body is drawn along it. */
  trail: P[];
  length: number;
  boosting: boolean;
  alive: boolean;
  /** Computer noodles: their current plan and how long they stick to it. */
  goal: P | null;
  think: number;
  wobble: number;
  kills: number;
}

export interface Pellet {
  x: number;
  y: number;
  value: number;
  colour: string;
}

export interface NoodleState {
  worms: Worm[];
  pellets: Pellet[];
  time: number;
  over: boolean;
  /** Who got the player, for the results. */
  caughtBy: string;
  best: number;
  nextId: number;
}

export type NoodleEvent =
  | { kind: "eat"; value: number; player: boolean }
  | { kind: "burst"; name: string; byPlayer: boolean; x: number; y: number }
  | { kind: "out"; by: string };

/** How thick a noodle is: it gets fatter as it grows. */
export const radiusOf = (worm: Worm) => 7 + Math.min(16, Math.sqrt(worm.length) * 0.45);

function randomSpot(random: () => number, inside = ARENA - 100): P {
  const a = random() * Math.PI * 2;
  const d = Math.sqrt(random()) * inside;
  return { x: Math.cos(a) * d, y: Math.sin(a) * d };
}

function makeWorm(state: NoodleState, random: () => number, player: boolean, name: string, colour: string): Worm {
  let head = player ? { x: 0, y: 0 } : randomSpot(random, ARENA - 250);
  // Computer noodles never start close to the player in the middle.
  while (!player && Math.hypot(head.x, head.y) < 450) head = randomSpot(random, ARENA - 250);
  const angle = random() * Math.PI * 2;
  const length = player ? START_LENGTH : START_LENGTH + Math.floor(random() * 220);
  const trail: P[] = [];
  for (let d = 0; d <= length; d += 4) trail.push({ x: head.x - Math.cos(angle) * d, y: head.y - Math.sin(angle) * d });
  return { id: state.nextId++, name, colour, player, skill: player ? 1 : random(), head, angle, trail, length, boosting: false, alive: true, goal: null, think: 0, wobble: random() * 10, kills: 0 };
}

function pellet(random: () => number, at?: P, value = 1 + Math.floor(random() * 3)): Pellet {
  const spot = at ?? randomSpot(random);
  return { x: spot.x, y: spot.y, value, colour: COLOURS[Math.floor(random() * COLOURS.length)] };
}

export function newGame(random: () => number = Math.random, playerName = "You"): NoodleState {
  const state: NoodleState = { worms: [], pellets: [], time: 0, over: false, caughtBy: "", best: START_LENGTH, nextId: 1 };
  state.worms.push(makeWorm(state, random, true, playerName, "#35f2ff"));
  const names = NAMES.slice().sort(() => random() - 0.5);
  for (let i = 0; i < BOTS; i += 1) state.worms.push(makeWorm(state, random, false, names[i], COLOURS[i % COLOURS.length]));
  for (let i = 0; i < PELLETS; i += 1) state.pellets.push(pellet(random));
  return state;
}

/** Points along a noodle's body, every few units, head first. */
export function bodyPoints(worm: Worm): P[] {
  const points: P[] = [];
  let travelled = 0;
  let next = 0;
  for (let i = 0; i < worm.trail.length; i += 1) {
    if (i > 0) travelled += Math.hypot(worm.trail[i].x - worm.trail[i - 1].x, worm.trail[i].y - worm.trail[i - 1].y);
    while (travelled >= next && next <= worm.length) {
      points.push(worm.trail[i]);
      next += SPACING;
    }
    if (travelled > worm.length) break;
  }
  return points;
}

export const player = (state: NoodleState) => state.worms.find((worm) => worm.player)!;

/** A coarse grid of every body point, so collisions don't check everything against everything. */
function buildGrid(state: NoodleState) {
  const grid = new Map<string, Array<{ worm: Worm; p: P; index: number }>>();
  for (const worm of state.worms) {
    if (!worm.alive) continue;
    bodyPoints(worm).forEach((p, index) => {
      const key = `${Math.floor(p.x / GRID)},${Math.floor(p.y / GRID)}`;
      let cell = grid.get(key);
      if (!cell) grid.set(key, (cell = []));
      cell.push({ worm, p, index });
    });
  }
  return grid;
}

function near(grid: ReturnType<typeof buildGrid>, p: P, reach: number) {
  const out: Array<{ worm: Worm; p: P; index: number }> = [];
  const span = Math.ceil(reach / GRID);
  const cx = Math.floor(p.x / GRID);
  const cy = Math.floor(p.y / GRID);
  for (let x = cx - span; x <= cx + span; x += 1) for (let y = cy - span; y <= cy + span; y += 1) out.push(...(grid.get(`${x},${y}`) ?? []));
  return out;
}

/** What a computer noodle decides to do this moment: which way to turn and whether to boost. */
function decide(state: NoodleState, worm: Worm, grid: ReturnType<typeof buildGrid>, dt: number, random: () => number): { turn: number; boost: boolean } {
  const skill = worm.skill;
  const r = radiusOf(worm);
  worm.think -= dt;
  worm.wobble += dt;
  // Pick a goal now and then: the best pellet nearby, or (for sharp noodles) a spot just ahead of a smaller rival.
  if (worm.think <= 0 || !worm.goal) {
    worm.think = 0.6 + (1 - skill) * 1.2 + random() * 0.5;
    let best: P | null = null;
    let bestScore = -Infinity;
    for (const food of state.pellets) {
      const d = Math.hypot(food.x - worm.head.x, food.y - worm.head.y);
      if (d > 420) continue;
      const score = food.value * 60 - d;
      if (score > bestScore) {
        bestScore = score;
        best = food;
      }
    }
    const you = player(state);
    const youDistance = Math.hypot(you.head.x - worm.head.x, you.head.y - worm.head.y);
    if (skill > 0.7 && state.time > 12 && you.alive && youDistance < 360 && worm.length > you.length * 1.4 && random() < skill * 0.7) {
      // Cut in front of the player.
      best = { x: you.head.x + Math.cos(you.angle) * (90 + radiusOf(you) * 3), y: you.head.y + Math.sin(you.angle) * (90 + radiusOf(you) * 3) };
    }
    worm.goal = best ?? randomSpot(random, ARENA * 0.7);
  }
  let want = Math.atan2(worm.goal.y - worm.head.y, worm.goal.x - worm.head.x);
  // Clumsy noodles wander off course.
  want += Math.sin(worm.wobble * (1.3 + skill)) * (1 - skill) * 0.9;
  // Look ahead for bodies and the edge; the sharper the noodle, the further it looks.
  const look = 40 + skill * 110 + r * 2;
  const danger = (angle: number) => {
    let worst = 0;
    for (const reach of [0.35, 0.7, 1]) {
      const probe = { x: worm.head.x + Math.cos(angle) * look * reach, y: worm.head.y + Math.sin(angle) * look * reach };
      if (Math.hypot(probe.x, probe.y) > ARENA - 30) worst = Math.max(worst, 1.2 - reach * 0.3);
      for (const hit of near(grid, probe, 40)) {
        if (hit.worm === worm && hit.index < 12) continue;
        if (Math.hypot(hit.p.x - probe.x, hit.p.y - probe.y) < radiusOf(hit.worm) + r + 6) worst = Math.max(worst, 1.2 - reach * 0.3);
      }
    }
    return worst;
  };
  // Only noodles with some skill notice danger in time; the clumsiest sometimes miss it.
  if (random() < 0.35 + skill * 0.65) {
    const ahead = danger(worm.angle);
    if (ahead > 0) {
      let bestAngle = worm.angle;
      let bestDanger = ahead;
      for (const offset of [0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) {
        const d = danger(worm.angle + offset);
        if (d < bestDanger) {
          bestDanger = d;
          bestAngle = worm.angle + offset;
        }
      }
      want = bestAngle;
    }
  }
  let turn = want - worm.angle;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const goalDistance = Math.hypot(worm.goal.x - worm.head.x, worm.goal.y - worm.head.y);
  const boost = skill > 0.5 && worm.length > 120 && goalDistance > 120 && Math.abs(turn) < 0.3 && random() < skill * 0.05 + (worm.boosting ? 0.9 : 0);
  return { turn, boost };
}

function burst(state: NoodleState, worm: Worm, random: () => number) {
  worm.alive = false;
  const points = bodyPoints(worm);
  const value = Math.max(1, Math.round(worm.length / Math.max(1, points.length / 2)));
  points.forEach((p, i) => {
    if (i % 2 === 0) state.pellets.push({ x: p.x + (random() - 0.5) * 14, y: p.y + (random() - 0.5) * 14, value: Math.min(8, value), colour: worm.colour });
  });
}

/**
 * Moves everything on by `dt` seconds. `steer` is the angle the player wants
 * to head (radians), or null to carry straight on.
 */
export function step(state: NoodleState, steer: number | null, boost: boolean, dt: number, random: () => number = Math.random): NoodleEvent[] {
  const events: NoodleEvent[] = [];
  if (state.over) return events;
  state.time += dt;
  const grid = buildGrid(state);

  for (const worm of state.worms) {
    if (!worm.alive) continue;
    let turn = 0;
    let boosting = false;
    if (worm.player) {
      if (steer !== null) {
        turn = steer - worm.angle;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
      }
      boosting = boost;
    } else {
      const choice = decide(state, worm, grid, dt, random);
      turn = choice.turn;
      boosting = choice.boost;
    }
    // Big noodles turn a little slower.
    const rate = (TURN * (1.2 - Math.min(0.5, worm.length / 3000))) * dt;
    worm.angle += Math.max(-rate, Math.min(rate, turn));
    worm.boosting = boosting && worm.length > START_LENGTH;
    const speed = worm.boosting ? BOOST : SPEED;
    worm.head = { x: worm.head.x + Math.cos(worm.angle) * speed * dt, y: worm.head.y + Math.sin(worm.angle) * speed * dt };
    worm.trail.unshift({ ...worm.head });
    // Boosting sheds length as a trail of small pellets.
    if (worm.boosting) {
      worm.length -= BOOST_COST * dt;
      if (random() < 0.35) {
        const tail = worm.trail[Math.min(worm.trail.length - 1, Math.floor(worm.trail.length * 0.95))];
        state.pellets.push({ x: tail.x, y: tail.y, value: 1, colour: worm.colour });
      }
    }
    // Keep the trail only as long as the body needs.
    let travelled = 0;
    for (let i = 1; i < worm.trail.length; i += 1) {
      travelled += Math.hypot(worm.trail[i].x - worm.trail[i - 1].x, worm.trail[i].y - worm.trail[i - 1].y);
      if (travelled > worm.length + 20) {
        worm.trail.length = i + 1;
        break;
      }
    }
  }

  // Eating.
  const mouths = state.worms.filter((worm) => worm.alive);
  state.pellets = state.pellets.filter((food) => {
    for (const worm of mouths) {
      const reach = radiusOf(worm) + 8;
      if (Math.abs(food.x - worm.head.x) > reach || Math.abs(food.y - worm.head.y) > reach) continue;
      if (Math.hypot(food.x - worm.head.x, food.y - worm.head.y) > reach) continue;
      worm.length += food.value * 1.6;
      if (worm.player) events.push({ kind: "eat", value: food.value, player: true });
      return false;
    }
    return true;
  });

  // Heads against bodies, and against the edge.
  for (const worm of state.worms) {
    if (!worm.alive) continue;
    const r = radiusOf(worm);
    let killer: Worm | null = null;
    if (Math.hypot(worm.head.x, worm.head.y) > ARENA - r) killer = worm;
    else {
      for (const hit of near(grid, worm.head, 60)) {
        if (hit.worm === worm || !hit.worm.alive) continue;
        if (Math.hypot(hit.p.x - worm.head.x, hit.p.y - worm.head.y) < radiusOf(hit.worm) + r * 0.6) {
          killer = hit.worm;
          break;
        }
      }
    }
    if (!killer) continue;
    burst(state, worm, random);
    if (killer !== worm) killer.kills += 1;
    if (worm.player) {
      state.over = true;
      state.caughtBy = killer === worm ? "the edge of the arena" : killer.name;
      events.push({ kind: "out", by: state.caughtBy });
    } else events.push({ kind: "burst", name: worm.name, byPlayer: killer.player, x: worm.head.x, y: worm.head.y });
  }

  // Fresh noodles join as others burst, and the arena keeps some food about.
  const bots = state.worms.filter((worm) => !worm.player && worm.alive).length;
  if (bots < BOTS && random() < dt * 0.5) {
    const used = new Set(state.worms.filter((worm) => worm.alive).map((worm) => worm.name));
    const name = NAMES.find((n) => !used.has(n)) ?? "Noodle";
    const fresh = makeWorm(state, random, false, name, COLOURS[Math.floor(random() * COLOURS.length)]);
    // Never right on top of the player.
    const you = player(state);
    if (Math.hypot(fresh.head.x - you.head.x, fresh.head.y - you.head.y) > 500) state.worms.push(fresh);
  }
  state.worms = state.worms.filter((worm) => worm.alive || worm.player);
  while (state.pellets.length < PELLETS) state.pellets.push(pellet(random));
  if (state.pellets.length > PELLETS * 3) state.pellets.splice(0, state.pellets.length - PELLETS * 3);
  const you = player(state);
  state.best = Math.max(state.best, Math.floor(you.length));
  return events;
}

/** The ten longest noodles, for the leaderboard. */
export function leaders(state: NoodleState) {
  return state.worms
    .filter((worm) => worm.alive)
    .sort((a, b) => b.length - a.length)
    .slice(0, 10)
    .map((worm) => ({ name: worm.name, length: Math.floor(worm.length), player: worm.player, colour: worm.colour }));
}
