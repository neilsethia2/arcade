import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import "@fontsource/fredoka/latin-500.css";
import "@fontsource/fredoka/latin-700.css";
import { addToTally, countPlay, myBest, myGameValue, saveGameValue, submitScore } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import { CARS, type CarDef } from "./cars";
import {
  BOOST_TIME,
  MAGNET_TIME,
  SHIELD_TIME,
  STEP,
  coinsFor,
  computerDrive,
  newBrain,
  newWorld,
  randomRivals,
  stepWorld,
  type Brain,
  type DriveInput,
  type World,
  type WorldEvent,
} from "./engine";
import { GarageScene, SurvivalScene, type Label, type LookId, type Quality } from "./scene";
import "./survival.css";

/**
 * The Survival Race screen: a garage to pick (and buy) a car, then a round
 * on the crumbling hexagon arena against seven computer cars, then the
 * results with a reward box that fills up round by round. The 3D drawing
 * is in scene.ts and the rules in engine.ts.
 */

type Phase = "garage" | "countdown" | "racing" | "out" | "results";
type JumpState = "jump" | "fly" | "air";

const RIVALS = 7;
const COUNTDOWN = 3;
const QUALITY_NAMES = ["Low", "Medium", "High", "Ultra"];

interface Result {
  place: number;
  knockouts: number;
  coins: number;
  won: boolean;
  pickedUp: number;
  boxFrom: number;
  boxTo: number;
}

interface BoxPrize {
  kind: "car" | "coins";
  car?: CarDef;
  coins?: number;
}

function ownedMask(): number {
  return (myGameValue("survival", "owned") ?? 1) | 1;
}

function ordinal(place: number): string {
  const suffix = place === 1 ? "st" : place === 2 ? "nd" : place === 3 ? "rd" : "th";
  return `${place}${suffix}`;
}

/** How much a finish fills the reward box (out of 100). */
function boxGain(place: number, knockouts: number): number {
  const base = place === 1 ? 40 : place === 2 ? 30 : place === 3 ? 24 : place <= 5 ? 18 : 12;
  return Math.min(60, base + knockouts * 6);
}

