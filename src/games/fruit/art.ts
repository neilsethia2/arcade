import { FRUITS } from "./engine";

/**
 * Fruit Slicer's fruit, drawn in code once per size and kept as pictures.
 * Each whole fruit has its own shape and skin (dimpled citrus peel, a
 * striped watermelon, a fuzzy kiwi, a hairy coconut, a plum's dusty bloom),
 * and each has a cut face showing what's inside (citrus segments, a melon's
 * seeds in rows, an apple core, a kiwi's ring of seeds, a peach stone).
 */

type Kind = keyof typeof FRUITS;

const cache = new Map<string, HTMLCanvasElement>();

/** A tiny repeatable random number generator, so a fruit's spots don't jump about. */
function seeded(seed: number) {
  let value = seed * 9301 + 49297;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function canvasFor(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.max(8, Math.ceil(size));
  return canvas;
}

/** The outline of each whole fruit, centred on 0,0. */
function outline(ctx: CanvasRenderingContext2D, kind: Kind, r: number) {
  ctx.beginPath();
  switch (kind) {
    case "watermelon":
      ctx.ellipse(0, 0, r * 1.22, r * 0.96, 0, 0, Math.PI * 2);
      break;
    case "lemon":
      // An oval with a little point at each end.
      ctx.moveTo(-r * 1.28, 0);
      ctx.bezierCurveTo(-r * 1.1, -r * 0.2, -r * 0.9, -r * 0.92, 0, -r * 0.9);
      ctx.bezierCurveTo(r * 0.9, -r * 0.92, r * 1.1, -r * 0.2, r * 1.28, 0);
      ctx.bezierCurveTo(r * 1.1, r * 0.2, r * 0.9, r * 0.92, 0, r * 0.9);
      ctx.bezierCurveTo(-r * 0.9, r * 0.92, -r * 1.1, r * 0.2, -r * 1.28, 0);
      break;
    case "apple":
      // Two shoulders at the top, narrowing a little to the bottom.
      ctx.moveTo(0, -r * 0.72);
      ctx.bezierCurveTo(r * 0.45, -r * 1.12, r * 1.12, -r * 0.9, r * 1.02, -r * 0.1);
      ctx.bezierCurveTo(r * 0.96, r * 0.62, r * 0.55, r * 1.02, r * 0.18, r * 0.96);
      ctx.quadraticCurveTo(0, r * 0.9, -r * 0.18, r * 0.96);
      ctx.bezierCurveTo(-r * 0.55, r * 1.02, -r * 0.96, r * 0.62, -r * 1.02, -r * 0.1);
      ctx.bezierCurveTo(-r * 1.12, -r * 0.9, -r * 0.45, -r * 1.12, 0, -r * 0.72);
      break;
    case "peach":
    case "plum":
      // Round, with a dip at the top where the stalk was.
      ctx.moveTo(0, -r * 0.86);
      ctx.bezierCurveTo(r * 0.5, -r * 1.08, r * 1.04, -r * 0.6, r * 1.0, r * 0.05);
      ctx.bezierCurveTo(r * 0.96, r * 0.7, r * 0.5, r * 1.02, 0, r * 1.0);
      ctx.bezierCurveTo(-r * 0.5, r * 1.02, -r * 0.96, r * 0.7, -r * 1.0, r * 0.05);
      ctx.bezierCurveTo(-r * 1.04, -r * 0.6, -r * 0.5, -r * 1.08, 0, -r * 0.86);
      break;
    case "kiwi":
      ctx.ellipse(0, 0, r * 1.15, r * 0.88, 0, 0, Math.PI * 2);
      break;
    default:
      ctx.arc(0, 0, r, 0, Math.PI * 2);
  }
  ctx.closePath();
}

function shade(ctx: CanvasRenderingContext2D, r: number, light: string, mid: string, dark: string) {
  const gradient = ctx.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.05, 0, 0, r * 1.3);
  gradient.addColorStop(0, light);
  gradient.addColorStop(0.45, mid);
  gradient.addColorStop(1, dark);
  ctx.fillStyle = gradient;
  ctx.fill();
}

