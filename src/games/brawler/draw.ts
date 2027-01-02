import { MOVES, type Fighter, type Projectile } from "./engine";
import type { FighterDef } from "./fighters";

/**
 * Drawing Street Brawler's fighters and stages in code. Each fighter is a
 * jointed figure (hips, torso, head, two arms and two legs) posed by angles;
 * poses for every action blend smoothly from one to the next, and the
 * figure is dressed in its fighter's colours: gi or vest, belt, gloves,
 * hair. Stages are painted scenes with a crowd that bobs about.
 */

export interface Pose {
  /** Hip height as a share of standing. */
  hip: number;
  /** Lean of the torso from upright, forward positive. */
  torso: number;
  head: number;
  /** Arms and legs: upper then lower segment, measured from straight down, forward positive. */
  armF: [number, number];
  armB: [number, number];
  legF: [number, number];
  legB: [number, number];
  /** Whole-body tilt (for falling over and spinning). */
  tilt: number;
}

const P = (hip: number, torso: number, head: number, armF: [number, number], armB: [number, number], legF: [number, number], legB: [number, number], tilt = 0): Pose => ({ hip, torso, head, armF, armB, legF, legB, tilt });

const GUARD = { armF: [0.95, 2.45] as [number, number], armB: [0.55, 2.2] as [number, number] };

export function poseFor(f: Fighter, time: number): Pose {
  const breathe = Math.sin(time * 4) * 0.03;
  switch (f.state) {
    case "walk": {
      const s = Math.sin(time * 11 * f.def.speed) * 0.45;
      return P(0.98, 0.1, 0, GUARD.armF, GUARD.armB, [0.15 + s, -0.1 - Math.max(0, -s) * 0.6], [-0.15 - s, -0.1 - Math.max(0, s) * 0.6]);
    }
    case "crouch":
      return f.blocking ? P(0.6, 0.35, 0.1, [0.7, 2.9], [0.6, 2.8], [1.35, -1.1], [0.5, -1.55]) : P(0.6, 0.3, 0.05, GUARD.armF, GUARD.armB, [1.3, -1.05], [0.45, -1.5]);
    case "jump":
      return P(0.95, 0.15, 0, [1.3, 2.6], [0.4, 2.0], [1.4, -1.6], [0.9, -1.8]);
    case "hitstun":
      return P(0.92, -0.4, -0.35, [-0.5, -0.9], [-0.7, -1.1], [0.35, -0.2], [-0.35, -0.2]);
    case "blockstun":
      return f.crouching ? P(0.6, 0.3, 0.1, [0.7, 2.9], [0.6, 2.8], [1.35, -1.1], [0.5, -1.55]) : P(0.98, 0.0, 0.05, [0.55, 2.95], [0.45, 2.85], [0.3, -0.1], [-0.3, -0.1]);
    case "knockdown":
    case "ko":
      return P(0.3, -1.45, -0.2, [-1.9, -2.2], [-2.4, -2.6], [1.5, 1.4], [1.25, 1.2], 0);
    case "win":
      return P(1, -0.05, -0.15, [3.0, 3.1], [0.3, 1.8], [0.2, -0.05], [-0.2, -0.05]);
    case "attack":
      return attackPose(f, time);
    default:
      if (f.blocking) return P(0.98, -0.05, 0.05, [0.55, 2.95], [0.45, 2.85], [0.3, -0.1], [-0.3, -0.1]);
      return P(1, 0.1 + breathe, 0, GUARD.armF, GUARD.armB, [0.28, -0.08], [-0.25, -0.1]);
  }
}

