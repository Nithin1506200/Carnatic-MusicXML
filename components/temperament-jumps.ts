import {
  NOTES,
  ratioFor,
  type TemperamentId,
} from "./temperament-model";

export interface StringJumpNode {
  note: string;
  lengthLabel: string;
  lengthValue: number;
  /** String operation and interval from the preceding node. */
  jump?: string;
}

const START: StringJumpNode = {
  note: "C4",
  lengthLabel: "1",
  lengthValue: 1,
};

const UP_FIFTH_NOTES = ["C4", "G4", "D5", "A5", "E6", "B6", "F♯7", "C♯8"];
const DOWN_FIFTH_NOTES = ["C4", "F3", "B♭2", "E♭2", "A♭1"];
const PYTHAGOREAN_FIFTHS = [0, 7, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5] as const;
const PYTHAGOREAN_SPELLING = [
  "C4",
  "C♯4",
  "D4",
  "E♭4",
  "E4",
  "F4",
  "F♯4",
  "G4",
  "A♭4",
  "A4",
  "B♭4",
  "B4",
] as const;

function lengthLabel(temperament: TemperamentId, semitone: number) {
  const ratio = ratioFor(temperament, semitone);
  if (temperament !== "equal") return ratio.label.split("/").reverse().join("/");
  return semitone === 12 ? "1/2" : `2^(-${semitone}/12)`;
}

function octaveReduction(
  to: string,
  currentLength: number,
  targetLength: number,
): StringJumpNode | null {
  const factor = targetLength / currentLength;
  if (Math.abs(factor - 1) < 1e-12) return null;
  const octaves = Math.round(Math.abs(Math.log2(factor)));
  const direction = factor > 1 ? "↓" : "↑";
  const operation = factor > 1 ? `×${factor}` : `×1/${1 / factor}`;
  return {
    note: to,
    lengthLabel: "",
    lengthValue: targetLength,
    jump: `${octaves} octave${octaves === 1 ? "" : "s"} ${direction} · ${operation}`,
  };
}

/** Follow every pure-fifth jump, then show the octave correction explicitly. */
function pythagoreanPath(semitone: number): StringJumpNode[] {
  if (semitone === 0) return [START];
  if (semitone === 12) {
    return [
      START,
      {
        note: "C5",
        lengthLabel: "1/2",
        lengthValue: 0.5,
        jump: "octave ↑ · ×1/2",
      },
    ];
  }
  const fifths = PYTHAGOREAN_FIFTHS[semitone];
  const count = Math.abs(fifths);
  const ascending = fifths > 0;
  const labels = ascending ? UP_FIFTH_NOTES : DOWN_FIFTH_NOTES;
  const path = labels.slice(0, count + 1).map((note, index) => {
    const numerator = ascending ? 2 ** index : 3 ** index;
    const denominator = ascending ? 3 ** index : 2 ** index;
    return {
      note,
      lengthLabel: `${numerator}/${denominator}`,
      lengthValue: numerator / denominator,
      ...(index > 0
        ? { jump: ascending ? "5th ↑ · ×2/3" : "5th ↓ · ×3/2" }
        : {}),
    };
  });
  const current = path[path.length - 1];
  const targetLength = 1 / ratioFor("pythagorean", semitone).value;
  const reduction = octaveReduction(
    PYTHAGOREAN_SPELLING[semitone],
    current.lengthValue,
    targetLength,
  );
  if (reduction) {
    reduction.lengthLabel = lengthLabel("pythagorean", semitone);
    path.push(reduction);
  }
  return path;
}

function appendJustJump(
  path: readonly StringJumpNode[],
  note: string,
  semitone: number,
  jump: string,
): StringJumpNode[] {
  return [
    ...path,
    {
      note,
      lengthLabel: lengthLabel("just", semitone),
      lengthValue: 1 / ratioFor("just", semitone).value,
      jump,
    },
  ];
}

function directJustPath(semitone: number, jump: string): StringJumpNode[] {
  const note = NOTES[semitone];
  const spelling =
    semitone === 3 ? "E♭4" : note.name.replace("#", "♯") + note.octave;
  return appendJustJump([START], spelling, semitone, jump);
}

function justPath(semitone: number): StringJumpNode[] {
  if (semitone === 0) return [START];
  if (semitone === 1) {
    return [
      START,
      {
        note: "A4",
        lengthLabel: "3/5",
        lengthValue: 3 / 5,
        jump: "6th ↑ · ×3/5",
      },
      {
        note: "C♯5",
        lengthLabel: "12/25",
        lengthValue: 12 / 25,
        jump: "3rd ↑ · ×4/5",
      },
      {
        note: "C♯4",
        lengthLabel: "24/25",
        lengthValue: 24 / 25,
        jump: "octave ↓ · ×2",
      },
    ];
  }
  if (semitone === 2) return pythagoreanPath(2);
  if (semitone === 5) return pythagoreanPath(5);
  if (semitone === 7) return pythagoreanPath(7);
  if (semitone === 6) {
    return appendJustJump(pythagoreanPath(2), "F♯4", 6, "3rd ↑ · ×4/5");
  }
  if (semitone === 9) {
    return appendJustJump(pythagoreanPath(5), "A4", 9, "3rd ↑ · ×4/5");
  }
  if (semitone === 10) {
    return appendJustJump(pythagoreanPath(7), "B♭4", 10, "minor 3rd ↑ · ×5/6");
  }
  if (semitone === 11) {
    return appendJustJump(pythagoreanPath(7), "B4", 11, "3rd ↑ · ×4/5");
  }
  if (semitone === 12) {
    return [
      START,
      {
        note: "C5",
        lengthLabel: "1/2",
        lengthValue: 1 / 2,
        jump: "octave ↑ · ×1/2",
      },
    ];
  }
  if (semitone === 8) {
    return [
      START,
      {
        note: "C5",
        lengthLabel: "1/2",
        lengthValue: 1 / 2,
        jump: "octave ↑ · ×1/2",
      },
      {
        note: "A♭4",
        lengthLabel: "5/8",
        lengthValue: 5 / 8,
        jump: "3rd ↓ · ×5/4",
      },
    ];
  }
  return directJustPath(
    semitone,
    semitone === 3 ? "minor 3rd ↑ · ×5/6" : "3rd ↑ · ×4/5",
  );
}

export function stringJumpsFor(
  temperament: TemperamentId,
  semitone: number,
): StringJumpNode[] {
  ratioFor(temperament, semitone);
  if (temperament === "pythagorean") return pythagoreanPath(semitone);
  if (temperament === "just") return justPath(semitone);
  if (semitone === 0) return [START];
  return NOTES.slice(0, semitone + 1).map((target, index) => ({
    note: target.name.replace("#", "♯") + target.octave,
    lengthLabel:
      index === 0 ? "1" : index === 12 ? "1/2" : `2^(-${index}/12)`,
    lengthValue: 2 ** (-index / 12),
    ...(index > 0 ? { jump: "semitone ↑ · ×2^(-1/12)" } : {}),
  }));
}
