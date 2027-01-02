import { useCallback, useEffect, useRef, useState } from "react";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myBest, myGameValue, saveGameValue, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import { BLOCK, CABS, STEP, TIER_COLOURS, gradeFor, newGame, rescue, speedOf, step, type CabEvent, type CabState, type DriveInput, type GameOptions, type TimeChoice, type WeatherChoice } from "./engine";
import { CabScene, QUALITY_NAMES, type Quality } from "./scene";
import "./cab.css";

/**
 * Rush Hour Cab: drive a taxi round a city that is laid out fresh every
 * game. Stop beside someone waiting (their ring's colour shows how far
 * they're going), follow the green arrow to their landmark, and stop in the
 * column of light. Jumps, near misses and drifts on the way earn tips.
 * Fast drop-offs add time to the clock.
 */

type Phase = "menu" | "countdown" | "driving" | "over";

interface Popup {
  id: number;
  text: string;
  sub?: string;
  colour: string;
  born: number;
}

const TIP_NAMES = { air: "BIG AIR", miss: "NEAR MISS", drift: "DRIFT" };
const RATING = { speedy: ["SPEEDY!", "#3dff6a"], normal: ["NICE", "#ffe23f"], slow: ["MADE IT", "#ff9a2a"] } as const;

const TIMES: TimeChoice[] = ["auto", "day", "sunset", "night"];
const TIME_NAMES = ["Changes", "Day", "Sunset", "Night"];
const WEATHERS: WeatherChoice[] = ["auto", "clear", "rain"];
const WEATHER_NAMES = ["Surprise me", "Clear", "Rain"];
const GFX_NAMES = [...QUALITY_NAMES, "Auto"];

interface Settings {
  car: number;
  gfx: number;
  tod: number;
  wx: number;
}

function loadSettings(): Settings {
  const read = (key: string, max: number, fallback: number) => {
    const value = myGameValue("cab", key);
    return value != null && value >= 0 && value <= max ? Math.round(value) : fallback;
  };
  return { car: read("car", CABS.length - 1, 0), gfx: read("gfx", 4, 4), tod: read("tod", 3, 0), wx: read("wx", 2, 0) };
}

function optionsFor(settings: Settings): GameOptions {
  return { cab: CABS[settings.car], time: TIMES[settings.tod], weather: WEATHERS[settings.wx] };
}

/** Time of day and weather can change mid-shift without a new city. */
function applyLook(state: CabState, settings: Settings) {
  const time = TIMES[settings.tod];
  state.dayMoves = time === "auto";
  if (time === "day") state.dayTime = 0.45;
  if (time === "sunset") state.dayTime = 0.735;
  if (time === "night") state.dayTime = 0.95;
  const weather = WEATHERS[settings.wx];
  if (weather !== "auto") state.rain = weather === "rain";
}

