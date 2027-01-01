/**
 * Playfield art for Monster Catch and Shark Bay, drawn in code. Everything
 * here is original: the creatures, the shark, the boat and the lettering.
 */

import { FONT, glow, label, seeded, ux, uy, withAlpha, ART_HEIGHT, ART_WIDTH, type LookId, type Palette } from "./art";
import { FIELD_MIDDLE, FIELD_RIGHT } from "./tables/common";
import { CATCH_ORB, CREATURES, DISC, MONSTER } from "./tables/monster";
import { BOAT, SHARK_BAY } from "./tables/shark";

export const MONSTER_PALETTES: Record<LookId, Palette> = {
  galaxy: { floorLow: "#0f3b2a", floorHigh: "#1d6a44", clouds: ["#ffd23f", "#38b6ff", "#5fd068", "#ff6a2a"], neon: "#ffd23f", ink: "#fff8e0", accent: "#ff6a2a", background: "#06140d" },
  nova: { floorLow: "#3b1a2e", floorHigh: "#6a2f3a", clouds: ["#ffb13b", "#ff6a9a", "#ffd23f", "#8a7dff"], neon: "#ff9a3b", ink: "#fff1e6", accent: "#ffd23f", background: "#12060c" },
};

export const SHARK_PALETTES: Record<LookId, Palette> = {
  galaxy: { floorLow: "#021a33", floorHigh: "#0a4f7a", clouds: ["#38e8ff", "#1a8cff", "#7fe0ff", "#ffffff"], neon: "#38e8ff", ink: "#eaf8ff", accent: "#ff3048", background: "#010a14" },
  nova: { floorLow: "#1a0f2e", floorHigh: "#3a4f8a", clouds: ["#ff8a5a", "#ffb13b", "#ff5a7a", "#ffe2a8"], neon: "#ffb13b", ink: "#fff1e6", accent: "#ff3048", background: "#0c0612" },
};

function base(ctx: CanvasRenderingContext2D, palette: Palette) {
  const gradient = ctx.createLinearGradient(0, ART_HEIGHT, 0, 0);
  gradient.addColorStop(0, palette.floorLow);
  gradient.addColorStop(1, palette.floorHigh);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
}

