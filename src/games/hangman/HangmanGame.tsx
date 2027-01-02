import { useCallback, useEffect, useRef, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { nearby, seededRandom, useNearbyState } from "../../services/nearby";
import { NearbyBar, NearbyLobby, useLeaveNearbyOnExit, useLockstep } from "../nearby";
import { useKeys } from "../shared";
import { MAX_MISSES, cleanWord, guess, newRound, pattern, pickWord, status, takeHint, type HangmanState } from "./engine";
import { CATEGORIES, EVERYTHING, categoryById, categoryOfWord } from "./words";
import "./hangman.css";

/**
 * The Hangman screen: the gallows drawn in pencil (or chalk) part by part,
 * the word as a row of blanks, and a keyboard of letters. The computer
 * picks a word from the chosen category, or one player types a word for
 * the other to guess.
 */

type Mode = "computer" | "friend" | "nearby";

const MODES: Array<{ value: Mode; label: string }> = [
  { value: "computer", label: "Computer picks" },
  { value: "friend", label: "Friend picks" },
  { value: "nearby", label: "Nearby" },
];

/** Nearby: one Mac picks a word in secret, the other guesses, then they swap. */
type NearbyMove = { type: "word"; word: string; clue: string } | { type: "guess"; letter: string } | { type: "hint" } | { type: "next" };

const KEY_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

export function HangmanGame() {
  const [mode, setMode] = useState<Mode>("computer");
  const [categoryId, setCategoryId] = useState<string>("animals");
  const [round, setRound] = useState<HangmanState | null>(null);
  const [clue, setClue] = useState<string>("");
  const [recent, setRecent] = useState<string[]>([]);
  const [streak, setStreak] = useState(0);
  const [roundNumber, setRoundNumber] = useState(0);
  const [recorded, setRecorded] = useState(false);
  // Friend mode: the word being typed in secret.
  const [secret, setSecret] = useState("");
  const [secretClue, setSecretClue] = useState("");
  // Nearby: whose turn it is to pick the word, and rounds won by each seat.
  const [setter, setSetter] = useState(0);
  const [wins, setWins] = useState<[number, number]>([0, 0]);
  const rng = useRef<() => number>(Math.random);
  const link = useNearbyState();
  useLeaveNearbyOnExit();
  const online = mode === "nearby" && link.phase === "playing" && link.game === "hangman";
  const iPick = online && link.mySeat === setter;
  const seatName = (seat: number) => link.seats.find((x) => x.seat === seat)?.name ?? `Player ${seat + 1}`;

  const startComputerRound = useCallback(
    (id = categoryId) => {
      const category = categoryById(id);
      const word = pickWord(category.words, recent);
      setRecent((current) => [word, ...current].slice(0, 40));
      setRound(newRound(word));
      setClue(id === EVERYTHING.id ? (categoryOfWord(word)?.name ?? "") : category.name);
      setRoundNumber((value) => value + 1);
      setRecorded(false);
      countPlay("hangman");
    },
    [categoryId, recent],
  );

  // Open with a word ready in computer mode.
  useEffect(() => {
    if (mode === "computer" && round === null) startComputerRound();
  }, [mode, round, startComputerRound]);

  const state = round ? status(round) : "playing";

  // Scores once a round ends.
  useEffect(() => {
    if (!round || recorded || state === "playing") return;
    setRecorded(true);
    if (online) {
      // The guesser scores a solved word; the picker scores a word that wasn't solved.
      const guesser = 1 - setter;
      const scorer = state === "won" ? guesser : setter;
      setWins((current) => (scorer === 0 ? [current[0] + 1, current[1]] : [current[0], current[1] + 1]));
      playSound(scorer === link.mySeat ? "win" : "lose");
      return;
    }
    if (state === "won") {
      playSound("win");
      if (mode === "computer") {
        addToTally("hangman", "solved");
        setStreak((current) => {
          const next = current + 1;
          submitScore("hangman", "streak", next);
          return next;
        });
      }
    } else {
      playSound("lose");
      if (mode === "computer") setStreak(0);
    }
  }, [mode, recorded, round, state, online, setter, link.mySeat]);

  const press = useCallback(
    (letter: string) => {
      if (!round || status(round) !== "playing") return;
      const next = guess(round, letter);
      if (next === round) return;
      setRound(next);
      playSound(next.misses > round.misses ? "flag" : "pen");
    },
    [round],
  );

  // Nearby moves go through the host so both Macs see the same word and guesses.
  const act = useLockstep<NearbyMove>(online, (move, seat) => {
    if (move.type === "word" && seat === setter && !round) {
      const word = cleanWord(move.word);
      if (!/[A-Z]/.test(word)) return;
      setRound(newRound(word));
      setClue(move.clue.trim());
      setRoundNumber((value) => value + 1);
      setRecorded(false);
      if (seat === link.mySeat) countPlay("hangman");
    } else if (move.type === "guess" && seat !== setter) press(move.letter);
    else if (move.type === "hint" && seat !== setter && round && status(round) === "playing" && round.misses < MAX_MISSES - 1) {
      const hinted = takeHint(round, rng.current);
      if (hinted !== round) {
        setRound(hinted);
        playSound("flag");
      }
    } else if (move.type === "next" && round && status(round) !== "playing") {
      setSetter((current) => 1 - current);
      setRound(null);
      setSecret("");
      setSecretClue("");
    }
  });
  useEffect(() => {
    if (!online) return;
    rng.current = seededRandom(link.seed);
    setSetter(0);
    setWins([0, 0]);
    setRound(null);
    setSecret("");
    setSecretClue("");
  }, [online, link.seed]);

  const next = () => {
    if (online) act({ type: "next" });
    else if (mode === "computer") startComputerRound();
    else {
      setRound(null);
      setSecret("");
      setSecretClue("");
    }
  };

  const guessLetter = (letter: string) => {
    if (!online) press(letter);
    else if (!iPick && round && !round.guessed.includes(letter)) act({ type: "guess", letter });
  };

  useKeys((event) => {
    if (event.repeat) return;
    if (!round) return; // typing a secret word
    const key = event.key.toUpperCase();
    if (/^[A-Z]$/.test(key)) guessLetter(key);
    else if ((event.key === " " || event.key === "Enter") && state !== "playing") next();
  });

  const startFriendRound = () => {
    const word = cleanWord(secret);
    if (!/[A-Z]/.test(word)) return;
    if (online) {
      act({ type: "word", word, clue: secretClue });
      return;
    }
    setRound(newRound(word));
    setClue(secretClue.trim());
    setRoundNumber((value) => value + 1);
    setRecorded(false);
    countPlay("hangman");
  };

  // The picker can see the whole word while the other Mac guesses.
  const shown = round ? pattern(round, state === "lost" || iPick) : [];
  const misses = round?.misses ?? 0;
  const bestStreak = myBest("hangman", "streak") ?? 0;
  // The word split into its separate words, each letter remembering its place in the whole.
  const chunks: Array<Array<{ char: string; index: number }>> = [[]];
  if (round) {
    [...round.word].forEach((char, index) => {
      if (char === " ") chunks.push([]);
      else chunks[chunks.length - 1].push({ char, index });
    });
  }

  return (
    <div className="hang" data-status={state}>
      <div className="hang__options">
        <Segmented
          label="Who picks the word"
          value={mode}
          options={MODES}
          onChange={(value) => {
            if (mode === "nearby") nearby.leave();
            setMode(value);
            setRound(null);
            setStreak(0);
          }}
        />
        {mode === "computer" && (
          <label className="hang__select">
            <span>Category</span>
            <select
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                startComputerRound(event.target.value);
              }}
            >
              {[...CATEGORIES, EVERYTHING].map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {mode === "nearby" && !online && <NearbyLobby game="hangman" max={2} />}
      {online && (
        <NearbyBar
          state={link}
          extra={
            <span className="hang__tally">
              Words won: {seatName(0)} {wins[0]}, {seatName(1)} {wins[1]}
            </span>
          }
        />
      )}

      {(mode !== "nearby" || online) && (
      <div className="hang__sheet">
        <svg key={roundNumber} className="hang__drawing" viewBox="0 0 240 280" aria-label={`${misses} of ${MAX_MISSES} wrong guesses`} role="img">
          <g className="hang__gallows">
            <path pathLength="1" d="M20 262c60-2 120 1 196-1" />
            <path pathLength="1" d="M62 261c-2-78 1-158-1-236" />
            <path pathLength="1" d="M58 26c42-1 84 1 112-1" />
            <path pathLength="1" d="M62 64c14-14 26-26 38-38" />
            <path pathLength="1" d="M168 25c1 10-1 18 0 30" />
          </g>
          <g className="hang__figure">
            {misses >= 1 && <circle className="hang__part" pathLength="1" cx="168" cy="76" r="21" />}
            {misses >= 2 && <path className="hang__part" pathLength="1" d="M168 97c1 24-1 46 0 70" />}
            {misses >= 3 && <path className="hang__part" pathLength="1" d="M168 112c-12 12-22 22-32 34" />}
            {misses >= 4 && <path className="hang__part" pathLength="1" d="M168 112c12 12 22 22 32 34" />}
            {misses >= 5 && <path className="hang__part" pathLength="1" d="M168 166c-10 16-18 30-28 46" />}
            {misses >= 6 && <path className="hang__part" pathLength="1" d="M168 166c10 16 18 30 28 46" />}
            {state === "lost" && (
              <g className="hang__face">
                <path d="M158 69l6 6m0-6l-6 6M172 69l6 6m0-6l-6 6" />
                <path d="M160 88c5-4 11-4 16 0" />
              </g>
            )}
            {state === "won" && misses >= 1 && (
              <g className="hang__face hang__face--happy">
                <circle cx="161" cy="72" r="1.8" />
                <circle cx="175" cy="72" r="1.8" />
                <path d="M159 82c5 6 13 6 18 0" />
              </g>
            )}
          </g>
        </svg>

        <div className="hang__play">
          {round ? (
            <>
              <p className="hang__clue">{clue ? `Clue: ${clue}` : "No clue given"}</p>
              <div className="hang__word" aria-label="The word">
                {chunks.map((chunk, chunkIndex) => (
                  <span key={chunkIndex} className="hang__chunk">
                    {chunk.map(({ char, index }) => {
                      const missed = state === "lost" && !round.guessed.includes(char) && /[A-Z]/.test(char);
                      return (
                        <span key={index} className={`hang__slot${char === "-" ? " hang__slot--dash" : ""}${missed ? " hang__slot--missed" : ""}`}>
                          {shown[index] ?? ""}
                        </span>
                      );
                    })}
                  </span>
                ))}
              </div>

              <p className={`hang__status hang__status--${state}`} role="status" aria-live="polite">
                {state === "won" && (online ? (iPick ? `${seatName(1 - setter)} solved it.` : "Solved it!") : "Solved! The word is saved.")}
                {state === "lost" && (online && iPick ? `${seatName(1 - setter)} ran out of guesses. Your word wins.` : `Out of guesses. It was ${round.word}.`)}
                {state === "playing" &&
                  `${online && iPick ? `${seatName(1 - setter)} is guessing. ` : ""}${MAX_MISSES - misses} wrong ${MAX_MISSES - misses === 1 ? "guess" : "guesses"} left`}
              </p>

              <div className="hang__keyboard">
                {KEY_ROWS.map((row) => (
                  <div key={row} className="hang__row">
                    {[...row].map((letter) => {
                      const used = round.guessed.includes(letter);
                      const right = used && round.word.includes(letter);
                      return (
                        <button
                          key={letter}
                          type="button"
                          className={`hang__key${used ? (right ? " hang__key--right" : " hang__key--wrong") : ""}`}
                          disabled={used || state !== "playing" || iPick}
                          onClick={() => guessLetter(letter)}
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              <div className="hang__buttons">
                {state === "playing" ? (
                  <button
                    type="button"
                    className="gbtn"
                    disabled={misses >= MAX_MISSES - 1 || iPick}
                    onClick={() => {
                      if (online) {
                        act({ type: "hint" });
                        return;
                      }
                      const hinted = takeHint(round);
                      if (hinted !== round) {
                        setRound(hinted);
                        playSound("flag");
                      }
                    }}
                  >
                    Hint (costs a guess)
                  </button>
                ) : (
                  <button type="button" className="gbtn gbtn--primary" onClick={next}>
                    {mode === "computer" ? "Next word" : online ? "Swap and play again" : "New word"} <kbd>Space</kbd>
                  </button>
                )}
              </div>
            </>
          ) : online && !iPick ? (
            <div className="hang__secret">
              <h2>{seatName(setter)} is picking a word</h2>
              <p>You'll guess it here when it's ready.</p>
            </div>
          ) : mode === "friend" || online ? (
            <form
              className="hang__secret"
              onSubmit={(event) => {
                event.preventDefault();
                startFriendRound();
              }}
            >
              <h2>Type a word for {online ? seatName(1 - setter) : "your friend"} to guess</h2>
              <p>{online ? "Only you can see it. " : "Keep it hidden! "}Letters, spaces and hyphens only.</p>
              <input
                className="hang__input hang__input--secret"
                value={secret}
                onChange={(event) => setSecret(event.target.value.slice(0, 30))}
                placeholder="Secret word"
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
              <input
                className="hang__input"
                value={secretClue}
                onChange={(event) => setSecretClue(event.target.value.slice(0, 30))}
                placeholder="Clue (optional), e.g. Animals"
                autoComplete="off"
              />
              <button type="submit" className="gbtn gbtn--primary" disabled={!/[a-z]/i.test(secret)}>
                Start guessing
              </button>
            </form>
          ) : null}
        </div>
      </div>
      )}

      {mode === "computer" && (
        <p className="hang__record">
          {streak > 0 ? `${streak} in a row. ` : ""}Best run: {bestStreak} {bestStreak === 1 ? "word" : "words"} in a row.
        </p>
      )}
    </div>
  );
}
