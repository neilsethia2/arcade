/**
 * Sky Defenders: the rules of the 1978 marching-alien shooter, no drawing.
 *
 * Five rows of eleven aliens march side to side, stepping down each time
 * they reach an edge, and march faster as their numbers fall. You have one
 * shot on screen at a time; up to three bombs fall at once. Four shields
 * wear away under fire from both sides. Top-row aliens score 30, the next
 * two rows 20, the bottom two 10; the mystery ship crossing the top scores
 * 50 to 300 depending on how many shots you have fired. Three lives, an
 * extra one at 1,500 points, and each new wave starts a little lower. If the
 * aliens reach the ground, the game is over.
 *
 * So no two games run the same, every wave after the first picks a random
 * formation (pyramid, V, diamond, checkerboard, twin blocks and more) and a
 * random twist (a fast march, a bomb storm, armoured aliens that take two
 * hits, sharpshooters who aim at you, a mystery-ship rush, or, from wave 4,
 * no shields). From wave 5 there are two twists at once. Shields are
 * rebuilt for each new wave.
 */

export const WIDTH = 224;
export const HEIGHT = 256;
export const COLUMNS = 11;
export const ROWS = 5;
export const ALIEN_GAP_X = 16;
export const ALIEN_GAP_Y = 16;
export const ALIEN_W = 12;
export const ALIEN_H = 8;
export const CANNON_Y = 216;
export const CANNON_W = 13;
export const GROUND_Y = 232;
export const SHIELD_W = 22;
export const SHIELD_H = 16;
export const SHIELD_Y = 192;
export const SHIELD_XS = [32, 77, 122, 167];
export const ROW_POINTS = [30, 20, 20, 10, 10];
export const MYSTERY_TABLE = [100, 50, 50, 100, 150, 100, 100, 50, 300, 100, 100, 100, 50, 150, 100];
const START_Y = [64, 72, 80, 88];
const EXTRA_LIFE = 1500;
const MAX_BOMBS = 3;

export interface Alien {
  row: number;
  col: number;
  alive: boolean;
  /** Hits left: 2 for an armoured alien. */
  hp: number;
}

export type Twist = "fast" | "storm" | "armour" | "sharp" | "rush" | "bare";
export const TWIST_NAMES: Record<Twist, string> = { fast: "Fast march", storm: "Bomb storm", armour: "Armoured", sharp: "Sharpshooters", rush: "Mystery rush", bare: "No shields" };

type Shape = (row: number, col: number, random: () => number) => boolean;
const MID = (COLUMNS - 1) / 2;
export const FORMATIONS: Array<{ name: string; shape: Shape }> = [
  { name: "Pyramid", shape: (row, col) => Math.abs(col - MID) <= row + 1 },
  { name: "V", shape: (row, col) => Math.abs(col - MID) >= 4 - row - 0.5 },
  { name: "Diamond", shape: (row, col) => Math.abs(col - MID) + Math.abs(row - 2) * 1.6 <= 5.2 },
  { name: "Checkerboard", shape: (row, col) => (row + col) % 2 === 0 },
  { name: "Twin blocks", shape: (_row, col) => col < 4 || col > 6 },
  { name: "Stripes", shape: (row, col) => row % 2 === 0 || col % 3 === 1 },
  { name: "Fortress", shape: (row, col) => row === 0 || row === ROWS - 1 || col === 0 || col === COLUMNS - 1 || (col >= 4 && col <= 6 && row >= 1 && row <= 3) },
  { name: "Arrow", shape: (row, col) => Math.abs(col - MID) <= ROWS - 1 - row || col === MID },
  { name: "Scatter", shape: (_row, _col, random) => random() < 0.62 },
];

export interface Shot {
  x: number;
  y: number;
}

export interface Bomb extends Shot {
  kind: 0 | 1 | 2;
  speed: number;
}

export interface DefendersState {
  aliens: Alien[];
  /** Where the formation's top-left alien would be. */
  fx: number;
  fy: number;
  direction: 1 | -1;
  /** Frames until the formation takes its next step. */
  stepIn: number;
  frame: 0 | 1;
  cannonX: number;
  shot: Shot | null;
  shotsFired: number;
  bombs: Bomb[];
  bombIn: number;
  shields: Uint8Array[];
  mystery: { x: number; dir: 1 | -1 } | null;
  mysteryIn: number;
  score: number;
  lives: number;
  extraGiven: boolean;
  wave: number;
  /** Frames the cannon stays exploded before the next life. */
  dying: number;
  over: boolean;
  /** Frames to wait before a new wave appears. */
  waveIn: number;
  formation: string;
  twists: Twist[];
}

