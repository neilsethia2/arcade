import { useCallback, useRef, useState } from "react";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { drawText } from "../pixel/font";
import { PixelScreen, useFixedSteps, type PixelScreenHandle } from "../pixel/PixelScreen";
import { drawSprite as drawSpriteRaw, sprite, type Palette, type Sprite } from "../pixel/sprite";
import { Overlay, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import { HEIGHT, PLAYER_Y, WIDTH, accuracy, fire, newGame, step, type Enemy, type SwarmState } from "./engine";
import "./swarm.css";

/**
 * Swarm Strike on a starry arcade screen. The drones, mantas, commanders
 * and your fighter are original pixel designs; a commander's tractor beam
 * is a shimmering blue cone, and a captured ship rides above its captor.
 */

const drawSprite = (ctx: CanvasRenderingContext2D, source: Sprite, palette: Palette, x: number, y: number) => drawSpriteRaw(ctx, source, palette, Math.round(x), Math.round(y));

const SHIP = sprite([
  "......w......",
  "......w......",
  ".....www.....",
  ".....wbw.....",
  "..r..www..r..",
  "..r.wwwww.r..",
  "..wwwwrwwww..",
  ".wwwwrrrwwww.",
  "ww.wwwwwww.ww",
  "w...ww.ww...w",
  "w....w.w....w",
]);
const DRONE = [
  sprite(["..b.....b..", "...b...b...", "bb.yyyyy.bb", "bbbyryryybb", "bb.yyyyy.bb", "...yyyyy...", "....yyy....", ".....y....."]),
  sprite([".b.......b.", "..b.....b..", "...yyyyy...", "bbbyryryybb", "bbbyyyyybbb", "b..yyyyy..b", "....yyy....", ".....y....."]),
];
const MANTA = [
  sprite(["w.........w", "ww.rrrrr.ww", "wwwrwrwrwww", ".wwrrrrrww.", "..wrrrrrw..", "...rrrrr...", "....r.r....", "...r...r..."]),
  sprite(["...........", "w..rrrrr..w", "wwwrwrwrwww", "wwwrrrrrwww", ".wwrrrrrww.", "...rrrrr...", "....r.r....", "....r.r...."]),
];
const COMMANDER = [
  sprite(["..a.....a..", "...a...a...", "..ggggggg..", ".gggygyggg.", "ggggggggggg", "gg.ggggg.gg", "g..g.g.g..g", "...g...g..."]),
  sprite(["...a...a...", "..a.....a..", "..ggggggg..", ".gggygyggg.", "ggggggggggg", "g.ggggggg.g", "...g.g.g...", "..g.....g.."]),
];
const BOOM = [
  sprite(["....y....", "..y...y..", "....r....", ".y.rrr.y.", "y.rrwrr.y", ".y.rrr.y.", "....r....", "..y...y..", "....y...."]),
  sprite(["y...y...y", ".........", "..r...r..", ".........", "y...w...y", ".........", "..r...r..", ".........", "y...y...y"]),
];

type Phase = "ready" | "playing" | "over";

interface Look {
  background: string;
  stars: string[];
  text: string;
  accent: string;
  commanderHit: string;
}

const LOOKS: Record<string, Look> = {
  arcade: { background: "#000000", stars: ["#ffffff", "#ff5a5a", "#5af0ff", "#ffe23f", "#8aff5a"], text: "#ffffff", accent: "#ff3048", commanderHit: "#a05aff" },
  deep: { background: "#060818", stars: ["#8fb8ff", "#c8a0ff", "#ffffff"], text: "#e6ebff", accent: "#35f2ff", commanderHit: "#ff7ad8" },
};

export function SwarmGame() {
  const skin = useSkin("swarm");
  const look = LOOKS[skin] ?? LOOKS.arcade;
  const screen = useRef<PixelScreenHandle | null>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [final, setFinal] = useState<{ score: number; stage: number; accuracy: number; best: boolean } | null>(null);
  const game = useRef<SwarmState>(newGame());
  const keys = useRef({ left: false, right: false, fire: false, held: false, cooldown: 0 });
  const booms = useRef<Array<{ x: number; y: number; life: number; points?: number }>>([]);
  const banner = useRef<{ lines: string[]; life: number } | null>(null);
  const stars = useRef(Array.from({ length: 70 }, () => ({ x: Math.random() * WIDTH, y: Math.random() * HEIGHT, speed: 0.3 + Math.random() * 1.2, colour: Math.floor(Math.random() * 5) })));

  const begin = useCallback(() => {
    game.current = newGame();
    booms.current = [];
    banner.current = null;
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("swarm");
    playSound("arcadeStart");
  }, []);

  useEscape(
    useCallback(() => {
      if (phase === "playing") {
        setPaused((value) => !value);
        return true;
      }
      return false;
    }, [phase]),
  );
  useLookAway(() => phase === "playing" && setPaused(true));

  useKeys(
    (event) => {
      const key = event.key;
      if (key === "ArrowLeft" || key === "a" || key === "A") keys.current.left = true;
      else if (key === "ArrowRight" || key === "d" || key === "D") keys.current.right = true;
      else if (key === " " || key === "ArrowUp") {
        if (event.repeat) return;
        if (phase !== "playing") begin();
        else {
          keys.current.fire = true;
          keys.current.held = true;
        }
      } else if (key === "Enter" && phase !== "playing") begin();
      else if ((key === "p" || key === "P") && phase === "playing") setPaused((value) => !value);
    },
    (event) => {
      const key = event.key;
      if (key === "ArrowLeft" || key === "a" || key === "A") keys.current.left = false;
      if (key === "ArrowRight" || key === "d" || key === "D") keys.current.right = false;
      if (key === " " || key === "ArrowUp") keys.current.held = false;
    },
  );

  const tick = () => {
    const state = game.current;
    // A fresh press fires straight away; holding the key keeps firing as fast as the two-shot limit allows.
    const k = keys.current;
    if (k.cooldown > 0) k.cooldown -= 1;
    if (k.fire || (k.held && k.cooldown <= 0)) {
      k.fire = false;
      if (fire(state).length) {
        playSound("pongPaddle");
        k.cooldown = 10;
      }
    }
    const move = (keys.current.right ? 1 : 0) - (keys.current.left ? 1 : 0);
    for (const event of step(state, move)) {
      switch (event.kind) {
        case "hit":
          playSound(event.enemy === "commander" ? "boom" : "crash");
          booms.current.push({ x: event.x, y: event.y, life: 24, points: event.diving && event.points >= 150 ? event.points : undefined });
          break;
        case "damage":
          playSound("pbRubber");
          break;
        case "dive":
          playSound("pbOrbit");
          break;
        case "beam":
          playSound("pbWarning");
          break;
        case "captured":
          playSound("pbTilt");
          banner.current = { lines: ["FIGHTER CAPTURED"], life: 150 };
          break;
        case "rescued":
          playSound("pbJackpot");
          banner.current = { lines: ["DUAL FIGHTER!"], life: 90 };
          break;
        case "playerHit":
          playSound("boom");
          booms.current.push({ x: state.playerX, y: PLAYER_Y, life: 40 });
          break;
        case "extra":
          playSound("extraLife");
          break;
        case "stage":
          playSound("levelUp");
          banner.current = { lines: event.challenge ? ["CHALLENGING STAGE"] : [`STAGE ${event.stage}`], life: 90 };
          break;
        case "challengeDone":
          playSound(event.hits === 40 ? "pbJackpot" : "milestone");
          banner.current = { lines: ["NUMBER OF HITS", `${event.hits}`, event.hits === 40 ? "PERFECT! 10000" : `BONUS ${event.bonus}`], life: 150 };
          break;
        case "over": {
          const best = submitScore("swarm", "score", state.score);
          window.setTimeout(() => playSound(best ? "win" : "lose"), 300);
          setFinal({ score: state.score, stage: state.stage, accuracy: accuracy(state), best });
          setPhase("over");
          break;
        }
        default:
      }
    }
    for (const boom of booms.current) boom.life -= 1;
    booms.current = booms.current.filter((boom) => boom.life > 0);
    if (banner.current && --banner.current.life <= 0) banner.current = null;
  };

  const drawEnemy = (ctx: CanvasRenderingContext2D, enemy: Enemy, flap: number) => {
    const frames = enemy.kind === "drone" ? DRONE : enemy.kind === "manta" ? MANTA : COMMANDER;
    const palette: Palette = {
      b: "#2f7aff",
      y: "#ffd23f",
      r: "#ff3048",
      w: "#f4f4f4",
      a: "#ffffff",
      g: enemy.kind === "commander" && enemy.hp < 2 ? look.commanderHit : "#3acf5a",
    };
    const source = frames[flap];
    drawSprite(ctx, source, palette, enemy.x - source.width / 2, enemy.y - source.height / 2);
    // A captured fighter rides above its commander, tinted red.
    if (enemy.captive) drawSprite(ctx, SHIP, { w: "#ff5a5a", r: "#ffd23f", b: "#ffffff" }, enemy.x - 6, enemy.y - 20);
  };

  const draw = (now: number) => {
    const ctx = screen.current?.context();
    if (!ctx) return;
    const state = game.current;
    ctx.fillStyle = look.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    // Stars scroll down, twinkling.
    for (const star of stars.current) {
      if (phase === "playing" && !paused) star.y = (star.y + star.speed) % HEIGHT;
      if (Math.floor(now / 200 + star.x) % 4 === 0) continue;
      ctx.fillStyle = look.stars[star.colour % look.stars.length];
      ctx.fillRect(Math.round(star.x), Math.round(star.y), 1, 1);
    }
    const flap = Math.floor(now / 350) % 2;

    // Tractor beams.
    for (const enemy of state.enemies) {
      if (enemy.state !== "beaming" || enemy.timer > 190) continue;
      const open = Math.min(1, (200 - enemy.timer) / 30) * (enemy.timer < 30 ? enemy.timer / 30 : 1);
      for (let y = enemy.y + 8; y < PLAYER_Y + 10; y += 3) {
        const spread = ((y - enemy.y) / (PLAYER_Y - enemy.y)) * 22 * open;
        ctx.fillStyle = Math.floor((y + now / 30) / 3) % 2 ? "rgba(90,180,255,0.85)" : "rgba(170,230,255,0.6)";
        ctx.fillRect(Math.round(enemy.x - spread), Math.round(y), Math.round(spread * 2), 2);
      }
    }

    for (const enemy of state.enemies) {
      if (enemy.state === "gone" || enemy.state === "waiting") continue;
      drawEnemy(ctx, enemy, flap);
    }

    // The player's fighter(s), being pulled up if captured.
    if (state.dead === 0) {
      const lift = state.capturing ? Math.min(1, state.capturing.t / 90) : 0;
      const captor = state.capturing ? state.enemies.find((e) => e.id === state.capturing!.enemy) : null;
      const y = PLAYER_Y - 6 - (captor ? (PLAYER_Y - captor.y - 20) * lift : 0);
      const spin = state.capturing && Math.floor(now / 80) % 2;
      const palette = { w: spin ? "#ff5a5a" : "#f4f4f4", r: "#ff3048", b: "#2f7aff" };
      if (state.dual) {
        drawSprite(ctx, SHIP, palette, state.playerX - 14, y);
        drawSprite(ctx, SHIP, palette, state.playerX + 2, y);
      } else drawSprite(ctx, SHIP, palette, state.playerX - 6, y);
    }
    if (state.rescue) drawSprite(ctx, SHIP, { w: "#f4f4f4", r: "#ff3048", b: "#2f7aff" }, state.rescue.x - 6, state.rescue.y - 6);

    ctx.fillStyle = "#ffffff";
    for (const shot of state.shots) ctx.fillRect(Math.round(shot.x), Math.round(shot.y), 1, 5);
    ctx.fillStyle = "#ff3048";
    for (const bomb of state.bombs) ctx.fillRect(Math.round(bomb.x) - 1, Math.round(bomb.y), 2, 4);

    for (const boom of booms.current) {
      if (boom.points && boom.life < 16) drawText(ctx, String(boom.points), boom.x, boom.y - 3, "#5af0ff", 1, "center");
      else drawSprite(ctx, BOOM[boom.life > 12 ? 0 : 1], { y: "#ffd23f", r: "#ff3048", w: "#ffffff" }, boom.x - 4, boom.y - 4);
    }

    // Score, high score, ships left and stage badges.
    drawText(ctx, "1UP", 16, 2, look.accent);
    drawText(ctx, String(state.score).padStart(6, " "), 8, 11, look.text);
    drawText(ctx, "HIGH SCORE", WIDTH / 2, 2, look.accent, 1, "center");
    drawText(ctx, String(Math.max(myBest("swarm", "score") ?? 0, state.score)), WIDTH / 2, 11, look.text, 1, "center");
    for (let i = 0; i < Math.min(6, state.lives - (state.dead > 0 ? 0 : 1)); i += 1) drawSprite(ctx, SHIP, { w: "#f4f4f4", r: "#ff3048", b: "#2f7aff" }, 4 + i * 15, HEIGHT - 13);
    const badges = state.stage;
    for (let i = 0; i < Math.min(8, badges); i += 1) {
      const x = WIDTH - 8 - i * 7;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, HEIGHT - 13, 1, 11);
      ctx.fillStyle = i % 5 === 4 ? "#ffd23f" : "#ff3048";
      ctx.fillRect(x + 1, HEIGHT - 13, 4, 4);
    }

    if (banner.current) {
      banner.current.lines.forEach((line, i) => drawText(ctx, line, WIDTH / 2, 130 + i * 14, i === 0 ? "#5af0ff" : look.text, 1, "center"));
    } else if (state.stageIn > 0 && phase === "playing") {
      drawText(ctx, state.challenge ? "CHALLENGING STAGE" : `STAGE ${state.stage}`, WIDTH / 2, 140, "#5af0ff", 1, "center");
    }
    if (state.dead > 40 && state.lives > 0 && phase === "playing") drawText(ctx, "READY", WIDTH / 2, 160, look.accent, 1, "center");
  };

  useFixedSteps(phase === "playing" && !paused, tick, draw);

  return (
    <div className="swarm" data-phase={paused ? "paused" : phase}>
      <PixelScreen ref={screen} width={WIDTH} height={HEIGHT} step={1} reserveHeight={60} className="swarm__screen">
        {phase === "ready" && (
          <div className="swarm__message">
            <p className="swarm__title">GALAGA</p>
            <p className="swarm__table">Shoot a commander while it dives with your captured ship, and get it back as a dual fighter.</p>
            <p className="swarm__blink">Press Space</p>
          </div>
        )}
        {paused && phase === "playing" && (
          <div className="swarm__message">
            <p className="swarm__blink">Paused</p>
          </div>
        )}
        {phase === "over" && final && (
          <Overlay
            title={final.best ? "New high score!" : "Game over"}
            stats={[
              { label: "Score", value: final.score, highlight: final.best },
              { label: "Stage", value: final.stage },
              { label: "Hit ratio", value: `${final.accuracy}%` },
            ]}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </PixelScreen>
      <p className="swarm__hint">← → to move, Space to fire (hold it to keep firing). Watch out for the commanders' blue beams.</p>
    </div>
  );
}
