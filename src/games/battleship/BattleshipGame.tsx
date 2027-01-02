import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { nearby, useNearbyState } from "../../services/nearby";
import { NearbyBar, NearbyLobby, useLeaveNearbyOnExit, useLockstep } from "../nearby";
import { useKeys } from "../shared";
import {
  FLEET,
  SIZE,
  allSunk,
  canPlace,
  chooseShot,
  fire,
  isSunk,
  kindOf,
  knowledgeOf,
  newWaters,
  randomFleet,
  shipCells,
  squareName,
  type Level,
  type Ship,
  type Waters,
} from "./engine";
import "./battleship.css";

/**
 * The Battleship screen: your waters on the left with your fleet, the
 * enemy's waters on the right where you call your shots. First you place
 * your ships (drag-free: pick a ship, point, click; R turns it), then the
 * two sides take turns firing. Against the computer, or two players
 * passing the Mac between turns with a cover screen so neither sees the
 * other's fleet.
 */

type Opponent = "computer" | "human" | "nearby";
/** Nearby: each Mac places its own fleet, then the two fire in turn. */
type NearbyMove = { type: "fleet"; ships: Ship[] } | { type: "fire"; cell: number } | { type: "reset" };
type Side = 0 | 1;
type Phase = "placing" | "handover" | "battle" | "over";

const OPPONENTS: Array<{ value: Opponent; label: string }> = [
  { value: "computer", label: "vs Computer" },
  { value: "human", label: "Two players" },
  { value: "nearby", label: "Nearby" },
];
const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const ROW_LABELS = "ABCDEFGHIJ".split("");

interface Log {
  text: string;
  tone: "miss" | "hit" | "sunk" | "info";
}

