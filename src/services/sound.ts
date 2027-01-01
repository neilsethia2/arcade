/**
 * Sound effects, made by the computer rather than loaded from files.
 *
 * Each effect is a short list of notes described in numbers: pitch, length,
 * loudness and wave shape. The browser's Web Audio system turns those into
 * sound. That keeps the app small, fully offline and free of any audio
 * files that would need a licence.
 */

export type SoundName =
  | "tap"
  | "move"
  | "rotate"
  | "drop"
  | "hold"
  | "clear"
  | "bigClear"
  | "levelUp"
  | "eat"
  | "flag"
  | "reveal"
  | "boom"
  | "place"
  | "win"
  | "lose"
  | "draw"
  | "jump"
  | "milestone"
  | "crash"
  | "chompA"
  | "chompB"
  | "power"
  | "eatChaser"
  | "fruit"
  | "caught"
  | "extraLife"
  | "arcadeStart"
  | "card"
  | "chip"
  | "pen"
  | "claim"
  | "pongPaddle"
  | "pongWall"
  | "pongScore"
  | "pbFlip"
  | "pbBumper"
  | "pbSling"
  | "pbWall"
  | "pbRubber"
  | "pbTarget"
  | "pbLane"
  | "pbSpinner"
  | "pbHole"
  | "pbEject"
  | "pbLaunch"
  | "pbLock"
  | "pbMultiball"
  | "pbJackpot"
  | "pbSaved"
  | "pbTilt"
  | "pbWarning"
  | "pbDrain"
  | "pbMission"
  | "pbSkill"
  | "pbOrbit"
  | "bkBrick"
  | "stPlace"
  | "stPerfect"
  | "stSlice"
  | "stFall";

interface Note {
  /** Pitch in hertz. */
  freq: number;
  /** Pitch to slide to by the end of the note, for swoops. */
  slideTo?: number;
  /** Seconds after the effect starts. */
  at: number;
  /** Length in seconds. */
  length: number;
  /** Loudness from 0 to 1. */
  gain: number;
  wave: OscillatorType;
}

const n = (
  freq: number,
  at: number,
  length: number,
  gain = 0.12,
  wave: OscillatorType = "triangle",
  slideTo?: number,
): Note => ({ freq, at, length, gain, wave, slideTo });

