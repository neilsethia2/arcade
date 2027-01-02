import { useCallback, useRef, useState } from "react";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { drawText } from "../pixel/font";
import { PixelScreen, useFixedSteps, type PixelScreenHandle } from "../pixel/PixelScreen";
import { drawSprite as drawSpriteRaw, sprite, type Palette, type Sprite } from "../pixel/sprite";
import { Overlay, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import {
  ALIEN_W,
  CANNON_W,
  CANNON_Y,
  GROUND_Y,
  HEIGHT,
  SHIELD_H,
  SHIELD_W,
  SHIELD_XS,
  SHIELD_Y,
  TWIST_NAMES,
  WIDTH,
  alienBox,
  fire,
  newGame,
  step,
  type DefendersState,
} from "./engine";
import "./defenders.css";

/**
 * Sky Defenders on a black-and-white arcade screen with coloured bands, as
 * the 1978 cabinets did with strips of coloured film. The aliens, cannon and
 * mystery ship are original pixel designs.
 */

/** Sprites snapped to whole pixels, so moving things stay crisp. */
const drawSprite = (ctx: CanvasRenderingContext2D, source: Sprite, palette: Palette, x: number, y: number) => drawSpriteRaw(ctx, source, palette, Math.round(x), Math.round(y));

const JELLY = [
  sprite(["....aaaa....", "..aaaaaaaa..", ".aa.aaaa.aa.", ".aaaaaaaaaa.", "..aa.aa.aa..", ".a..a..a..a.", "a..a....a..a", "............"]),
  sprite(["....aaaa....", "..aaaaaaaa..", ".aa.aaaa.aa.", ".aaaaaaaaaa.", "..aa.aa.aa..", "..a.a..a.a..", "..a..aa..a..", "............"]),
];
const BEETLE = [
  sprite(["...aaaaaa...", ".aaaaaaaaaa.", "aa.aaaaaa.aa", "aaaaa..aaaaa", ".aaaaaaaaaa.", "..a.a..a.a..", ".a..a..a..a.", "............"]),
  sprite(["...aaaaaa...", ".aaaaaaaaaa.", "aa.aaaaaa.aa", "aaaaa..aaaaa", ".aaaaaaaaaa.", "..a.a..a.a..", "..a..aa..a..", "............"]),
];
const ORBOT = [
  sprite([".....aa.....", "...aaaaaa...", ".aaaaaaaaaa.", "aa.aa..aa.aa", "aaaaaaaaaaaa", "...aa..aa...", "..aa....aa..", ".aa......aa."]),
  sprite([".....aa.....", "...aaaaaa...", ".aaaaaaaaaa.", "aa.aa..aa.aa", "aaaaaaaaaaaa", "..aa....aa..", "...aa..aa...", "...a....a..."]),
];
const CANNON = sprite(["......a......", ".....aaa.....", "....aaaaa....", "...aa.a.aa...", "..aaaaaaaaa..", ".aaa.aaa.aaa.", "aaaaaaaaaaaaa", "aa.........aa"]);
const MYSTERY = sprite([".......aa.......", ".....aaaaaa.....", "...aaaaaaaaaa...", ".aa.aa.aa.aa.aa.", "aaaaaaaaaaaaaaaa", "..aaa......aaa..", "................"]);
const BURST = sprite(["a...a..a...a", ".a..a..a..a.", "..a......a..", "aa........aa", "..a......a..", ".a..a..a..a.", "a...a..a...a", "............"]);
const BOMBS = [
  [sprite([".a.", "a..", ".a.", "..a"]), sprite(["a..", ".a.", "..a", ".a."])],
  [sprite([".a.", ".a.", ".a.", "aaa"]), sprite(["aaa", ".a.", ".a.", ".a."])],
  [sprite(["a.a", ".a.", "a.a", ".a."]), sprite([".a.", "a.a", ".a.", "a.a"])],
];
const ROW_SPRITES = [JELLY, BEETLE, BEETLE, ORBOT, ORBOT];

type Phase = "ready" | "playing" | "over";

interface Look {
  background: string;
  ink: string;
  /** Colour of the band at the top, and the band at the bottom. */
  top: string;
  bottom: string;
  rows: string[];
}

const LOOKS: Record<string, Look> = {
  arcade: { background: "#000000", ink: "#f2f2f2", top: "#ff3b3b", bottom: "#3dff5a", rows: ["#f2f2f2", "#f2f2f2", "#f2f2f2", "#f2f2f2", "#f2f2f2"] },
  neon: { background: "#05061a", ink: "#e6ebff", top: "#ff4fd8", bottom: "#35f2ff", rows: ["#ff4fd8", "#ffd23f", "#ffd23f", "#35f2ff", "#35f2ff"] },
};

export function DefendersGame() {
  const skin = useSkin("defenders");
  const look = LOOKS[skin] ?? LOOKS.arcade;
  const screen = useRef<PixelScreenHandle | null>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [final, setFinal] = useState<{ score: number; best: boolean } | null>(null);
  const game = useRef<DefendersState>(newGame());
  const keys = useRef({ left: false, right: false, fire: false });
  const bursts = useRef<Array<{ x: number; y: number; life: number; text?: string }>>([]);

  const begin = useCallback(() => {
    game.current = newGame();
    bursts.current = [];
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("defenders");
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
        else keys.current.fire = true;
      } else if (key === "Enter" && phase !== "playing") begin();
      else if ((key === "p" || key === "P") && phase === "playing") setPaused((value) => !value);
    },
    (event) => {
      const key = event.key;
      if (key === "ArrowLeft" || key === "a" || key === "A") keys.current.left = false;
      if (key === "ArrowRight" || key === "d" || key === "D") keys.current.right = false;
    },
  );

  const tick = () => {
    const state = game.current;
    if (keys.current.fire) {
      keys.current.fire = false;
      if (fire(state).length) playSound("pongPaddle");
    }
    const move = (keys.current.right ? 1 : 0) - (keys.current.left ? 1 : 0);
    for (const event of step(state, move)) {
      switch (event.kind) {
        case "step":
          playSound(event.note % 2 ? "chompA" : "chompB");
          break;
        case "alien":
          playSound("crash");
          bursts.current.push({ x: event.x, y: event.y, life: 14 });
          break;
        case "mystery":
          playSound("eatChaser");
          bursts.current.push({ x: event.x, y: 40, life: 60, text: String(event.points) });
          break;
        case "cannonHit":
          playSound("boom");
          break;
        case "extraLife":
          playSound("extraLife");
          break;
        case "wave":
          playSound("levelUp");
          break;
        case "armour":
          playSound("pbRubber");
          bursts.current.push({ x: event.x, y: event.y, life: 6 });
          break;
        case "over": {
          const best = submitScore("defenders", "score", state.score);
          window.setTimeout(() => playSound(best ? "win" : "lose"), 300);
          setFinal({ score: state.score, best });
          setPhase("over");
          break;
        }
        default:
      }
    }
    for (const burst of bursts.current) burst.life -= 1;
    bursts.current = bursts.current.filter((burst) => burst.life > 0);
  };

  /** The coloured film strips: red across the top, green across the bottom, as on the 1978 cabinet. */
  const tint = (y: number, fallback: string) => (y < 48 ? look.top : y >= 180 ? look.bottom : fallback);

  const draw = (now: number) => {
    const ctx = screen.current?.context();
    if (!ctx) return;
    const state = game.current;
    ctx.fillStyle = look.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    drawText(ctx, "SCORE", 12, 6, look.ink);
    drawText(ctx, String(state.score).padStart(4, "0"), 12, 16, look.ink);
    drawText(ctx, "HI-SCORE", WIDTH / 2, 6, look.ink, 1, "center");
    drawText(ctx, String(Math.max(myBest("defenders", "score") ?? 0, state.score)).padStart(4, "0"), WIDTH / 2, 16, look.ink, 1, "center");
    drawText(ctx, `WAVE ${state.wave}`, WIDTH - 12, 6, look.ink, 1, "right");
    if (state.twists.length && state.waveIn === 0) drawText(ctx, state.twists.map((twist) => TWIST_NAMES[twist].toUpperCase()).join(" + "), WIDTH / 2, 30, look.top, 1, "center");

    // The start card stands alone on a clear screen, with the score table under the title.
    if (phase === "ready") {
      ROW_SPRITES.forEach((frames, row) => {
        if (row === 1 || row === 3) return;
        const y = 150 + (row === 0 ? 0 : row === 2 ? 14 : 28);
        drawSprite(ctx, frames[Math.floor(now / 500) % 2], { a: look.rows[row] }, WIDTH / 2 - 40, y);
        drawText(ctx, `= ${[30, 20, 20, 10, 10][row]} PTS`, WIDTH / 2 - 20, y + 1, look.ink);
      });
      drawSprite(ctx, MYSTERY, { a: look.top }, WIDTH / 2 - 42, 192);
      drawText(ctx, "= ? MYSTERY", WIDTH / 2 - 20, 192, look.ink);
      return;
    }
    // Between waves: the new wave's number, formation and twists.
    if (state.waveIn > 0) {
      drawText(ctx, `WAVE ${state.wave}`, WIDTH / 2, 100, look.bottom, 2, "center");
      drawText(ctx, state.formation.toUpperCase(), WIDTH / 2, 124, look.ink, 1, "center");
      state.twists.forEach((twist, i) => drawText(ctx, TWIST_NAMES[twist].toUpperCase(), WIDTH / 2, 140 + i * 12, look.top, 1, "center"));
    } else {
      for (const alien of state.aliens) {
        if (!alien.alive) continue;
        const box = alienBox(state, alien);
        // Armoured aliens glow gold until their armour is knocked off.
        const colour = alien.hp > 1 ? "#ffd23f" : tint(box.y, look.rows[alien.row]);
        drawSprite(ctx, ROW_SPRITES[alien.row][state.frame], { a: colour }, box.x, box.y);
      }
    }
    for (const burst of bursts.current) {
      if (burst.text) drawText(ctx, burst.text, burst.x, 36, look.top, 1, "center");
      else drawSprite(ctx, BURST, { a: tint(burst.y, look.ink) }, burst.x - ALIEN_W / 2, burst.y - 4);
    }
    if (state.mystery) drawSprite(ctx, MYSTERY, { a: look.top }, state.mystery.x - 8, 38);

    // Shields, pixel by pixel.
    state.shields.forEach((grid, s) => {
      ctx.fillStyle = look.bottom;
      for (let y = 0; y < SHIELD_H; y += 1) for (let x = 0; x < SHIELD_W; x += 1) if (grid[y * SHIELD_W + x]) ctx.fillRect(SHIELD_XS[s] + x, SHIELD_Y + y, 1, 1);
    });

    if (state.shot) {
      ctx.fillStyle = tint(state.shot.y, look.ink);
      ctx.fillRect(Math.round(state.shot.x), Math.round(state.shot.y), 1, 4);
    }
    for (const bomb of state.bombs) drawSprite(ctx, BOMBS[bomb.kind][Math.floor(now / 80) % 2], { a: tint(bomb.y, look.ink) }, bomb.x - 1, bomb.y);

    if (state.dying > 0) {
      if (Math.floor(now / 80) % 2) drawSprite(ctx, BURST, { a: look.bottom }, state.cannonX - 6, CANNON_Y - 4);
    } else drawSprite(ctx, CANNON, { a: look.bottom }, state.cannonX - CANNON_W / 2, CANNON_Y - 4);

    ctx.fillStyle = look.bottom;
    ctx.fillRect(0, GROUND_Y, WIDTH, 1);
    drawText(ctx, String(Math.max(0, state.lives)), 8, GROUND_Y + 6, look.ink);
    for (let i = 0; i < Math.min(5, state.lives - 1); i += 1) drawSprite(ctx, CANNON, { a: look.bottom }, 22 + i * 16, GROUND_Y + 6);
  };

  useFixedSteps(phase === "playing" && !paused, tick, draw);

  return (
    <div className="defenders" data-phase={paused ? "paused" : phase}>
      <PixelScreen ref={screen} width={WIDTH} height={HEIGHT} step={1} reserveHeight={70} className="defenders__screen">
        {phase === "ready" && (
          <div className="defenders__message">
            <p className="defenders__title">SKY DEFENDERS</p>
            <p className="defenders__blink">Press Space</p>
          </div>
        )}
        {paused && phase === "playing" && (
          <div className="defenders__message">
            <p className="defenders__blink">Paused</p>
          </div>
        )}
        {phase === "over" && final && (
          <Overlay title={final.best ? "New high score!" : "Game over"} stats={[{ label: "Score", value: final.score, highlight: final.best }, { label: "Best", value: myBest("defenders", "score") ?? final.score }]}>
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </PixelScreen>
      <p className="defenders__hint">← → to move, Space to fire. Only one shot at a time.</p>
    </div>
  );
}