export type DefendersEvent =
  | { kind: "shoot" }
  | { kind: "step"; note: number }
  | { kind: "alien"; points: number; x: number; y: number }
  | { kind: "armour"; x: number; y: number }
  | { kind: "mystery"; points: number; x: number }
  | { kind: "mysteryFlying" }
  | { kind: "cannonHit" }
  | { kind: "extraLife" }
  | { kind: "wave"; wave: number; formation: string; twists: Twist[] }
  | { kind: "over" };

/** The shield shape: an arch with a notch underneath, as a 22 by 16 grid (1 = solid). */
export function freshShield(): Uint8Array {
  const grid = new Uint8Array(SHIELD_W * SHIELD_H);
  for (let y = 0; y < SHIELD_H; y += 1) {
    for (let x = 0; x < SHIELD_W; x += 1) {
      const corner = y < 4 && (x < 4 - y || x >= SHIELD_W - 4 + y);
      const notch = y >= 12 && x >= 6 && x < 16 && !(y === 12 && (x === 6 || x === 15));
      grid[y * SHIELD_W + x] = corner || notch ? 0 : 1;
    }
  }
  return grid;
}

function formation(shape: Shape = () => true, random: () => number = Math.random): Alien[] {
  const aliens: Alien[] = [];
  for (let row = 0; row < ROWS; row += 1) for (let col = 0; col < COLUMNS; col += 1) aliens.push({ row, col, alive: shape(row, col, random), hp: 1 });
  // A wave always has a decent number of aliens.
  if (aliens.filter((alien) => alien.alive).length < 20) aliens.forEach((alien) => (alien.alive = alien.alive || random() < 0.5));
  return aliens;
}

/** Sets up wave `wave`: the classic block first, then random formations and twists. */
export function setUpWave(state: DefendersState, random: () => number) {
  if (state.wave === 1) {
    state.aliens = formation();
    state.formation = "Classic";
    state.twists = [];
  } else {
    const choices = FORMATIONS.filter((entry) => entry.name !== state.formation);
    const pick = choices[Math.floor(random() * choices.length)];
    state.aliens = formation(pick.shape, random);
    state.formation = pick.name;
    const pool: Twist[] = ["fast", "storm", "armour", "sharp", "rush"];
    if (state.wave >= 4) pool.push("bare");
    const twists: Twist[] = [];
    const count = state.wave >= 5 ? 2 : 1;
    while (twists.length < count) {
      const twist = pool[Math.floor(random() * pool.length)];
      if (!twists.includes(twist)) twists.push(twist);
    }
    state.twists = twists;
  }
  if (state.twists.includes("armour")) state.aliens.forEach((alien) => (alien.hp = alien.row <= 1 ? 2 : 1));
  state.shields = state.twists.includes("bare") ? SHIELD_XS.map(() => new Uint8Array(SHIELD_W * SHIELD_H)) : SHIELD_XS.map(freshShield);
  if (state.twists.includes("rush")) state.mysteryIn = Math.min(state.mysteryIn, 300);
}

export function newGame(random: () => number = Math.random): DefendersState {
  return {
    aliens: formation(),
    fx: 24,
    fy: START_Y[0],
    direction: 1,
    stepIn: 30,
    frame: 0,
    cannonX: WIDTH / 2,
    shot: null,
    shotsFired: 0,
    bombs: [],
    bombIn: 60,
    shields: SHIELD_XS.map(freshShield),
    mystery: null,
    mysteryIn: 1200 + Math.floor(random() * 600),
    score: 0,
    lives: 3,
    extraGiven: false,
    wave: 1,
    dying: 0,
    over: false,
    waveIn: 0,
    formation: "Classic",
    twists: [],
  };
}

export function alienBox(state: DefendersState, alien: Alien) {
  return { x: state.fx + alien.col * ALIEN_GAP_X, y: state.fy + alien.row * ALIEN_GAP_Y, w: ALIEN_W, h: ALIEN_H };
}

const alive = (state: DefendersState) => state.aliens.filter((alien) => alien.alive);

