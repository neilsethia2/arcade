import { describe, expect, it } from "vitest";
import { newShoe } from "./blackjack/engine";
import { BlocksEngine } from "./blocks/engine";
import { newRun as newDinoRun, step as dinoStep } from "./dino/engine";
import { chooseLine, newGame as newDots } from "./dots/engine";
import { DIFFICULTIES, MinesweeperEngine } from "./minesweeper/engine";
import { newGame as newPacman, step as pacmanStep, type PacState } from "./pacman/engine";
import { SnakeEngine } from "./snake/engine";
import { makePuzzle } from "./sudoku/engine";
import { chooseMove, emptyBoard, play } from "./tictactoe/engine";
import { randomFleet } from "./battleship/engine";
import { newGame as newBlast } from "./blockblast/engine";
import { chooseColumn, drop as c4Drop, newGame as newC4 } from "./connect4/engine";
import { pickWord } from "./hangman/engine";
import { EVERYTHING } from "./hangman/words";
import { newMatch as newPong, step as pongStep } from "./pong/engine";
import { Predictor, computerMove } from "./rps/engine";
import { CARS } from "./survival/cars";
import { newWorld, randomRivals } from "./survival/engine";
import { newGame as makePinball, step as newPinballStep } from "./pinball/engine";
import { TABLES } from "./pinball/tables";
import { newGame as newStack } from "./stack/engine";
import { newGame as newHopper } from "./hopper/engine";
import { newRound as newGolf } from "./golf/engine";
import { newPoker, startHand } from "./poker/engine";
import { newGame as newFruit, throwWave } from "./fruit/engine";
import { loadLevel as loadEmber } from "./ember/engine";
import { newGame as newSwarm } from "./swarm/engine";
import { newGame as newNoodle } from "./noodle/engine";
import { newBrain, think } from "./brawler/ai";
import { newGame as newCab } from "./cab/engine";
import { newMatch as newBrawl, step as stepBrawl } from "./brawler/engine";
import { newGame as newDefenders, step as stepDefenders } from "./defenders/engine";
import { buildLevel as buildBricks, newGame as newBricks, serve as serveBricks } from "./bricks/engine";

/**
 * Every game must come out differently each time it is played. These
 * tests use the real random numbers the app uses (no fixed seed) and check
 * that many games in a row are not copies of each other.
 *
 * Each check allows for coincidence, but only by an amount so small that a
 * real repeat would be noticed: for example two identical Minesweeper
 * boards out of twenty has odds far below one in a trillion.
 */

const distinct = (values: string[]) => new Set(values).size;