export function BattleshipGame() {
  const [opponent, setOpponent] = useState<Opponent>("computer");
  const [level, setLevel] = useState<Level>("medium");
  const [phase, setPhase] = useState<Phase>("placing");
  /** Whose fleet is being placed, or whose turn it is to fire. */
  const [active, setActive] = useState<Side>(0);
  const [fleets, setFleets] = useState<[Ship[], Ship[]]>([[], []]);
  /** waters[s] is side s's sea, with the shots fired at it. */
  const [waters, setWaters] = useState<[Waters, Waters]>([newWaters([]), newWaters([])]);
  const [selected, setSelected] = useState<string | null>(FLEET[0].id);
  const [horizontal, setHorizontal] = useState(true);
  const [hover, setHover] = useState<number | null>(null);
  const [log, setLog] = useState<Log>({ text: "Place your fleet. Pick a ship, then click your waters. R turns it.", tone: "info" });
  const [winner, setWinner] = useState<Side | null>(null);
  const [shotsFired, setShotsFired] = useState(0);
  const [lastShot, setLastShot] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);

  const link = useNearbyState();
  useLeaveNearbyOnExit();
  const online = opponent === "nearby" && link.phase === "playing" && link.game === "battleship";
  const me: Side = link.mySeat === 0 ? 0 : 1;
  const seatName = (seat: number) => link.seats.find((x) => x.seat === seat)?.name ?? `Player ${seat + 1}`;
  /** Nearby: which seats have sent their finished fleet. */
  const readySeats = useRef(new Set<number>());
  const [waitingForFleet, setWaitingForFleet] = useState(false);

  const placingShips = fleets[active];

  const reset = useCallback(() => {
    setPhase("placing");
    setActive(0);
    setFleets([[], []]);
    setWaters([newWaters([]), newWaters([])]);
    setSelected(FLEET[0].id);
    setHorizontal(true);
    setWinner(null);
    setShotsFired(0);
    setLastShot(null);
    setBusy(false);
    setLog({ text: "Place your fleet. Pick a ship, then click your waters. R turns it.", tone: "info" });
  }, []);

  useEffect(() => {
    reset();
  }, [opponent, reset]);

  // A nearby battle starts with each Mac placing its own fleet.
  const nearbyReset = useCallback(() => {
    reset();
    readySeats.current = new Set();
    setWaitingForFleet(false);
    setActive(me);
  }, [reset, me]);
  useEffect(() => {
    if (online) nearbyReset();
  }, [online, link.seed, nearbyReset]);

  // ---------- Placing ----------

  const placeAt = (cell: number) => {
    if (!selected) {
      // Clicking a placed ship picks it up again.
      const ship = placingShips.find((s) => shipCells(s).includes(cell));
      if (ship) {
        setFleets((current) => {
          const next: [Ship[], Ship[]] = [current[0], current[1]];
          next[active] = current[active].filter((s) => s.id !== ship.id);
          return next;
        });
        setSelected(ship.id);
        setHorizontal(ship.horizontal);
      }
      return;
    }
    const ship: Ship = { id: selected, row: Math.floor(cell / SIZE), col: cell % SIZE, horizontal };
    if (!canPlace(placingShips, ship)) {
      playSound("flag");
      return;
    }
    playSound("place");
    const nextFleet = [...placingShips.filter((s) => s.id !== ship.id), ship];
    setFleets((current) => {
      const next: [Ship[], Ship[]] = [current[0], current[1]];
      next[active] = nextFleet;
      return next;
    });
    const remaining = FLEET.find((kind) => !nextFleet.some((s) => s.id === kind.id));
    setSelected(remaining ? remaining.id : null);
  };

  const shuffle = () => {
    const ships = randomFleet();
    setFleets((current) => {
      const next: [Ship[], Ship[]] = [current[0], current[1]];
      next[active] = ships;
      return next;
    });
    setSelected(null);
    playSound("tap");
  };

  const ready = () => {
    if (placingShips.length !== FLEET.length) return;
    if (online) {
      setWaitingForFleet(true);
      act({ type: "fleet", ships: placingShips });
      return;
    }
    if (opponent === "computer") {
      const enemy = randomFleet();
      setFleets([placingShips, enemy]);
      setWaters([newWaters(placingShips), newWaters(enemy)]);
      setPhase("battle");
      setActive(0);
      countPlay("battleship");
      setLog({ text: "Battle stations! Call a square in the enemy's waters.", tone: "info" });
      playSound("levelUp");
      return;
    }
    if (active === 0) {
      setActive(1);
      setSelected(FLEET[0].id);
      setHorizontal(true);
      setPhase("handover");
      setLog({ text: "Player 2: place your fleet.", tone: "info" });
    } else {
      setWaters([newWaters(fleets[0]), newWaters(placingShips)]);
      setActive(0);
      setPhase("handover");
      countPlay("battleship");
      setLog({ text: "Player 1 fires first.", tone: "info" });
    }
  };

  // ---------- Battle ----------

  const describe = (outcome: string, cell: number, shooter: string, sunkName?: string): Log => {
    if (outcome === "miss") return { text: `${shooter} fired at ${squareName(cell)}. Miss.`, tone: "miss" };
    if (outcome === "sunk") return { text: `${shooter} fired at ${squareName(cell)}. Hit, and sank the ${sunkName}!`, tone: "sunk" };
    return { text: `${shooter} fired at ${squareName(cell)}. Hit!`, tone: "hit" };
  };

  const shoot = (target: Side, cell: number, shooterName: string): boolean => {
    const result = fire(waters[target], cell);
    if (result.outcome === "repeat") return false;
    const next: [Waters, Waters] = [waters[0], waters[1]];
    next[target] = result.waters;
    setWaters(next);
    setLastShot([target, cell]);
    setLog(describe(result.outcome, cell, shooterName, result.sunk ? kindOf(result.sunk.id).name : undefined));
    playSound(result.outcome === "miss" ? "reveal" : result.outcome === "sunk" ? "boom" : "drop");
    if (allSunk(result.waters)) {
      const won: Side = target === 0 ? 1 : 0;
      setWinner(won);
      setPhase("over");
      if (opponent === "computer") {
        if (won === 0) {
          addToTally("battleship", level);
          submitScore("battleship", "fewest", shotsFired + 1);
          window.setTimeout(() => playSound("win"), 500);
        } else window.setTimeout(() => playSound("lose"), 500);
      } else if (opponent === "nearby") window.setTimeout(() => playSound(won === me ? "win" : "lose"), 500);
      else window.setTimeout(() => playSound("win"), 500);
    }
    return true;
  };

  // Nearby: fleets and shots go through the host so both Macs play the same battle.
  const act = useLockstep<NearbyMove>(online, (move, seat) => {
    const side: Side = seat === 0 ? 0 : 1;
    if (move.type === "reset") {
      nearbyReset();
    } else if (move.type === "fleet" && phase === "placing") {
      const both = fleets.map((f, i) => (i === side ? move.ships : f)) as [Ship[], Ship[]];
      setFleets(both);
      readySeats.current.add(side);
      if (readySeats.current.size === 2) {
        setWaters([newWaters(both[0]), newWaters(both[1])]);
        setActive(0);
        setPhase("battle");
        setWaitingForFleet(false);
        countPlay("battleship");
        setLog({ text: `Battle stations! ${me === 0 ? "You fire" : `${seatName(0)} fires`} first.`, tone: "info" });
        playSound("levelUp");
      }
    } else if (move.type === "fire" && phase === "battle" && active === side) {
      const target: Side = side === 0 ? 1 : 0;
      if (shoot(target, move.cell, side === me ? "You" : seatName(side))) {
        if (!allSunk(fire(waters[target], move.cell).waters)) setActive(target);
        if (side === me) {
          // A moment to see where the shot landed before the other Mac replies.
          setBusy(true);
          window.setTimeout(() => setBusy(false), 700);
        }
      }
    }
  });

  const playerFire = (cell: number) => {
    if (phase !== "battle" || busy) return;
    if (online) {
      if (active === me) act({ type: "fire", cell });
      return;
    }
    const target: Side = active === 0 ? 1 : 0;
    const shooter = opponent === "computer" ? "You" : `Player ${active + 1}`;
    if (!shoot(target, cell, shooter)) return;
    if (opponent === "computer" && active === 0) setShotsFired((value) => value + 1);
    if (opponent === "computer") {
      setBusy(true);
    } else {
      // Pass the Mac to the other player after a moment to see the result.
      setBusy(true);
      window.setTimeout(() => {
        setBusy(false);
        setActive(target);
        setPhase((current) => (current === "over" ? current : "handover"));
      }, 1300);
    }
  };

  // The computer fires back after a short pause.
  useEffect(() => {
    if (opponent !== "computer" || phase !== "battle" || !busy) return;
    const timer = window.setTimeout(() => {
      const cell = chooseShot(knowledgeOf(waters[0]), level);
      shoot(0, cell, "The computer");
      setBusy(false);
    }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, opponent, phase]);

  useKeys((event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (phase === "placing" && key === "r") setHorizontal((value) => !value);
    else if (online && phase === "over" && (key === " " || key === "enter")) act({ type: "reset" });
    else if (phase === "handover" && (key === " " || key === "enter")) setPhase(fleets[active].length < FLEET.length ? "placing" : "battle");
    else if (!online && phase === "over" && (key === " " || key === "enter")) reset();
  });

  // ---------- Drawing ----------

  const ghost: Ship | null = phase === "placing" && selected && hover !== null ? { id: selected, row: Math.floor(hover / SIZE), col: hover % SIZE, horizontal } : null;
  const ghostOk = ghost ? canPlace(placingShips, ghost) : false;

  // On a shared Mac the boards follow whose turn it is; on nearby Macs each sees its own waters on the left.
  const mySide: Side = online ? me : active;
  const theirSide: Side = mySide === 0 ? 1 : 0;
  const shooterLabel = (side: Side) =>
    opponent === "computer" ? (side === 0 ? "Your" : "Enemy") : online ? (side === me ? "Your" : `${seatName(side)}'s`) : `Player ${side + 1}'s`;

  const handoverText =
    phase === "handover"
      ? fleets[active].length < FLEET.length
        ? `Player ${active + 1}: place your fleet. Player ${active === 0 ? 2 : 1}, look away!`
        : `Player ${active + 1}'s turn to fire. Player ${active === 0 ? 2 : 1}, look away!`
      : "";

  const bestShots = myBest("battleship", "fewest");

  return (
    <div className="bs" data-phase={phase}>
      <div className="bs__options">
        <Segmented
          label="Opponent"
          value={opponent}
          options={OPPONENTS}
          onChange={(value) => {
            if (opponent === "nearby") nearby.leave();
            setOpponent(value);
          }}
        />
        {opponent === "computer" && (
          <Segmented
            label="Difficulty"
            value={level}
            options={LEVELS}
            onChange={(value) => {
              setLevel(value);
              reset();
            }}
          />
        )}
      </div>

      {opponent === "nearby" && !online && <NearbyLobby game="battleship" max={2} />}
      {online && <NearbyBar state={link} />}

      {(opponent !== "nearby" || online) && (
      <>
      <p className={`bs__log bs__log--${log.tone}`} role="status" aria-live="polite" key={log.text}>
        {phase === "over"
          ? online
            ? winner === me
              ? `Victory! You sank ${seatName(theirSide)}'s whole fleet.`
              : `Defeat. ${seatName(theirSide)} sank your whole fleet.`
            : opponent === "computer"
            ? winner === 0
              ? `Victory! You sank the whole enemy fleet in ${shotsFired} shots.`
              : "Defeat. The computer sank your whole fleet."
            : `Player ${(winner ?? 0) + 1} wins!`
          : online && phase === "battle"
            ? `${log.text} ${active === me ? "Your turn." : `${seatName(active)}'s turn.`}`
            : log.text}
      </p>

      {online && waitingForFleet && phase === "placing" ? (
        <div className="bs__cover">
          <h2>Fleet ready. Waiting for {seatName(theirSide)} to place theirs…</h2>
        </div>
      ) : phase === "handover" ? (
        <div className="bs__cover">
          <h2>{handoverText}</h2>
          <button
            type="button"
            className="gbtn gbtn--primary"
            onClick={() => setPhase(fleets[active].length < FLEET.length ? "placing" : "battle")}
          >
            I'm ready <kbd>Space</kbd>
          </button>
        </div>
      ) : (
        <div className="bs__boards">
          <section className="bs__board-block">
            <h2 className="bs__board-title">
              {phase === "placing" ? (opponent === "computer" || online ? "Your fleet" : `Player ${active + 1}'s fleet`) : `${shooterLabel(mySide)} waters`}
            </h2>
            <Grid
              ships={phase === "placing" ? placingShips : waters[mySide].ships}
              waters={phase === "placing" ? null : waters[mySide]}
              showShips
              ghost={ghost}
              ghostOk={ghostOk}
              lastShot={lastShot && lastShot[0] === mySide ? lastShot[1] : null}
              onHover={phase === "placing" ? setHover : undefined}
              onClick={phase === "placing" ? placeAt : undefined}
            />
          </section>

          {phase === "placing" ? (
            <section className="bs__dock">
              <h2 className="bs__board-title">Ships</h2>
              {FLEET.map((kind) => {
                const placed = placingShips.some((ship) => ship.id === kind.id);
                return (
                  <button
                    key={kind.id}
                    type="button"
                    className={`bs__dock-ship${selected === kind.id ? " bs__dock-ship--selected" : ""}${placed ? " bs__dock-ship--placed" : ""}`}
                    onClick={() => setSelected(kind.id)}
                  >
                    <span className="bs__dock-hull" style={{ "--len": kind.length } as CSSProperties}>
                      <HullArt length={kind.length} />
                    </span>
                    <span className="bs__dock-name">
                      {kind.name} <small>{kind.length}</small>
                    </span>
                  </button>
                );
              })}
              <div className="bs__dock-tools">
                <button type="button" className="gbtn" onClick={() => setHorizontal((value) => !value)}>
                  Turn: {horizontal ? "across" : "down"} <kbd>R</kbd>
                </button>
                <button type="button" className="gbtn" onClick={shuffle}>
                  Place for me
                </button>
                <button type="button" className="gbtn gbtn--primary" disabled={placingShips.length !== FLEET.length} onClick={ready}>
                  {online ? "Fleet ready" : opponent === "computer" || active === 1 ? "Start the battle" : "Done, pass to Player 2"}
                </button>
              </div>
            </section>
          ) : (
            <section className="bs__board-block">
              <h2 className="bs__board-title">{opponent === "computer" ? "Enemy waters" : online ? `${seatName(theirSide)}'s waters` : `Player ${theirSide + 1}'s waters`}</h2>
              <Grid
                ships={waters[theirSide].ships.filter((ship) => isSunk(waters[theirSide], ship) || phase === "over")}
                waters={waters[theirSide]}
                showShips={false}
                enemy
                lastShot={lastShot && lastShot[0] === theirSide ? lastShot[1] : null}
                onClick={phase === "battle" && !busy && (!online || active === me) ? playerFire : undefined}
                radar={phase === "battle"}
              />
              <FleetStatus waters={waters[theirSide]} />
            </section>
          )}
        </div>
      )}

      {phase === "over" && (
        <button type="button" className="gbtn gbtn--primary" onClick={() => (online ? act({ type: "reset" }) : reset())}>
          New battle <kbd>Space</kbd>
        </button>
      )}
      </>
      )}
      {opponent === "computer" && phase !== "over" && (
        <p className="bs__record">
          {myBest("battleship", level) ?? 0} wins against {level}. Fewest shots to win: {bestShots ?? "–"}.
        </p>
      )}
    </div>
  );
}

