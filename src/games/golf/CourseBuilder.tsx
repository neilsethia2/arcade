import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { playSound } from "../../services/sound";
import { useSharpCanvas } from "../shared";
import { GRID_H, GRID_W, MAX_DESIGNS, designProblem, designToHole, emptyDesign, paint, playable, squareAt, suggestPar, type Design, type Square } from "./builder";

/**
 * The Course Builder: paint your own hole on a grid, seen from above.
 * Pick a tool on the left, click or drag on the grid, and walls appear
 * wherever the carpet ends. Set the tee and the cup, add bumpers and
 * windmills, choose the par, then play it. Holes save as you go.
 */

type Tool = Square | "tee" | "cup" | "bumper" | "mill";

const TOOLS: Array<{ tool: Tool; label: string; key: string }> = [
  { tool: "c", label: "Carpet", key: "1" },
  { tool: "s", label: "Sand", key: "2" },
  { tool: "w", label: "Water", key: "3" },
  { tool: "x", label: "Brick block", key: "4" },
  { tool: "^", label: "Slope ↑", key: "5" },
  { tool: ">", label: "Slope →", key: "6" },
  { tool: "v", label: "Slope ↓", key: "7" },
  { tool: "<", label: "Slope ←", key: "8" },
  { tool: ".", label: "Rub out", key: "9" },
  { tool: "tee", label: "Tee", key: "T" },
  { tool: "cup", label: "Cup", key: "C" },
  { tool: "bumper", label: "Bumper", key: "B" },
  { tool: "mill", label: "Windmill", key: "M" },
];

const COLOURS: Record<string, string> = { ".": "#1c2a22", c: "#2fbf5a", s: "#ecd6a2", w: "#2a8aff", x: "#b85a44", "^": "#27a850", v: "#27a850", "<": "#27a850", ">": "#27a850" };
const ARROWS: Record<string, string> = { "^": "↑", v: "↓", "<": "←", ">": "→" };

interface Props {
  designs: Design[];
  onChange: (designs: Design[]) => void;
  onPlay: (design: Design) => void;
  onPlayAll: () => void;
  onExit: () => void;
  startId?: string;
}