/** Fires the cannon, if no shot of yours is already on screen. */
export function fire(state: DefendersState): DefendersEvent[] {
  if (state.shot || state.dying || state.over || state.waveIn > 0) return [];
  state.shot = { x: state.cannonX, y: CANNON_Y - 4 };
  state.shotsFired += 1;
  return [{ kind: "shoot" }];
}

/** Knocks a small ragged hole in a shield where something hit it. Returns true if it hit solid shield. */
function hitShield(state: DefendersState, x: number, y: number, radius: number, random: () => number): boolean {
  for (let s = 0; s < SHIELD_XS.length; s += 1) {
    const lx = Math.round(x - SHIELD_XS[s]);
    const ly = Math.round(y - SHIELD_Y);
    if (lx < 0 || lx >= SHIELD_W || ly < 0 || ly >= SHIELD_H) continue;
    const grid = state.shields[s];
    if (!grid[ly * SHIELD_W + lx]) continue;
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const gx = lx + dx;
        const gy = ly + dy;
        if (gx < 0 || gx >= SHIELD_W || gy < 0 || gy >= SHIELD_H) continue;
        if (dx * dx + dy * dy <= radius * radius + 1 && random() < 0.8) grid[gy * SHIELD_W + gx] = 0;
      }
    }
    return true;
  }
  return false;
}

