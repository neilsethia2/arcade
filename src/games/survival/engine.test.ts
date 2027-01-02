import { describe, expect, it } from "vitest";
import { CARS, carById } from "./cars";
import { HEX_RADIUS, hexDisc, hexKey, hexToWorld, worldToHex } from "./hex";
import {
  BOOST_TIME,
  DROP_TIME,
  REGROW_TIME,
  RISE_TIME,
  RAMP_HEIGHT,
  RAMP_LENGTH,
  RINGS,
  SHAKE_TIME,
  SHRINK_AFTER,
  STEP,
  aliveCars,
  coinsFor,
  computerDrive,
  newBrain,
  newWorld,
  randomRivals,
  standable,
  stepWorld,
  tileAt,
  type DriveInput,
  type World,
} from "./engine";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

const none = new Map<number, DriveInput>();

/**
 * A world with just the listed cars placed by hand. Every car after the
 * first is parked (top speed 0) unless `moving` is set, so it stays put and
 * the round doesn't end while a test is running.
 */
function testWorld(cars: Array<{ x: number; z: number; heading: number; id?: string; moving?: boolean }>): World {
  const world = newWorld(carById(cars[0].id ?? "pebble"), randomRivals(cars.length - 1, seeded(1)), seeded(2));
  cars.forEach((spec, i) => {
    const car = world.cars[i];
    car.x = spec.x;
    car.z = spec.z;
    car.heading = spec.heading;
    car.def = carById(spec.id ?? "pebble");
    if (i > 0 && !spec.moving) car.def = { ...car.def, speed: 0 };
    car.speed = car.def.speed;
  });
  world.keepGoing = true;
  // No ramps, coins or power-ups unless a test puts them there.
  world.ramps = [];
  world.coins = [];
  world.pickups = [];
  world.noSpawns = true;
  return world;
}

function run(world: World, seconds: number, inputs: Map<number, DriveInput> = none) {
  for (let i = 0; i < Math.round(seconds / STEP); i += 1) stepWorld(world, inputs);
}

describe("hexagon maths", () => {
  it("finds the tile under any point of a tile", () => {
    for (const { q, r } of hexDisc(4)) {
      const { x, z } = hexToWorld(q, r);
      for (const [dx, dz] of [[0, 0], [0.9, 0.3], [-0.5, 1.2], [0.2, -1.3]]) {
        expect(worldToHex(x + dx * (HEX_RADIUS / 2), z + dz * (HEX_RADIUS / 2))).toEqual({ q, r });
      }
    }
  });

  it("builds a round arena", () => {
    expect(hexDisc(RINGS)).toHaveLength(1 + 3 * RINGS * (RINGS + 1));
  });
});

