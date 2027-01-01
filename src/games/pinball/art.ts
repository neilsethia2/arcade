/**
 * The painted art for Pinball Galaxy, drawn in code onto canvases: the
 * playfield (a deep-space scene with nebulae, stars and a spiral galaxy
 * round the black hole), the planet caps for the bumpers, the drop target
 * faces and the apron at the bottom. All of it is original.
 */

import { ARCH, BALL_RADIUS, FIELD_MIDDLE, FIELD_RIGHT, INLANES, OUTLANES, TABLE_LENGTH, TABLE_WIDTH } from "./tables/common";
import { BLACK_HOLE, GALAXY } from "./tables/galaxy";
import type { TableId } from "./tables/types";

export type LookId = "galaxy" | "nova";

export interface Palette {
  /** Bottom and top of the playfield's background. */
  floorLow: string;
  floorHigh: string;
  /** Nebula cloud colours. */
  clouds: string[];
  /** The glow strip along the cabinet walls. */
  neon: string;
  /** Lines and lettering painted on the playfield. */
  ink: string;
  accent: string;
  background: string;
}

/** Each table has two lighting looks, picked with the look buttons at the top of the screen. */
export const GALAXY_PALETTES: Record<LookId, Palette> = {
  galaxy: {
    floorLow: "#070320",
    floorHigh: "#160a44",
    clouds: ["#ff2bd6", "#19d3ff", "#7b3cff", "#2a5bff"],
    neon: "#38e8ff",
    ink: "#cfe9ff",
    accent: "#ff4fd8",
    background: "#05020f",
  },
  nova: {
    floorLow: "#1a0410",
    floorHigh: "#3a0a1e",
    clouds: ["#ff7a18", "#ff2e63", "#ffd23f", "#b3206b"],
    neon: "#ffb13b",
    ink: "#ffe9d2",
    accent: "#ffd23f",
    background: "#0e0206",
  },
};

/** Pixels per table unit on the playfield picture. */
export const ART_SCALE = 102.4;
export const ART_WIDTH = Math.round(TABLE_WIDTH * ART_SCALE);
export const ART_HEIGHT = Math.round(TABLE_LENGTH * ART_SCALE);

/** A fixed sequence of "random" numbers, so the art is painted the same every time. */
export function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

export const ux = (x: number) => x * ART_SCALE;
export const uy = (y: number) => (TABLE_LENGTH - y) * ART_SCALE;

