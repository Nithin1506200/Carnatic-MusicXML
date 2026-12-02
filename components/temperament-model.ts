export type TemperamentId = "equal" | "pythagorean" | "just";

export interface TemperamentDefinition {
  id: TemperamentId;
  name: string;
  shortName: string;
  subtitle: string;
  description: string;
}

export interface NoteDefinition {
  id: string;
  name: string;
  octave: number;
  semitone: number;
  color: "white" | "black";
  keyLabel: string;
  code: string;
  /** White-key boundary at which a black key is centred. */
  boundary?: number;
}

export interface RatioDefinition {
  value: number;
  label: string;
  formula: string;
}

export const REFERENCE_C4 = 440 * 2 ** (-9 / 12);

export const TEMPERAMENTS: readonly TemperamentDefinition[] = [
  {
    id: "equal",
    name: "Equal temperament",
    shortName: "Equal",
    subtitle: "12-TET · equal semitones",
    description:
      "The octave is divided into twelve equal semitones. Every adjacent pair has the same frequency ratio: 2^(1/12).",
  },
  {
    id: "pythagorean",
    name: "Pythagorean temperament",
    shortName: "Pythagorean",
    subtitle: "3-limit · pure fifths",
    description:
      "A C-based chromatic scale derived from pure 3:2 fifths and 2:1 octaves. Its major third is wider than a just major third.",
  },
  {
    id: "just",
    name: "Just temperament",
    shortName: "Just",
    subtitle: "5-limit · pure intervals",
    description:
      "A common C-based 5-limit chromatic scale. Small whole-number ratios favour resonant thirds and fifths in C major.",
  },
] as const;

export const NOTES: readonly NoteDefinition[] = [
  { id: "c4", name: "C", octave: 4, semitone: 0, color: "white", keyLabel: "A", code: "KeyA" },
  { id: "cs4", name: "C#", octave: 4, semitone: 1, color: "black", keyLabel: "W", code: "KeyW", boundary: 1 },
  { id: "d4", name: "D", octave: 4, semitone: 2, color: "white", keyLabel: "S", code: "KeyS" },
  { id: "ds4", name: "D#", octave: 4, semitone: 3, color: "black", keyLabel: "E", code: "KeyE", boundary: 2 },
  { id: "e4", name: "E", octave: 4, semitone: 4, color: "white", keyLabel: "D", code: "KeyD" },
  { id: "f4", name: "F", octave: 4, semitone: 5, color: "white", keyLabel: "F", code: "KeyF" },
  { id: "fs4", name: "F#", octave: 4, semitone: 6, color: "black", keyLabel: "T", code: "KeyT", boundary: 4 },
  { id: "g4", name: "G", octave: 4, semitone: 7, color: "white", keyLabel: "G", code: "KeyG" },
  { id: "gs4", name: "G#", octave: 4, semitone: 8, color: "black", keyLabel: "Y", code: "KeyY", boundary: 5 },
  { id: "a4", name: "A", octave: 4, semitone: 9, color: "white", keyLabel: "H", code: "KeyH" },
  { id: "as4", name: "A#", octave: 4, semitone: 10, color: "black", keyLabel: "U", code: "KeyU", boundary: 6 },
  { id: "b4", name: "B", octave: 4, semitone: 11, color: "white", keyLabel: "J", code: "KeyJ" },
  { id: "c5", name: "C", octave: 5, semitone: 12, color: "white", keyLabel: "K", code: "KeyK" },
] as const;

const fraction = (numerator: number, denominator: number): RatioDefinition => ({
  value: numerator / denominator,
  label: `${numerator}/${denominator}`,
  formula: `${numerator} : ${denominator}`,
});

const equalRatio = (semitone: number): RatioDefinition => {
  const value = 2 ** (semitone / 12);
  return {
    value,
    label: semitone === 0 || semitone === 12 ? `${value.toFixed(0)}/1` : value.toFixed(3),
    formula: `2^(${semitone}/12) : 1`,
  };
};