function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const gradient = ctx.createLinearGradient(0, -length * 0.3, 0, length * 0.3);
  gradient.addColorStop(0, "#7fd65a");
  gradient.addColorStop(1, "#2e8a34");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(length * 0.5, -length * 0.42, length, 0);
  ctx.quadraticCurveTo(length * 0.5, length * 0.42, 0, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(20,70,20,0.6)";
  ctx.lineWidth = Math.max(1, length * 0.05);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(length * 0.9, 0);
  ctx.stroke();
  ctx.restore();
}

function stalk(ctx: CanvasRenderingContext2D, r: number, top: number) {
  ctx.strokeStyle = "#5a3418";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(2, r * 0.11);
  ctx.beginPath();
  ctx.moveTo(0, top + r * 0.1);
  ctx.quadraticCurveTo(r * 0.05, top - r * 0.2, r * 0.18, top - r * 0.38);
  ctx.stroke();
}

/** Tiny dimples on citrus peel. */
function dimples(ctx: CanvasRenderingContext2D, r: number, colour: string, count: number, random: () => number) {
  ctx.fillStyle = colour;
  for (let i = 0; i < count; i += 1) {
    const a = random() * Math.PI * 2;
    const d = Math.sqrt(random()) * r * 1.1;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, Math.max(0.6, r * 0.025), 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintWhole(ctx: CanvasRenderingContext2D, kind: Kind, r: number) {
  const random = seeded(kind.length * 17 + r);
  const look = FRUITS[kind];
  // A soft dark rim all round gives each fruit weight.
  ctx.save();
  outline(ctx, kind, r);
  ctx.save();
  ctx.clip();
  switch (kind) {
    case "watermelon": {
      ctx.fillStyle = "#2b7a30";
      ctx.fillRect(-r * 1.4, -r * 1.2, r * 2.8, r * 2.4);
      // Jagged light and dark stripes running end to end.
      for (let i = -4; i <= 4; i += 1) {
        ctx.fillStyle = i % 2 ? "#1d5c24" : "#7cc85a";
        ctx.beginPath();
        const y = i * r * 0.24;
        ctx.moveTo(-r * 1.3, y);
        for (let x = -r * 1.3; x <= r * 1.3; x += r * 0.12) ctx.lineTo(x, y + Math.sin(x * 0.4 + i) * r * 0.05 + (random() - 0.5) * r * 0.05 - r * 0.06);
        for (let x = r * 1.3; x >= -r * 1.3; x -= r * 0.12) ctx.lineTo(x, y + Math.sin(x * 0.4 + i) * r * 0.05 + (random() - 0.5) * r * 0.05 + r * 0.06);
        ctx.fill();
      }
      break;
    }
    case "orange":
      outline(ctx, kind, r);
      shade(ctx, r, "#ffd27a", "#ff9a1f", "#c75f08");
      dimples(ctx, r, "rgba(170,80,0,0.28)", 160, random);
      dimples(ctx, r, "rgba(255,230,160,0.35)", 60, random);
      // The navel.
      ctx.fillStyle = "#c06a12";
      ctx.beginPath();
      ctx.arc(r * 0.2, r * 0.25, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "lemon":
      outline(ctx, kind, r);
      shade(ctx, r, "#fffbb0", "#f7dc1a", "#b99a05");
      dimples(ctx, r, "rgba(150,120,0,0.25)", 140, random);
      break;
    case "apple": {
      outline(ctx, kind, r);
      shade(ctx, r, "#ff8a7a", "#d62a2a", "#7a0c12");
      // Faint yellow streaks running down from the top.
      ctx.strokeStyle = "rgba(255,210,120,0.1)";
      ctx.lineWidth = Math.max(1, r * 0.05);
      for (let i = -3; i <= 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(i * r * 0.12, -r * 0.7);
        ctx.quadraticCurveTo(i * r * 0.22, 0, i * r * 0.16, r * 0.9);
        ctx.stroke();
      }
      // The dip round the stalk.
      const dip = ctx.createRadialGradient(0, -r * 0.7, 0, 0, -r * 0.7, r * 0.45);
      dip.addColorStop(0, "rgba(60,0,0,0.55)");
      dip.addColorStop(1, "rgba(60,0,0,0)");
      ctx.fillStyle = dip;
      ctx.fillRect(-r, -r * 1.2, r * 2, r);
      break;
    }
    case "kiwi":
      outline(ctx, kind, r);
      shade(ctx, r, "#c09a62", "#8a6a3a", "#4a3418");
      // Fuzz: lots of tiny short hairs.
      ctx.strokeStyle = "rgba(60,40,15,0.45)";
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 260; i += 1) {
        const a = random() * Math.PI * 2;
        const d = Math.sqrt(random()) * r * 1.15;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (random() - 0.5) * r * 0.1, y + (random() - 0.5) * r * 0.1);
        ctx.stroke();
      }
      break;
    case "peach": {
      outline(ctx, kind, r);
      shade(ctx, r, "#ffe0b0", "#ffa57a", "#d9603a");
      // A red blush on one cheek.
      const blush = ctx.createRadialGradient(r * 0.35, r * 0.1, 0, r * 0.35, r * 0.1, r * 0.9);
      blush.addColorStop(0, "rgba(220,40,50,0.55)");
      blush.addColorStop(1, "rgba(220,40,50,0)");
      ctx.fillStyle = blush;
      ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
      // The crease down one side.
      ctx.strokeStyle = "rgba(150,50,30,0.45)";
      ctx.lineWidth = Math.max(1.2, r * 0.06);
      ctx.beginPath();
      ctx.moveTo(-r * 0.05, -r * 0.8);
      ctx.quadraticCurveTo(-r * 0.45, 0, -r * 0.1, r * 0.95);
      ctx.stroke();
      break;
    }
    case "plum": {
      outline(ctx, kind, r);
      shade(ctx, r, "#c27ae6", "#6a2a8a", "#2a0a3a");
      // The dusty white bloom plums have.
      const bloom = ctx.createRadialGradient(-r * 0.2, -r * 0.1, r * 0.2, 0, 0, r * 1.1);
      bloom.addColorStop(0, "rgba(220,200,240,0.28)");
      bloom.addColorStop(1, "rgba(220,200,240,0)");
      ctx.fillStyle = bloom;
      ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
      ctx.strokeStyle = "rgba(30,0,40,0.4)";
      ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.82);
      ctx.quadraticCurveTo(r * 0.35, 0, r * 0.05, r * 0.95);
      ctx.stroke();
      break;
    }
    case "coconut": {
      outline(ctx, kind, r);
      shade(ctx, r, "#a0713f", "#6b4425", "#2e1a0a");
      // Coarse fibres in every direction.
      for (let i = 0; i < 180; i += 1) {
        const a = random() * Math.PI * 2;
        const d = random() * r;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const turn = a + Math.PI / 2 + (random() - 0.5);
        const length = r * (0.15 + random() * 0.3);
        ctx.strokeStyle = random() < 0.5 ? "rgba(40,22,8,0.5)" : "rgba(190,140,90,0.35)";
        ctx.lineWidth = 0.8 + random();
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(turn) * length, y + Math.sin(turn) * length);
        ctx.stroke();
      }
      // The three dark "eyes".
      ctx.fillStyle = "#1e1008";
      for (const [ex, ey] of [[-0.18, -0.1], [0.18, -0.1], [0, 0.18]]) {
        ctx.beginPath();
        ctx.ellipse(ex * r, ey * r, r * 0.09, r * 0.07, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    default:
  }
  // Shadow on the lower right, as if lit from the top left.
  const rim = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.6, 0, 0, r * 1.35);
  rim.addColorStop(0, "rgba(0,0,0,0)");
  rim.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = rim;
  ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);
  ctx.restore();

  // A glossy highlight (coconut and kiwi are matt, so theirs is faint).
  const gloss = kind === "coconut" || kind === "kiwi" ? 0.12 : kind === "plum" ? 0.3 : 0.5;
  const highlight = ctx.createRadialGradient(-r * 0.38, -r * 0.42, 0, -r * 0.38, -r * 0.42, r * 0.42);
  highlight.addColorStop(0, `rgba(255,255,255,${gloss})`);
  highlight.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = highlight;
  ctx.beginPath();
  ctx.ellipse(-r * 0.38, -r * 0.42, r * 0.42, r * 0.3, -0.6, 0, Math.PI * 2);
  ctx.fill();

  if (kind === "apple") {
    stalk(ctx, r, -r * 0.72);
    leaf(ctx, r * 0.12, -r * 0.92, r * 0.62, -0.5);
  } else if (kind === "peach") {
    stalk(ctx, r, -r * 0.86);
    leaf(ctx, r * 0.1, -r * 1.02, r * 0.55, -0.3);
  } else if (kind === "plum") stalk(ctx, r, -r * 0.82);
  else if (kind === "lemon" || kind === "orange") {
    // The little green button where the stalk joined.
    ctx.fillStyle = "#5d8a2a";
    ctx.beginPath();
    ctx.arc(kind === "lemon" ? -r * 1.22 : 0, kind === "lemon" ? 0 : -r * 0.96, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  void look;
}

/** The inside of a fruit cut straight through the middle, as a full disc. */
function paintFace(ctx: CanvasRenderingContext2D, kind: Kind, r: number) {
  const random = seeded(kind.length * 31 + r);
  const look = FRUITS[kind];
  const disc = (radius: number, fill: string | CanvasGradient) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  const glow = (radius: number, inner: string, outer: string) => {
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(1, outer);
    return gradient;
  };
  switch (kind) {
    case "watermelon": {
      disc(r, "#2b7a30");
      disc(r * 0.93, "#d8f2b0");
      disc(r * 0.86, glow(r * 0.86, "#ff5a68", "#e8283a"));
      // Black seeds in a ring.
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2 + 0.2;
        const d = r * (0.42 + (i % 2) * 0.16);
        ctx.save();
        ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = "#1a1210";
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.045, r * 0.085, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(-r * 0.012, -r * 0.05, r * 0.02, r * 0.04);
        ctx.restore();
      }
      break;
    }
    case "orange":
    case "lemon": {
      disc(r, kind === "orange" ? "#f08a12" : "#e8c80a");
      disc(r * 0.9, kind === "orange" ? "#fff1d8" : "#fffbe0");
      const segments = kind === "orange" ? 10 : 9;
      for (let i = 0; i < segments; i += 1) {
        const a0 = (i / segments) * Math.PI * 2 + 0.05;
        const a1 = ((i + 1) / segments) * Math.PI * 2 - 0.05;
        ctx.fillStyle = glow(r * 0.82, kind === "orange" ? "#ffcf6a" : "#fff7a0", kind === "orange" ? "#ff9a24" : "#f2d92a");
        ctx.beginPath();
        ctx.moveTo(Math.cos((a0 + a1) / 2) * r * 0.09, Math.sin((a0 + a1) / 2) * r * 0.09);
        ctx.arc(0, 0, r * 0.82, a0, a1);
        ctx.closePath();
        ctx.fill();
        // Juicy little sacs catching the light.
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = Math.max(0.6, r * 0.025);
        for (let k = 0; k < 3; k += 1) {
          const a = a0 + (a1 - a0) * (0.25 + k * 0.25);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
          ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
          ctx.stroke();
        }
      }
      disc(r * 0.09, "#fff8ea");
      break;
    }
    case "apple": {
      disc(r, "#c8232a");
      disc(r * 0.94, glow(r * 0.94, "#fffbe6", "#f5e6a8"));
      // The core: a five-pointed star of seed pockets.
      ctx.strokeStyle = "rgba(170,140,60,0.6)";
      ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.beginPath();
      for (let i = 0; i <= 10; i += 1) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const d = i % 2 ? r * 0.16 : r * 0.38;
        if (i === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
        else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      ctx.stroke();
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.save();
        ctx.translate(Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = "#5a2e10";
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.05, r * 0.09, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "kiwi": {
      disc(r, "#6e5228");
      disc(r * 0.93, glow(r * 0.93, "#d2f08a", "#62b22e"));
      // Pale rays and a ring of black seeds round the white heart.
      ctx.strokeStyle = "rgba(230,255,200,0.45)";
      ctx.lineWidth = Math.max(0.6, r * 0.02);
      for (let i = 0; i < 28; i += 1) {
        const a = (i / 28) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25);
        ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
        ctx.stroke();
      }
      ctx.fillStyle = "#141008";
      for (let i = 0; i < 34; i += 1) {
        const a = (i / 34) * Math.PI * 2 + random() * 0.08;
        const d = r * (0.3 + random() * 0.08);
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 0.022, r * 0.04, a, 0, Math.PI * 2);
        ctx.fill();
      }
      disc(r * 0.24, glow(r * 0.24, "#ffffff", "#f0f7d8"));
      break;
    }
    case "peach":
    case "plum": {
      disc(r, kind === "peach" ? "#ef7a4a" : "#4a1a62");
      disc(r * 0.94, glow(r * 0.94, kind === "peach" ? "#ffe18a" : "#fff08a", kind === "peach" ? "#ffa63a" : "#f0c23a"));
      // A red tinge round the stone, then the stone itself.
      disc(r * 0.5, glow(r * 0.5, "rgba(200,60,30,0.6)", "rgba(200,60,30,0)"));
      ctx.fillStyle = "#7a3a1a";
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.3, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(40,15,5,0.6)";
      ctx.lineWidth = Math.max(1, r * 0.03);
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.22, i * r * 0.12);
        ctx.quadraticCurveTo(0, i * r * 0.12 + r * 0.05, r * 0.22, i * r * 0.12);
        ctx.stroke();
      }
      break;
    }
    case "coconut": {
      disc(r, "#4a2e14");
      disc(r * 0.86, "#7a5230");
      disc(r * 0.8, glow(r * 0.8, "#ffffff", "#f1ece2"));
      // The hollow middle, with a little milk.
      disc(r * 0.5, glow(r * 0.5, "rgba(230,235,245,1)", "rgba(200,210,225,1)"));
      break;
    }
    default:
  }
  // Wet shine across the cut face.
  const shine = ctx.createLinearGradient(-r, -r, r, r);
  shine.addColorStop(0, "rgba(255,255,255,0.28)");
  shine.addColorStop(0.5, "rgba(255,255,255,0)");
  shine.addColorStop(1, "rgba(0,0,0,0.12)");
  ctx.fillStyle = shine;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  void look;
}

/** The whole fruit as a picture, `pad` times its radius across, drawn at `scale` pixels per game unit. */
export function wholeSprite(kind: Kind, r: number, scale: number): HTMLCanvasElement {
  const px = Math.round(r * scale);
  const key = `w${kind}${px}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = canvasFor(px * 3);
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  paintWhole(ctx, kind, px);
  cache.set(key, canvas);
  return canvas;
}

export function faceSprite(kind: Kind, r: number, scale: number): HTMLCanvasElement {
  const px = Math.round(r * scale);
  const key = `f${kind}${px}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = canvasFor(px * 2 + 4);
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  paintFace(ctx, kind, px);
  cache.set(key, canvas);
  return canvas;
}