const EFFECTS: Record<SoundName, Note[]> = {
  tap: [n(520, 0, 0.04, 0.06, "sine")],
  move: [n(220, 0, 0.03, 0.05, "square")],
  rotate: [n(330, 0, 0.04, 0.06, "square")],
  drop: [n(160, 0, 0.09, 0.14, "triangle", 70)],
  hold: [n(440, 0, 0.05, 0.07, "sine"), n(330, 0.05, 0.06, 0.07, "sine")],
  clear: [n(523, 0, 0.07), n(659, 0.07, 0.07), n(784, 0.14, 0.1)],
  bigClear: [n(523, 0, 0.07), n(659, 0.07, 0.07), n(784, 0.14, 0.07), n(1047, 0.21, 0.2, 0.14)],
  levelUp: [n(392, 0, 0.08), n(523, 0.08, 0.08), n(659, 0.16, 0.08), n(784, 0.24, 0.18)],
  eat: [n(660, 0, 0.05, 0.1, "square"), n(880, 0.05, 0.07, 0.1, "square")],
  flag: [n(700, 0, 0.05, 0.08, "sine")],
  reveal: [n(420, 0, 0.03, 0.05, "sine")],
  boom: [n(180, 0, 0.35, 0.2, "sawtooth", 40), n(90, 0, 0.4, 0.2, "square", 30)],
  place: [n(300, 0, 0.06, 0.09, "triangle", 240)],
  win: [n(523, 0, 0.1), n(659, 0.1, 0.1), n(784, 0.2, 0.1), n(1047, 0.3, 0.28, 0.14)],
  lose: [n(392, 0, 0.14, 0.12, "triangle"), n(330, 0.14, 0.14), n(262, 0.28, 0.3, 0.12, "triangle", 196)],
  draw: [n(440, 0, 0.1), n(440, 0.14, 0.14)],
  // Dino: three tiny beeps, like the offline browser game.
  jump: [n(620, 0, 0.05, 0.07, "square", 900)],
  milestone: [n(880, 0, 0.06, 0.07, "square"), n(1320, 0.07, 0.09, 0.07, "square")],
  crash: [n(220, 0, 0.08, 0.09, "square"), n(160, 0.08, 0.16, 0.09, "square", 110)],
  // Pac-Man: an original chomp, pellet, chaser and tune set in the same arcade style.
  chompA: [n(480, 0, 0.055, 0.06, "triangle", 260)],
  chompB: [n(260, 0, 0.055, 0.06, "triangle", 480)],
  power: [n(300, 0, 0.12, 0.08, "square", 700), n(700, 0.12, 0.12, 0.06, "square", 300)],
  eatChaser: [n(200, 0, 0.35, 0.09, "square", 1400)],
  fruit: [n(660, 0, 0.06, 0.08, "square"), n(990, 0.06, 0.06, 0.08, "square"), n(1320, 0.12, 0.1, 0.08, "square")],
  caught: [
    n(900, 0, 0.18, 0.09, "square", 500),
    n(760, 0.18, 0.18, 0.09, "square", 420),
    n(620, 0.36, 0.18, 0.09, "square", 340),
    n(480, 0.54, 0.18, 0.09, "square", 260),
    n(340, 0.72, 0.3, 0.09, "square", 90),
  ],
  extraLife: [n(1047, 0, 0.08, 0.08, "square"), n(1319, 0.09, 0.08, 0.08, "square"), n(1568, 0.18, 0.08, 0.08, "square"), n(2093, 0.27, 0.16, 0.08, "square")],
  arcadeStart: [
    n(523, 0, 0.13, 0.08, "square"), n(659, 0.14, 0.13, 0.08, "square"), n(784, 0.28, 0.13, 0.08, "square"),
    n(659, 0.42, 0.13, 0.08, "square"), n(587, 0.56, 0.13, 0.08, "square"), n(698, 0.7, 0.13, 0.08, "square"),
    n(880, 0.84, 0.13, 0.08, "square"), n(698, 0.98, 0.13, 0.08, "square"), n(659, 1.12, 0.13, 0.08, "square"),
    n(784, 1.26, 0.13, 0.08, "square"), n(1047, 1.4, 0.13, 0.08, "square"), n(784, 1.54, 0.3, 0.08, "square"),
    n(131, 0, 0.26, 0.06, "triangle"), n(196, 0.28, 0.26, 0.06, "triangle"), n(147, 0.56, 0.26, 0.06, "triangle"),
    n(220, 0.84, 0.26, 0.06, "triangle"), n(175, 1.12, 0.26, 0.06, "triangle"), n(262, 1.4, 0.44, 0.06, "triangle"),
  ],
  // Tables: a card flick, a chip clack, a pen stroke.
  card: [n(1800, 0, 0.03, 0.03, "sawtooth", 600)],
  chip: [n(2400, 0, 0.025, 0.05, "square", 1800), n(2000, 0.03, 0.02, 0.035, "square", 1500)],
  pen: [n(900, 0, 0.07, 0.025, "sawtooth", 1300)],
  claim: [n(587, 0, 0.07, 0.08, "triangle"), n(880, 0.07, 0.11, 0.08, "triangle")],
  // Pong's three beeps: a square-wave blip for the paddle, a lower one for the walls, a long tone for a point.
  pongPaddle: [n(459, 0, 0.035, 0.1, "square")],
  pongWall: [n(226, 0, 0.018, 0.1, "square")],
  pongScore: [n(490, 0, 0.26, 0.1, "square")],
  // Pinball: the thunk of a flipper coil, the pop of a bumper, the snap of a slingshot, rollover dings and
  // fanfares, in the spirit of an electronic machine but all original.
  pbFlip: [n(150, 0, 0.05, 0.13, "square", 55), n(1100, 0, 0.012, 0.03, "square")],
  pbBumper: [n(320, 0, 0.06, 0.15, "square", 110), n(1500, 0, 0.03, 0.05, "triangle", 700)],
  pbSling: [n(520, 0, 0.045, 0.12, "square", 180), n(90, 0, 0.05, 0.1, "square", 60)],
  pbWall: [n(1600, 0, 0.014, 0.035, "triangle", 900)],
  pbRubber: [n(380, 0, 0.035, 0.06, "sine", 240)],
  pbTarget: [n(760, 0, 0.03, 0.1, "square", 360), n(210, 0.03, 0.09, 0.09, "triangle", 110)],
  pbLane: [n(1319, 0, 0.08, 0.07, "sine"), n(1760, 0.06, 0.12, 0.06, "sine")],
  pbSpinner: [n(2300, 0, 0.012, 0.035, "square")],
  pbHole: [n(700, 0, 0.5, 0.1, "sawtooth", 55), n(1400, 0, 0.3, 0.04, "sine", 200)],
  pbEject: [n(110, 0, 0.09, 0.16, "square", 55), n(760, 0.02, 0.05, 0.05, "square", 300)],
  pbLaunch: [n(170, 0, 0.14, 0.11, "sawtooth", 560)],
  pbLock: [n(392, 0, 0.1, 0.08, "square"), n(523, 0.1, 0.1, 0.08, "square"), n(784, 0.2, 0.24, 0.09, "square")],
  pbMultiball: [
    n(440, 0, 0.12, 0.08, "square", 880), n(440, 0.15, 0.12, 0.08, "square", 880), n(440, 0.3, 0.12, 0.08, "square", 880),
    n(523, 0.5, 0.1, 0.09, "square"), n(659, 0.6, 0.1, 0.09, "square"), n(784, 0.7, 0.1, 0.09, "square"), n(1047, 0.8, 0.35, 0.1, "square"),
    n(131, 0.5, 0.6, 0.07, "triangle"),
  ],
  pbJackpot: [
    n(784, 0, 0.08, 0.09, "square"), n(988, 0.08, 0.08, 0.09, "square"), n(1175, 0.16, 0.08, 0.09, "square"),
    n(1568, 0.24, 0.32, 0.1, "square"), n(196, 0.24, 0.4, 0.08, "triangle"),
  ],
  pbSaved: [n(660, 0, 0.1, 0.08, "triangle"), n(990, 0.1, 0.16, 0.08, "triangle")],
  pbTilt: [n(110, 0, 0.7, 0.15, "sawtooth", 95)],
  pbWarning: [n(880, 0, 0.1, 0.08, "square"), n(660, 0.12, 0.12, 0.08, "square")],
  pbDrain: [n(330, 0, 0.55, 0.1, "triangle", 70)],
  pbMission: [n(523, 0, 0.09, 0.08, "triangle"), n(784, 0.09, 0.09, 0.08, "triangle"), n(1047, 0.18, 0.09, 0.08, "triangle"), n(1568, 0.27, 0.25, 0.08, "triangle")],
  pbSkill: [n(2093, 0, 0.06, 0.06, "sine"), n(2637, 0.06, 0.06, 0.06, "sine"), n(3136, 0.12, 0.2, 0.06, "sine")],
  pbOrbit: [n(300, 0, 0.35, 0.07, "sine", 1200)],
  bkBrick: [n(620, 0, 0.04, 0.09, "square"), n(930, 0.03, 0.04, 0.05, "square")],
  // Stack Tower: a soft wooden knock, a bright chime for a perfect drop, a slice and a falling whoosh.
  stPlace: [n(330, 0, 0.08, 0.12, "sine", 250), n(660, 0, 0.04, 0.04, "triangle")],
  stPerfect: [n(784, 0, 0.12, 0.09, "sine"), n(1175, 0.06, 0.18, 0.08, "sine"), n(1568, 0.12, 0.24, 0.06, "sine")],
  stSlice: [n(900, 0, 0.06, 0.06, "sawtooth", 300)],
  stFall: [n(400, 0, 0.5, 0.08, "triangle", 90)],
};