describe("every game is different each time", () => {
  it("Tetris deals a different order of pieces in every new game", () => {
    const orders: string[] = [];
    for (let i = 0; i < 30; i++) {
      const game = new BlocksEngine();
      orders.push([game.active?.type, ...game.queue].join("").slice(0, 14));
    }
    // Only six pieces are visible and there are 5,040 ways to deal six from a bag of seven, so an
    // odd match can happen by chance. Nearly all must differ.
    expect(distinct(orders)).toBeGreaterThanOrEqual(27);
  });

  it("Tetris deals a different order again after restarting", () => {
    const game = new BlocksEngine();
    const orders: string[] = [];
    for (let i = 0; i < 30; i++) {
      orders.push([game.active?.type, ...game.queue].join("").slice(0, 14));
      game.reset();
    }
    // Only the first six pieces are visible, and there are 5,040 ways to deal six from a bag of seven,
    // so two restarts can now and then match by chance. Nearly all of them must differ.
    expect(distinct(orders)).toBeGreaterThanOrEqual(27);
  });

  it("Minesweeper lays the mines differently in every game, even with the same first click", () => {
    for (const settings of Object.values(DIFFICULTIES)) {
      const layouts: string[] = [];
      for (let i = 0; i < 20; i++) {
        const game = new MinesweeperEngine(settings);
        game.reveal(4, 4);
        layouts.push(game.cells.map((cell) => (cell.mine ? "*" : ".")).join(""));
      }
      expect(distinct(layouts)).toBe(20);
    }
  });

  it("Minesweeper lays new mines after New game", () => {
    const game = new MinesweeperEngine(DIFFICULTIES.intermediate);
    const layouts: string[] = [];
    for (let i = 0; i < 20; i++) {
      game.reset();
      game.reveal(8, 8);
      layouts.push(game.cells.map((cell) => (cell.mine ? "*" : ".")).join(""));
    }
    expect(distinct(layouts)).toBe(20);
  });

  it("Snake puts the apples in different places in every game", () => {
    const routes: string[] = [];
    for (let i = 0; i < 20; i++) {
      const game = new SnakeEngine();
      const spots: string[] = [];
      // Record where the first five apples appear by eating each one on the spot.
      for (let apple = 0; apple < 5; apple++) {
        spots.push(`${game.food.x},${game.food.y}`);
        game.snake[0] = { ...game.food };
        // Move the food elsewhere the same way the game does after a meal.
        (game as unknown as { placeFood(): void }).placeFood();
      }
      routes.push(spots.join(" "));
    }
    expect(distinct(routes)).toBe(20);
  });

  it("the Tic Tac Toe computer opens differently from game to game on every level", () => {
    for (const level of ["easy", "medium", "hard"] as const) {
      const openings = new Set<number>();
      for (let i = 0; i < 60; i++) openings.add(chooseMove(emptyBoard(), "X", level));
      expect(openings.size).toBeGreaterThanOrEqual(4);
    }
  });

  it("the hard Tic Tac Toe computer varies its replies too, not just its openings", () => {
    const board = play(emptyBoard(), 4, "X");
    const replies = new Set<number>();
    for (let i = 0; i < 60; i++) replies.add(chooseMove(board, "O", "hard"));
    // After X takes the centre, all four corners are equally good for O.
    expect([...replies].sort()).toEqual([0, 2, 6, 8]);
  });
});

// ---------- The new games ----------


