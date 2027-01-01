import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { useAnimationLoop } from "../shared";
import { wholeScale } from "./sprite";

/**
 * The "cabinet screen" for the pixel games: a canvas with a fixed, small
 * resolution (for example 224 by 288 for Pac-Man) blown up by a whole
 * number so every pixel stays a crisp square, as big as the window allows.
 *
 * Children are laid over the screen, for messages and buttons.
 */

interface PixelScreenProps {
  width: number;
  height: number;
  /** Room to leave free around the screen, in window pixels, for things shown beside it. */
  reserveWidth?: number;
  reserveHeight?: number;
  /** The size steps allowed: 1 for whole numbers only (true pixel art), 0.5 for art already drawn at double size. */
  step?: number;
  className?: string;
  children?: ReactNode;
}

export interface PixelScreenHandle {
  context(): CanvasRenderingContext2D | null;
  scale(): number;
}

export const PixelScreen = forwardRef<PixelScreenHandle, PixelScreenProps>(function PixelScreen(
  { width, height, reserveWidth = 0, reserveHeight = 0, step = 1, className, children },
  ref,
) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useImperativeHandle(ref, () => ({
    context: () => canvas.current?.getContext("2d") ?? null,
    scale: () => scale,
  }));

  useEffect(() => {
    const stage = box.current?.closest(".game-stage") as HTMLElement | null;
    if (!stage) return;
    const fit = () => {
      const style = getComputedStyle(stage);
      const availableWidth = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - reserveWidth;
      const availableHeight = stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - reserveHeight;
      // Whole numbers keep pixels square; on small windows allow halves rather than overflow.
      const fitting = Math.min(availableWidth / width, availableHeight / height);
      let next = step === 1 ? wholeScale(availableWidth, availableHeight, width, height) : Math.floor(fitting / step) * step;
      // On smaller windows a whole-number size can leave the picture tiny; a half step is the better trade.
      if (step === 1 && next < 3 && fitting >= next + 0.5) next += 0.5;
      if (next > fitting) next = Math.floor(fitting * 2) / 2;
      setScale(Math.max(0.5, next));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [width, height, reserveWidth, reserveHeight, step]);

  return (
    <div
      ref={box}
      className={`pixel-screen${className ? ` ${className}` : ""}`}
      style={{ width: width * scale, height: height * scale }}
    >
      <canvas ref={canvas} width={width} height={height} className="pixel-screen__canvas" />
      {children}
    </div>
  );
});

/**
 * Runs `tick` exactly 60 times a second of play, however fast the screen
 * refreshes, then `draw` once per refresh. Stops ticking while `running`
 * is false but keeps drawing (for pause screens and blinking text).
 */
export function useFixedSteps(running: boolean, tick: () => void, draw: (blink: number) => void): void {
  const spare = useRef(0);
  const clock = useRef(0);
  useAnimationLoop((elapsed) => {
    clock.current += elapsed;
    if (running) {
      spare.current += elapsed;
      let steps = 0;
      while (spare.current >= 1000 / 60 && steps < 5) {
        tick();
        spare.current -= 1000 / 60;
        steps += 1;
      }
      if (steps === 5) spare.current = 0;
    } else {
      spare.current = 0;
    }
    draw(clock.current);
  });
}
