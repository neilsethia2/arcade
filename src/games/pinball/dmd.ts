import { drawText, textWidth } from "../pixel/font";

/**
 * The orange dot-matrix display from the backbox of a 1990s pinball
 * machine: 128 by 32 round dots. Text is drawn into a tiny picture one
 * pixel per dot, tinted orange, blown up, and covered with a mask of round
 * holes so every pixel shows as a separate glowing dot.
 */

export const DMD_WIDTH = 128;
export const DMD_HEIGHT = 32;
const DOT = 4;

export interface DmdScreen {
  /** Up to two lines. A short first line is drawn double size. */
  lines: string[];
  flash?: boolean;
}

export class DotMatrix {
  private pixels: HTMLCanvasElement;
  private pixelCtx: CanvasRenderingContext2D;
  private tinted: ImageData;
  private mask: HTMLCanvasElement;

  constructor() {
    this.pixels = document.createElement("canvas");
    this.pixels.width = DMD_WIDTH;
    this.pixels.height = DMD_HEIGHT;
    this.pixelCtx = this.pixels.getContext("2d", { willReadFrequently: true })!;
    this.tinted = this.pixelCtx.createImageData(DMD_WIDTH, DMD_HEIGHT);
    // The mask: black everywhere except a round hole for each dot.
    this.mask = document.createElement("canvas");
    this.mask.width = DMD_WIDTH * DOT;
    this.mask.height = DMD_HEIGHT * DOT;
    const ctx = this.mask.getContext("2d")!;
    ctx.fillStyle = "#050302";
    ctx.fillRect(0, 0, this.mask.width, this.mask.height);
    ctx.globalCompositeOperation = "destination-out";
    for (let y = 0; y < DMD_HEIGHT; y += 1) {
      for (let x = 0; x < DMD_WIDTH; x += 1) {
        ctx.beginPath();
        ctx.arc(x * DOT + DOT / 2, y * DOT + DOT / 2, DOT * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** Draws a screen onto the display canvas. `now` is in seconds, for flashing. */
  draw(target: HTMLCanvasElement, screen: DmdScreen, now: number) {
    if (target.width !== DMD_WIDTH * DOT) {
      target.width = DMD_WIDTH * DOT;
      target.height = DMD_HEIGHT * DOT;
    }
    const ctx = this.pixelCtx;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, DMD_WIDTH, DMD_HEIGHT);
    const visible = !screen.flash || Math.floor(now * 6) % 2 === 0;
    if (visible) layout(ctx, screen.lines);

    // Tint: every lit pixel becomes orange, every dark one a faint unlit dot.
    const source = ctx.getImageData(0, 0, DMD_WIDTH, DMD_HEIGHT).data;
    const out = this.tinted.data;
    for (let i = 0; i < source.length; i += 4) {
      const v = source[i] / 255;
      out[i] = 38 + v * 217;
      out[i + 1] = 14 + v * 126;
      out[i + 2] = 4 + v * 22;
      out[i + 3] = 255;
    }
    ctx.putImageData(this.tinted, 0, 0);
    const display = target.getContext("2d")!;
    display.imageSmoothingEnabled = false;
    display.drawImage(this.pixels, 0, 0, target.width, target.height);
    display.drawImage(this.mask, 0, 0);
  }
}

function layout(ctx: CanvasRenderingContext2D, lines: string[]) {
  const [first = "", second = ""] = lines;
  const fitsBig = textWidth(first) * 2 <= DMD_WIDTH - 2;
  if (!second) {
    if (fitsBig) drawText(ctx, first, DMD_WIDTH / 2, 9, "#fff", 2, "center");
    else drawText(ctx, first, DMD_WIDTH / 2, 12, "#fff", 1, "center");
    return;
  }
  if (fitsBig) {
    drawText(ctx, first, DMD_WIDTH / 2, 2, "#fff", 2, "center");
    drawText(ctx, second, DMD_WIDTH / 2, 22, "#b0b0b0", 1, "center");
  } else {
    drawText(ctx, first, DMD_WIDTH / 2, 6, "#fff", 1, "center");
    drawText(ctx, second, DMD_WIDTH / 2, 19, "#b0b0b0", 1, "center");
  }
}

/** 1234567 becomes "1,234,567". */
export function grouped(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}