/** One frame (1/60 s). `move` is -1, 0 or 1. */
export function step(state: DefendersState, move: number, random: () => number = Math.random): DefendersEvent[] {
  const events: DefendersEvent[] = [];
  if (state.over) return events;
  if (state.waveIn > 0) {
    state.waveIn -= 1;
    return events;
  }
  if (state.dying > 0) {
    state.dying -= 1;
    if (state.dying === 0) {
      if (state.lives <= 0) {
        state.over = true;
        events.push({ kind: "over" });
      }
      state.cannonX = WIDTH / 2;
    }
    return events;
  }

  state.cannonX = Math.max(CANNON_W / 2 + 8, Math.min(WIDTH - CANNON_W / 2 - 8, state.cannonX + move * 1.5));
  const living = alive(state);

  // The formation steps; fewer aliens, quicker steps.
  state.stepIn -= 1;
  if (state.stepIn <= 0) {
    state.stepIn = Math.max(1, Math.round((1 + living.length * 0.55) * (state.twists.includes("fast") ? 0.65 : 1)));
    const left = Math.min(...living.map((alien) => alienBox(state, alien).x));
    const right = Math.max(...living.map((alien) => alienBox(state, alien).x + ALIEN_W));
    if ((state.direction > 0 && right + 2 > WIDTH - 8) || (state.direction < 0 && left - 2 < 8)) {
      state.fy += 8;
      state.direction = state.direction > 0 ? -1 : 1;
    } else state.fx += state.direction * 2;
    state.frame = state.frame ? 0 : 1;
    events.push({ kind: "step", note: (state.shotsFired + Math.floor(state.fx / 2)) % 4 });
    // Aliens marching into the shields wipe them out as they go.
    for (const alien of living) {
      const box = alienBox(state, alien);
      if (box.y + ALIEN_H >= SHIELD_Y) {
        for (let x = box.x; x < box.x + ALIEN_W; x += 2) hitShield(state, x, box.y + ALIEN_H - 1, 2, () => 1);
      }
    }
    if (living.some((alien) => alienBox(state, alien).y + ALIEN_H >= CANNON_Y)) {
      state.lives = 0;
      state.dying = 60;
      events.push({ kind: "cannonHit" });
      return events;
    }
  }

  // Your shot.
  if (state.shot) {
    state.shot.y -= 4;
    const shot = state.shot;
    let done = shot.y < 24;
    if (!done && hitShield(state, shot.x, shot.y, 2, random)) done = true;
    if (!done) {
      for (const alien of living) {
        const box = alienBox(state, alien);
        if (shot.x >= box.x && shot.x <= box.x + ALIEN_W && shot.y >= box.y && shot.y <= box.y + ALIEN_H) {
          if (alien.hp > 1) {
            alien.hp -= 1;
            events.push({ kind: "armour", x: box.x + ALIEN_W / 2, y: box.y + ALIEN_H / 2 });
            done = true;
            break;
          }
          alien.alive = false;
          const points = ROW_POINTS[alien.row];
          state.score += points;
          events.push({ kind: "alien", points, x: box.x + ALIEN_W / 2, y: box.y + ALIEN_H / 2 });
          done = true;
          break;
        }
      }
    }
    if (!done && state.mystery && shot.y < 48 && shot.y > 36 && Math.abs(shot.x - state.mystery.x) < 9) {
      const points = MYSTERY_TABLE[(state.shotsFired - 1) % MYSTERY_TABLE.length];
      state.score += points;
      events.push({ kind: "mystery", points, x: state.mystery.x });
      state.mystery = null;
      done = true;
    }
    // Your shot and a bomb can cancel each other out.
    if (!done) {
      const bomb = state.bombs.find((b) => Math.abs(b.x - shot.x) < 3 && Math.abs(b.y - shot.y) < 5);
      if (bomb) {
        state.bombs = state.bombs.filter((b) => b !== bomb);
        done = true;
      }
    }
    if (done) state.shot = null;
  }

  // The mystery ship.
  if (state.mystery) {
    state.mystery.x += state.mystery.dir * 0.8;
    if (state.mystery.x < -16 || state.mystery.x > WIDTH + 16) state.mystery = null;
    else if (Math.floor(state.mystery.x) % 8 === 0) events.push({ kind: "mysteryFlying" });
  } else if (living.length >= 8) {
    state.mysteryIn -= 1;
    if (state.mysteryIn <= 0) {
      const dir = state.shotsFired % 2 === 0 ? 1 : -1;
      state.mystery = { x: dir > 0 ? -12 : WIDTH + 12, dir };
      state.mysteryIn = (state.twists.includes("rush") ? 450 : 1400) + Math.floor(random() * 500);
    }
  }

  // Bombs: dropped from the lowest alien in a column, sometimes aimed at you.
  state.bombIn -= 1;
  const storm = state.twists.includes("storm");
  if (state.bombIn <= 0 && state.bombs.length < (storm ? MAX_BOMBS + 2 : MAX_BOMBS) && living.length) {
    const columns = [...new Set(living.map((alien) => alien.col))];
    const aimed = random() < (state.twists.includes("sharp") ? 0.85 : 0.4);
    const over = living.find((alien) => {
      const box = alienBox(state, alien);
      return Math.abs(box.x + ALIEN_W / 2 - state.cannonX) < 8;
    });
    const column = aimed && over ? over.col : columns[Math.floor(random() * columns.length)];
    const bottom = living.filter((alien) => alien.col === column).sort((a, b) => b.row - a.row)[0];
    const box = alienBox(state, bottom);
    const kind = Math.floor(random() * 3) as 0 | 1 | 2;
    state.bombs.push({ x: box.x + ALIEN_W / 2, y: box.y + ALIEN_H, kind, speed: living.length <= 8 ? 1.6 : 1.1 });
    state.bombIn = Math.round((Math.max(18, 60 - Math.floor(state.score / 400) * 6) + Math.floor(random() * 20)) * (storm ? 0.55 : 1));
  }
  for (const bomb of state.bombs) bomb.y += bomb.speed;
  state.bombs = state.bombs.filter((bomb) => {
    if (bomb.y > GROUND_Y) return false;
    if (hitShield(state, bomb.x, bomb.y + 3, 2, random)) return false;
    if (bomb.y + 3 >= CANNON_Y - 4 && bomb.y <= CANNON_Y + 4 && Math.abs(bomb.x - state.cannonX) < CANNON_W / 2) {
      state.lives -= 1;
      state.dying = 90;
      state.bombs = [];
      state.shot = null;
      events.push({ kind: "cannonHit" });
      return false;
    }
    return true;
  });

  if (!state.extraGiven && state.score >= EXTRA_LIFE) {
    state.extraGiven = true;
    state.lives += 1;
    events.push({ kind: "extraLife" });
  }

  // Wave cleared: a fresh formation, starting a little lower.
  if (alive(state).length === 0) {
    state.wave += 1;
    setUpWave(state, random);
    state.fx = 24;
    state.fy = START_Y[(state.wave - 1) % START_Y.length];
    state.direction = 1;
    state.shot = null;
    state.bombs = [];
    state.mystery = null;
    state.waveIn = 90;
    events.push({ kind: "wave", wave: state.wave, formation: state.formation, twists: state.twists });
  }
  return events;
}