let enabled = true;
let context: AudioContext | undefined;

export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

function getContext(): AudioContext | undefined {
  if (context) return context;
  const AudioContextClass =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return undefined;
  context = new AudioContextClass();
  return context;
}

export function playSound(name: SoundName): void {
  if (!enabled) return;
  try {
    const audio = getContext();
    if (!audio) return;
    // Browsers start audio paused until the first click or key press.
    if (audio.state === "suspended") void audio.resume();

    const start = audio.currentTime + 0.005;
    for (const note of EFFECTS[name]) {
      const oscillator = audio.createOscillator();
      const volume = audio.createGain();
      const from = start + note.at;
      const to = from + note.length;

      oscillator.type = note.wave;
      oscillator.frequency.setValueAtTime(note.freq, from);
      if (note.slideTo !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(note.slideTo, to);
      }

      // A quick fade in and out stops each note from clicking.
      volume.gain.setValueAtTime(0.0001, from);
      volume.gain.exponentialRampToValueAtTime(note.gain, from + 0.008);
      volume.gain.exponentialRampToValueAtTime(0.0001, to);

      oscillator.connect(volume).connect(audio.destination);
      oscillator.start(from);
      oscillator.stop(to + 0.02);
    }
  } catch (error) {
    // Sound is a nicety. A game must never stop because audio failed.
    console.warn("Safari Arcade: could not play a sound", error);
  }
}

