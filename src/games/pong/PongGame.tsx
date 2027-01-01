import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { PixelScreen, useFixedSteps, type PixelScreenHandle } from "../pixel/PixelScreen";
import { Overlay, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import {
  BALL,
  HEIGHT,
  PADDLE_HEIGHT,
  PADDLE_INSET,
  PADDLE_WIDTH,
  WIDTH,
  WINNING_SCORE,
  computerInput,
  newBrain,
  newMatch,
  step,
  type Brain,
  type Level,
  type PaddleInput,
  type PongState,
  type Side,
} from "./engine";
import "./pong.css";

/**
 * The Pong screen. The court is drawn on a small fixed-size canvas and
 * blown up with square pixels, like the arcade machine's black and white
 * picture. You play the left paddle against the computer, or two people
 * share the keyboard.
 */

type Opponent = "computer" | "friend";
type Phase = "ready" | "playing" | "over";

const OPPONENTS: Array<{ value: Opponent; label: string }> = [
  { value: "computer", label: "vs Computer" },
  { value: "friend", label: "Two players" },
];
const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

/**
 * The big blocky score digits, in the style of the arcade machine's:
 * each digit is drawn from a 4 by 5 grid of blocks.
 */
const DIGITS: Record<string, string[]> = {
  "0": ["####", "#..#", "#..#", "#..#", "####"],
  "1": ["..#.", "..#.", "..#.", "..#.", "..#."],
  "2": ["####", "...#", "####", "#...", "####"],
  "3": ["####", "...#", "####", "...#", "####"],
  "4": ["#..#", "#..#", "####", "...#", "...#"],
  "5": ["####", "#...", "####", "...#", "####"],
  "6": ["#...", "#...", "####", "#..#", "####"],
  "7": ["####", "...#", "...#", "...#", "...#"],
  "8": ["####", "#..#", "####", "#..#", "####"],
  "9": ["####", "#..#", "####", "...#", "...#"],
};
const BLOCK = 4;

/** Draws a score with its right edge at `edge` (align "right") or its left edge there (align "left"). */
function drawNumber(ctx: CanvasRenderingContext2D, value: number, edge: number, top: number, align: "left" | "right") {
  const text = String(value);
  const width = (text.length * 5 - 1) * BLOCK;
  let x = align === "right" ? edge - width : edge;
  for (const char of text) {
    DIGITS[char].forEach((row, r) => {
      for (let c = 0; c < 4; c += 1) if (row[c] === "#") ctx.fillRect(x + c * BLOCK, top + r * BLOCK, BLOCK, BLOCK);
    });
    x += 5 * BLOCK;
  }
}

interface Colours {
  bg: string;
  net: string;
  left: string;
  right: string;
  ball: string;
  score: string;
  glow: boolean;
}

const LOOKS: Record<string, Colours> = {
  classic: { bg: "#000000", net: "#ffffff", left: "#ffffff", right: "#ffffff", ball: "#ffffff", score: "#ffffff", glow: false },
  neon: { bg: "#070a1f", net: "rgba(140, 160, 255, 0.35)", left: "#35f2ff", right: "#ff3fd1", ball: "#ffffff", score: "rgba(230, 235, 255, 0.9)", glow: true },
};

export function PongGame() {
  const skin = useSkin("pong");
  const profile = useCurrentProfile();
  const screen = useRef<PixelScreenHandle | null>(null);
  const [opponent, setOpponent] = useState<Opponent>("computer");
  const [level, setLevel] = useState<Level>("medium");
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [final, setFinal] = useState<{ left: number; right: number; winner: Side } | null>(null);
  const match = useRef<PongState>(newMatch());
  const brain = useRef<Brain>(newBrain());
  const held = useRef({ w: false, s: false, up: false, down: false });
  const pointer = useRef<number | null>(null);
  const trail = useRef<Array<{ x: number; y: number }>>([]);
  const flash = useRef<{ side: Side; until: number } | null>(null);
  const clock = useRef(0);

  const names = {
    left: opponent === "computer" ? (profile?.name ?? "You") : "Player 1",
    right: opponent === "computer" ? "Computer" : "Player 2",
  };

  const begin = useCallback(() => {
    match.current = newMatch();
    brain.current = newBrain();
    trail.current = [];
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("pong");
    playSound("pongPaddle");
  }, []);

  const reset = useCallback(() => {
    match.current = newMatch();
    brain.current = newBrain();
    trail.current = [];
    setFinal(null);
    setPaused(false);
    setPhase("ready");
  }, []);

  const tick = () => {
    const state = match.current;
    const keys = held.current;
    let left: PaddleInput;
    let right: PaddleInput;
    if (opponent === "computer") {
      // One player: either set of keys works, and so does the mouse.
      const direction = (keys.s || keys.down ? 1 : 0) - (keys.w || keys.up ? 1 : 0);
      left = direction !== 0 || pointer.current === null ? direction : { toward: pointer.current };
      right = computerInput(state, "right", level, brain.current);
    } else {
      left = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
      right = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    }
    const { state: next, events } = step(state, left, right);
    match.current = next;
    if (events.paddle) playSound("pongPaddle");
    else if (events.wall) playSound("pongWall");
    if (events.point) {
      playSound("pongScore");
      flash.current = { side: events.point, until: clock.current + 500 };
      trail.current = [];
    }
    trail.current.push({ x: next.ball.x, y: next.ball.y });
    if (trail.current.length > 6) trail.current.shift();
    if (next.winner) {
      setFinal({ ...next.score, winner: next.winner });
      setPhase("over");
      if (opponent === "computer") {
        if (next.winner === "left") {
          addToTally("pong", level);
          window.setTimeout(() => playSound("win"), 350);
        } else {
          window.setTimeout(() => playSound("lose"), 350);
        }
      } else {
        window.setTimeout(() => playSound("win"), 350);
      }
    }
  };

  const draw = (now: number) => {
    clock.current = now;
    const ctx = screen.current?.context();
    if (!ctx) return;
    const look = LOOKS[skin] ?? LOOKS.classic;
    const state = match.current;
    ctx.fillStyle = look.bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // The net: a dashed line down the middle.
    ctx.fillStyle = look.net;
    for (let y = 2; y < HEIGHT; y += 10) ctx.fillRect(WIDTH / 2 - 1, y, 2, 6);

    // Scores, with the side that just scored flashing.
    ctx.fillStyle = look.score;
    const flashing = flash.current && flash.current.until > now && Math.floor(now / 100) % 2 === 0 ? flash.current.side : null;
    if (flashing !== "left") drawNumber(ctx, state.score.left, WIDTH / 2 - 24, 12, "right");
    if (flashing !== "right") drawNumber(ctx, state.score.right, WIDTH / 2 + 24, 12, "left");

    const glow = (colour: string, blur: number) => {
      if (!look.glow) return;
      ctx.shadowColor = colour;
      ctx.shadowBlur = blur;
    };

    // Paddles.
    glow(look.left, 8);
    ctx.fillStyle = look.left;
    ctx.fillRect(PADDLE_INSET, Math.round(state.left), PADDLE_WIDTH, PADDLE_HEIGHT);
    glow(look.right, 8);
    ctx.fillStyle = look.right;
    ctx.fillRect(WIDTH - PADDLE_INSET - PADDLE_WIDTH, Math.round(state.right), PADDLE_WIDTH, PADDLE_HEIGHT);

    // The ball (hidden between points, as on the arcade machine), with a short trail in the neon look.
    const live = state.serveIn === 0 && !state.winner && phase === "playing";
    if (live) {
      if (look.glow) {
        trail.current.forEach((spot, i) => {
          ctx.globalAlpha = ((i + 1) / trail.current.length) * 0.3;
          ctx.fillStyle = look.ball;
          ctx.fillRect(Math.round(spot.x), Math.round(spot.y), BALL, BALL);
        });
        ctx.globalAlpha = 1;
      }
      glow(look.ball, 10);
      ctx.fillStyle = look.ball;
      ctx.fillRect(Math.round(state.ball.x), Math.round(state.ball.y), BALL, BALL);
    }
    ctx.shadowBlur = 0;
  };

  useFixedSteps(phase === "playing" && !paused, tick, draw);

  const pause = useCallback(() => {
    if (phase === "playing") setPaused(true);
  }, [phase]);
  useLookAway(pause);
  useEscape(
    useCallback(() => {
      if (phase === "playing" && !paused) {
        setPaused(true);
        return true;
      }
      return false;
    }, [phase, paused]),
  );

  const setKey = (key: string, down: boolean) => {
    const keys = held.current;
    if (key === "w" || key === "W") keys.w = down;
    else if (key === "s" || key === "S") keys.s = down;
    else if (key === "ArrowUp") keys.up = down;
    else if (key === "ArrowDown") keys.down = down;
    else return false;
    if (down) pointer.current = null;
    return true;
  };

  useKeys(
    (event) => {
      if (setKey(event.key, true)) {
        event.preventDefault();
        return;
      }
      if (event.repeat) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (phase !== "playing") begin();
        else setPaused((value) => !value);
      } else if (event.key === "p" || event.key === "P") {
        if (phase === "playing") setPaused((value) => !value);
      }
    },
    (event) => {
      setKey(event.key, false);
    },
  );

  const followPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (opponent !== "computer") return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.current = ((event.clientY - rect.top) / rect.height) * HEIGHT;
  };

  const changeOpponent = (value: Opponent) => {
    setOpponent(value);
    reset();
  };
  const changeLevel = (value: Level) => {
    setLevel(value);
    reset();
  };

  const winnerName = final ? names[final.winner] : "";
  const youWon = final?.winner === "left";

  return (
    <div className="pong" data-phase={phase}>
      <div className="pong__options">
        <Segmented label="Opponent" value={opponent} options={OPPONENTS} onChange={changeOpponent} />
        {opponent === "computer" && <Segmented label="Difficulty" value={level} options={LEVELS} onChange={changeLevel} />}
      </div>

      <div className="pong__names" aria-hidden="true">
        <span>{names.left}</span>
        <span>{names.right}</span>
      </div>

      <PixelScreen ref={screen} width={WIDTH} height={HEIGHT} step={0.5} reserveHeight={150} className="pong__screen">
        <div className="pong__pad" onPointerMove={followPointer} onPointerLeave={() => (pointer.current = null)} onPointerDown={() => phase !== "playing" && begin()} />
        {phase === "ready" && (
          <div className="pong__message">
            <p className="pong__title">PONG</p>
            <p className="pong__blink">Press Space to serve</p>
          </div>
        )}
        {phase === "playing" && paused && (
          <div className="pong__message">
            <p className="pong__blink">Paused</p>
          </div>
        )}
        {phase === "over" && final && (
          <Overlay
            title={opponent === "computer" ? (youWon ? "You win!" : "The computer wins") : `${winnerName} wins!`}
            stats={[
              { label: names.left, value: final.left, highlight: final.winner === "left" },
              { label: names.right, value: final.right, highlight: final.winner === "right" },
            ]}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </PixelScreen>

      <p className="pong__hint" role="status">
        {opponent === "computer"
          ? `First to ${WINNING_SCORE}. Move with W and S, the arrow keys or the mouse. ${myBest("pong", level) ?? 0} wins against ${level} so far.`
          : `First to ${WINNING_SCORE}. Left paddle: W and S. Right paddle: ↑ and ↓.`}
      </p>
    </div>
  );
}