describe("the new games start differently every time", () => {
  it("Blackjack shuffles a different shoe each time", () => {
    const orders = new Set<string>();
    for (let i = 0; i < 20; i += 1) orders.add(newShoe().slice(0, 20).map((card) => card.rank + card.suit[0]).join(""));
    expect(orders.size).toBe(20);
  });

  it("Sudoku sets a different puzzle each time", () => {
    const puzzles = new Set<string>();
    for (let i = 0; i < 6; i += 1) puzzles.add(makePuzzle("easy").puzzle.join(""));
    expect(puzzles.size).toBe(6);
  });

  it("Dino sends a different run of obstacles each time", () => {
    const runs = new Set<string>();
    for (let i = 0; i < 6; i += 1) {
      let game = { ...newDinoRun(), phase: "running" as const, speed: 9 };
      const seen: string[] = [];
      for (let t = 0; t < 900; t += 1) {
        game = { ...dinoStep(game, { jump: false, duck: false }), phase: "running" };
        const last = game.obstacles.at(-1);
        const tag = last ? `${last.kind}${last.count}:${last.gap}` : "";
        if (tag && seen.at(-1) !== tag) seen.push(tag);
      }
      runs.add(seen.join("|"));
    }
    expect(runs.size).toBe(6);
  });

  it("the Dots and Boxes computer opens differently each game", () => {
    const openings = new Set<string>();
    for (let i = 0; i < 12; i += 1) {
      const game = newDots(5, 5, 2);
      openings.add(String(chooseLine(game, "hard")));
    }
    expect(openings.size).toBeGreaterThan(4);
  });

  it("frightened Pac-Man chasers wander differently each time", () => {
    const endings = new Set<string>();
    for (let i = 0; i < 5; i += 1) {
      const base = newPacman();
      let game: PacState = {
        ...base,
        phase: "playing",
        frightSteps: 400,
        chasers: base.chasers.map((chaser) => ({ ...chaser, state: "frightened" as const, x: 6 * 8 + 4, y: 8 * 8 + 4 })),
      };
      for (let t = 0; t < 240; t += 1) game = pacmanStep(game, { dir: null });
      endings.add(game.chasers.map((chaser) => `${Math.round(chaser.x)},${Math.round(chaser.y)}`).join("|"));
    }
    expect(endings.size).toBeGreaterThan(2);
  });

  it("Rock Paper Scissors: the computer's throws vary from match to match", () => {
    const runs: string[] = [];
    for (let i = 0; i < 20; i++) {
      const predictor = new Predictor();
      runs.push(Array.from({ length: 12 }, () => computerMove("easy", predictor).move[0]).join(""));
    }
    expect(distinct(runs)).toBe(20);
  });

  it("Hangman picks a different run of words each time", () => {
    const runs: string[] = [];
    for (let i = 0; i < 20; i++) {
      const recent: string[] = [];
      for (let w = 0; w < 4; w++) recent.push(pickWord(EVERYTHING.words, recent));
      runs.push(recent.join(","));
    }
    expect(distinct(runs)).toBe(20);
  });

  it("Connect 4: the computer doesn't play the same game every time", () => {
    const games: string[] = [];
    for (let i = 0; i < 12; i++) {
      let game = newC4(1);
      const moves: number[] = [];
      for (let m = 0; m < 8 && game.winner === null; m++) {
        const col = chooseColumn(game, "easy");
        moves.push(col);
        game = c4Drop(game, col);
      }
      games.push(moves.join(""));
    }
    expect(distinct(games)).toBeGreaterThanOrEqual(11);
  });

  it("Battleship hides the computer's fleet somewhere new each game", () => {
    const fleets = Array.from({ length: 20 }, () => JSON.stringify(randomFleet()));
    expect(distinct(fleets)).toBe(20);
  });

  it("Block Blast deals different pieces each game", () => {
    const trays = Array.from({ length: 20 }, () =>
      newBlast()
        .tray.map((piece) => `${piece?.id}${piece?.color}`)
        .join(","),
    );
    expect(distinct(trays)).toBeGreaterThanOrEqual(19);
  });

  it("Pong serves in a different direction and angle each match", () => {
    const serves: string[] = [];
    for (let i = 0; i < 20; i++) {
      let match = newPong();
      while (match.serveIn > 0) match = pongStep(match, 0, 0).state;
      serves.push(`${match.ball.y.toFixed(3)}${match.ball.vy.toFixed(3)}${Math.sign(match.ball.vx)}`);
    }
    expect(distinct(serves)).toBe(20);
  });

  it("Survival Race builds a different arena, grid and set of rivals each round", () => {
    const rounds = Array.from({ length: 20 }, () => {
      const world = newWorld(CARS[0], randomRivals(7));
      return world.tiles.map((tile) => tile.shade).join("") + world.cars.map((car) => `${car.def.id}${car.paint}${car.heading.toFixed(3)}`).join("");
    });
    expect(distinct(rounds)).toBe(20);
  });

  it("Pinball starts on a different mission and skill-shot lane, and no two plunges play out the same", () => {
    const starts: string[] = [];
    const paths: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { table, rules } = TABLES[i % TABLES.length];
      const game = makePinball(table, rules);
      starts.push(`${table.id}${JSON.stringify(game.state)}${game.skillLane}`);
      for (let t = 0; t < 120; t++) newPinballStep(game, { left: false, right: false, plunger: true });
      for (let t = 0; t < 240; t++) newPinballStep(game, { left: false, right: false, plunger: false });
      const ball = game.balls[0];
      paths.push(ball ? `${ball.x.toFixed(3)},${ball.y.toFixed(3)}` : "drained");
    }
    expect(distinct(starts)).toBeGreaterThanOrEqual(6);
    expect(distinct(paths)).toBeGreaterThanOrEqual(18);
  });

  it("Stack Tower starts in a different colour and slide direction each game", () => {
    const starts = Array.from({ length: 20 }, () => {
      const state = newStack();
      return `${state.hue}${state.moving!.axis}${state.moving!.direction}`;
    });
    expect(distinct(starts)).toBeGreaterThanOrEqual(15);
  });

  it("Brick Breaker serves from a different spot and angle each time", () => {
    const serves = Array.from({ length: 20 }, () => {
      const state = newBricks();
      serveBricks(state);
      return `${state.balls[0].x.toFixed(3)}${state.balls[0].vx.toFixed(3)}`;
    });
    expect(distinct(serves)).toBe(20);
  });

  it("Brick Breaker builds levels 2 to 10 differently each game", () => {
    const games = Array.from({ length: 20 }, () =>
      [2, 5, 9]
        .map((level) => buildBricks(level).bricks.map((brick) => `${brick.row}${brick.col}${brick.kind[0]}`).join(""))
        .join("|"),
    );
    expect(distinct(games)).toBe(20);
  });

  it("Texas Hold'em shuffles a new deck and seats different opponents each game", () => {
    const deals = Array.from({ length: 20 }, () => {
      const state = newPoker(4, "You");
      startHand(state);
      return state.seats.map((seat) => seat.name + seat.cards.map((card) => card.rank + card.suit).join("")).join(",");
    });
    expect(distinct(deals)).toBe(20);
  });

  it("Fruit Slicer throws a different wave each game", () => {
    const waves = Array.from({ length: 20 }, () => {
      const state = newFruit("classic");
      throwWave(state);
      return state.flying.map((fruit) => `${fruit.kind}${fruit.x.toFixed(1)}`).join(",");
    });
    expect(distinct(waves)).toBe(20);
  });

  it("Road Hopper lays out a different road, river and railway strip each game", () => {
    const strips = Array.from({ length: 20 }, () => {
      const state = newHopper();
      return [...state.rows.values()].map((row) => row.kind[0] + row.trees.join("") + row.movers.map((m) => m.x.toFixed(1)).join("")).join("|");
    });
    expect(distinct(strips)).toBe(20);
  });

  it("Mini Golf starts the windmill and sliding bars at a different point each round", () => {
    expect(distinct(Array.from({ length: 20 }, () => newGolf().time.toFixed(4)))).toBe(20);
  });

  it("Sky Defenders drops bombs and sends the mystery ship differently each game", () => {
    const games = Array.from({ length: 20 }, () => {
      const state = newDefenders();
      const bombs: string[] = [];
      for (let frame = 0; frame < 900; frame += 1) {
        stepDefenders(state, 0);
        for (const bomb of state.bombs) if (bomb.y < 150) bombs.push(`${Math.round(bomb.x)}${bomb.kind}`);
      }
      return `${state.mysteryIn}|${[...new Set(bombs)].join(",")}`;
    });
    expect(distinct(games)).toBe(20);
  });

  it("Ember and Tide lays each room out either way round", () => {
    const ways = new Set(Array.from({ length: 20 }, () => loadEmber(0, Math.random).mirrored));
    expect(ways.size).toBe(2);
  });

  it("Swarm Strike flies its groups in along different paths and orders each game", () => {
    const games = Array.from({ length: 20 }, () => newSwarm().enemies.map((enemy) => `${enemy.kind[0]}${enemy.col}${enemy.row}${Math.round(enemy.path[3].x)}`).join(""));
    expect(distinct(games)).toBe(20);
  });

  it("Noodle Arena places the food and the computer noodles (and their skill) differently each game", () => {
    const games = Array.from({ length: 20 }, () => {
      const state = newNoodle();
      return state.worms.map((worm) => `${worm.name}${worm.head.x.toFixed(1)}${worm.skill.toFixed(3)}`).join("") + state.pellets[0].x.toFixed(2);
    });
    expect(distinct(games)).toBe(20);
  });
  it("Street Brawler's computer fighters fight differently each match", () => {
    const games = Array.from({ length: 12 }, () => {
      const state = newBrawl();
      const brains = [newBrain(5), newBrain(5)];
      for (let i = 0; i < 900; i += 1) stepBrawl(state, [think(state, 0, brains[0], Math.random), think(state, 1, brains[1], Math.random)]);
      return state.fighters.map((f) => `${f.health}:${Math.round(f.x)}`).join("|");
    });
    expect(distinct(games)).toBeGreaterThanOrEqual(11);
  });
  it("Rush Hour Cab lays out a new city, landmarks, ramps and passengers each game", () => {
    const games = Array.from({ length: 12 }, () => {
      const state = newCab();
      return state.blocks.map((b) => b.kind[0] + b.buildings.length).join("") + state.landmarks.map((l) => `${l.name}${l.block.i}${l.block.j}`).join() + state.ramps.map((r) => `${r.x}${r.z}`).join();
    });
    expect(distinct(games)).toBe(12);
  });
});