/**
 * A sound that keeps going until stopped, such as the rising siren under
 * Pac-Man. `setRate` changes how fast it wobbles and `setPitch` moves it
 * up or down (1 is normal).
 */
export interface LoopingSound {
  setPitch(value: number): void;
  setWobble(seconds: number): void;
  stop(): void;
}

export function startLoop(low: number, high: number, wobbleSeconds: number, gain = 0.035, wave: OscillatorType = "triangle"): LoopingSound {
  const silent: LoopingSound = { setPitch() {}, setWobble() {}, stop() {} };
  if (!enabled) return silent;
  try {
    const audio = getContext();
    if (!audio) return silent;
    if (audio.state === "suspended") void audio.resume();
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    const lfo = audio.createOscillator();
    const depth = audio.createGain();
    oscillator.type = wave;
    lfo.type = "triangle";
    const centre = (low + high) / 2;
    oscillator.frequency.value = centre;
    depth.gain.value = (high - low) / 2;
    lfo.frequency.value = 1 / wobbleSeconds;
    lfo.connect(depth).connect(oscillator.frequency);
    volume.gain.setValueAtTime(0.0001, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(gain, audio.currentTime + 0.05);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start();
    lfo.start();
    return {
      setPitch(value: number) {
        oscillator.frequency.setTargetAtTime(centre * value, audio.currentTime, 0.1);
        depth.gain.setTargetAtTime(((high - low) / 2) * value, audio.currentTime, 0.1);
      },
      setWobble(seconds: number) {
        lfo.frequency.setTargetAtTime(1 / seconds, audio.currentTime, 0.1);
      },
      stop() {
        try {
          volume.gain.setTargetAtTime(0.0001, audio.currentTime, 0.03);
          oscillator.stop(audio.currentTime + 0.15);
          lfo.stop(audio.currentTime + 0.15);
        } catch {
          // Already stopped.
        }
      },
    };
  } catch (error) {
    console.warn("Safari Arcade: could not start a looping sound", error);
    return silent;
  }
}