describe("the arena", () => {
  it("drops tiles a moment after a car drives over them", () => {
    const world = testWorld([{ x: 0, z: 0, heading: 0 }, { x: 0, z: 20, heading: Math.PI }]);
    const start = tileAt(world, 0, 0)!;
    stepWorld(world, none);
    expect(start.state).toBe("shaking");
    run(world, SHAKE_TIME);
    expect(start.state).toBe("dropping");
    expect(standable(world, 0, 0)).toBe(false);
    run(world, DROP_TIME + 0.05);
    expect(start.state).toBe("gone");
    expect(start.timer).toBeLessThan(0.1);
  });

  it("is different each round", () => {
    const patterns = new Set<string>();
    for (let i = 0; i < 12; i += 1) {
      const world = newWorld(CARS[0], randomRivals(5), Math.random);
      patterns.add(world.tiles.map((tile) => tile.shade).join("") + world.cars.map((car) => `${car.x.toFixed(2)},${car.z.toFixed(2)},${car.heading.toFixed(3)}`).join(";"));
    }
    expect(patterns.size).toBe(12);
  });

  it("crumbles in from the edge once the round runs long", () => {
    const world = testWorld([{ x: 0, z: 0, heading: 0 }, { x: 5, z: 5, heading: 0 }]);
    world.time = SHRINK_AFTER;
    world.cars.forEach((car) => {
      car.speed = 0;
      car.def = { ...car.def, speed: 0 };
    });
    // The safe zone closes in from the edge; tiles outside it crumble and never grow back.
    run(world, 10);
    const edge = world.tiles.reduce((a, b) => (Math.hypot(a.x, a.z) > Math.hypot(b.x, b.z) ? a : b));
    const middle = tileAt(world, 0, 0)!;
    expect(edge.dead).toBe(true);
    expect(edge.state === "shaking" || edge.state === "dropping" || edge.state === "gone").toBe(true);
    expect(middle.dead).toBe(false);
    run(world, REGROW_TIME + 3);
    expect(edge.state).toBe("gone");
  });

  it("grows the holes back after a few seconds", () => {
    const world = testWorld([{ x: 0, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    const tile = tileAt(world, 0, 0)!;
    stepWorld(world, none);
    expect(tile.state).toBe("shaking");
    run(world, SHAKE_TIME + DROP_TIME + 0.1);
    expect(tile.state).toBe("gone");
    expect(standable(world, 0, 0)).toBe(false);
    run(world, REGROW_TIME);
    expect(tile.state).toBe("rising");
    run(world, RISE_TIME + 0.05);
    expect(tile.state).toBe("solid");
    expect(standable(world, 0, 0)).toBe(true);
  });
});

describe("cars", () => {
  it("speed up to their top speed by themselves and steer", () => {
    const world = testWorld([{ x: -20, z: 0, heading: 0 }, { x: 0, z: 20, heading: 0 }]);
    world.cars[0].speed = 0;
    run(world, 1.5);
    expect(world.cars[0].speed).toBeCloseTo(world.cars[0].def.speed, 5);
    expect(world.cars[0].heading).toBe(0);
    run(world, 0.4, new Map([[0, { steer: 1, jump: false }]]));
    expect(world.cars[0].heading).toBeGreaterThan(1);
  });

  it("fall through a hole and are out", () => {
    const world = testWorld([{ x: 0, z: 0, heading: 0 }, { x: -12, z: 12, heading: 0 }, { x: 12, z: -12, heading: Math.PI }]);
    const ahead = tileAt(world, 5, 0)!;
    ahead.state = "gone";
    let out = false;
    for (let i = 0; i < 300 && !out; i += 1) {
      stepWorld(world, none);
      out = world.events.some((event) => event.kind === "out" && event.car === 0);
    }
    expect(out).toBe(true);
    expect(world.cars[0].alive).toBe(false);
    expect(world.cars[0].place).toBe(3);
  });

  it("can jump over a hole", () => {
    const world = testWorld([{ x: -10, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    // A one-tile hole straight ahead (it spans about x = -1.7 to 1.7). Jump just before it.
    tileAt(world, 0, 0)!.state = "gone";
    for (let i = 0; i < 120 && world.cars[0].x < -2.6; i += 1) stepWorld(world, none);
    stepWorld(world, new Map([[0, { steer: 0, jump: true }]]));
    run(world, 1.2);
    expect(world.cars[0].falling).toBe(false);
    expect(world.cars[0].grounded).toBe(true);
    expect(world.cars[0].x).toBeGreaterThan(3);
  });

  it("can jump again as soon as they land, with no waiting", () => {
    const world = testWorld([{ x: -25, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    const jump = new Map([[0, { steer: 0, jump: true }]]);
    stepWorld(world, jump);
    while (!world.cars[0].grounded) stepWorld(world, none);
    stepWorld(world, jump);
    expect(world.cars[0].grounded).toBe(false);
    expect(world.cars[0].vy).toBeGreaterThan(10);
  });

  it("open their wings with a second press of jump, and glide further", () => {
    const airtime = (glide: boolean) => {
      const world = testWorld([{ x: -25, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
      stepWorld(world, new Map([[0, { steer: 0, jump: true }]]));
      // Let go, then press again near the top of the jump.
      run(world, 0.25);
      if (glide) {
        stepWorld(world, new Map([[0, { steer: 0, jump: true }]]));
        expect(world.cars[0].glide).toBeGreaterThan(0);
        expect(world.events.some((event) => event.kind === "glide")).toBe(true);
      }
      let time = 0.25;
      while (!world.cars[0].grounded && time < 5) {
        stepWorld(world, none);
        time += STEP;
      }
      return time;
    };
    expect(airtime(true)).toBeGreaterThan(airtime(false) + 0.6);
  });

  it("don't jump or glide again just from holding jump down", () => {
    const world = testWorld([{ x: -25, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    const hold = new Map([[0, { steer: 0, jump: true }]]);
    for (let i = 0; i < 30; i += 1) stepWorld(world, hold);
    expect(world.cars[0].glide).toBe(0);
    expect(world.cars[0].flown).toBe(false);
  });

  it("paint the tiles they drive over, and pick up coins", () => {
    const world = testWorld([{ x: -10, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    world.coins = [{ x: -6, z: 0, spin: 0, taken: false }];
    run(world, 0.6);
    expect(tileAt(world, -10, 0)!.owner).toBe(0);
    expect(world.cars[0].coins).toBe(1);
  });

  it("climb a jump ramp and fly off the top in an arc", () => {
    const world = testWorld([{ x: -20, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    world.ramps = [{ x: -8, z: 0, angle: 0, state: "standing", timer: 0 }];
    let launched = false;
    let peak = 0;
    let climbing = false;
    for (let i = 0; i < 180; i += 1) {
      stepWorld(world, none);
      const car = world.cars[0];
      if (car.grounded && car.y > 0.5) climbing = true;
      if (world.events.some((event) => event.kind === "ramp")) launched = true;
      peak = Math.max(peak, car.y);
    }
    expect(climbing).toBe(true);
    expect(launched).toBe(true);
    // Much higher than the ramp itself, and landed safely further on.
    expect(peak).toBeGreaterThan(RAMP_HEIGHT + 1.5);
    expect(world.cars[0].falling).toBe(false);
    expect(world.cars[0].x).toBeGreaterThan(5);
  });

  it("bounce off the tall side of a ramp", () => {
    const world = testWorld([{ x: -20, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    // A ramp facing back at the car: it meets the high end first.
    world.ramps = [{ x: -12, z: 0, angle: Math.PI, state: "standing", timer: 0 }];
    run(world, 1);
    expect(world.cars[0].x).toBeLessThan(-12 - RAMP_LENGTH / 2 + 0.5);
  });

  it("speed up with a speed boost, and slow back down after", () => {
    const world = testWorld([{ x: -62, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    const normal = world.cars[0].def.speed;
    world.pickups = [{ x: -60, z: 0, kind: "speed", spin: 0, taken: false }];
    run(world, 0.3);
    expect(world.events.length >= 0 && world.cars[0].boost).toBeGreaterThan(0);
    expect(world.cars[0].speed).toBeGreaterThan(normal * 1.3);
    run(world, BOOST_TIME + 1);
    expect(world.cars[0].speed).toBeCloseTo(normal, 1);
  });

  it("barely move when shielded, and shove others harder", () => {
    const shove = (shielded: boolean) => {
      const world = testWorld([{ x: -1.8, z: 0, heading: 0 }, { x: 0.3, z: 0, heading: Math.PI }]);
      world.cars[1].def = { ...world.cars[1].def, speed: 12 };
      world.cars[1].speed = 12;
      if (shielded) world.cars[0].shield = 3;
      stepWorld(world, none);
      return { self: Math.abs(world.cars[0].knockX), other: Math.abs(world.cars[1].knockX) };
    };
    const plain = shove(false);
    const shield = shove(true);
    expect(shield.self).toBeLessThan(plain.self * 0.5);
    expect(shield.other).toBeGreaterThan(plain.other);
  });

  it("pull in nearby coins with a magnet", () => {
    const world = testWorld([{ x: -20, z: 0, heading: 0 }, { x: -10, z: 18, heading: 0 }]);
    world.cars[0].magnet = 3;
    world.coins = [{ x: -20, z: 7, spin: 0, taken: false }];
    run(world, 0.8);
    expect(world.cars[0].coins).toBe(1);
  });

  it("rebound off each other in a crash, bouncing off the ground a little", () => {
    const world = testWorld([{ x: -1.9, z: 0, heading: 0 }, { x: 0.2, z: 0, heading: Math.PI, moving: true }]);
    stepWorld(world, none);
    const [a, b] = world.cars;
    // Each is thrown back the way it came, much faster than it is still driving forward.
    expect(a.knockX).toBeLessThan(-a.speed);
    expect(b.knockX).toBeGreaterThan(b.speed);
    expect(a.grounded || b.grounded).toBe(false);
    run(world, 0.6);
    expect(a.x).toBeLessThan(-1.9);
  });

  it("shove each other when they collide, and a heavy car shoves harder", () => {
    const shove = (attacker: string, victim: string) => {
      const world = testWorld([{ x: -1.8, z: 0, heading: 0, id: attacker }, { x: 0.3, z: 0, heading: Math.PI / 2, id: victim }]);
      stepWorld(world, none);
      expect(world.events.some((event) => event.kind === "ram")).toBe(true);
      expect(world.cars[1].lastHitBy).toBe(0);
      return world.cars[1].knockX;
    };
    const light = shove("pebble", "pebble");
    const heavy = shove("bigyellow", "pebble");
    expect(light).toBeGreaterThan(0);
    expect(heavy).toBeGreaterThan(light);
  });

  it("credits a knockout to the car that rammed someone off", () => {
    const world = testWorld([{ x: -1.8, z: 0, heading: 0, id: "stomp" }, { x: 0.3, z: 0, heading: Math.PI / 2 }, { x: -12, z: -12, heading: 0 }]);
    // A hole right next to the victim.
    for (const x of [3.5, 7]) for (const z of [0, 3, -3]) tileAt(world, x, z)!.state = "gone";
    run(world, 1.5, new Map([[1, { steer: 0, jump: false }]]));
    expect(world.cars[1].falling).toBe(true);
    expect(world.cars[0].knockouts).toBe(1);
  });
});

describe("a whole round", () => {
  function playRound(seed: number) {
    const random = seeded(seed);
    const world = newWorld(CARS[0], randomRivals(7, random), random);
    const brains = world.cars.map(() => newBrain(random));
    let steps = 0;
    while (world.winner === null && steps < 60 * 240) {
      const inputs = new Map<number, DriveInput>();
      for (const car of world.cars) inputs.set(car.id, computerDrive(world, car, brains[car.id], random));
      stepWorld(world, inputs);
      steps += 1;
    }
    return { world, brains, seconds: steps * STEP };
  }

  it("always ends with one winner and every car placed once", () => {
    for (const seed of [1, 2, 3]) {
      const { world, seconds } = playRound(seed);
      expect(world.winner).not.toBeNull();
      expect(seconds).toBeLessThan(200);
      const places = world.cars.map((car) => car.place).sort((a, b) => (a ?? 0) - (b ?? 0));
      expect(places).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(aliveCars(world).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("computer cars steer away from holes: sharp ones last much longer than a car that drives blind", () => {
    let smart = 0;
    let blind = 0;
    for (const seed of [4, 5, 6, 7]) {
      const random = seeded(seed);
      // Two cars alone on the arena: one thinks, one just drives on with a slight drift (and soon runs off the edge or into a hole).
      const world = newWorld(CARS[0], randomRivals(1, random), random);
      const brain = newBrain(random);
      brain.skill = 1;
      brain.aggression = 0;
      let smartTime = 0;
      let blindTime = 0;
      for (let i = 0; i < 60 * 40; i += 1) {
        const inputs = new Map<number, DriveInput>([
          [0, { steer: 0.08, jump: false }],
          [1, computerDrive(world, world.cars[1], brain, random)],
        ]);
        world.winner = null;
        stepWorld(world, inputs);
        if (!world.cars[0].falling) blindTime += STEP;
        if (!world.cars[1].falling) smartTime += STEP;
      }
      smart += smartTime;
      blind += blindTime;
    }
    expect(smart).toBeGreaterThan(blind * 1.5);
  });

  it("gives each computer car its own random skill", () => {
    const random = seeded(9);
    const skills = new Set(Array.from({ length: 8 }, () => newBrain(random).skill.toFixed(3)));
    expect(skills.size).toBe(8);
  });
});

it("pays more coins for a better finish and for knockouts", () => {
  expect(coinsFor(1, 0)).toBeGreaterThan(coinsFor(2, 0));
  expect(coinsFor(8, 2)).toBeGreaterThan(coinsFor(8, 0));
});

it("has a garage of distinct cars, one free", () => {
  expect(new Set(CARS.map((car) => car.id)).size).toBe(CARS.length);
  expect(CARS.filter((car) => car.price === 0)).toHaveLength(1);
  expect(hexKey(0, 0)).toBe("0,0");
});