// Standard C-based chromatic Pythagorean and 5-limit just scales.
const PYTHAGOREAN_RATIOS = [
  fraction(1, 1),
  fraction(2187, 2048),
  fraction(9, 8),
  fraction(32, 27),
  fraction(81, 64),
  fraction(4, 3),
  fraction(729, 512),
  fraction(3, 2),
  fraction(128, 81),
  fraction(27, 16),
  fraction(16, 9),
  fraction(243, 128),
  fraction(2, 1),
] as const;

const JUST_RATIOS = [
  fraction(1, 1),
  fraction(25, 24),
  fraction(9, 8),
  fraction(6, 5),
  fraction(5, 4),
  fraction(4, 3),
  fraction(45, 32),
  fraction(3, 2),
  fraction(8, 5),
  fraction(5, 3),
  fraction(9, 5),
  fraction(15, 8),
  fraction(2, 1),
] as const;

export function ratioFor(temperament: TemperamentId, semitone: number): RatioDefinition {
  if (!Number.isInteger(semitone) || semitone < 0 || semitone > 12) {
    throw new Error(`Unsupported semitone: ${semitone}`);
  }
  if (temperament === "equal") return equalRatio(semitone);
  return (temperament === "pythagorean" ? PYTHAGOREAN_RATIOS : JUST_RATIOS)[semitone];
}

const PYTHAGOREAN_DERIVATIONS = [
  "C = 1/1 (reference tonic)",
  "C♯ = (3/2)^7 ÷ 2^4 = 2187/2048",
  "D = (3/2)² ÷ 2 = 9/8",
  "E♭ = (2/3)³ × 2² = 32/27",
  "E = (3/2)^4 ÷ 2² = 81/64",
  "F = (2/3) × 2 = 4/3",
  "F♯ = (3/2)^6 ÷ 2³ = 729/512",
  "G = 3/2 (one pure fifth)",
  "A♭ = (2/3)^4 × 2³ = 128/81",
  "A = (3/2)³ ÷ 2 = 27/16",
  "B♭ = (2/3)² × 2² = 16/9",
  "B = (3/2)^5 ÷ 2² = 243/128",
  "C = 2/1 (one octave)",
] as const;

const JUST_DERIVATIONS = [
  "C = 1/1 (reference tonic)",
  "C♯ = (A × 5/4) ÷ 2 = (5/3 × 5/4) ÷ 2 = 25/24",
  "D = (3/2)² ÷ 2 = 9/8 (major whole tone)",
  "E♭ = 6/5 (pure minor third)",
  "E = 5/4 (pure major third)",
  "F = 2 ÷ 3/2 = 4/3 (pure fourth)",
  "F♯ = D × 5/4 = 9/8 × 5/4 = 45/32",
  "G = 3/2 (pure fifth)",
  "A♭ = 2 ÷ 5/4 = 8/5 (pure minor sixth)",
  "A = F × 5/4 = 4/3 × 5/4 = 5/3",
  "B♭ = G × 6/5 = 3/2 × 6/5 = 9/5",
  "B = G × 5/4 = 3/2 × 5/4 = 15/8",
  "C = 2/1 (one octave)",
] as const;

export function derivationFor(temperament: TemperamentId, semitone: number): string {
  const ratio = ratioFor(temperament, semitone);
  if (temperament !== "equal") {
    return (temperament === "pythagorean"
      ? PYTHAGOREAN_DERIVATIONS
      : JUST_DERIVATIONS)[semitone];
  }
  if (semitone === 0) return "2^(0/12) = 1/1 (reference tonic)";
  if (semitone === 12) return "2^(12/12) = 2/1 (one octave)";
  return `2^(${semitone}/12) ≈ ${ratio.value.toFixed(6)}`;
}

export function frequencyFor(temperament: TemperamentId, semitone: number): number {
  return REFERENCE_C4 * ratioFor(temperament, semitone).value;
}

export function centsFromEqual(temperament: TemperamentId, semitone: number): number {
  if (temperament === "equal") return 0;
  return 1200 * Math.log2(ratioFor(temperament, semitone).value) - semitone * 100;
}

export function nextTemperamentIndex(current: number, direction: -1 | 1): number {
  return (current + direction + TEMPERAMENTS.length) % TEMPERAMENTS.length;
}

export function noteForKeyCode(code: string): NoteDefinition | undefined {
  return NOTES.find((note) => note.code === code);
}