function attackPose(f: Fighter, time: number): Pose {
  const move = f.move!;
  const def = MOVES[move];
  const frame = f.frame;
  // 0 winding up, 1 fully out, back to 0 recovering.
  const out = frame < def.startup ? frame / def.startup : frame < def.startup + def.active ? 1 : Math.max(0, 1 - (frame - def.startup - def.active) / Math.max(1, def.recovery));
  const mix = (a: number, b: number) => a + (b - a) * out;
  const stand = P(1, 0.1, 0, GUARD.armF, GUARD.armB, [0.28, -0.08], [-0.25, -0.1]);
  const crouch = P(0.6, 0.3, 0.05, GUARD.armF, GUARD.armB, [1.3, -1.05], [0.45, -1.5]);
  const air = P(0.95, 0.15, 0, [1.3, 2.6], [0.4, 2.0], [1.4, -1.6], [0.9, -1.8]);
  switch (move) {
    case "lp":
      return { ...stand, torso: mix(0.1, 0.2), armF: [mix(0.95, 1.55), mix(2.45, 1.6)] };
    case "hp":
      return { ...stand, torso: mix(0.1, 0.35), armF: [mix(0.9, 1.6), mix(2.4, 1.62)], armB: [mix(0.55, -0.4), mix(2.2, 1.0)], legF: [mix(0.28, 0.5), -0.15] };
    case "lk":
      return { ...stand, torso: mix(0.1, -0.15), legF: [mix(0.28, 1.35), mix(-0.08, 1.35)] };
    case "hk":
      return { ...stand, torso: mix(0.1, -0.45), head: mix(0, 0.2), legF: [mix(0.28, 2.0), mix(-0.08, 2.0)], armF: [0.7, 1.9] };
    case "clp":
      return { ...crouch, armF: [mix(0.95, 1.45), mix(2.45, 1.5)] };
    case "chp":
      return { ...crouch, hip: mix(0.6, 0.75), torso: mix(0.3, 0.1), armF: [mix(0.9, 2.9), mix(2.4, 3.05)] };
    case "clk":
      return { ...crouch, torso: mix(0.3, 0.1), legF: [mix(1.3, 1.5), mix(-1.05, 1.55)] };
    case "chk":
      return { ...crouch, hip: mix(0.6, 0.42), torso: mix(0.3, 0.55), legF: [mix(1.3, 1.55), mix(-1.05, 1.57)], armB: [-0.6, 0.2] };
    case "jlp":
    case "jhp":
      return { ...air, armF: [mix(1.3, 1.1), mix(2.6, 1.0)], torso: 0.3 };
    case "jlk":
      return { ...air, legF: [mix(1.4, 1.2), mix(-1.6, 1.2)] };
    case "jhk":
      return { ...air, torso: -0.1, legF: [mix(1.4, 1.35), mix(-1.6, 1.35)], legB: [0.5, -1.9] };
    case "blast":
      return { ...stand, torso: mix(-0.1, 0.3), legF: [0.6, -0.15], legB: [-0.55, -0.1], armF: [mix(0.3, 1.5), mix(1.8, 1.52)], armB: [mix(0.1, 1.45), mix(1.6, 1.48)] };
    case "rising":
      return P(0.95, 0.15, 0.2, [3.0, 3.08], [0.2, 1.6], [1.3, -1.1], [0.2, -0.6]);
    case "cyclone": {
      const spin = Math.floor(time * 18) % 2 === 0 ? 1 : -1;
      return P(0.9, 0.05, 0, [1.5 * spin, 1.5 * spin], [-1.2 * spin, -1.3 * spin], [1.6 * spin, 1.6 * spin], [-0.2, -0.6]);
    }
    case "rush":
      return { ...stand, torso: mix(0.1, 0.75), head: 0.2, armF: [mix(0.9, 0.2), mix(2.4, 2.2)], armB: [-0.5, 0.5], legF: [0.9, -0.3], legB: [-0.7, -0.4] };
    case "shock":
      return P(0.95, -0.1, -0.2, [2.3, 2.5], [2.1, 2.3], [0.45, -0.1], [-0.45, -0.1]);
    default:
      return stand;
  }
}

export function blend(a: Pose, b: Pose, t: number): Pose {
  const l = (x: number, y: number) => x + (y - x) * t;
  const l2 = (x: [number, number], y: [number, number]): [number, number] => [l(x[0], y[0]), l(x[1], y[1])];
  return { hip: l(a.hip, b.hip), torso: l(a.torso, b.torso), head: l(a.head, b.head), armF: l2(a.armF, b.armF), armB: l2(a.armB, b.armB), legF: l2(a.legF, b.legF), legB: l2(a.legB, b.legB), tilt: l(a.tilt, b.tilt) };
}

interface V {
  x: number;
  y: number;
}

const INK = "#1a1016";

