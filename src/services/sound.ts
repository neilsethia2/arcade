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
  | "draw";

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