/** A top-down hull, pointed at the bow, drawn to fit `length` squares. */
function HullArt({ length }: { length: number }) {
  const w = length * 100;
  const h = 100;
  return (
    <svg className="bs__hull" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      <path d={`M14 50 C 14 22, 30 16, 60 16 L ${w - 70} 16 C ${w - 30} 16, ${w - 8} 40, ${w - 4} 50 C ${w - 8} 60, ${w - 30} 84, ${w - 70} 84 L 60 84 C 30 84, 14 78, 14 50 Z`} className="bs__hull-body" />
      <path d={`M40 50 L ${w - 60} 50`} className="bs__hull-deck" />
      {Array.from({ length: Math.max(1, length - 1) }, (_, i) => (
        <rect key={i} x={70 + i * ((w - 150) / Math.max(1, length - 1))} y="34" width="36" height="32" rx="6" className="bs__hull-turret" />
      ))}
    </svg>
  );
}

interface GridProps {
  ships: Ship[];
  waters: Waters | null;
  showShips: boolean;
  enemy?: boolean;
  ghost?: Ship | null;
  ghostOk?: boolean;
  lastShot: number | null;
  radar?: boolean;
  onHover?: (cell: number | null) => void;
  onClick?: (cell: number) => void;
}

function Grid({ ships, waters, showShips, enemy = false, ghost, ghostOk, lastShot, radar, onHover, onClick }: GridProps) {
  const sunk = waters ? ships.filter((ship) => isSunk(waters, ship)) : [];
  return (
    <div className={`bs__grid-frame${radar ? " bs__grid-frame--radar" : ""}`} onPointerLeave={() => onHover?.(null)}>
      <div className="bs__corner" />
      {Array.from({ length: SIZE }, (_, col) => (
        <div key={`c${col}`} className="bs__label">
          {col + 1}
        </div>
      ))}
      {Array.from({ length: SIZE }, (_, row) => (
        <div key={`r${row}`} className="bs__row">
          <div className="bs__label">{ROW_LABELS[row]}</div>
          {Array.from({ length: SIZE }, (_, col) => {
            const cell = row * SIZE + col;
            const shot = waters?.shots.get(cell);
            return (
              <button
                key={cell}
                type="button"
                className={`bs__cell${shot ? ` bs__cell--${shot}` : ""}${enemy && !shot && onClick ? " bs__cell--target" : ""}`}
                disabled={!onClick || (enemy && !!shot)}
                aria-label={`${squareName(cell)}${shot ? `, ${shot}` : ""}`}
                onPointerEnter={() => onHover?.(cell)}
                onClick={() => onClick?.(cell)}
              >
                {shot === "miss" && <span className={`bs__splash${lastShot === cell ? " bs__splash--new" : ""}`} />}
                {shot === "hit" && <span className={`bs__fire${lastShot === cell ? " bs__fire--new" : ""}`} />}
              </button>
            );
          })}
        </div>
      ))}
      <div className="bs__lines" aria-hidden="true" />
      <div className="bs__ships" aria-hidden="true">
        {(showShips ? ships : sunk).map((ship) => (
          <ShipSprite key={ship.id} ship={ship} sunk={sunk.includes(ship)} />
        ))}
        {ghost && <ShipSprite ship={ghost} ghost ok={ghostOk} />}
      </div>
    </div>
  );
}