export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, alpha: number) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, withAlpha(colour, alpha));
  gradient.addColorStop(0.45, withAlpha(colour, alpha * 0.45));
  gradient.addColorStop(1, withAlpha(colour, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export function withAlpha(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

export const FONT = '"Fredoka", "Avenir Next Rounded", "SF Pro Rounded", system-ui, sans-serif';

export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, colour: string, angle = 0, weight = 700) {
  ctx.save();
  ctx.translate(ux(x), uy(y));
  ctx.rotate(angle);
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 6;
  ctx.fillStyle = colour;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Paints the whole Pinball Galaxy playfield. */
export function paintGalaxy(look: LookId): HTMLCanvasElement {
  const palette = GALAXY_PALETTES[look];
  const canvas = document.createElement("canvas");
  canvas.width = ART_WIDTH;
  canvas.height = ART_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  const random = seeded(look === "galaxy" ? 4242 : 917);

  // Deep space.
  const base = ctx.createLinearGradient(0, ART_HEIGHT, 0, 0);
  base.addColorStop(0, palette.floorLow);
  base.addColorStop(1, palette.floorHigh);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);

  // Nebula clouds, layered so they mix into soft new colours.
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 70; i += 1) {
    const x = random() * ART_WIDTH;
    const y = random() * ART_HEIGHT;
    const r = 80 + random() * 320;
    glow(ctx, x, y, r, palette.clouds[i % palette.clouds.length], 0.05 + random() * 0.08);
  }
  // A bright band of cloud sweeping across the middle.
  for (let i = 0; i < 40; i += 1) {
    const t = i / 39;
    const x = ux(0.5 + t * 8.5);
    const y = uy(6 + Math.sin(t * Math.PI * 1.3) * 3 + t * 6);
    glow(ctx, x, y, 110 + random() * 80, palette.clouds[(i >> 2) % 2], 0.06);
  }

  // The spiral galaxy turning round the black hole.
  const hx = ux(BLACK_HOLE.x);
  const hy = uy(BLACK_HOLE.y);
  glow(ctx, hx, hy, 260, palette.clouds[2], 0.35);
  glow(ctx, hx, hy, 150, "#ffffff", 0.18);
  for (let arm = 0; arm < 3; arm += 1) {
    for (let i = 0; i < 520; i += 1) {
      const t = i / 520;
      const angle = arm * ((Math.PI * 2) / 3) + t * Math.PI * 3.2;
      const radius = 60 + t * 250;
      const spread = 10 + t * 26;
      const x = hx + Math.cos(angle) * radius + (random() - 0.5) * spread;
      const y = hy + Math.sin(angle) * radius * 0.92 + (random() - 0.5) * spread;
      const size = random() * 2.2 + 0.4;
      ctx.fillStyle = withAlpha(random() < 0.3 ? palette.clouds[1] : "#ffffff", 0.25 + random() * 0.55 * (1 - t));
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stars, a few with a sparkle.
  for (let i = 0; i < 1800; i += 1) {
    const x = random() * ART_WIDTH;
    const y = random() * ART_HEIGHT;
    const bright = random();
    const size = bright > 0.97 ? 2.4 : bright > 0.85 ? 1.5 : 0.8;
    ctx.fillStyle = `rgba(255,255,255,${0.35 + bright * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    if (bright > 0.985) {
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 9, y);
      ctx.lineTo(x + 9, y);
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x, y + 9);
      ctx.stroke();
      glow(ctx, x, y, 14, "#ffffff", 0.5);
    }
  }
  ctx.globalCompositeOperation = "source-over";

  // Orbit paths painted round each planet bumper.
  for (const bumper of GALAXY.bumpers) {
    ctx.strokeStyle = withAlpha(palette.ink, 0.22);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.ellipse(ux(bumper.x), uy(bumper.y), ux(1.05), ux(0.82), -0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // A comet streaking up the orbit.
  const comet = ctx.createLinearGradient(ux(0.65), uy(7), ux(0.65), uy(14));
  comet.addColorStop(0, withAlpha(palette.accent, 0));
  comet.addColorStop(1, withAlpha(palette.accent, 0.45));
  ctx.fillStyle = comet;
  ctx.beginPath();
  ctx.moveTo(ux(0.45), uy(9.6));
  ctx.lineTo(ux(0.85), uy(9.6));
  ctx.lineTo(ux(0.7), uy(14.2));
  ctx.lineTo(ux(0.6), uy(14.2));
  ctx.closePath();
  ctx.fill();

  // Lines marking the lanes at the bottom and the top.
  ctx.strokeStyle = withAlpha(palette.ink, 0.35);
  ctx.lineWidth = 3;
  for (const x of [3.4, 4.6, 5.8, 7.0]) {
    ctx.beginPath();
    ctx.moveTo(ux(x), uy(15.9));
    ctx.lineTo(ux(x), uy(17.7));
    ctx.stroke();
  }

  // Labels next to the lamps and features.
  label(ctx, "SHOOT AGAIN", FIELD_MIDDLE, 2.78, 20, palette.ink);
  label(ctx, "BONUS", FIELD_MIDDLE, 3.72, 16, palette.ink, 0, 600);
  label(ctx, "EXTRA BALL", FIELD_MIDDLE, 5.48, 17, palette.ink);
  label(ctx, "LOCK", FIELD_MIDDLE, 6.66, 16, palette.ink, 0, 600);
  label(ctx, "BLACK HOLE", FIELD_MIDDLE, BLACK_HOLE.y + 1.75, 18, palette.accent);
  label(ctx, "ORBIT", 2.25, 8.9, 20, palette.accent, -0.75);
  label(ctx, "COMETS", 2.2, 11.9, 16, palette.ink, -Math.PI / 2);
  label(ctx, "MOON", 8.2, 9.4, 16, palette.ink, Math.PI / 2);
  label(ctx, "SUPER SPINNER", 0.65, 12.2, 14, palette.ink, -Math.PI / 2);
  label(ctx, "SKILL SHOT", 5.2, 18.25, 18, palette.accent);
  for (const lane of OUTLANES) label(ctx, "10K", lane.x, 3.1, 15, palette.ink, -Math.PI / 2);
  for (const lane of INLANES) label(ctx, "1K", lane.x + 0.05, 3.85, 14, palette.ink, -Math.PI / 2, 600);
  label(ctx, "PLUNGER", (FIELD_RIGHT + TABLE_WIDTH) / 2, 6, 14, palette.ink, -Math.PI / 2, 600);

  // A thin line round the top arch.
  ctx.strokeStyle = withAlpha(palette.clouds[1], 0.4);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(ux(ARCH.x), uy(ARCH.y), ux(ARCH.r - 0.25), Math.PI, Math.PI * 2);
  ctx.stroke();

  return canvas;
}

/** The painted cap on top of a pop bumper. */
export function paintPlanet(planet: string): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;
  const colours: Record<string, [string, string, string]> = {
    mars: ["#ff9a5a", "#d2431f", "#5e1407"],
    neptune: ["#8fd8ff", "#2e6fe0", "#0b1f66"],
    saturn: ["#ffe7a3", "#e0a63a", "#6b4208"],
  };
  const [light, mid, dark] = colours[planet] ?? colours.mars;
  const body = ctx.createRadialGradient(c - 40, c - 40, 10, c, c, c);
  body.addColorStop(0, light);
  body.addColorStop(0.55, mid);
  body.addColorStop(1, dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(c, c, c - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  const random = seeded(planet.length * 97);
  if (planet === "mars") {
    for (let i = 0; i < 14; i += 1) {
      const x = random() * size;
      const y = random() * size;
      const r = 6 + random() * 18;
      ctx.fillStyle = "rgba(80,20,6,0.35)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,200,160,0.3)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 9; i += 1) {
      ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.14)";
      ctx.fillRect(0, 20 + i * 26 + random() * 8, size, 10 + random() * 12);
    }
  }
  ctx.restore();
  if (planet === "saturn") {
    ctx.strokeStyle = "rgba(255,240,200,0.85)";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.ellipse(c, c, c - 14, 34, -0.35, 0, Math.PI * 2);
    ctx.stroke();
  }
  // A bright rim, like light catching the dome.
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, c - 6, Math.PI * 1.05, Math.PI * 1.6);
  ctx.stroke();
  return canvas;
}

/** The face of a drop target or comet target. */
export function paintTargetFace(colour: string, symbol: "star" | "moon" | "barrel" | "bolt"): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  const background = ctx.createLinearGradient(0, 0, 0, 96);
  background.addColorStop(0, "#ffffff");
  background.addColorStop(1, colour);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = "#1a1030";
  ctx.translate(64, 48);
  if (symbol === "star") {
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 ? 14 : 32;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  } else if (symbol === "moon") {
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(12, -8, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (symbol === "bolt") {
    ctx.beginPath();
    ctx.moveTo(8, -34);
    ctx.lineTo(-18, 4);
    ctx.lineTo(-2, 4);
    ctx.lineTo(-10, 34);
    ctx.lineTo(18, -6);
    ctx.lineTo(2, -6);
    ctx.closePath();
    ctx.fill();
  } else {
    // A barrel: a rounded body with two hoops.
    ctx.fillStyle = "#6b3a12";
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a1030";
    ctx.fillRect(-27, -18, 54, 6);
    ctx.fillRect(-27, 12, 54, 6);
  }
  return canvas;
}

/** The apron at the bottom of the table, between and below the flippers. */
export function paintApron(title: string, rules: string, palette: Palette): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;
  const base = ctx.createLinearGradient(0, 0, 0, 160);
  base.addColorStop(0, "#1c1838");
  base.addColorStop(1, "#0a0818");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 160);
  ctx.strokeStyle = withAlpha(palette.neon, 0.8);
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 1012, 148);
  ctx.font = `700 40px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = palette.ink;
  ctx.shadowColor = palette.neon;
  ctx.shadowBlur = 12;
  ctx.fillText(title.toUpperCase(), 512, 66);
  ctx.font = `600 22px ${FONT}`;
  ctx.shadowBlur = 0;
  ctx.fillStyle = withAlpha(palette.ink, 0.75);
  ctx.fillText(rules, 512, 118);
  return canvas;
}

/** A soft round shadow for under the ball. */
export function paintShadow(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(0,0,0,0.75)");
  gradient.addColorStop(0.6, "rgba(0,0,0,0.3)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

void BALL_RADIUS;
export type { TableId };