/** A row of choices, like a segmented switch. */
function Choice({ label, names, value, onPick }: { label: string; names: string[]; value: number; onPick: (index: number) => void }) {
  return (
    <div className="cab__choice">
      <span>{label}</span>
      <div role="radiogroup" aria-label={label}>
        {names.map((name, index) => (
          <button key={name} type="button" role="radio" aria-checked={value === index} className={value === index ? "is-on" : ""} onClick={() => onPick(index)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, low, high }: { label: string; value: number; low: number; high: number }) {
  const share = Math.max(0.08, Math.min(1, (value - low) / (high - low)));
  return (
    <div className="cab__stat">
      <span>{label}</span>
      <b>
        <i style={{ width: `${share * 100}%` }} />
      </b>
    </div>
  );
}

export function CabGame() {
  const skin = useSkin("cab");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [phase, setPhase] = useState<Phase>("menu");
  const phaseRef = useRef<Phase>("menu");
  phaseRef.current = phase;
  const [paused, setPaused] = useState(false);
  const [count, setCount] = useState(3);
  const [popups, setPopups] = useState<Popup[]>([]);
  const [result, setResult] = useState<CabState | null>(null);
  const [build, setBuild] = useState(0);
  const game = useRef<CabState>(newGame(Math.random, optionsFor(settings)));
  const scene = useRef<CabScene | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  const held = useRef({ up: false, down: false, left: false, right: false, brake: false });
  const spare = useRef(0);
  const popupId = useRef(0);
  const counter = useRef(0);
  const hud = {
    money: useRef<HTMLSpanElement>(null),
    clock: useRef<HTMLSpanElement>(null),
    speed: useRef<HTMLSpanElement>(null),
    combo: useRef<HTMLSpanElement>(null),
    fareLeft: useRef<HTMLSpanElement>(null),
    distance: useRef<HTMLSpanElement>(null),
  };
  const [ride, setRide] = useState<{ name: string; tier: number; fare: number } | null>(null);

  // A new city (and a new 3D scene for it) each game.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return undefined;
    let created: CabScene | null = null;
    try {
      const gfx = settingsRef.current.gfx;
      created = new CabScene(element, game.current, (gfx === 4 ? 2 : gfx) as Quality, gfx === 4);
    } catch {
      created = null;
    }
    scene.current = created;
    const fit = () => {
      const box = screen.current?.getBoundingClientRect();
      if (box && created) created.resize(Math.round(box.width), Math.round(box.height));
    };
    fit();
    const observer = new ResizeObserver(fit);
    if (screen.current) observer.observe(screen.current);
    created?.update(game.current, 1, [], phaseRef.current === "menu");
    return () => {
      observer.disconnect();
      created?.dispose();
      scene.current = null;
    };
  }, [build, settings.gfx, settings.wx]);

  const change = useCallback((key: keyof Settings, value: number) => {
    const next = { ...settingsRef.current, [key]: value };
    setSettings(next);
    saveGameValue("cab", key, value);
    if (key === "car") {
      game.current.cab = CABS[value];
      scene.current?.setTaxi(CABS[value]);
      playSound("tap");
    }
    if (key === "tod" || key === "wx") applyLook(game.current, next);
  }, []);

  const start = useCallback(() => {
    game.current = newGame(Math.random, optionsFor(settingsRef.current));
    held.current = { up: false, down: false, left: false, right: false, brake: false };
    setBuild((b) => b + 1);
    setPopups([]);
    setRide(null);
    setResult(null);
    setPaused(false);
    setCount(3);
    counter.current = 3;
    setPhase("countdown");
    playSound("tap");
    countPlay("cab");
  }, []);

  useEscape(
    useCallback(() => {
      if (phase === "driving" || phase === "countdown") {
        setPaused((value) => !value);
        return true;
      }
      return false;
    }, [phase]),
  );
  useLookAway(() => (phase === "driving" || phase === "countdown") && setPaused(true));

  const KEYS: Record<string, keyof typeof held.current> = { ArrowUp: "up", w: "up", ArrowDown: "down", s: "down", ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right", " ": "brake" };
  useKeys(
    (event) => {
      const k = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const name = KEYS[k];
      if (name) {
        held.current[name] = true;
        event.preventDefault();
      }
      if (event.repeat) return;
      if ((phase === "menu" || phase === "over") && (k === "Enter" || (k === " " && phase === "menu"))) start();
      if (phase === "driving" && !paused && k === "r") rescue(game.current);
      if (paused && k === "Enter") setPaused(false);
    },
    (event) => {
      const k = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const name = KEYS[k];
      if (name) held.current[name] = false;
    },
  );

  const pop = useCallback((text: string, colour: string, sub?: string) => {
    const id = ++popupId.current;
    setPopups((list) => [...list.slice(-3), { id, text, sub, colour, born: Date.now() }]);
    window.setTimeout(() => setPopups((list) => list.filter((p) => p.id !== id)), 1600);
  }, []);

  function handle(events: CabEvent[]) {
    const state = game.current;
    for (const event of events) {
      switch (event.kind) {
        case "pickup": {
          const landmark = state.landmarks[event.passenger.dest];
          setRide({ name: landmark.name, tier: event.passenger.tier, fare: state.ride?.fare ?? 0 });
          pop(`To ${landmark.name}`, TIER_COLOURS[event.passenger.tier], `${event.limit} seconds`);
          playSound("claim");
          break;
        }
        case "drop": {
          const [label, colour] = RATING[event.rating];
          pop(label, colour, `+$${event.fare}  ·  +${event.bonus}s`);
          setRide(null);
          playSound("bigClear");
          break;
        }
        case "tip":
          pop(`${TIP_NAMES[event.reason]} +$${event.amount}`, "#ffd23f", event.combo > 1 ? `Combo x${event.combo}` : undefined);
          playSound("milestone");
          break;
        case "crash":
          playSound("crash");
          break;
        case "launch":
          playSound("jump");
          break;
        case "land":
          if (event.airTime > 0.3) playSound("drop");
          break;
        case "timeout":
          pop("TOO SLOW!", "#ff3a3a", "Your passenger jumped out");
          setRide(null);
          playSound("caught");
          break;
        case "hurry":
          playSound("pbWarning");
          break;
        case "over":
          submitScore("cab", "money", state.money);
          submitScore("cab", "fares", state.delivered);
          playSound(state.money >= 150 ? "win" : "lose");
          window.setTimeout(() => {
            setResult({ ...state });
            setPhase("over");
          }, 1200);
          break;
        default:
      }
    }
  }

  function drawMap() {
    const element = map.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const state = game.current;
    const size = element.width;
    const span = 260;
    const scale = size / span;
    const taxi = state.taxi;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(20,24,34,0.82)";
    ctx.fillRect(0, 0, size, size);
    // The map turns with the taxi so "up" is always ahead.
    ctx.translate(size / 2, size / 2);
    ctx.rotate(Math.PI + taxi.heading);
    ctx.scale(scale, scale);
    ctx.translate(-taxi.x, -taxi.z);
    for (const block of state.blocks) {
      ctx.fillStyle = block.kind === "park" ? "#3a6a3a" : block.kind === "plaza" ? "#6a6050" : block.kind === "houses" ? "#4a5a3e" : block.kind === "parking" ? "#4a4c52" : "#3a3e4a";
      ctx.fillRect(block.i * BLOCK + 8, block.j * BLOCK + 8, BLOCK - 16, BLOCK - 16);
    }
    state.landmarks.forEach((landmark, index) => {
      const active = state.ride?.passenger.dest === index;
      ctx.fillStyle = active ? "#3dff6a" : landmark.colour;
      ctx.beginPath();
      ctx.arc(landmark.spot.x, landmark.spot.z, active ? 9 : 5, 0, Math.PI * 2);
      ctx.fill();
    });
    if (!state.ride) {
      for (const p of state.passengers) {
        ctx.fillStyle = TIER_COLOURS[p.tier];
        ctx.beginPath();
        ctx.arc(p.x, p.z, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Traffic as small dots, so the map shows how busy the streets are.
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    for (const car of state.traffic) {
      if (Math.abs(car.x - taxi.x) > span || Math.abs(car.z - taxi.z) > span) continue;
      ctx.fillRect(car.x - 2, car.z - 2, 4, 4);
    }
    ctx.restore();
    // The taxi in the middle.
    ctx.fillStyle = state.cab.colour === "#2a2a30" ? "#ffd23f" : state.cab.colour;
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2 - 9);
    ctx.lineTo(size / 2 + 7, size / 2 + 7);
    ctx.lineTo(size / 2 - 7, size / 2 + 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Destination off the map: an edge marker.
    if (state.ride) {
      const spot = state.landmarks[state.ride.passenger.dest].spot;
      const angle = Math.atan2(spot.x - taxi.x, spot.z - taxi.z) - taxi.heading;
      const dist = Math.hypot(spot.x - taxi.x, spot.z - taxi.z);
      if (dist * scale > size / 2 - 10) {
        const r = size / 2 - 10;
        ctx.fillStyle = "#3dff6a";
        ctx.beginPath();
        ctx.arc(size / 2 - Math.sin(angle) * r, size / 2 - Math.cos(angle) * r, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  useAnimationLoop((elapsed) => {
    const state = game.current;
    const dt = Math.min(0.1, elapsed / 1000);
    let events: CabEvent[] = [];
    if (phase === "countdown" && !paused) {
      spare.current += dt;
      if (spare.current >= 0.8) {
        spare.current = 0;
        counter.current -= 1;
        setCount(counter.current);
        if (counter.current <= 0) {
          setPhase("driving");
          playSound("arcadeStart");
        } else playSound("tap");
      }
    }
    if (phase === "driving" && !paused && !state.over) {
      const keys = held.current;
      const input: DriveInput = { throttle: keys.up ? 1 : keys.down ? -1 : 0, steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), handbrake: keys.brake };
      spare.current += dt;
      while (spare.current >= STEP) {
        spare.current -= STEP;
        events = events.concat(step(state, input));
      }
      if (events.length) handle(events);
    }
    scene.current?.update(state, paused ? 0 : dt, events, phase === "menu");
    scene.current?.render(elapsed / 1000);
    if (phase === "driving" || phase === "countdown") {
      if (hud.money.current) hud.money.current.textContent = `$${state.money}`;
      if (hud.clock.current) {
        hud.clock.current.textContent = String(Math.ceil(state.clock));
        hud.clock.current.dataset.low = state.clock <= 10 ? "yes" : "no";
      }
      if (hud.speed.current) hud.speed.current.textContent = String(Math.round(speedOf(state.taxi) * 3.6));
      if (hud.combo.current) hud.combo.current.textContent = state.combo > 1 ? `Combo x${state.combo}` : "";
      if (state.ride) {
        if (hud.fareLeft.current) hud.fareLeft.current.textContent = String(Math.max(0, Math.ceil(state.ride.left)));
        if (hud.distance.current) hud.distance.current.textContent = `${Math.round(state.routeLength)} m`;
      }
      drawMap();
    }
  });

  const best = myBest("cab", "money");

  return (
    <div className="cab" data-phase={phase} data-look={skin}>
      <div className="cab__screen" ref={screen}>
        <canvas ref={canvas} className="cab__canvas" aria-label="Rush Hour Cab" />
        {(phase === "driving" || phase === "countdown") && (
          <div className="cab__hud">
            <div className="cab__money">
              <span ref={hud.money}>$0</span>
              <small ref={hud.combo} />
            </div>
            <div className="cab__clock">
              <span ref={hud.clock}>60</span>
            </div>
            {ride && (
              <div className="cab__fare" style={{ borderColor: TIER_COLOURS[ride.tier] }}>
                <small>Take me to</small>
                <b>{ride.name}</b>
                <div className="cab__fare-row">
                  <span className="cab__fare-time" ref={hud.fareLeft} />
                  <span ref={hud.distance} />
                </div>
              </div>
            )}
            {!ride && phase === "driving" && <div className="cab__find">Find someone waiting: stop inside their ring</div>}
            <canvas ref={map} width={190} height={190} className="cab__map" />
            <div className="cab__speedo">
              <span ref={hud.speed}>0</span>
              <small>km/h</small>
            </div>
            <div className="cab__popups">
              {popups.map((p) => (
                <div key={p.id} className="cab__popup" style={{ color: p.colour }}>
                  <b>{p.text}</b>
                  {p.sub && <span>{p.sub}</span>}
                </div>
              ))}
            </div>
            {phase === "countdown" && <div className="cab__count">{count > 0 ? count : "GO!"}</div>}
          </div>
        )}
        {phase === "menu" && (
          <div className="cab__menu">
            <div className="cab__menu-side">
              <p className="cab__title">RUSH HOUR CAB</p>
              <p className="cab__lead">A new city every shift. Pick people up, race them to their stop, and earn tips for showing off.</p>
              <ul className="cab__how">
                <li>
                  <b>Drive</b> ↑ ↓ ← → or W A S D. <b>Space</b> handbrake for drifts. <b>R</b> if you get stuck.
                </li>
                <li>
                  <b>Pick up:</b> stop inside someone's ring. <span style={{ color: TIER_COLOURS[0] }}>Green</span> is a short trip, <span style={{ color: TIER_COLOURS[3] }}>red</span> is across town.
                </li>
                <li>
                  <b>Drop off:</b> follow the green arrow and stop in the column of light before their time runs out.
                </li>
                <li>
                  <b>Watch out:</b> traffic stops at red lights, and people step out of the way only just in time.
                </li>
              </ul>
              <div className="cab__settings">
                <Choice label="Time of day" names={TIME_NAMES} value={settings.tod} onPick={(v) => change("tod", v)} />
                <Choice label="Weather" names={WEATHER_NAMES} value={settings.wx} onPick={(v) => change("wx", v)} />
                <Choice label="Graphics" names={GFX_NAMES} value={settings.gfx} onPick={(v) => change("gfx", v)} />
              </div>
              <button type="button" className="gbtn gbtn--primary" onClick={start}>
                Start shift <kbd>Enter</kbd>
              </button>
              {best != null && <p className="cab__best">Best day: ${best}</p>}
            </div>
            <div className="cab__garage" role="radiogroup" aria-label="Choose your car">
              {CABS.map((cab, index) => (
                <button key={cab.id} type="button" role="radio" aria-checked={settings.car === index} className={`cab__car${settings.car === index ? " is-on" : ""}`} onClick={() => change("car", index)}>
                  <span className="cab__swatch" style={{ background: cab.colour }} />
                  <b>{cab.name}</b>
                  <small>{cab.blurb}</small>
                  <Stat label="Speed" value={cab.speed} low={28} high={40} />
                  <Stat label="Pickup" value={cab.accel} low={16} high={34} />
                  <Stat label="Grip" value={cab.grip} low={7} high={13} />
                </button>
              ))}
            </div>
          </div>
        )}
        {paused && (phase === "driving" || phase === "countdown") && (
          <div className="cab__card">
            <p className="cab__title cab__title--small">Paused</p>
            <div className="cab__buttons">
              <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
                Carry on <kbd>Enter</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => setPhase("menu")}>
                Quit
              </button>
            </div>
            <div className="cab__settings">
              <Choice label="Time of day" names={TIME_NAMES} value={settings.tod} onPick={(v) => change("tod", v)} />
              <Choice label="Weather" names={WEATHER_NAMES} value={settings.wx} onPick={(v) => change("wx", v)} />
              <Choice label="Graphics" names={GFX_NAMES} value={settings.gfx} onPick={(v) => change("gfx", v)} />
            </div>
          </div>
        )}
        {phase === "over" && result && (
          <div className="cab__card">
            <p className="cab__title cab__title--small">Shift over</p>
            <div className="cab__grade">
              <span>Licence</span>
              <b>{gradeFor(result.money)}</b>
            </div>
            <div className="cab__stats">
              <div>
                <b>${result.money}</b>
                <span>Earned</span>
              </div>
              <div>
                <b>{result.delivered}</b>
                <span>Passengers</span>
              </div>
              <div>
                <b>${result.fares}</b>
                <span>Fares</span>
              </div>
              <div>
                <b>${result.tips}</b>
                <span>Tips</span>
              </div>
              <div>
                <b>x{result.bestCombo}</b>
                <span>Best combo</span>
              </div>
            </div>
            <div className="cab__buttons">
              <button type="button" className="gbtn gbtn--primary" onClick={start}>
                New shift, new city <kbd>Enter</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => setPhase("menu")}>
                Menu
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