export function CourseBuilder({ designs, onChange, onPlay, onPlayAll, onExit, startId }: Props) {
  const [selected, setSelected] = useState<string>(() => startId ?? designs[0]?.id ?? "");
  const [tool, setTool] = useState<Tool>("c");
  const [, redraw] = useState(0);
  const canvas = useSharpCanvas(() => redraw((n) => n + 1));
  const painting = useRef<Tool | null>(null);
  const design = designs.find((entry) => entry.id === selected) ?? designs[0];
  const problem = design ? designProblem(design) : null;
  const suggested = design ? suggestPar(design) : 2;
  const walls = useMemo(() => (design ? designToHole(design).extraWalls ?? [] : []), [design]);

  const update = useCallback(
    (next: Design) => {
      onChange(designs.map((entry) => (entry.id === next.id ? next : entry)));
    },
    [designs, onChange],
  );

  const addHole = () => {
    if (designs.length >= MAX_DESIGNS) return;
    const id = `h${Date.now().toString(36)}`;
    const fresh = emptyDesign(id, `My hole ${designs.length + 1}`);
    onChange([...designs, fresh]);
    setSelected(id);
    playSound("place");
  };

  const removeHole = () => {
    if (!design) return;
    const rest = designs.filter((entry) => entry.id !== design.id);
    onChange(rest);
    setSelected(rest[0]?.id ?? "");
    playSound("drop");
  };

  /** Puts the chosen thing on the square under the pointer. */
  const apply = (x: number, y: number, what: Tool) => {
    if (!design) return;
    const centre = { x: x + 0.5, y: y + 0.5 };
    const here = squareAt(design, x, y);
    const dry = playable(here) && here !== "w";
    const same = (point: { x: number; y: number }) => Math.floor(point.x) === x && Math.floor(point.y) === y;
    let next = design;
    if (what === "tee" || what === "cup") {
      if (!dry) return;
      next = { ...design, [what]: centre };
    } else if (what === "bumper" || what === "mill") {
      if (!dry) return;
      const list = what === "bumper" ? design.bumpers : design.mills;
      const has = list.some(same);
      if (painting.current !== what) return;
      const kept = has ? list : [...list, centre];
      next = what === "bumper" ? { ...design, bumpers: kept } : { ...design, mills: kept };
    } else next = paint(design, x, y, what);
    if (next !== design) update(next);
  };

  const cellFrom = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: Math.floor(((event.clientX - rect.left) / rect.width) * GRID_W), y: GRID_H - 1 - Math.floor(((event.clientY - rect.top) / rect.height) * GRID_H) };
  };

  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!design) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = cellFrom(event);
    // Clicking a bumper or windmill that's already there takes it away.
    if (tool === "bumper" || tool === "mill") {
      const list = tool === "bumper" ? design.bumpers : design.mills;
      const found = list.find((point) => Math.floor(point.x) === x && Math.floor(point.y) === y);
      if (found) {
        const kept = list.filter((point) => point !== found);
        update(tool === "bumper" ? { ...design, bumpers: kept } : { ...design, mills: kept });
        painting.current = null;
        return;
      }
    }
    painting.current = tool;
    apply(x, y, tool);
    playSound("tap");
  };
  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!painting.current || painting.current === "tee" || painting.current === "cup") return;
    const { x, y } = cellFrom(event);
    apply(x, y, painting.current);
  };
  const up = () => {
    painting.current = null;
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      const found = TOOLS.find((entry) => entry.key.toLowerCase() === event.key.toLowerCase());
      if (found) setTool(found.tool);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Draw the grid from above.
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx || !design) return;
    const cell = element.width / GRID_W;
    const flip = (y: number) => (GRID_H - y) * cell;
    ctx.clearRect(0, 0, element.width, element.height);
    for (let y = 0; y < GRID_H; y += 1) {
      for (let x = 0; x < GRID_W; x += 1) {
        const square = squareAt(design, x, y);
        ctx.fillStyle = COLOURS[square];
        ctx.fillRect(x * cell, flip(y + 1), cell, cell);
        if (square === "x") {
          ctx.fillStyle = "rgba(255,255,255,0.25)";
          ctx.fillRect(x * cell + 2, flip(y + 1) + cell * 0.45, cell - 4, 2);
        }
        if (ARROWS[square]) {
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.font = `700 ${cell * 0.6}px system-ui`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(ARROWS[square], (x + 0.5) * cell, flip(y + 0.5));
        }
        ctx.strokeStyle = "rgba(255,255,255,0.06)";
        ctx.strokeRect(x * cell, flip(y + 1), cell, cell);
      }
    }
    // The walls the game will build.
    ctx.strokeStyle = "#a8703e";
    ctx.lineWidth = Math.max(3, cell * 0.16);
    ctx.lineCap = "round";
    for (const [a, b] of walls) {
      ctx.beginPath();
      ctx.moveTo(a.x * cell, flip(a.y));
      ctx.lineTo(b.x * cell, flip(b.y));
      ctx.stroke();
    }
    for (const bumper of design.bumpers) {
      ctx.fillStyle = "#ff4d5e";
      ctx.beginPath();
      ctx.arc(bumper.x * cell, flip(bumper.y), cell * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const mill of design.mills) {
      ctx.strokeStyle = "#8a5a32";
      ctx.lineWidth = Math.max(3, cell * 0.14);
      for (const a of [0.4, 0.4 + Math.PI / 2]) {
        ctx.beginPath();
        ctx.moveTo(mill.x * cell - Math.cos(a) * cell * 0.95, flip(mill.y) - Math.sin(a) * cell * 0.95);
        ctx.lineTo(mill.x * cell + Math.cos(a) * cell * 0.95, flip(mill.y) + Math.sin(a) * cell * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = "#f4efe6";
      ctx.beginPath();
      ctx.arc(mill.x * cell, flip(mill.y), cell * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    if (design.tee) {
      ctx.fillStyle = "#1f6a3a";
      ctx.fillRect((design.tee.x - 0.45) * cell, flip(design.tee.y + 0.45), cell * 0.9, cell * 0.9);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(design.tee.x * cell, flip(design.tee.y), cell * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    if (design.cup) {
      ctx.fillStyle = "#050505";
      ctx.beginPath();
      ctx.arc(design.cup.x * cell, flip(design.cup.y), cell * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f4f4f4";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(design.cup.x * cell, flip(design.cup.y));
      ctx.lineTo(design.cup.x * cell, flip(design.cup.y) - cell * 1.1);
      ctx.stroke();
      ctx.fillStyle = "#ff3048";
      ctx.beginPath();
      ctx.moveTo(design.cup.x * cell, flip(design.cup.y) - cell * 1.1);
      ctx.lineTo(design.cup.x * cell + cell * 0.6, flip(design.cup.y) - cell * 0.9);
      ctx.lineTo(design.cup.x * cell, flip(design.cup.y) - cell * 0.7);
      ctx.fill();
    }
  });

  if (!design) {
    return (
      <div className="builder builder--empty">
        <p className="builder__title">Course Builder</p>
        <p className="builder__note">Draw your own holes: carpet, sand, water, slopes, bricks, bumpers and windmills.</p>
        <button type="button" className="gbtn gbtn--primary" onClick={addHole}>
          Make a hole
        </button>
        <button type="button" className="gbtn" onClick={onExit}>
          Back
        </button>
      </div>
    );
  }

  return (
    <div className="builder">
      <div className="builder__tools" role="toolbar" aria-label="Building tools">
        {TOOLS.map((entry) => (
          <button key={entry.tool} type="button" className={`builder__tool${tool === entry.tool ? " builder__tool--on" : ""}`} onClick={() => setTool(entry.tool)} title={`${entry.label} (${entry.key})`}>
            <span className="builder__swatch" data-tool={entry.tool} style={{ background: COLOURS[entry.tool] }}>
              {ARROWS[entry.tool] ?? ""}
            </span>
            {entry.label}
          </button>
        ))}
      </div>
      <div className="builder__board">
        <canvas ref={canvas} className="builder__canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} aria-label="Hole grid" />
        <p className={`builder__status${problem ? " builder__status--problem" : ""}`}>{problem ?? "Ready to play."}</p>
      </div>
      <div className="builder__side">
        <label className="builder__field">
          <span>Name</span>
          <input type="text" value={design.name} maxLength={30} onChange={(event) => update({ ...design, name: event.target.value })} />
        </label>
        <div className="builder__field">
          <span>Par</span>
          <div className="builder__par">
            <button type="button" className="gbtn" onClick={() => update({ ...design, par: Math.max(1, design.par - 1) })} aria-label="Lower par">
              −
            </button>
            <b>{design.par}</b>
            <button type="button" className="gbtn" onClick={() => update({ ...design, par: Math.min(8, design.par + 1) })} aria-label="Raise par">
              +
            </button>
          </div>
          {suggested !== design.par && (
            <button type="button" className="builder__hint" onClick={() => update({ ...design, par: suggested })}>
              Suggested par {suggested}
            </button>
          )}
        </div>
        <button type="button" className="gbtn gbtn--primary" disabled={!!problem} onClick={() => onPlay(design)}>
          Play this hole
        </button>
        <div className="builder__list">
          <p className="builder__list-title">Your holes</p>
          {designs.map((entry, i) => (
            <button key={entry.id} type="button" className={`builder__hole${entry.id === design.id ? " builder__hole--on" : ""}`} onClick={() => setSelected(entry.id)}>
              {i + 1}. {entry.name || "My hole"}
              {designProblem(entry) ? " ⚠" : ""}
            </button>
          ))}
          <div className="builder__row">
            <button type="button" className="gbtn" onClick={addHole} disabled={designs.length >= MAX_DESIGNS}>
              New hole
            </button>
            <button type="button" className="gbtn" onClick={removeHole} disabled={designs.length <= 1}>
              Delete
            </button>
          </div>
          <button type="button" className="gbtn" disabled={!designs.some((entry) => !designProblem(entry))} onClick={onPlayAll}>
            Play all my holes
          </button>
        </div>
        <button type="button" className="gbtn" onClick={onExit}>
          Done
        </button>
      </div>
    </div>
  );
}