function ShipSprite({ ship, sunk = false, ghost = false, ok = true }: { ship: Ship; sunk?: boolean; ghost?: boolean; ok?: boolean }) {
  const { length } = kindOf(ship.id);
  const style = {
    "--row": ship.row,
    "--col": ship.col,
    "--len": length,
  } as CSSProperties;
  return (
    <div
      className={`bs__ship${ship.horizontal ? "" : " bs__ship--down"}${sunk ? " bs__ship--sunk" : ""}${ghost ? " bs__ship--ghost" : ""}${ghost && !ok ? " bs__ship--bad" : ""}`}
      style={style}
    >
      <HullArt length={length} />
    </div>
  );
}

function FleetStatus({ waters }: { waters: Waters }) {
  return (
    <ul className="bs__status">
      {FLEET.map((kind) => {
        const ship = waters.ships.find((s) => s.id === kind.id);
        const down = ship ? isSunk(waters, ship) : false;
        return (
          <li key={kind.id} className={down ? "bs__status-item bs__status-item--sunk" : "bs__status-item"}>
            <span className="bs__pegs">
              {Array.from({ length: kind.length }, (_, i) => (
                <span key={i} className="bs__peg" />
              ))}
            </span>
            {kind.name}
          </li>
        );
      })}
    </ul>
  );
}