export function SurvivalGame() {
  const skin = useSkin("survival") as LookId;
  const profile = useCurrentProfile();
  const [phase, setPhase] = useState<Phase>("garage");
  const [coins, setCoins] = useState(() => myGameValue("survival", "coins") ?? 0);
  const [owned, setOwned] = useState(ownedMask);
  const [chosen, setChosen] = useState(() => Math.min(CARS.length - 1, myGameValue("survival", "car") ?? 0));
  const [browsing, setBrowsing] = useState(chosen);
  const [box, setBox] = useState(() => Math.min(100, myGameValue("survival", "box") ?? 0));
  const [count, setCount] = useState(COUNTDOWN);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState({ left: RIVALS + 1, knockouts: 0, coins: 0, jump: "jump" as JumpState, power: "" as "" | "speed" | "shield" | "magnet" });
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [prize, setPrize] = useState<BoxPrize | null>(null);
  const [opening, setOpening] = useState(false);
  const [showFps, setShowFps] = useState(false);

  const canvas = useRef<HTMLCanvasElement | null>(null);
  const garageCanvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<SurvivalScene | null>(null);
  const garage = useRef<GarageScene | null>(null);
  const world = useRef<World | null>(null);
  const brains = useRef<Brain[]>([]);
  const held = useRef({ left: false, right: false, jump: false });
  const spare = useRef(0);
  const countClock = useRef(0);
  const fastForward = useRef(false);
  const resultTimer = useRef(0);
  const bannerPlan = useRef<Array<{ at: number; text: string }>>([]);
  const labelLayer = useRef<HTMLDivElement | null>(null);
  const labelNodes = useRef(new Map<number, HTMLElement>());
  const jumpRing = useRef<HTMLDivElement | null>(null);
  const powerRing = useRef<HTMLDivElement | null>(null);
  const fpsText = useRef<HTMLSpanElement | null>(null);
  const frameTimes = useRef<number[]>([]);
  const quality = useRef<Quality>(2);
  const raised = useRef(false);

  useEffect(() => () => window.clearTimeout(resultTimer.current), []);

  // ---------- The 3D views ----------

  const arena = phase !== "garage";

  // The arena view lives while a round is on screen, and is rebuilt if the look changes.
  useEffect(() => {
    if (!arena || !canvas.current) return;
    const element = canvas.current;
    const view = new SurvivalScene(element, skin === "night" ? "night" : "sunny");
    view.setQuality(quality.current);
    scene.current = view;
    if (world.current) view.setWorld(world.current);
    const fit = () => view.resize(element.clientWidth, element.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      view.dispose();
      scene.current = null;
    };
  }, [arena, skin]);

  useEffect(() => {
    if (phase !== "garage" || !garageCanvas.current) return;
    const view = new GarageScene(garageCanvas.current, skin === "night" ? "night" : "sunny");
    garage.current = view;
    const element = garageCanvas.current;
    const fit = () => view.resize(element.clientWidth, element.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      view.dispose();
      garage.current = null;
    };
  }, [phase, skin]);

  useEffect(() => {
    const car = CARS[browsing];
    garage.current?.show(car.style, car.paint, car.trim);
  }, [browsing, phase, skin]);

  // ---------- Starting and finishing ----------

  const startRound = useCallback(() => {
    const car: CarDef = CARS[chosen];
    const next = newWorld(car, randomRivals(RIVALS), Math.random, profile?.name ?? "You");
    world.current = next;
    scene.current?.setWorld(next);
    window.clearTimeout(resultTimer.current);
    resultTimer.current = 0;
    brains.current = next.cars.map(() => newBrain());
    held.current = { left: false, right: false, jump: false };
    spare.current = 0;
    countClock.current = 0;
    fastForward.current = false;
    bannerPlan.current = [];
    frameTimes.current = [];
    setBanner(null);
    setPrize(null);
    setOpening(false);
    for (const tag of labelNodes.current.values()) tag.remove();
    labelNodes.current.clear();
    setCount(COUNTDOWN);
    setResult(null);
    setPaused(false);
    setHud({ left: next.cars.length, knockouts: 0, coins: 0, jump: "jump", power: "" });
    setPhase("countdown");
    countPlay("survival");
    playSound("tap");
  }, [chosen, profile?.name]);

  const finish = useCallback(() => {
    const current = world.current;
    if (!current) return;
    const me = current.cars[0];
    const place = me.place ?? current.cars.length;
    const won = current.winner === me.id;
    // Coins picked up on the arena count too.
    const earned = coinsFor(place, me.knockouts) + me.coins;
    const total = (myGameValue("survival", "coins") ?? 0) + earned;
    saveGameValue("survival", "coins", total);
    setCoins(total);
    const boxFrom = Math.min(100, myGameValue("survival", "box") ?? 0);
    const boxTo = Math.min(100, boxFrom + boxGain(place, me.knockouts));
    saveGameValue("survival", "box", boxTo);
    setBox(boxTo);
    if (won) addToTally("survival", "crowns");
    if (me.knockouts > 0) submitScore("survival", "knockouts", me.knockouts);
    setResult({ place, knockouts: me.knockouts, coins: earned, won, pickedUp: me.coins, boxFrom, boxTo });
    setPhase("results");
    fastForward.current = false;
    playSound(won ? "win" : "draw");
  }, []);

  /** Opens a full reward box: a new car now and then, otherwise a pile of coins. */
  function openBox() {
    if (box < 100 || opening) return;
    setOpening(true);
    playSound("chip");
    window.setTimeout(() => {
      const locked = CARS.map((car, index) => ({ car, index })).filter(({ index }) => !(owned & (1 << index)));
      let won: BoxPrize;
      if (locked.length > 0 && Math.random() < 0.4) {
        const pick = locked[Math.floor(Math.random() * locked.length)];
        const mask = owned | (1 << pick.index);
        saveGameValue("survival", "owned", mask);
        setOwned(mask);
        won = { kind: "car", car: pick.car };
      } else {
        const amount = 150 + Math.floor(Math.random() * 6) * 50;
        const total = (myGameValue("survival", "coins") ?? 0) + amount;
        saveGameValue("survival", "coins", total);
        setCoins(total);
        won = { kind: "coins", coins: amount };
      }
      saveGameValue("survival", "box", 0);
      setBox(0);
      setPrize(won);
      setOpening(false);
      playSound("win");
    }, 1100);
  }

  // ---------- The game loop ----------

  /** Keeps the frame rate up: drops to a lighter quality if frames are slow, and steps back up once if there is plenty of time to spare. */
  function watchFrameRate(elapsed: number) {
    const times = frameTimes.current;
    times.push(elapsed);
    if (times.length < 75) return;
    const sorted = times.slice().sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length * 0.6)];
    frameTimes.current = [];
    const view = scene.current;
    if (!view) return;
    if (typical > 21 && quality.current > 0) {
      quality.current = (quality.current - 1) as Quality;
      view.setQuality(quality.current);
    } else if (typical < 12 && quality.current < 3 && !raised.current && window.devicePixelRatio > 1.5) {
      raised.current = true;
      quality.current = (quality.current + 1) as Quality;
      view.setQuality(quality.current);
    }
    if (fpsText.current) fpsText.current.textContent = `${Math.round(1000 / Math.max(1, typical))} fps · ${QUALITY_NAMES[quality.current]}`;
  }

  useAnimationLoop((elapsed) => {
    if (phase === "garage") {
      if (garage.current) {
        garage.current.render(elapsed / 1000);
        // Tell the Mac launch test the 3D preview has drawn.
        if (garageCanvas.current && garageCanvas.current.dataset.drawn !== "yes") garageCanvas.current.dataset.drawn = "yes";
      }
      return;
    }
    const current = world.current;
    const view = scene.current;
    if (!current || !view) return;
    const me = current.cars[0];
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
    if (!paused && phase !== "results") watchFrameRate(elapsed);

    if (phase === "countdown") {
      if (!paused) countClock.current += elapsed / 1000;
      const left = COUNTDOWN - Math.floor(countClock.current);
      if (left !== count) {
        setCount(left);
        playSound(left > 0 ? "tap" : "levelUp");
      }
      if (left <= 0) {
        setPhase("racing");
        showBanner("Collect coins!");
        bannerPlan.current = [
          { at: 6, text: "Press Space twice to fly!" },
          { at: 13, text: "Hit the ramps!" },
          { at: 20, text: "Jump over the pits!" },
        ];
      }
      view.update(current, elapsed / 1000, me);
      drawLabels(view.labels(current, me));
      return;
    }

    let dt = elapsed / 1000;
    if (paused && phase === "racing") dt = 0;
    spare.current += dt * (fastForward.current ? 8 : 1);
    let steps = 0;
    const limit = fastForward.current ? 80 : 8;
    const events: WorldEvent[] = [];
    while (spare.current >= STEP && steps < limit && current.winner === null) {
      const inputs = new Map<number, DriveInput>();
      const keys = held.current;
      inputs.set(0, { steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), jump: keys.jump });
      for (const car of current.cars) if (!car.isPlayer) inputs.set(car.id, computerDrive(current, car, brains.current[car.id]));
      stepWorld(current, inputs);
      handleEvents(current);
      events.push(...current.events);
      spare.current -= STEP;
      steps += 1;
    }
    if (steps === limit) spare.current = 0;

    const standing = current.cars.filter((car) => car.alive && !car.falling).length;
    // On the ground you can jump; in the air, one more press opens the wings.
    const jump: JumpState = me.grounded ? "jump" : me.flown || me.falling ? "air" : "fly";
    const power = me.boost > 0 ? "speed" : me.shield > 0 ? "shield" : me.magnet > 0 ? "magnet" : "";
    // Only re-draw the page when a number changes; the rings are moved directly every frame.
    if (standing !== hud.left || me.knockouts !== hud.knockouts || me.coins !== hud.coins || jump !== hud.jump || power !== hud.power) {
      setHud({ left: standing, knockouts: me.knockouts, coins: me.coins, jump, power });
    }
    if (powerRing.current && power) {
      const left = power === "speed" ? me.boost / BOOST_TIME : power === "shield" ? me.shield / SHIELD_TIME : me.magnet / MAGNET_TIME;
      powerRing.current.style.setProperty("--fill", left.toFixed(3));
    }
    if (phase === "racing" && me.falling) setPhase("out");
    if (current.winner !== null && (phase === "racing" || phase === "out") && !resultTimer.current) {
      resultTimer.current = window.setTimeout(() => {
        resultTimer.current = 0;
        finish();
      }, fastForward.current ? 300 : 2400);
    }
    const followed = me.alive && !me.falling ? me : me.falling && me.y > -12 ? me : null;
    view.update(current, dt, followed, false, events);
    drawLabels(phase === "results" ? [] : view.labels(current, me.alive && !me.falling ? me : null));
    const next = bannerPlan.current[0];
    if (next && current.time >= next.at && phase === "racing") {
      bannerPlan.current.shift();
      showBanner(next.text);
    }
  });

  /** Moves the rivals' name tags and edge arrows without re-rendering the page. */
  function drawLabels(labels: Label[]) {
    const layer = labelLayer.current;
    if (!layer) return;
    const seen = new Set<number>();
    for (const label of labels) {
      seen.add(label.id);
      let tag = labelNodes.current.get(label.id);
      if (!tag) {
        tag = document.createElement("div");
        tag.className = "sr__tag";
        tag.innerHTML = `<span class="sr__tag-name"></span><span class="sr__tag-arrow"></span>`;
        layer.appendChild(tag);
        labelNodes.current.set(label.id, tag);
      }
      tag.style.setProperty("--tag", label.paint);
      (tag.firstChild as HTMLElement).textContent = label.name;
      if (label.onScreen) {
        // Names shrink with distance.
        const scale = Math.max(0.55, Math.min(1, 30 / Math.max(1, label.distance)));
        tag.dataset.mode = "name";
        tag.style.transform = `translate(${label.x * layer.clientWidth}px, ${label.y * layer.clientHeight}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      } else {
        // Pin an arrow to the edge of the view, pointing at the car.
        const w = layer.clientWidth;
        const h = layer.clientHeight;
        const dx = Math.cos(label.angle);
        const dy = Math.sin(label.angle);
        const reach = Math.min((w / 2 - 30) / Math.max(0.001, Math.abs(dx)), (h / 2 - 30) / Math.max(0.001, Math.abs(dy)));
        tag.dataset.mode = "arrow";
        tag.style.transform = `translate(${w / 2 + dx * reach}px, ${h / 2 + dy * reach}px) translate(-50%, -50%) rotate(${label.angle}rad)`;
      }
    }
    for (const [id, tag] of labelNodes.current) {
      if (!seen.has(id)) {
        tag.remove();
        labelNodes.current.delete(id);
      }
    }
  }

  function showBanner(text: string) {
    const id = Date.now() + Math.random();
    setBanner({ id, text });
    window.setTimeout(() => setBanner((current) => (current?.id === id ? null : current)), 2400);
  }

  function showToast(text: string) {
    const id = Date.now() + Math.random();
    setToast({ id, text });
    window.setTimeout(() => setToast((current) => (current?.id === id ? null : current)), 1800);
  }

  function handleEvents(current: World) {
    for (const event of current.events) {
      if (event.kind === "ram" && (event.a === 0 || event.b === 0)) playSound("crash");
      else if (event.kind === "ram") playSound("drop");
      if (event.kind === "jump" && event.car === 0) playSound("jump");
      if (event.kind === "ramp" && event.car === 0) playSound("jump");
      if (event.kind === "glide" && event.car === 0) playSound("power");
      if (event.kind === "coin" && event.car === 0) playSound("eat");
      if (event.kind === "pickup" && event.car === 0) {
        playSound("power");
        showBanner(event.what === "speed" ? "Speed up!" : event.what === "shield" ? "Shield!" : "Coin magnet!");
      }
      if (event.kind === "shrink") showBanner("Arena is shrinking!");
      if (event.kind === "fall") {
        if (event.car === 0) {
          playSound("boom");
        } else if (event.by === 0) {
          playSound("claim");
          showToast(`Knockout! ${current.cars[event.car].name} is out`);
        } else {
          playSound("flag");
        }
      }
    }
  }

  // ---------- Controls ----------

  const pause = useCallback(() => {
    if (phase === "racing" || phase === "countdown") setPaused(true);
  }, [phase]);
  useLookAway(pause);
  useEscape(
    useCallback(() => {
      if ((phase === "racing" || phase === "countdown") && !paused) {
        setPaused(true);
        return true;
      }
      return false;
    }, [phase, paused]),
  );

  const setKey = (key: string, down: boolean): boolean => {
    const keys = held.current;
    if (key === "ArrowLeft" || key === "a" || key === "A") keys.left = down;
    else if (key === "ArrowRight" || key === "d" || key === "D") keys.right = down;
    // Only Space jumps (and a second press in the air flies).
    else if (key === " ") keys.jump = down;
    else return false;
    return true;
  };

  useKeys(
    (event) => {
      if (event.key === "f" || event.key === "F") {
        setShowFps((value) => !value);
        return;
      }
      if (phase === "racing" || phase === "countdown") {
        if (setKey(event.key, true)) {
          event.preventDefault();
          if (paused && event.key === " ") setPaused(false);
          return;
        }
        if (event.key === "p" || event.key === "P") setPaused((value) => !value);
        return;
      }
      if (event.repeat) return;
      if (phase === "garage") {
        if (event.key === "ArrowLeft") setBrowsing((index) => (index + CARS.length - 1) % CARS.length);
        if (event.key === "ArrowRight") setBrowsing((index) => (index + 1) % CARS.length);
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (owned & (1 << browsing)) {
            choose(browsing);
            startRound();
          }
        }
      } else if (phase === "results" && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        if (box >= 100 && !prize) openBox();
        else startRound();
      } else if (phase === "out" && event.key === "Enter") {
        fastForward.current = true;
      }
    },
    (event) => {
      setKey(event.key, false);
    },
  );

  // ---------- The garage ----------

  function choose(index: number) {
    setChosen(index);
    saveGameValue("survival", "car", index);
  }

  function buy(index: number) {
    const car = CARS[index];
    if (coins < car.price || owned & (1 << index)) return;
    const mask = owned | (1 << index);
    const left = coins - car.price;
    saveGameValue("survival", "owned", mask);
    saveGameValue("survival", "coins", left);
    setOwned(mask);
    setCoins(left);
    choose(index);
    playSound("chip");
  }

  const crowns = myBest("survival", "crowns") ?? 0;
  const wallet = (
    <div className="sr-ui__counters">
      <div className="sr-ui__counter">
        <span className="sr-ui__crown" aria-hidden="true" />
        <span>{crowns}</span>
      </div>
      <div className="sr-ui__counter" data-stat="coins">
        <span className="sr-coin" aria-hidden="true" />
        <span>{(coins + (arena && phase !== "results" ? hud.coins : 0)).toLocaleString("en-US")}</span>
      </div>
    </div>
  );

  if (phase === "garage") {
    const car = CARS[browsing];
    const isOwned = (owned & (1 << browsing)) !== 0;
    const stat = (value: number, low: number, high: number) => Math.round(((value - low) / (high - low)) * 100);
    return (
      <div className="sr sr--garage sr-ui" data-skin={skin}>
        <canvas ref={garageCanvas} className="sr-garage__canvas" data-drawn="no" />
        <div className="sr-garage__top">
          <div className="sr-garage__title">
            <span className="sr-ui__label">Garage</span>
            <h2 className="sr-ui__big">{car.name}</h2>
          </div>
          {wallet}
        </div>
        <button type="button" className="sr-ui__round sr-garage__arrow sr-garage__arrow--left" aria-label="Previous car" onClick={() => setBrowsing((browsing + CARS.length - 1) % CARS.length)}>
          ‹
        </button>
        <button type="button" className="sr-ui__round sr-garage__arrow sr-garage__arrow--right" aria-label="Next car" onClick={() => setBrowsing((browsing + 1) % CARS.length)}>
          ›
        </button>
        <div className="sr-garage__stats">
          {[
            ["Speed", stat(car.speed, 12.5, 17.5)],
            ["Handling", stat(car.turn, 2.2, 3.6)],
            ["Weight", stat(car.mass, 0.7, 2)],
          ].map(([label, value]) => (
            <div key={label as string} className="sr-garage__stat">
              <span>{label}</span>
              <span className="sr-garage__bar">
                <span style={{ width: `${Math.max(8, value as number)}%` }} />
              </span>
            </div>
          ))}
        </div>
        <div className="sr-garage__box">
          <span className="sr-ui__gift" aria-hidden="true" />
          <span className="sr-garage__box-bar">
            <span style={{ width: `${box}%` }} />
          </span>
          <span className="sr-garage__box-value">{box}%</span>
        </div>
        <div className="sr-garage__strip" role="list">
          {CARS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className={`sr-garage__chip${index === browsing ? " sr-garage__chip--on" : ""}${owned & (1 << index) ? "" : " sr-garage__chip--locked"}`}
              style={{ "--chip": item.paint } as CSSProperties}
              onClick={() => setBrowsing(index)}
              aria-label={item.name}
              title={item.name}
            >
              {owned & (1 << index) ? (index === chosen ? "✓" : "") : "🔒"}
            </button>
          ))}
        </div>
        <div className="sr-garage__go">
          {isOwned ? (
            <button
              type="button"
              className="sr-ui__button sr-ui__button--green"
              onClick={() => {
                choose(browsing);
                startRound();
              }}
            >
              Play
            </button>
          ) : (
            <button type="button" className="sr-ui__button sr-ui__button--orange" disabled={coins < car.price} onClick={() => buy(browsing)}>
              <span className="sr-coin" aria-hidden="true" /> {car.price.toLocaleString("en-US")}
            </button>
          )}
        </div>
        <p className="sr-garage__help">← → steer · Space jump · Space again to fly · grab the power-ups · hit the ramps</p>
      </div>
    );
  }

  return (
    <div className="sr sr-ui" data-phase={phase} data-skin={skin}>
      <canvas ref={canvas} className="sr__canvas" data-drawn="no" />
      <div className="sr__labels" ref={labelLayer} aria-hidden="true" />

      <div className="sr-hud__left">
        <button type="button" className="sr-ui__round sr-ui__round--small" aria-label="Pause" onClick={() => setPaused((value) => !value)}>
          <span className="sr-ui__pause" aria-hidden="true" />
        </button>
        <div className="sr-ui__counter" data-stat="left">
          <span className="sr-ui__car" aria-hidden="true" />
          <span>{hud.left}</span>
        </div>
        {hud.knockouts > 0 && (
          <div className="sr-ui__counter sr-ui__counter--red">
            <span aria-hidden="true">💥</span>
            <span>{hud.knockouts}</span>
          </div>
        )}
      </div>
      <div className="sr-hud__right">{wallet}</div>

      {showFps && (
        <div className="sr-hud__fps">
          <span ref={fpsText}>measuring…</span>
        </div>
      )}

      {banner && (
        <div className="sr__banner-top" key={banner.id}>
          {banner.text}
        </div>
      )}

      {(phase === "racing" || phase === "countdown") && (
        <div className="sr-hud__bottom">
          <div className="sr-hud__keys" aria-hidden="true">
            <span className="sr-ui__key">←</span>
            <span className="sr-ui__key">→</span>
          </div>
          {hud.power && (
            <div className="sr-hud__power" ref={powerRing} data-power={hud.power}>
              <span className="sr-hud__power-icon">{hud.power === "speed" ? "⚡" : hud.power === "shield" ? "🛡" : "🧲"}</span>
            </div>
          )}
          <div className="sr-hud__jump" ref={jumpRing} data-state={hud.jump}>
            <span className="sr-hud__jump-label">{hud.jump === "jump" ? "JUMP" : "FLY"}</span>
            <span className="sr-hud__jump-key">Space</span>
            <span className="sr-hud__jump-fly">×2 fly</span>
          </div>
        </div>
      )}

      {phase === "countdown" && !paused && (
        <div className="sr__count" key={count}>
          {count > 0 ? count : "GO!"}
        </div>
      )}
      {toast && (
        <div className="sr__toast" key={toast.id}>
          {toast.text}
        </div>
      )}
      {(phase === "racing" || phase === "countdown") && paused && (
        <div className="sr-ui__overlay">
          <div className="sr-ui__panel">
            <h2 className="sr-ui__big">Paused</h2>
            <div className="sr-ui__row">
              <button type="button" className="sr-ui__button sr-ui__button--green" onClick={() => setPaused(false)}>
                Resume
              </button>
              <button type="button" className="sr-ui__button sr-ui__button--blue" onClick={() => setPhase("garage")}>
                Garage
              </button>
            </div>
            <p className="sr-ui__small">Press F to show the frame rate.</p>
          </div>
        </div>
      )}
      {phase === "out" && world.current && (
        <div className="sr-ui__strip">
          <strong>You're out! {world.current.cars[0].place ? `${ordinal(world.current.cars[0].place)} place` : ""}</strong>
          <button type="button" className="sr-ui__button sr-ui__button--orange sr-ui__button--small" onClick={() => (fastForward.current = true)}>
            Skip <kbd>Enter</kbd>
          </button>
        </div>
      )}
      {phase === "results" && result && (
        <div className="sr-ui__overlay sr-ui__overlay--results">
          <div className="sr-ui__panel sr-results">
            {result.won && <div className="sr-results__confetti" aria-hidden="true" />}
            <div className="sr-results__place" data-won={result.won || undefined}>
              {result.won ? <span className="sr-ui__crown sr-ui__crown--big" aria-hidden="true" /> : null}
              <span>{result.won ? "ARENA KING!" : ordinal(result.place)}</span>
            </div>
            <div className="sr-results__chips">
              <div className="sr-results__chip">
                <span>Place</span>
                <strong>{ordinal(result.place)}</strong>
              </div>
              <div className="sr-results__chip">
                <span>Knockouts</span>
                <strong>{result.knockouts}</strong>
              </div>
              <div className="sr-results__chip sr-results__chip--gold">
                <span>Coins</span>
                <strong>+{result.coins}</strong>
              </div>
            </div>

            <div className="sr-box" data-state={prize ? "open" : opening ? "opening" : box >= 100 ? "full" : "filling"}>
              <div className="sr-box__gift">
                <span className="sr-box__base" />
                <span className="sr-box__lid" />
                <span className="sr-box__ribbon" />
              </div>
              {prize ? (
                <div className="sr-box__prize">
                  {prize.kind === "car" ? (
                    <>
                      <span className="sr-box__prize-swatch" style={{ background: prize.car!.paint }} />
                      <strong>New car: {prize.car!.name}!</strong>
                    </>
                  ) : (
                    <>
                      <span className="sr-coin" aria-hidden="true" />
                      <strong>+{prize.coins} coins</strong>
                    </>
                  )}
                </div>
              ) : (
                <div className="sr-box__progress">
                  <span className="sr-box__bar">
                    <span style={{ "--from": `${result.boxFrom}%`, "--to": `${result.boxTo}%` } as CSSProperties} />
                  </span>
                  <span className="sr-box__value">{box >= 100 ? "Reward box full!" : `Reward box ${result.boxTo}%`}</span>
                </div>
              )}
            </div>

            <div className="sr-ui__row">
              {box >= 100 && !prize ? (
                <button type="button" className="sr-ui__button sr-ui__button--orange" onClick={openBox} disabled={opening}>
                  Open box
                </button>
              ) : (
                <button type="button" className="sr-ui__button sr-ui__button--green" onClick={startRound}>
                  Play again
                </button>
              )}
              <button type="button" className="sr-ui__button sr-ui__button--blue" onClick={() => setPhase("garage")}>
                Garage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