/** A ramp's painted lane on the playfield under its mouth, fanning up the table. */
function fanLane(ctx: CanvasRenderingContext2D, x: number, y: number, colour: string, tilt: number) {
  ctx.save();
  ctx.translate(ux(x), uy(y));
  ctx.rotate(tilt);
  const gradient = ctx.createLinearGradient(0, 0, 0, -ux(3.2));
  gradient.addColorStop(0, withAlpha(colour, 0.85));
  gradient.addColorStop(1, withAlpha(colour, 0.15));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(-ux(0.55), ux(0.2));
  ctx.lineTo(ux(0.55), ux(0.2));
  ctx.lineTo(ux(0.9), -ux(3.2));
  ctx.lineTo(-ux(0.9), -ux(3.2));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 4;
  ctx.stroke();
  // Chevrons pointing the way.
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 3; i += 1) {
    const cy = -ux(0.9 + i * 0.75);
    ctx.beginPath();
    ctx.moveTo(-ux(0.3), cy + ux(0.18));
    ctx.lineTo(0, cy - ux(0.06));
    ctx.lineTo(ux(0.3), cy + ux(0.18));
    ctx.lineTo(ux(0.3), cy + ux(0.3));
    ctx.lineTo(0, cy + ux(0.06));
    ctx.lineTo(-ux(0.3), cy + ux(0.3));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * One of the eight original creatures, drawn as a round cartoon critter.
 * `size` is its body radius in pixels.
 */
export function paintCreature(ctx: CanvasRenderingContext2D, index: number, x: number, y: number, size: number) {
  const creature = CREATURES[index];
  const c = creature.colour;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = size * 0.08;
  ctx.strokeStyle = "#1a1030";
  const blob = (bx: number, by: number, rx: number, ry: number, fill: string, angle = 0) => {
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, angle, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  // Extra parts behind the body.
  switch (creature.id) {
    case "zapsquirrel":
      // A big zig-zag tail and tufted ears.
      ctx.beginPath();
      ctx.moveTo(size * 0.6, size * 0.4);
      ctx.lineTo(size * 1.5, -size * 0.1);
      ctx.lineTo(size * 1.1, -size * 0.4);
      ctx.lineTo(size * 1.7, -size * 1.0);
      ctx.lineTo(size * 0.7, -size * 0.5);
      ctx.closePath();
      ctx.fillStyle = "#ffe26a";
      ctx.fill();
      ctx.stroke();
      blob(-size * 0.55, -size * 0.85, size * 0.18, size * 0.38, c, -0.3);
      blob(size * 0.45, -size * 0.85, size * 0.18, size * 0.38, c, 0.3);
      break;
    case "leaf":
      blob(0, -size * 1.05, size * 0.2, size * 0.5, "#2f9a44", 0.6);
      blob(0, -size * 1.05, size * 0.2, size * 0.5, "#48c05a", -0.6);
      break;
    case "ember":
      for (let i = -1; i <= 1; i += 1) blob(i * size * 0.4, -size * 0.85, size * 0.16, size * 0.35, "#ffd23f", i * 0.3);
      break;
    case "bubble":
      blob(-size * 0.95, 0, size * 0.35, size * 0.2, "#7fd4ff", 0.4);
      blob(size * 0.95, 0, size * 0.35, size * 0.2, "#7fd4ff", -0.4);
      break;
    case "rock":
      blob(-size * 0.45, -size * 1.0, size * 0.16, size * 0.5, c, -0.15);
      blob(size * 0.45, -size * 1.0, size * 0.16, size * 0.5, c, 0.15);
      break;
    case "wind":
      blob(-size * 1.0, size * 0.1, size * 0.45, size * 0.25, "#e8f6ff", 0.5);
      blob(size * 1.0, size * 0.1, size * 0.45, size * 0.25, "#e8f6ff", -0.5);
      break;
    case "frost":
      blob(0, -size * 0.95, size * 0.3, size * 0.22, "#ffffff");
      break;
    default:
      blob(-size * 0.85, -size * 0.5, size * 0.5, size * 0.3, "#f0c8ff", 0.7);
      blob(size * 0.85, -size * 0.5, size * 0.5, size * 0.3, "#f0c8ff", -0.7);
  }
  // The round body with a lighter belly.
  blob(0, 0, size, size * 0.92, c);
  ctx.beginPath();
  ctx.ellipse(0, size * 0.3, size * 0.6, size * 0.45, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fill();
  // Face: two shiny eyes and a smile.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * size * 0.33, -size * 0.18, size * 0.15, size * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#1a1030";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * size * 0.33 - size * 0.04, -size * 0.25, size * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, size * 0.05, size * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.lineWidth = size * 0.07;
  ctx.stroke();
  ctx.restore();
}

/** The Catch Orb: an original teal-and-gold orb with a star on its band. */
function paintOrb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  const body = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  body.addColorStop(0, "#9ff7ff");
  body.addColorStop(1, "#0a8a9a");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffc23a";
  ctx.fillRect(-r, -r * 0.16, r * 2, r * 0.32);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const rr = i % 2 ? r * 0.12 : r * 0.28;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function paintMonster(look: LookId): HTMLCanvasElement {
  const palette = MONSTER_PALETTES[look];
  const canvas = document.createElement("canvas");
  canvas.width = ART_WIDTH;
  canvas.height = ART_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  const random = seeded(look === "galaxy" ? 321 : 654);
  base(ctx, palette);
  // Rolling hills, a river winding down the middle, trees and flowers.
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 40; i += 1) glow(ctx, random() * ART_WIDTH, random() * ART_HEIGHT, 120 + random() * 220, palette.clouds[i % 4], 0.06);
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = withAlpha("#5fc8ff", 0.55);
  ctx.lineWidth = ux(0.7);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(ux(1), uy(19));
  ctx.bezierCurveTo(ux(6), uy(16), ux(2), uy(12), ux(FIELD_MIDDLE), uy(9));
  ctx.bezierCurveTo(ux(7), uy(6), ux(3), uy(4), ux(FIELD_MIDDLE), uy(1.5));
  ctx.stroke();
  for (let i = 0; i < 60; i += 1) {
    const x = random() * ART_WIDTH;
    const y = random() * ART_HEIGHT;
    ctx.fillStyle = withAlpha(["#2f7a3a", "#3c9a48", "#225c2c"][i % 3], 0.7);
    ctx.beginPath();
    ctx.arc(x, y, 12 + random() * 22, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = ["#ffffff", "#ffd23f", "#ff8ac8", "#a0e0ff"][i % 4];
    ctx.beginPath();
    ctx.arc(random() * ART_WIDTH, random() * ART_HEIGHT, 2 + random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // The spinning disc's painted ring.
  glow(ctx, ux(DISC.x), uy(DISC.y), ux(1.9), palette.clouds[0], 0.35);
  // Ramp lanes fanning up from the flippers.
  fanLane(ctx, 3.05, 10.5, "#ffd23f", -0.05);
  fanLane(ctx, 6.4, 10.7, "#38b6ff", 0.05);
  fanLane(ctx, 2.0, 8.5, "#5fd068", -0.75);
  // The creatures painted round the lower playfield.
  const spots = [
    [1.4, 7.4], [7.9, 7.8], [FIELD_MIDDLE - 1.6, 11.6], [FIELD_MIDDLE + 1.6, 11.6], [3.2, 15.9], [6.6, 16.1], [FIELD_MIDDLE - 2.4, 5.8], [FIELD_MIDDLE + 2.4, 5.8],
  ];
  spots.forEach(([x, y], i) => paintCreature(ctx, i, ux(x), uy(y), ux(0.36)));
  paintOrb(ctx, ux(CATCH_ORB.x), uy(CATCH_ORB.y + 1.2), ux(0.42));
  label(ctx, "MONSTER CATCH", FIELD_MIDDLE, 17.9, 26, palette.ink);
  label(ctx, "CATCH ORB", CATCH_ORB.x, CATCH_ORB.y - 0.55, 15, palette.accent);
  label(ctx, "BATTLE", FIELD_MIDDLE, 6.85, 15, palette.ink, 0, 600);
  label(ctx, "EXTRA BALL", FIELD_MIDDLE, 5.48, 17, palette.ink);
  label(ctx, "SHOOT AGAIN", FIELD_MIDDLE, 2.78, 20, palette.ink);
  label(ctx, "BONUS", FIELD_MIDDLE, 3.72, 16, palette.ink, 0, 600);
  label(ctx, "ORBIT", 2.25, 8.9, 20, palette.accent, -0.75);
  label(ctx, "BERRIES", 2.2, 11.9, 15, palette.ink, -Math.PI / 2);
  label(ctx, "TRAINER", 8.2, 9.4, 15, palette.ink, Math.PI / 2);
  label(ctx, "PLUNGER", (FIELD_RIGHT + 10) / 2, 6, 14, palette.ink, -Math.PI / 2, 600);
  void MONSTER;
  return canvas;
}

function paintShark2D(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, angle: number, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#061a2c";
  ctx.beginPath();
  ctx.moveTo(length * 0.5, 0);
  ctx.quadraticCurveTo(length * 0.1, -length * 0.16, -length * 0.35, -length * 0.04);
  ctx.lineTo(-length * 0.5, -length * 0.18);
  ctx.lineTo(-length * 0.44, 0);
  ctx.lineTo(-length * 0.5, length * 0.18);
  ctx.lineTo(-length * 0.35, length * 0.04);
  ctx.quadraticCurveTo(length * 0.1, length * 0.16, length * 0.5, 0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(length * 0.05, -length * 0.1);
  ctx.lineTo(-length * 0.08, -length * 0.3);
  ctx.lineTo(-length * 0.12, -length * 0.08);
  ctx.fill();
  ctx.restore();
}

export function paintShark(look: LookId): HTMLCanvasElement {
  const palette = SHARK_PALETTES[look];
  const canvas = document.createElement("canvas");
  canvas.width = ART_WIDTH;
  canvas.height = ART_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  const random = seeded(look === "galaxy" ? 777 : 888);
  base(ctx, palette);
  // Sunlight rippling through the water.
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 90; i += 1) {
    ctx.strokeStyle = withAlpha(palette.clouds[2], 0.05 + random() * 0.08);
    ctx.lineWidth = 2 + random() * 5;
    ctx.beginPath();
    const y = random() * ART_HEIGHT;
    ctx.moveTo(0, y);
    for (let x = 0; x <= ART_WIDTH; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 10 + random() * 6);
    ctx.stroke();
  }
  for (let i = 0; i < 30; i += 1) glow(ctx, random() * ART_WIDTH, random() * ART_HEIGHT * 0.7, 100 + random() * 200, palette.clouds[i % 2], 0.07);
  ctx.globalCompositeOperation = "source-over";
  // A sandy beach and a wooden jetty at the bottom of the table.
  const sand = ctx.createLinearGradient(0, uy(4.5), 0, uy(0));
  sand.addColorStop(0, "rgba(240, 214, 160, 0)");
  sand.addColorStop(0.35, "rgba(240, 214, 160, 0.85)");
  sand.addColorStop(1, "#c9a56a");
  ctx.fillStyle = sand;
  ctx.fillRect(0, uy(4.5), ART_WIDTH, uy(0) - uy(4.5));
  // Shark shadows circling below the surface.
  paintShark2D(ctx, ux(3.6), uy(12.6), ux(2.4), -0.4, 0.45);
  paintShark2D(ctx, ux(6.9), uy(7.9), ux(1.8), 2.6, 0.35);
  paintShark2D(ctx, ux(2.0), uy(6.6), ux(1.2), 0.3, 0.3);
  // A fishing boat seen from above, by the boat scoop.
  ctx.save();
  ctx.translate(ux(BOAT.x - 0.9), uy(BOAT.y + 1.5));
  ctx.rotate(-0.5);
  ctx.fillStyle = "#f4efe6";
  ctx.beginPath();
  ctx.moveTo(0, -ux(0.9));
  ctx.quadraticCurveTo(ux(0.45), -ux(0.2), ux(0.38), ux(0.8));
  ctx.lineTo(-ux(0.38), ux(0.8));
  ctx.quadraticCurveTo(-ux(0.45), -ux(0.2), 0, -ux(0.9));
  ctx.fill();
  ctx.fillStyle = "#8a4a22";
  ctx.fillRect(-ux(0.22), -ux(0.1), ux(0.44), ux(0.5));
  ctx.restore();
  // Buoy rings round the bumpers.
  for (const bumper of SHARK_BAY.bumpers) {
    ctx.strokeStyle = withAlpha("#ffffff", 0.3);
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.arc(ux(bumper.x), uy(bumper.y), ux(0.95), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  fanLane(ctx, 3.0, 10.5, "#ffb13b", -0.05);
  fanLane(ctx, 6.5, 10.2, "#38e8ff", 0.2);
  fanLane(ctx, 2.0, 8.5, "#3dff8a", -0.75);
  ctx.save();
  ctx.translate(ux(FIELD_MIDDLE), uy(14.9));
  ctx.font = `700 50px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillStyle = palette.ink;
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 12;
  ctx.restore();
  label(ctx, "SHARK BAY", FIELD_MIDDLE - 0.8, 18.6, 26, palette.ink);
  label(ctx, "THE HUNT", FIELD_MIDDLE, 7.85, 15, palette.accent);
  label(ctx, "HOOK THE SHARK", FIELD_MIDDLE, 8.5, 13, palette.ink, 0, 600);
  label(ctx, "EXTRA BALL", FIELD_MIDDLE, 5.48, 17, palette.ink);
  label(ctx, "SHOOT AGAIN", FIELD_MIDDLE, 2.78, 20, palette.ink);
  label(ctx, "BONUS", FIELD_MIDDLE, 3.72, 16, palette.ink, 0, 600);
  label(ctx, "ORBIT", 2.25, 8.9, 20, palette.accent, -0.75);
  label(ctx, "RADIO", 2.2, 11.9, 15, palette.ink, -Math.PI / 2);
  label(ctx, "BOAT", BOAT.x - 0.35, BOAT.y - 0.75, 15, palette.ink);
  label(ctx, "PLUNGER", (FIELD_RIGHT + 10) / 2, 6, 14, palette.ink, -Math.PI / 2, 600);
  return canvas;
}

/** Caps for the Monster Catch and Shark Bay bumpers. */
export function paintCap(kind: string, colour: string): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;
  const body = ctx.createRadialGradient(c - 40, c - 40, 10, c, c, c);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.5, colour);
  body.addColorStop(1, "#1a1030");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(c, c, c - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(c, c);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#1a1030";
  ctx.lineWidth = 6;
  if (kind === "buoy") {
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = i % 2 ? "#ffffff" : "#ff3048";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, c - 14, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2);
      ctx.fill();
    }
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(0, 0, c * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === "spark") {
    ctx.beginPath();
    ctx.moveTo(14, -80);
    ctx.lineTo(-40, 10);
    ctx.lineTo(-4, 10);
    ctx.lineTo(-20, 80);
    ctx.lineTo(44, -14);
    ctx.lineTo(8, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === "flame") {
    ctx.beginPath();
    ctx.moveTo(0, -80);
    ctx.bezierCurveTo(60, -20, 50, 60, 0, 70);
    ctx.bezierCurveTo(-50, 60, -60, -20, 0, -80);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-70, 20);
    ctx.bezierCurveTo(-40, -40, 0, 40, 30, -20);
    ctx.bezierCurveTo(50, -50, 70, -10, 70, 10);
    ctx.lineTo(70, 40);
    ctx.lineTo(-70, 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return canvas;
}
