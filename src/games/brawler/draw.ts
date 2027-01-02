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

/** Draws a fighter with its feet at (sx, sy) on screen, `scale` screen pixels per unit. */
export function drawFighter(ctx: CanvasRenderingContext2D, f: Fighter, pose: Pose, sx: number, sy: number, scale: number, time: number) {
  const def = f.def;
  const look = def.look;
  const H = 150 * def.height * scale;
  const face = f.facing;
  const thigh = H * 0.27;
  const shin = H * 0.27;
  const torsoLen = H * 0.3;
  const upper = H * 0.17;
  const lower = H * 0.16;
  const headR = H * 0.075;
  const lying = f.state === "knockdown" || f.state === "ko";
  const hip: V = { x: sx, y: sy - (lying ? H * 0.1 : (thigh + shin) * pose.hip * 0.98) };
  // Limbs: angle 0 points straight down, positive swings forward.
  const down = (from: V, angle: number, length: number): V => ({ x: from.x + Math.sin(angle) * length * face, y: from.y + Math.cos(angle) * length });
  const up = (from: V, angle: number, length: number): V => ({ x: from.x + Math.sin(angle) * length * face, y: from.y - Math.cos(angle) * length });
  let neck: V;
  let shoulder: V;
  if (lying) {
    // Lying on the floor: the body stretches back along the ground.
    neck = { x: hip.x - face * torsoLen, y: hip.y + H * 0.02 };
    shoulder = { x: hip.x - face * torsoLen * 0.88, y: hip.y };
  } else {
    neck = up(hip, pose.torso, torsoLen);
    shoulder = up(hip, pose.torso, torsoLen * 0.88);
  }
  const headC = lying ? { x: neck.x - face * headR * 1.3, y: neck.y - headR * 0.2 } : up(neck, pose.torso + pose.head, headR * 1.25);
  const limb = (from: V, angles: [number, number], a: number, b: number) => {
    const mid = down(from, angles[0], a);
    const end = down(mid, angles[0] + (lying ? angles[1] - angles[0] : angles[1] - angles[0]) * 1, b);
    return [from, mid, end] as const;
  };
  const legB = limb({ x: hip.x - face * H * 0.03, y: hip.y }, pose.legB, thigh, shin);
  const legF = limb({ x: hip.x + face * H * 0.03, y: hip.y }, pose.legF, thigh, shin);
  const armB = limb({ x: shoulder.x - face * H * 0.02, y: shoulder.y }, pose.armB, upper, lower);
  const armF = limb({ x: shoulder.x + face * H * 0.03, y: shoulder.y }, pose.armF, upper, lower);

  const line = (points: readonly V[], width: number, colour: string) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const dark = (colour: string) => shade(colour, -0.25);

  // Shadow on the floor.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(sx, sy + 2, H * (lying ? 0.5 : 0.24), H * 0.04, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back limbs (a little darker), body, then front limbs.
  line(legB, H * 0.11, dark(look.pants));
  line([legB[2], down(legB[2], pose.legB[1] + 1.4, H * 0.06)], H * 0.07, "#2a1e18");
  line(armB, H * 0.075, dark(look.bare ? look.skin : look.top));
  line([armB[1], armB[2]], H * 0.07, dark(look.skin));
  ctx.fillStyle = dark(look.gloves);
  ctx.beginPath();
  ctx.arc(armB[2].x, armB[2].y, H * 0.045, 0, Math.PI * 2);
  ctx.fill();

  // Torso: a tapered shape from hips to shoulders.
  const across = (from: V, width: number) => ({ a: { x: from.x - face * 0 + width, y: from.y }, b: { x: from.x - width, y: from.y } });
  void across;
  line([hip, shoulder], H * 0.2, look.bare ? look.skin : look.top);
  if (look.bare) {
    // Muscles and a vest opening.
    line([{ x: (hip.x * 2 + shoulder.x) / 3, y: (hip.y * 2 + shoulder.y) / 3 }, shoulder], H * 0.05, dark(look.skin));
    line([hip, { x: (hip.x + shoulder.x) / 2, y: (hip.y + shoulder.y) / 2 }], H * 0.2, look.top);
  } else {
    // The gi's crossed collar.
    const chest = { x: (hip.x + shoulder.x * 2) / 3, y: (hip.y + shoulder.y * 2) / 3 };
    line([shoulder, chest], H * 0.03, look.trim);
  }
  // Belt.
  const belt = { x: hip.x + (shoulder.x - hip.x) * 0.12, y: hip.y + (shoulder.y - hip.y) * 0.12 };
  line([{ x: belt.x - face * H * 0.1, y: belt.y }, { x: belt.x + face * H * 0.1, y: belt.y }], H * 0.045, look.trim);
  line([belt, { x: belt.x - face * H * 0.06, y: belt.y + H * 0.1 }], H * 0.025, look.trim);

  line(legF, H * 0.115, look.pants);
  line([legF[2], down(legF[2], pose.legF[1] + 1.4, H * 0.06)], H * 0.07, "#3a2a20");

  // Head and hair.
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.arc(headC.x, headC.y, headR, 0, Math.PI * 2);
  ctx.fill();
  drawHair(ctx, look, headC, headR, face, time, lying);
  // Eyes and a headband line for the karate look.
  if (!lying) {
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(headC.x + face * headR * 0.35 - 1.5, headC.y - headR * 0.15, 3, headR * 0.28);
    if (look.hairStyle === "spiky") line([{ x: headC.x - headR, y: headC.y - headR * 0.45 }, { x: headC.x + headR, y: headC.y - headR * 0.45 }, { x: headC.x - face * headR * 1.6, y: headC.y - headR * 0.2 + Math.sin(time * 10) * 3 }], H * 0.025, look.gloves);
  }

  line(armF, H * 0.08, look.bare ? look.skin : look.top);
  line([armF[1], armF[2]], H * 0.075, look.skin);
  ctx.fillStyle = look.gloves;
  ctx.beginPath();
  ctx.arc(armF[2].x, armF[2].y, H * 0.05, 0, Math.PI * 2);
  ctx.fill();

  // Energy effects for specials.
  if (f.state === "attack" && (f.move === "shock" || f.move === "rising" || f.move === "rush")) {
    ctx.strokeStyle = def.energy;
    ctx.lineWidth = 3;
    ctx.shadowColor = def.energy;
    ctx.shadowBlur = 14;
    if (f.move === "shock") {
      for (let i = 0; i < 7; i += 1) {
        const a = time * 20 + i * 0.9;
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
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(hip.x, hip.y - H * 0.2, H * 0.3, H * 0.55, pose.torso * face, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.shadowBlur = 0;
  }
}

function drawHair(ctx: CanvasRenderingContext2D, look: FighterDef["look"], c: V, r: number, face: number, time: number, lying: boolean) {
  ctx.fillStyle = look.hair;
  switch (look.hairStyle) {
    case "spiky":
      ctx.beginPath();
      ctx.moveTo(c.x - r * 1.05, c.y - r * 0.1);
      for (let i = 0; i <= 6; i += 1) {
        const a = Math.PI + (i / 6) * Math.PI;
        const out = i % 2 ? 1.05 : 1.55;
        ctx.lineTo(c.x + Math.cos(a) * r * out - face * r * 0.2, c.y + Math.sin(a) * r * out);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case "ponytail":
      ctx.beginPath();
      ctx.arc(c.x, c.y - r * 0.15, r * 1.05, Math.PI, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(c.x - face * r * 1.5, c.y + r * 0.2 + Math.sin(time * 8) * 2, r * 0.9, r * 0.35, face * 0.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "bun":
      ctx.beginPath();
      ctx.arc(c.x, c.y - r * 0.15, r * 1.05, Math.PI, 0);
      ctx.fill();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(c.x + side * r * 0.85, c.y - r * 0.75, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "mohawk":
      ctx.beginPath();
      ctx.moveTo(c.x - face * r * 0.9, c.y - r * 0.6);
      ctx.quadraticCurveTo(c.x, c.y - r * 2.1, c.x + face * r * 0.6, c.y - r * 0.8);
      ctx.closePath();
      ctx.fill();
      break;
    case "long":
      ctx.beginPath();
      ctx.arc(c.x, c.y - r * 0.1, r * 1.1, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
      ctx.fillRect(c.x - face * r * 1.1 - (face > 0 ? 0 : r * 0.8), c.y - r * 0.2, r * 0.8, lying ? r : r * 2.2);
      break;
    default:
      // Bald: a shine.
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.arc(c.x - face * r * 0.3, c.y - r * 0.45, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
  }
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

/** The painted stage behind the fight: sky, scenery, crowd and floor. `pan` moves the scenery with the camera. */
export function drawStage(ctx: CanvasRenderingContext2D, stage: string, w: number, h: number, floor: number, pan: number, time: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, floor);
  if (stage === "harbour") {
    sky.addColorStop(0, "#2a1a4a");
    sky.addColorStop(0.55, "#d8583a");
    sky.addColorStop(1, "#ffb347");
  } else if (stage === "rooftop") {
    sky.addColorStop(0, "#050a20");
    sky.addColorStop(1, "#2a3a6a");
  } else {
    sky.addColorStop(0, "#0a0818");
    sky.addColorStop(1, "#2a1040");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, floor);
  const far = -pan * 0.3;
  const near = -pan * 0.7;
  if (stage === "harbour") {
    // Setting sun, sea, cranes and boats.
    ctx.fillStyle = "#ffe0a0";
    ctx.beginPath();
    ctx.arc(w * 0.7 + far, floor * 0.62, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a2a5a";
    ctx.fillRect(0, floor * 0.7, w, floor * 0.3);
    ctx.fillStyle = "rgba(255,200,120,0.35)";
    for (let i = 0; i < 12; i += 1) ctx.fillRect(w * 0.7 + far - 50 + Math.sin(time + i) * 20, floor * 0.72 + i * 8, 100 - i * 6, 2);
    ctx.fillStyle = "#1a0e24";
    for (const x of [80, 420, 980]) {
      ctx.fillRect(x + near, floor * 0.25, 14, floor * 0.5);
      ctx.fillRect(x + near - 60, floor * 0.25, 160, 10);
      ctx.fillRect(x + near + 90, floor * 0.25, 4, 80);
    }
    for (const x of [260, 700]) {
      ctx.beginPath();
      ctx.moveTo(x + near, floor * 0.76);
      ctx.lineTo(x + near + 120, floor * 0.76);
      ctx.lineTo(x + near + 100, floor * 0.82);
      ctx.lineTo(x + near + 16, floor * 0.82);
      ctx.fill();
      ctx.fillRect(x + near + 50, floor * 0.6, 4, floor * 0.16);
    }
  } else if (stage === "rooftop") {
    ctx.fillStyle = "#f4ecd0";
    ctx.beginPath();
    ctx.arc(w * 0.22 + far, floor * 0.25, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 60; i += 1) ctx.fillRect((i * 97) % w, (i * 53) % (floor * 0.6), 2, 2);
    // Layered temple roofs with lanterns.
    for (const [x, y, s] of [[120, 0.62, 1], [520, 0.55, 1.3], [900, 0.64, 0.9]] as Array<[number, number, number]>) {
      const bx = x + near;
      ctx.fillStyle = "#140c1e";
      ctx.fillRect(bx - 40 * s, floor * y, 80 * s, floor);
      for (let k = 0; k < 3; k += 1) {
        ctx.beginPath();
        ctx.moveTo(bx - (80 - k * 18) * s, floor * y - k * 40 * s);
        ctx.quadraticCurveTo(bx, floor * y - (k * 40 + 30) * s, bx + (80 - k * 18) * s, floor * y - k * 40 * s);
        ctx.lineTo(bx + (60 - k * 18) * s, floor * y - k * 40 * s - 8);
        ctx.lineTo(bx - (60 - k * 18) * s, floor * y - k * 40 * s - 8);
        ctx.fill();
      }
      ctx.fillStyle = "#ff5a3a";
      ctx.shadowColor = "#ff5a3a";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.ellipse(bx - 60 * s, floor * y + 14 + Math.sin(time * 2 + x) * 3, 8, 11, 0, 0, Math.PI * 2);
      ctx.ellipse(bx + 60 * s, floor * y + 14 + Math.sin(time * 2 + x + 1) * 3, 8, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  } else {
    // Neon street: buildings with lit windows and glowing signs.
    for (let i = 0; i < 9; i += 1) {
      const bx = i * 150 + far - 60;
      const bh = floor * (0.5 + ((i * 37) % 30) / 100);
      ctx.fillStyle = i % 2 ? "#140c2a" : "#1c1236";
      ctx.fillRect(bx, floor - bh, 130, bh);
      for (let wy = floor - bh + 16; wy < floor - 20; wy += 22) {
        for (let wx = bx + 12; wx < bx + 118; wx += 20) {
          ctx.fillStyle = (wx * 7 + wy * 3) % 5 < 2 ? "#ffd880" : "#2a2050";
          ctx.fillRect(wx, wy, 10, 12);
        }
      }
    }
    const signs: Array<[number, string, string]> = [[160, "#ff3bd0", "NOODLES"], [560, "#35f2ff", "ARCADE"], [920, "#ffe23f", "HOTEL"]];
    ctx.font = "700 26px Fredoka, sans-serif";
    ctx.textAlign = "center";
    for (const [x, colour, text] of signs) {
      const flicker = Math.sin(time * 13 + x) > -0.9 ? 1 : 0.3;
      ctx.globalAlpha = flicker;
      ctx.shadowColor = colour;
      ctx.shadowBlur = 20;
      ctx.fillStyle = colour;
      ctx.fillText(text, x + near, floor * 0.42);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  }
  // The crowd: silhouettes bobbing along the back of the floor.
  ctx.fillStyle = stage === "harbour" ? "#2a1424" : stage === "rooftop" ? "#0a0614" : "#0e0820";
  for (let i = 0; i < 26; i += 1) {
    const x = i * 46 + near * 0.9 - 40;
    const bob = Math.abs(Math.sin(time * (3 + (i % 4)) + i)) * 6;
    const tall = 46 + ((i * 13) % 18);
    ctx.beginPath();
    ctx.arc(x, floor - tall - bob, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 15, floor - tall + 8 - bob, 30, tall);
    if (i % 3 === 0) ctx.fillRect(x + 8, floor - tall - 22 - bob, 6, 22);
  }
  // The floor: planks, stone or wet tarmac.
  const ground = ctx.createLinearGradient(0, floor, 0, h);
  ground.addColorStop(0, stage === "harbour" ? "#7a5a3a" : stage === "rooftop" ? "#4a4a5a" : "#2a2438");
  ground.addColorStop(1, stage === "harbour" ? "#3a2818" : stage === "rooftop" ? "#1a1a24" : "#0a0810");
  ctx.fillStyle = ground;
  ctx.fillRect(0, floor, w, h - floor);
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 2;
  for (let i = -6; i < 20; i += 1) {
    const x = i * 90 + near * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, floor);
    ctx.lineTo(x + (x - w / 2) * 0.8, h);
    ctx.stroke();
  }
  if (stage === "street") {
    // Neon reflections in puddles.
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "#ff3bd0";
    ctx.fillRect(120 + near, floor + 30, 90, 6);
    ctx.fillStyle = "#35f2ff";
    ctx.fillRect(520 + near, floor + 50, 110, 6);
    ctx.globalAlpha = 1;
  }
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