/** A tapered limb from a (radius ra) to b (radius rb), shaded on its far side and outlined. */
function limb(ctx: CanvasRenderingContext2D, a: V, b: V, ra: number, rb: number, colour: string, lineWidth: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const angle = Math.atan2(ny, nx);
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(a.x + nx * ra, a.y + ny * ra);
    ctx.lineTo(b.x + nx * rb, b.y + ny * rb);
    ctx.arc(b.x, b.y, rb, angle, angle + Math.PI, true);
    ctx.lineTo(a.x - nx * ra, a.y - ny * ra);
    ctx.arc(a.x, a.y, ra, angle + Math.PI, angle, true);
    ctx.closePath();
  };
  shape();
  ctx.fillStyle = colour;
  ctx.fill();
  // Shadow on one side, a highlight on the other: cel shading.
  ctx.save();
  shape();
  ctx.clip();
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.moveTo(a.x - nx * ra * 0.2, a.y - ny * ra * 0.2);
  ctx.lineTo(b.x - nx * rb * 0.2, b.y - ny * rb * 0.2);
  ctx.lineTo(b.x - nx * rb * 2, b.y - ny * rb * 2);
  ctx.lineTo(a.x - nx * ra * 2, a.y - ny * ra * 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = Math.max(1, ra * 0.35);
  ctx.beginPath();
  ctx.moveTo(a.x + nx * ra * 0.55, a.y + ny * ra * 0.55);
  ctx.lineTo(b.x + nx * rb * 0.55, b.y + ny * rb * 0.55);
  ctx.stroke();
  ctx.restore();
  shape();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function blob(ctx: CanvasRenderingContext2D, c: V, r: number, colour: string, lineWidth: number) {
  const g = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.35, r * 0.1, c.x, c.y, r);
  g.addColorStop(0, shade(colour, 0.25));
  g.addColorStop(1, shade(colour, -0.15));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

/** Draws a fighter with its feet at (sx, sy) on screen, `scale` screen pixels per unit. */
export function drawFighter(ctx: CanvasRenderingContext2D, f: Fighter, pose: Pose, sx: number, sy: number, scale: number, time: number, flash = false) {
  const def = f.def;
  const look = def.look;
  const H = 150 * def.height * scale;
  const face = f.facing;
  const lw = Math.max(1.5, H * 0.018);
  const thigh = H * 0.26;
  const shin = H * 0.26;
  const torsoLen = H * 0.3;
  const upper = H * 0.17;
  const lower = H * 0.16;
  const headR = H * 0.082;
  const lying = f.state === "knockdown" || f.state === "ko";
  const hip: V = { x: sx, y: sy - (lying ? H * 0.1 : (thigh + shin) * pose.hip * 0.98) };
  const down = (from: V, angle: number, length: number): V => ({ x: from.x + Math.sin(angle) * length * face, y: from.y + Math.cos(angle) * length });
  const up = (from: V, angle: number, length: number): V => ({ x: from.x + Math.sin(angle) * length * face, y: from.y - Math.cos(angle) * length });
  let neck: V;
  let shoulder: V;
  if (lying) {
    neck = { x: hip.x - face * torsoLen, y: hip.y + H * 0.02 };
    shoulder = { x: hip.x - face * torsoLen * 0.86, y: hip.y };
  } else {
    neck = up(hip, pose.torso, torsoLen);
    shoulder = up(hip, pose.torso, torsoLen * 0.86);
  }
  const headC = lying ? { x: neck.x - face * headR * 1.3, y: neck.y - headR * 0.2 } : up(neck, pose.torso + pose.head, headR * 1.2);
  const chain = (from: V, angles: [number, number], a: number, b: number) => {
    const mid = down(from, angles[0], a);
    const end = down(mid, angles[1], b);
    return [from, mid, end] as const;
  };
  const legB = chain({ x: hip.x - face * H * 0.03, y: hip.y }, pose.legB, thigh, shin);
  const legF = chain({ x: hip.x + face * H * 0.03, y: hip.y }, pose.legF, thigh, shin);
  const armB = chain({ x: shoulder.x - face * H * 0.03, y: shoulder.y }, pose.armB, upper, lower);
  const armF = chain({ x: shoulder.x + face * H * 0.03, y: shoulder.y }, pose.armF, upper, lower);
  const sleeve = look.bare ? look.skin : look.top;
  const shin_ = look.bare ? look.pants : look.pants;
  const dark = (c: string) => shade(c, -0.28);

  // Shadow on the floor.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(sx, sy + 2, H * (lying ? 0.5 : 0.26), H * 0.045, 0, 0, Math.PI * 2);
  ctx.fill();

  const foot = (ankle: V, angle: number, colour: string) => {
    const toe = down(ankle, angle + 1.45, H * 0.1);
    limb(ctx, ankle, toe, H * 0.035, H * 0.028, colour, lw);
  };
  const fist = (wrist: V, colour: string) => {
    blob(ctx, wrist, H * 0.048, colour, lw);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = lw * 0.6;
    ctx.beginPath();
    ctx.arc(wrist.x, wrist.y, H * 0.03, -0.6, 0.6);
    ctx.stroke();
  };

  // Back limbs, darker.
  limb(ctx, legB[0], legB[1], H * 0.062, H * 0.05, dark(look.pants), lw);
  limb(ctx, legB[1], legB[2], H * 0.05, H * 0.038, dark(shin_), lw);
  foot(legB[2], pose.legB[1], "#2a1e18");
  limb(ctx, armB[0], armB[1], H * 0.045, H * 0.038, dark(sleeve), lw);
  limb(ctx, armB[1], armB[2], H * 0.038, H * 0.032, dark(look.skin), lw);
  fist(armB[2], dark(look.gloves));

  // Torso: broad shoulders tapering to the waist.
  const sx_ = shoulder.x - hip.x;
  const sy_ = shoulder.y - hip.y;
  const slen = Math.hypot(sx_, sy_) || 1;
  const nx = -sy_ / slen;
  const ny = sx_ / slen;
  const waist = H * 0.085;
  const chest = H * 0.125;
  const t0 = { x: hip.x + nx * waist, y: hip.y + ny * waist };
  const t1 = { x: hip.x - nx * waist, y: hip.y - ny * waist };
  const t2 = { x: shoulder.x - nx * chest, y: shoulder.y - ny * chest };
  const t3 = { x: shoulder.x + nx * chest, y: shoulder.y + ny * chest };
  const torso = () => {
    ctx.beginPath();
    ctx.moveTo(t0.x, t0.y);
    ctx.lineTo(t1.x, t1.y);
    ctx.quadraticCurveTo(t1.x + (t2.x - t1.x) * 0.5 - nx * H * 0.03, t1.y + (t2.y - t1.y) * 0.5 - ny * H * 0.03, t2.x, t2.y);
    ctx.quadraticCurveTo(shoulder.x + (up(shoulder, pose.torso, 1).x - shoulder.x) * H * 0.06, shoulder.y - H * 0.05, t3.x, t3.y);
    ctx.quadraticCurveTo(t3.x + (t0.x - t3.x) * 0.5 + nx * H * 0.03, t3.y + (t0.y - t3.y) * 0.5 + ny * H * 0.03, t0.x, t0.y);
    ctx.closePath();
  };
  torso();
  const g = ctx.createLinearGradient(t3.x, t3.y, t2.x, t2.y);
  g.addColorStop(0, shade(look.bare ? look.skin : look.top, 0.12));
  g.addColorStop(1, shade(look.bare ? look.skin : look.top, -0.22));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  torso();
  ctx.clip();
  if (look.bare) {
    // Chest and stomach lines, and a vest.
    ctx.strokeStyle = "rgba(0,0,0,0.3)";
    ctx.lineWidth = lw * 0.8;
    const mid = (k: number): V => ({ x: hip.x + sx_ * k, y: hip.y + sy_ * k });
    ctx.beginPath();
    ctx.moveTo(mid(0.68).x, mid(0.68).y);
    ctx.lineTo(mid(0.25).x, mid(0.25).y);
    for (const k of [0.36, 0.5]) {
      const m = mid(k);
      ctx.moveTo(m.x + nx * H * 0.04, m.y + ny * H * 0.04);
      ctx.lineTo(m.x - nx * H * 0.04, m.y - ny * H * 0.04);
    }
    ctx.stroke();
    ctx.fillStyle = look.top;
    ctx.beginPath();
    ctx.moveTo(t2.x, t2.y);
    ctx.lineTo(mid(0.9).x - nx * H * 0.04, mid(0.9).y - ny * H * 0.04);
    ctx.lineTo(t1.x, t1.y);
    ctx.lineTo(t1.x - nx * H, t1.y - ny * H);
    ctx.lineTo(t2.x - nx * H, t2.y - ny * H);
    ctx.closePath();
    ctx.fill();
  } else {
    // The gi's crossed collar.
    const v = { x: hip.x + sx_ * 0.45, y: hip.y + sy_ * 0.45 };
    ctx.strokeStyle = look.trim;
    ctx.lineWidth = H * 0.028;
    ctx.beginPath();
    ctx.moveTo(t3.x + (t2.x - t3.x) * 0.3, t3.y + (t2.y - t3.y) * 0.3);
    ctx.lineTo(v.x, v.y);
    ctx.lineTo(t3.x + (t2.x - t3.x) * 0.75, t3.y + (t2.y - t3.y) * 0.75);
    ctx.stroke();
    ctx.fillStyle = shade(look.skin, -0.05);
    ctx.beginPath();
    ctx.moveTo(t3.x + (t2.x - t3.x) * 0.34, t3.y + (t2.y - t3.y) * 0.34);
    ctx.lineTo(v.x + (shoulder.x - v.x) * 0.15, v.y + (shoulder.y - v.y) * 0.15);
    ctx.lineTo(t3.x + (t2.x - t3.x) * 0.7, t3.y + (t2.y - t3.y) * 0.7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  torso();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  // Belt with a knot and hanging ends.
  const belt = { x: hip.x + sx_ * 0.1, y: hip.y + sy_ * 0.1 };
  limb(ctx, { x: belt.x + nx * waist * 1.05, y: belt.y + ny * waist * 1.05 }, { x: belt.x - nx * waist * 1.05, y: belt.y - ny * waist * 1.05 }, H * 0.022, H * 0.022, look.trim, lw * 0.8);
  const tail = Math.sin(time * 9) * H * 0.01;
  limb(ctx, belt, { x: belt.x - face * H * 0.05 + tail, y: belt.y + H * 0.1 }, H * 0.014, H * 0.012, look.trim, lw * 0.7);

  // Front leg and foot.
  limb(ctx, legF[0], legF[1], H * 0.064, H * 0.052, look.pants, lw);
  limb(ctx, legF[1], legF[2], H * 0.052, H * 0.04, shin_, lw);
  foot(legF[2], pose.legF[1], "#3a2a20");

  // Neck and head.
  limb(ctx, shoulder, neck, H * 0.035, H * 0.032, look.skin, lw);
  blob(ctx, headC, headR, look.skin, lw);
  // Jaw towards the way they face.
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.ellipse(headC.x + face * headR * 0.35, headC.y + headR * 0.45, headR * 0.55, headR * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  drawHair(ctx, look, headC, headR, face, time, lying);
  if (!lying) {
    const ex = headC.x + face * headR * 0.42;
    const ey = headC.y - headR * 0.05;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(ex, ey, headR * 0.2, headR * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(ex + face * headR * 0.07, ey, headR * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // A fierce brow, and a mouth that opens when they are hit.
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw * 1.1;
    ctx.beginPath();
    ctx.moveTo(ex - face * headR * 0.3, ey - headR * 0.32);
    ctx.lineTo(ex + face * headR * 0.28, ey - headR * 0.18);
    ctx.stroke();
    ctx.lineWidth = lw * 0.8;
    ctx.beginPath();
    if (f.state === "hitstun") ctx.ellipse(headC.x + face * headR * 0.55, headC.y + headR * 0.5, headR * 0.12, headR * 0.16, 0, 0, Math.PI * 2);
    else {
      ctx.moveTo(headC.x + face * headR * 0.3, headC.y + headR * 0.55);
      ctx.lineTo(headC.x + face * headR * 0.75, headC.y + headR * 0.48);
    }
    ctx.stroke();
    if (look.hairStyle === "spiky") {
      // A headband with flying tails.
      ctx.strokeStyle = look.gloves;
      ctx.lineWidth = H * 0.022;
      ctx.beginPath();
      ctx.moveTo(headC.x - headR, headC.y - headR * 0.4);
      ctx.lineTo(headC.x + headR * 0.95, headC.y - headR * 0.52);
      ctx.moveTo(headC.x - face * headR, headC.y - headR * 0.4);
      ctx.quadraticCurveTo(headC.x - face * headR * 1.8, headC.y - headR * 0.6 + Math.sin(time * 10) * 4, headC.x - face * headR * 2.3, headC.y - headR * 0.1 + Math.sin(time * 12) * 5);
      ctx.stroke();
    }
    // Ear.
    ctx.fillStyle = shade(look.skin, -0.1);
    ctx.beginPath();
    ctx.ellipse(headC.x - face * headR * 0.15, headC.y + headR * 0.05, headR * 0.14, headR * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Front arm and fist.
  limb(ctx, armF[0], armF[1], H * 0.047, H * 0.04, sleeve, lw);
  limb(ctx, armF[1], armF[2], H * 0.04, H * 0.034, look.skin, lw);
  fist(armF[2], look.gloves);

  // A white flash when freshly hit.
  if (flash) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(shoulder.x, shoulder.y, H * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Energy effects for specials.
  if (f.state === "attack" && (f.move === "shock" || f.move === "rising" || f.move === "rush" || f.move === "cyclone")) {
    ctx.save();
    ctx.strokeStyle = def.energy;
    ctx.lineWidth = 3;
    ctx.shadowColor = def.energy;
    ctx.shadowBlur = 16;
    if (f.move === "shock") {
      for (let i = 0; i < 8; i += 1) {
        const a = time * 20 + i * 0.8;
        ctx.beginPath();
        let x = shoulder.x;
        let y = shoulder.y;
        ctx.moveTo(x, y);
        for (let k = 0; k < 5; k += 1) {
          x += Math.cos(a + k) * H * 0.12 + (Math.random() - 0.5) * 12;
          y += Math.sin(a + k) * H * 0.12 + (Math.random() - 0.5) * 12;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else {
      // Speed streaks behind the fighter.
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < 5; i += 1) {
        const y = hip.y - H * (0.1 + i * 0.13);
        ctx.beginPath();
        ctx.moveTo(hip.x - face * H * 0.25, y);
        ctx.lineTo(hip.x - face * H * (0.55 + (i % 2) * 0.2), y + (f.move === "rising" ? H * 0.2 : 0));
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/** A white whoosh where an attack is landing (drawn over the fighter). */
export function drawSwing(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, facing: number) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const r = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 0.6;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx - facing * r * 0.4, cy, r, facing > 0 ? -0.9 : Math.PI - 0.9, facing > 0 ? 0.9 : Math.PI + 0.9);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.restore();
}

function drawHair(ctx: CanvasRenderingContext2D, look: FighterDef["look"], c: V, r: number, face: number, time: number, lying: boolean) {
  ctx.fillStyle = look.hair;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.2, r * 0.12);
  ctx.beginPath();
  switch (look.hairStyle) {
    case "spiky":
      ctx.moveTo(c.x - r * 1.05, c.y - r * 0.05);
      for (let i = 0; i <= 7; i += 1) {
        const a = Math.PI + (i / 7) * Math.PI;
        const out = i % 2 ? 1.05 : 1.6;
        ctx.lineTo(c.x + Math.cos(a) * r * out - face * r * 0.25, c.y + Math.sin(a) * r * out);
      }
      ctx.closePath();
      break;
    case "ponytail":
      ctx.arc(c.x, c.y - r * 0.12, r * 1.06, Math.PI * 0.95, Math.PI * 2.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(c.x - face * r * 1.55, c.y + r * 0.25 + Math.sin(time * 8) * 2, r * 0.95, r * 0.36, face * 0.6, 0, Math.PI * 2);
      break;
    case "bun":
      ctx.arc(c.x, c.y - r * 0.12, r * 1.06, Math.PI * 0.95, Math.PI * 2.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x - r * 0.8, c.y - r * 0.8, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x + r * 0.8, c.y - r * 0.8, r * 0.45, 0, Math.PI * 2);
      break;
    case "mohawk":
      ctx.moveTo(c.x - face * r * 0.9, c.y - r * 0.55);
      ctx.quadraticCurveTo(c.x - face * r * 0.2, c.y - r * 2.2, c.x + face * r * 0.7, c.y - r * 0.75);
      ctx.closePath();
      break;
    case "long":
      ctx.arc(c.x, c.y - r * 0.08, r * 1.1, Math.PI * 0.9, Math.PI * 2.1);
      ctx.lineTo(c.x - face * r * 0.3, c.y + (lying ? r * 0.8 : r * 2.2));
      ctx.lineTo(c.x - face * r * 1.2, c.y + (lying ? r * 0.8 : r * 2));
      ctx.closePath();
      break;
    default:
      // Bald: a shine.
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.ellipse(c.x - face * r * 0.3, c.y - r * 0.5, r * 0.32, r * 0.18, -0.4 * face, 0, Math.PI * 2);
      ctx.fill();
      return;
  }
  ctx.fill();
  ctx.stroke();
}

export function drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile, sx: number, sy: number, scale: number, time: number) {
  const r = 20 * scale;
  ctx.shadowColor = p.colour;
  ctx.shadowBlur = 30;
  const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 1.4);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.35, p.colour);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 1.4, 0, Math.PI * 2);
  ctx.fill();
  // A streaming tail.
  for (let i = 1; i < 5; i += 1) {
    ctx.globalAlpha = 0.5 - i * 0.1;
    ctx.beginPath();
    ctx.arc(sx - Math.sign(p.vx) * i * r * 0.7, sy + Math.sin(time * 30 + i) * 3, r * (1 - i * 0.15), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
}

/** The painted stage behind the fight: sky, scenery in layers, a crowd and the floor. `pan` moves the scenery with the camera. `cheer` (0 to 1) gets the crowd jumping. */
export function drawStage(ctx: CanvasRenderingContext2D, stage: string, w: number, h: number, floor: number, pan: number, time: number, cheer = 0) {
  const u = w / 960;
  const far = -pan * 0.25;
  const mid = -pan * 0.5;
  const near = -pan * 0.8;
  const sky = ctx.createLinearGradient(0, 0, 0, floor);
  if (stage === "harbour") {
    sky.addColorStop(0, "#1e1440");
    sky.addColorStop(0.45, "#8a2a5a");
    sky.addColorStop(0.75, "#e8603a");
    sky.addColorStop(1, "#ffc05a");
  } else if (stage === "rooftop") {
    sky.addColorStop(0, "#04081c");
    sky.addColorStop(0.7, "#1a2a5a");
    sky.addColorStop(1, "#3a4a7a");
  } else {
    sky.addColorStop(0, "#07051a");
    sky.addColorStop(1, "#2a0e3a");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, floor);

  if (stage === "harbour") {
    // A big setting sun with bands, clouds, the sea and its shimmer.
    const sunX = w * 0.68 + far;
    const sunY = floor * 0.6;
    const glow = ctx.createRadialGradient(sunX, sunY, 10 * u, sunX, sunY, 220 * u);
    glow.addColorStop(0, "rgba(255,230,150,0.9)");
    glow.addColorStop(1, "rgba(255,120,60,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, floor);
    ctx.fillStyle = "#ffe8a8";
    ctx.beginPath();
    ctx.arc(sunX, sunY, 64 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(140,40,80,0.45)";
    for (let i = 0; i < 4; i += 1) ctx.fillRect(sunX - 70 * u, sunY + (8 + i * 12) * u, 140 * u, 4 * u);
    ctx.fillStyle = "rgba(255,170,140,0.35)";
    for (let i = 0; i < 5; i += 1) {
      const cx = ((i * 260 + time * 8) % (w + 300)) - 150 + far * 0.5;
      ctx.beginPath();
      ctx.ellipse(cx, floor * (0.18 + (i % 3) * 0.08), 110 * u, 14 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const sea = ctx.createLinearGradient(0, floor * 0.68, 0, floor);
    sea.addColorStop(0, "#5a2a5a");
    sea.addColorStop(1, "#2a1434");
    ctx.fillStyle = sea;
    ctx.fillRect(0, floor * 0.68, w, floor * 0.32);
    for (let i = 0; i < 16; i += 1) {
      ctx.fillStyle = `rgba(255,200,120,${0.45 - i * 0.025})`;
      const wob = Math.sin(time * 2 + i) * 14 * u;
      ctx.fillRect(sunX - (60 - i * 3) * u + wob, floor * 0.7 + i * 7 * u, (120 - i * 6) * u, 2 * u);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5 * u;
    for (let r = 0; r < 6; r += 1) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 20 * u) ctx.lineTo(x, floor * 0.72 + r * 10 * u + Math.sin(x * 0.02 + time * 2 + r) * 2 * u);
      ctx.stroke();
    }
    // Cranes, a lighthouse, and boats bobbing.
    ctx.fillStyle = "#1a0c22";
    for (const x of [60, 420, 1040]) {
      const bx = x * u + mid;
      ctx.fillRect(bx, floor * 0.22, 14 * u, floor * 0.5);
      ctx.fillRect(bx - 70 * u, floor * 0.22, 180 * u, 10 * u);
      ctx.fillRect(bx + 100 * u, floor * 0.22, 3 * u, 70 * u + Math.sin(time + x) * 8 * u);
      ctx.beginPath();
      ctx.moveTo(bx, floor * 0.22);
      ctx.lineTo(bx + 7 * u, floor * 0.1);
      ctx.lineTo(bx + 14 * u, floor * 0.22);
      ctx.fill();
    }
    const lx = 760 * u + mid;
    ctx.fillRect(lx, floor * 0.4, 18 * u, floor * 0.3);
    ctx.fillStyle = Math.sin(time * 3) > 0 ? "#fff2a0" : "#8a6a40";
    ctx.fillRect(lx - 2 * u, floor * 0.36, 22 * u, 14 * u);
    ctx.fillStyle = "#1a0c22";
    for (const x of [230, 640, 900]) {
      const bx = x * u + mid;
      const bob = Math.sin(time * 1.5 + x) * 3 * u;
      ctx.beginPath();
      ctx.moveTo(bx, floor * 0.76 + bob);
      ctx.lineTo(bx + 130 * u, floor * 0.76 + bob);
      ctx.lineTo(bx + 108 * u, floor * 0.83 + bob);
      ctx.lineTo(bx + 18 * u, floor * 0.83 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(bx + 60 * u, floor * 0.56 + bob, 4 * u, floor * 0.2);
      ctx.beginPath();
      ctx.moveTo(bx + 64 * u, floor * 0.57 + bob);
      ctx.lineTo(bx + 110 * u, floor * 0.73 + bob);
      ctx.lineTo(bx + 64 * u, floor * 0.73 + bob);
      ctx.fill();
    }
    // Gulls.
    ctx.strokeStyle = "#2a1020";
    ctx.lineWidth = 2 * u;
    for (let i = 0; i < 3; i += 1) {
      const gx = ((time * 30 + i * 300) % (w + 100)) - 50;
      const gy = floor * (0.2 + i * 0.07) + Math.sin(time * 2 + i) * 6 * u;
      const flap = Math.sin(time * 8 + i) * 4 * u;
      ctx.beginPath();
      ctx.moveTo(gx - 10 * u, gy - flap);
      ctx.quadraticCurveTo(gx - 4 * u, gy - 6 * u, gx, gy);
      ctx.quadraticCurveTo(gx + 4 * u, gy - 6 * u, gx + 10 * u, gy - flap);
      ctx.stroke();
    }
  } else if (stage === "rooftop") {
    // Moon, stars, layered temple roofs with swaying lanterns, drifting blossom.
    for (let i = 0; i < 90; i += 1) {
      const a = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.5 + i * 1.7));
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(((i * 97) % w), ((i * 53) % (floor * 0.6)), 2 * u, 2 * u);
    }
    const mx = w * 0.2 + far;
    const mg = ctx.createRadialGradient(mx, floor * 0.22, 30 * u, mx, floor * 0.22, 160 * u);
    mg.addColorStop(0, "rgba(220,230,255,0.35)");
    mg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, w, floor);
    ctx.fillStyle = "#f4ecd0";
    ctx.beginPath();
    ctx.arc(mx, floor * 0.22, 44 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(180,170,140,0.5)";
    ctx.beginPath();
    ctx.arc(mx - 12 * u, floor * 0.2, 9 * u, 0, Math.PI * 2);
    ctx.arc(mx + 14 * u, floor * 0.26, 6 * u, 0, Math.PI * 2);
    ctx.fill();
    // Far city lights.
    ctx.fillStyle = "#0c1230";
    for (let i = 0; i < 14; i += 1) ctx.fillRect(i * 80 * u + far * 0.8 - 40 * u, floor * (0.55 + ((i * 17) % 10) / 100), 70 * u, floor);
    ctx.fillStyle = "rgba(255,220,140,0.6)";
    for (let i = 0; i < 80; i += 1) ctx.fillRect(((i * 53) % (w + 80)) + far * 0.8 - 40 * u, floor * (0.62 + ((i * 13) % 30) / 100), 3 * u, 4 * u);
    for (const [x, y, sc] of [[130, 0.6, 1], [520, 0.52, 1.35], [880, 0.62, 0.95]] as Array<[number, number, number]>) {
      const bx = x * u + mid;
      const s = sc * u;
      ctx.fillStyle = "#120a1e";
      ctx.fillRect(bx - 44 * s, floor * y, 88 * s, floor);
      for (let k = 0; k < 3; k += 1) {
        const ry = floor * y - k * 42 * s;
        ctx.beginPath();
        ctx.moveTo(bx - (90 - k * 20) * s, ry);
        ctx.quadraticCurveTo(bx, ry - 34 * s, bx + (90 - k * 20) * s, ry);
        ctx.lineTo(bx + (66 - k * 20) * s, ry - 9 * s);
        ctx.lineTo(bx - (66 - k * 20) * s, ry - 9 * s);
        ctx.fill();
        ctx.fillStyle = "rgba(255,200,120,0.5)";
        ctx.fillRect(bx - 20 * s, ry + 6 * s, 10 * s, 14 * s);
        ctx.fillRect(bx + 10 * s, ry + 6 * s, 10 * s, 14 * s);
        ctx.fillStyle = "#120a1e";
      }
      for (const side of [-1, 1]) {
        const sway = Math.sin(time * 2 + x + side) * 0.15;
        const ax = bx + side * 62 * s;
        const ay = floor * y + 4 * s;
        const lx = ax + Math.sin(sway) * 22 * s;
        const ly = ay + Math.cos(sway) * 22 * s;
        ctx.strokeStyle = "#2a1a1a";
        ctx.lineWidth = 1.5 * u;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        ctx.fillStyle = "#ff5a3a";
        ctx.shadowColor = "#ff7a3a";
        ctx.shadowBlur = 22 * u;
        ctx.beginPath();
        ctx.ellipse(lx, ly + 10 * s, 9 * s, 13 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#120a1e";
      }
    }
    ctx.fillStyle = "rgba(255,180,200,0.8)";
    for (let i = 0; i < 24; i += 1) {
      const px = ((i * 137 + time * 40) % (w + 40)) - 20;
      const py = ((i * 71 + time * 30) % floor);
      ctx.beginPath();
      ctx.ellipse(px + Math.sin(time * 2 + i) * 8 * u, py, 3 * u, 2 * u, time + i, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Neon street at night in the rain.
    for (let i = 0; i < 10; i += 1) {
      const bx = i * 140 * u + far - 60 * u;
      const bh = floor * (0.5 + ((i * 37) % 30) / 100);
      ctx.fillStyle = i % 2 ? "#120a26" : "#1a1034";
      ctx.fillRect(bx, floor - bh, 124 * u, bh);
      for (let wy = floor - bh + 16 * u; wy < floor - 20 * u; wy += 22 * u) {
        for (let wx = bx + 12 * u; wx < bx + 112 * u; wx += 20 * u) {
          const on = (Math.floor(wx / u) * 7 + Math.floor(wy / u) * 3) % 5 < 2;
          ctx.fillStyle = on ? "#ffd880" : "#261c48";
          ctx.fillRect(wx, wy, 10 * u, 12 * u);
        }
      }
    }
    const signs: Array<[number, string, string]> = [[150, "#ff3bd0", "NOODLES"], [470, "#35f2ff", "ARCADE"], [800, "#ffe23f", "HOTEL"], [1080, "#7dff5a", "KARAOKE"]];
    ctx.font = `700 ${26 * u}px Fredoka, sans-serif`;
    ctx.textAlign = "center";
    for (const [x, colour, text] of signs) {
      const flicker = Math.sin(time * 13 + x) > -0.92 ? 1 : 0.25;
      ctx.globalAlpha = flicker;
      ctx.shadowColor = colour;
      ctx.shadowBlur = 24 * u;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 3 * u;
      ctx.strokeRect(x * u + mid - 70 * u, floor * 0.33, 140 * u, 44 * u);
      ctx.fillStyle = colour;
      ctx.fillText(text, x * u + mid, floor * 0.33 + 31 * u);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    // Steam from a vent.
    ctx.fillStyle = "rgba(200,200,230,0.08)";
    for (let i = 0; i < 6; i += 1) {
      const t = (time * 0.6 + i / 6) % 1;
      ctx.beginPath();
      ctx.arc(700 * u + mid + Math.sin(t * 6) * 10 * u, floor - t * floor * 0.5, (20 + t * 40) * u, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The crowd: colourful people bobbing (and jumping when someone is knocked out).
  const crowdColours = stage === "harbour" ? ["#3a1a30", "#4a2030", "#2a1a3a"] : stage === "rooftop" ? ["#140a24", "#1a1030", "#0e0a1c"] : ["#1a0e30", "#221040", "#140a28"];
  const shirts = ["#c8262e", "#2f6fd8", "#e8a020", "#3ac86a", "#b03ad8", "#e8e8e8"];
  for (let i = 0; i < 28; i += 1) {
    const x = i * 44 * u + near * 0.9 - 40 * u;
    const speed = 3 + (i % 4);
    const bob = Math.abs(Math.sin(time * speed + i)) * (5 + cheer * 14) * u;
    const tall = (44 + ((i * 13) % 18)) * u;
    const body = floor - tall - bob;
    ctx.fillStyle = crowdColours[i % 3];
    ctx.beginPath();
    ctx.arc(x, body, 11 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade(shirts[i % shirts.length], -0.55);
    ctx.beginPath();
    ctx.roundRect(x - 15 * u, body + 9 * u, 30 * u, tall, 6 * u);
    ctx.fill();
    if (i % 3 === 0 || cheer > 0.3) {
      ctx.strokeStyle = crowdColours[i % 3];
      ctx.lineWidth = 6 * u;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + 10 * u, body + 14 * u);
      ctx.lineTo(x + 16 * u + Math.sin(time * 6 + i) * 4 * u, body - 14 * u);
      ctx.stroke();
    }
  }

  // The floor: dock planks, roof tiles, or wet tarmac.
  const ground = ctx.createLinearGradient(0, floor, 0, h);
  ground.addColorStop(0, stage === "harbour" ? "#8a6240" : stage === "rooftop" ? "#4a4a62" : "#1e1a2e");
  ground.addColorStop(1, stage === "harbour" ? "#3a2614" : stage === "rooftop" ? "#16161f" : "#07060c");
  ctx.fillStyle = ground;
  ctx.fillRect(0, floor, w, h - floor);
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 2 * u;
  for (let i = -8; i < 22; i += 1) {
    const x = i * 80 * u + near * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, floor);
    ctx.lineTo(x + (x - w / 2) * 0.9, h);
    ctx.stroke();
  }
  for (let r = 1; r < 5; r += 1) {
    const y = floor + (h - floor) * (r / 5) ** 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(0, floor, w, 3 * u);
  if (stage === "street") {
    // Neon reflections in puddles, and rain.
    ctx.globalAlpha = 0.3;
    for (const [x, colour] of [[150, "#ff3bd0"], [470, "#35f2ff"], [800, "#ffe23f"]] as Array<[number, string]>) {
      ctx.fillStyle = colour;
      ctx.fillRect(x * u + near - 60 * u, floor + 24 * u, 120 * u, 5 * u);
      ctx.fillRect(x * u + near - 40 * u, floor + 40 * u, 80 * u, 3 * u);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(180,200,255,0.25)";
    ctx.lineWidth = 1.2 * u;
    ctx.beginPath();
    for (let i = 0; i < 90; i += 1) {
      const rx = (i * 113 + time * 60) % w;
      const ry = (i * 71 + time * 900) % h;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4 * u, ry + 16 * u);
    }
    ctx.stroke();
  }
  // A soft vignette.
  const v = ctx.createRadialGradient(w / 2, h * 0.55, h * 0.3, w / 2, h * 0.55, w * 0.7);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amount > 0 ? c + (255 - c) * amount : c * (1 + amount));
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/** A small head-and-shoulders portrait for the select screen. */
export function drawPortrait(ctx: CanvasRenderingContext2D, def: FighterDef, w: number, h: number) {
  const look = def.look;
  ctx.fillStyle = "#1a1a2a";
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w / 2, h * 0.5, 4, w / 2, h * 0.5, w * 0.6);
  glow.addColorStop(0, def.energy);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = look.bare ? look.skin : look.top;
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 1.02, w * 0.42, h * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  const c = { x: w / 2, y: h * 0.5 };
  const r = w * 0.2;
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fill();
  drawHair(ctx, look, c, r, 1, 0, false);
  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(c.x - r * 0.45, c.y - r * 0.1, 3, r * 0.3);
  ctx.fillRect(c.x + r * 0.35, c.y - r * 0.1, 3, r * 0.3);
}
