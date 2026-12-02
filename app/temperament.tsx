import { useCallback, useEffect, useRef, useState } from "react";
import { createTemperamentAudio, type TemperamentAudio } from "../components/temperament-audio";
import {
  stringJumpsFor,
  type StringJumpNode,
} from "../components/temperament-jumps";
import {
  centsFromEqual,
  derivationFor,
  frequencyFor,
  nextTemperamentIndex,
  NOTES,
  noteForKeyCode,
  ratioFor,
  REFERENCE_C4,
  TEMPERAMENTS,
  type NoteDefinition,
  type TemperamentId,
} from "../components/temperament-model";

function VibratingString({
  mode = 1,
  lengthRatio = 1,
  label,
}: {
  mode?: number;
  lengthRatio?: number;
  label: string;
}) {
  const segments = mode * 16;
  const width = 180 * lengthRatio;
  const path = Array.from({ length: segments + 1 }, (_, index) => {
    const phase = (Math.PI * mode * index) / segments;
    const x = 10 + (width * index) / segments;
    const y = 22 - Math.sin(phase) * 7;
    return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");

  return (
    <figure className="temperament-vibrating-string">
      <svg viewBox="0 0 200 44" aria-hidden="true">
        <line className="temperament-vibrating-support" x1="10" y1="11" x2="10" y2="33" />
        <line
          className="temperament-vibrating-support"
          x1={10 + width}
          y1="11"
          x2={10 + width}
          y2="33"
        />
        <path
          className="temperament-vibrating-wave"
          d={path}
          style={{ animationDuration: `${0.85 / mode}s` }}
        />
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

function StringLengthDiagram({
  temperament,
  semitone,
}: {
  temperament: TemperamentId;
  semitone: number;
}) {
  const path = stringJumpsFor(temperament, semitone);
  const maxLength = Math.max(...path.map((node) => node.lengthValue));
  const result = path[path.length - 1];

  const renderNode = (node: StringJumpNode, index: number) => (
    <span
      className={`temperament-jump-node ${index === path.length - 1 ? "is-target" : ""}`}
    >
      <strong>{node.note}</strong>
      <svg viewBox="0 0 36 7" aria-hidden="true">
        <line className="temperament-jump-nut" x1="1" y1="0" x2="1" y2="7" />
        <line
          className="temperament-jump-string"
          x1="1"
          y1="3.5"
          x2={1 + 34 * (node.lengthValue / maxLength)}
          y2="3.5"
        />
      </svg>
      <small>{node.lengthLabel}</small>
    </span>
  );

  return (
    <figure className="temperament-string-figure">
      <div className="temperament-jump-path">
        {renderNode(path[0], 0)}
        {path.slice(1).map((node, index) => (
          <span className="temperament-jump-step" key={`${node.note}-${index}`}>
            <span className="temperament-jump-arrow">
              <small>{node.jump}</small>
              <b aria-hidden="true">→</b>
            </span>
            {renderNode(node, index + 1)}
          </span>
        ))}
      </div>
      <figcaption>Result: {result.lengthLabel} × C4 string</figcaption>
    </figure>
  );
}

export default function Temperament({
  shortcutsEnabled = true,
}: {
  shortcutsEnabled?: boolean;
}) {
  const [temperamentIndex, setTemperamentIndex] = useState(0);
  const [octaveShift, setOctaveShift] = useState<0 | 1>(0);
  const [selectedNoteId, setSelectedNoteId] = useState("c4");
  const [playingNotes, setPlayingNotes] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [audioError, setAudioError] = useState("");
  const audio = useRef<TemperamentAudio | null>(null);
  const temperamentIndexRef = useRef(temperamentIndex);
  const octaveShiftRef = useRef<0 | 1>(octaveShift);
  const highlightTimers = useRef(new Map<string, number>());
  const mounted = useRef(true);
  const temperament = TEMPERAMENTS[temperamentIndex];
  const selectedNote = NOTES.find((note) => note.id === selectedNoteId) ?? NOTES[0];
  const selectedRatio = ratioFor(temperament.id, selectedNote.semitone);
  const octaveMultiplier = 2 ** octaveShift;
  const pianoStartOctave = 4 + octaveShift;
  const selectedFrequency =
    frequencyFor(temperament.id, selectedNote.semitone) * octaveMultiplier;
  const cents = centsFromEqual(temperament.id, selectedNote.semitone);

  const selectTemperament = useCallback((nextIndex: number) => {
    temperamentIndexRef.current = nextIndex;
    setTemperamentIndex(nextIndex);
    setAudioError("");
  }, []);

  const togglePianoOctave = () => {
    const next: 0 | 1 = octaveShift === 0 ? 1 : 0;
    octaveShiftRef.current = next;
    setOctaveShift(next);
    setAudioError("");
  };

  const playNote = useCallback((note: NoteDefinition) => {
    setSelectedNoteId(note.id);
    setAudioError("");
    setPlayingNotes((current) => new Set(current).add(note.id));
    const previousTimer = highlightTimers.current.get(note.id);
    if (previousTimer !== undefined) window.clearTimeout(previousTimer);
    highlightTimers.current.set(
      note.id,
      window.setTimeout(() => {
        highlightTimers.current.delete(note.id);
        if (!mounted.current) return;
        setPlayingNotes((current) => {
          const next = new Set(current);
          next.delete(note.id);
          return next;
        });
      }, 420),
    );

    audio.current ??= createTemperamentAudio();
    const activeTemperament = TEMPERAMENTS[temperamentIndexRef.current];
    void audio.current
      .play(
        frequencyFor(activeTemperament.id, note.semitone) *
          2 ** octaveShiftRef.current,
      )
      .catch((error: unknown) => {
        if (!mounted.current) return;
        setAudioError(
          `Audio could not start: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  }, []);

  const playDemo = useCallback(
    (frequencies: readonly number[], mode: "sequence" | "chord" | "sine-chord") => {
      setAudioError("");
      audio.current ??= createTemperamentAudio();
      const engine = audio.current;
      engine.stop();
      void Promise.all(
        frequencies.map((frequency, index) =>
          engine.play(frequency, {
            waveform: mode === "chord" ? "triangle" : "sine",
            duration: mode === "sequence" ? 0.65 : mode === "sine-chord" ? 3 : 2.4,
            delay: mode === "sequence" ? index * 0.75 : 0,
            level: mode === "sequence" ? 0.26 : 0.2,
          }),
        ),
      ).catch((error: unknown) => {
        if (!mounted.current) return;
        setAudioError(
          `Audio could not start: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    },
    [],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !shortcutsEnabled ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        selectTemperament(
          nextTemperamentIndex(
            temperamentIndexRef.current,
            event.key === "ArrowLeft" ? -1 : 1,
          ),
        );
        return;
      }
      const note = noteForKeyCode(event.code);
      if (!note) return;
      event.preventDefault();
      playNote(note);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playNote, selectTemperament, shortcutsEnabled]);

  useEffect(() => {
    mounted.current = true;
    const timers = highlightTimers.current;
    return () => {
      mounted.current = false;
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
      audio.current?.dispose();
      audio.current = null;
    };
  }, []);

  const renderKey = (note: NoteDefinition) => {
    const ratio = ratioFor(temperament.id, note.semitone);
    const classes = [
      "temperament-key",
      `is-${note.color}`,
      playingNotes.has(note.id) ? "is-playing" : "",
      selectedNote.id === note.id ? "is-selected" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <button
        key={note.id}
        type="button"
        className={classes}
        style={
          note.color === "black"
            ? { left: `${(note.boundary ?? 0) * 12.5}%` }
            : undefined
        }
        onClick={() => playNote(note)}
        aria-label={`Play ${note.name}${note.octave + octaveShift}; ratio to C${pianoStartOctave} ${ratio.label}`}
      >
        <kbd>{note.keyLabel}</kbd>
        <span className="temperament-key-name">
          {note.name}
          <sub>{note.octave + octaveShift}</sub>
        </span>
        <span className="temperament-key-ratio">{ratio.label}</span>
      </button>
    );
  };

  return (
    <section className="temperament">
      <header className="temperament-header">
        <div>
          <span className="eyebrow">Listen · compare · explore</span>
          <h1>Temperament</h1>
          <p>
            Hear how three tuning systems shape the same chromatic octave.
          </p>
        </div>
        <span className="temperament-reference">
          Piano reference · C{pianoStartOctave} = {(REFERENCE_C4 * octaveMultiplier).toFixed(3)} Hz
        </span>
      </header>

      <div className="temperament-choices" role="group" aria-label="Temperament">
        {TEMPERAMENTS.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={temperamentIndex === index ? "is-active" : ""}
            aria-pressed={temperamentIndex === index}
            onClick={() => selectTemperament(index)}
          >
            <span>0{index + 1}</span>
            <strong>{item.shortName}</strong>
            <small>{item.subtitle}</small>
          </button>
        ))}
      </div>

      <div className="temperament-stage">
        <div className="temperament-stage-heading">
          <div aria-live="polite">
            <span className="temperament-count">
              0{temperamentIndex + 1} / 0{TEMPERAMENTS.length}
            </span>
            <h2>{temperament.name}</h2>
            <p>{temperament.description}</p>
          </div>
          <div className="temperament-arrows">
            <button
              type="button"
              aria-label="Previous temperament"
              title="Previous temperament (←)"
              onClick={() =>
                selectTemperament(nextTemperamentIndex(temperamentIndex, -1))
              }
            >
              ←
            </button>
            <button
              type="button"
              aria-label="Next temperament"
              title="Next temperament (→)"
              onClick={() =>
                selectTemperament(nextTemperamentIndex(temperamentIndex, 1))
              }
            >
              →
            </button>
          </div>
        </div>

        <div className="temperament-note-details" aria-live="polite">
          <div className="temperament-selected-note">
            <span>Selected note</span>
            <strong>
              {selectedNote.name}
              <sub>{selectedNote.octave + octaveShift}</sub>
            </strong>
          </div>
          <dl>
            <div>
              <dt>Ratio to C{pianoStartOctave}</dt>
              <dd>{selectedRatio.formula}</dd>
            </div>
            <div>
              <dt>Frequency</dt>
              <dd>{selectedFrequency.toFixed(3)} Hz</dd>
            </div>
            <div>
              <dt>From equal</dt>
              <dd>
                {cents >= 0 ? "+" : ""}
                {cents.toFixed(2)} cents
              </dd>
            </div>
          </dl>
        </div>

        <div className="temperament-piano-options">
          <span>
            Piano range <strong>C{pianoStartOctave}–C{pianoStartOctave + 1}</strong>
          </span>
          <button
            type="button"
            aria-pressed={octaveShift === 1}
            aria-label={octaveShift === 0 ? "Move piano up one octave" : "Return piano to lower octave"}
            onClick={togglePianoOctave}
          >
            {octaveShift === 0 ? "Octave up → C5–C6" : "Octave down → C4–C5"}
          </button>
        </div>

        <div className="temperament-piano-scroll">
          <div
            className="temperament-piano"
            aria-label={`One-octave piano from C${pianoStartOctave} to C${pianoStartOctave + 1}`}
          >
            <div className="temperament-white-keys">
              {NOTES.filter((note) => note.color === "white").map(renderKey)}
            </div>
            <div className="temperament-black-keys">
              {NOTES.filter((note) => note.color === "black").map(renderKey)}
            </div>
          </div>
        </div>

        <div className="temperament-shortcuts" aria-label="Keyboard shortcuts">
          <span>
            <span className="temperament-key-group">
              {"ASDFGHJ".split("").map((key) => <kbd key={key}>{key}</kbd>)}
            </span>
            Natural notes
          </span>
          <span>
            <span className="temperament-key-group">
              {"WETYU".split("").map((key) => <kbd key={key}>{key}</kbd>)}
            </span>
            Sharp keys
          </span>
          <span>
            <kbd>K</kbd> Upper C
          </span>
          <span>
            <kbd>←</kbd> <kbd>→</kbd> Switch temperament
          </span>
        </div>
        {audioError && <p className="temperament-audio-error" role="alert">{audioError}</p>}
      </div>

      <section className="temperament-derivations" aria-labelledby="temperament-derivations-title">
        <span className="eyebrow">Behind the sound</span>
        <h2 id="temperament-derivations-title">How each temperament is derived</h2>
        <div className="temperament-derivation-grid">
          <article>
            <span>01 · 12-TET</span>
            <h3>Equal temperament</h3>
            <p>
              Start with the 2:1 octave and divide it into twelve equal
              multiplicative steps—not twelve equal steps in Hz. For a note
              <code>n</code> semitones above C:
            </p>
            <code className="temperament-formula">ratio to C = 2^(n/12)</code>
            <p>
              Every semitone is 100 cents and the octave, at <code>n = 12</code>,
              returns exactly to 2:1.
            </p>
            <div className="temperament-demo-buttons">
              <button
                type="button"
                onClick={() =>
                  playDemo([0, 4, 7].map((n) => frequencyFor("equal", n)), "chord")
                }
              >
                Play equal C major
              </button>
            </div>
          </article>
          <article>
            <span>02 · 3-limit</span>
            <h3>Pythagorean temperament</h3>
            <p>
              Build a chain of pure 3:2 fifths, then multiply or divide by 2
              to fold each result back into one octave. The ratios therefore
              use only powers of 2 and 3.
            </p>
            <code className="temperament-formula">D = (3/2)² ÷ 2 = 9/8</code>
            <code className="temperament-formula">E = (3/2)⁴ ÷ 2² = 81/64</code>
            <p>
              Twelve stacked fifths do not close exactly on seven octaves; the
              small mismatch is the Pythagorean comma.
            </p>
            <div className="temperament-demo-buttons">
              <button
                type="button"
                onClick={() =>
                  playDemo([0, 4, 7].map((n) => frequencyFor("pythagorean", n)), "chord")
                }
              >
                Play Pythagorean C major
              </button>
            </div>
          </article>
          <article>
            <span>03 · 5-limit</span>
            <h3>Just temperament</h3>
            <p>
              Choose small whole-number ratios that make consonant intervals
              and triads beat less. Alongside powers of 2 and 3, the prime 5
              introduces pure thirds.
            </p>
            <code className="temperament-formula">octave 2/1 · fifth 3/2 · major third 5/4</code>
            <code className="temperament-formula">C–E–G = 1 : 5/4 : 3/2 = 4 : 5 : 6</code>
            <p>
              Semitones are no longer uniform. This page uses one fixed C-based
              chromatic set; another key or chord may require different just
              ratios.
            </p>
            <div className="temperament-demo-buttons">
              <button
                type="button"
                onClick={() =>
                  playDemo([0, 4, 7].map((n) => frequencyFor("just", n)), "chord")
                }
              >
                Play just C major
              </button>
            </div>
          </article>
        </div>

        <div className="temperament-note-derivations">
          <h3>All 13 notes, from C4 to C5</h3>
          <p>
            Each row shows the same piano key in the three systems. Powers of
            2 move a result by an octave; 3/2 moves up a pure fifth and 2/3
            moves down one.
          </p>
          <div className="temperament-string-guide">
            <span>Pitch + string length</span>
            <span>→ Interval jump</span>
            <code>5th ↑ = length ×2/3 · octave ↓ = length ×2</code>
          </div>
          <p>
            Follow each chain from left to right. For D, two fifth jumps go
            C4 → G4 → D5; the final octave-down jump reaches D4 and doubles
            the string from 4/9 to 8/9. Miniature strings are scaled within
            their own chain, assuming equal tension and thickness.
          </p>
          <div className="temperament-demo-buttons">
            <button
              type="button"
              onClick={() =>
                playDemo([
                  frequencyFor("pythagorean", 0),
                  frequencyFor("pythagorean", 7),
                  frequencyFor("pythagorean", 2) * 2,
                  frequencyFor("pythagorean", 2),
                ], "sequence")
              }
            >
              Hear the D derivation: C4 → G4 → D5 → D4
            </button>
          </div>
          <div className="temperament-derivation-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Piano key</th>
                  <th scope="col">Equal</th>
                  <th scope="col">Pythagorean</th>
                  <th scope="col">Just</th>
                </tr>
              </thead>
              <tbody>
                {NOTES.map((note) => (
                  <tr key={note.id}>
                    <th scope="row">
                      {note.name}
                      <sub>{note.octave}</sub>
                    </th>
                    <td>
                      <code>{derivationFor("equal", note.semitone)}</code>
                      <StringLengthDiagram temperament="equal" semitone={note.semitone} />
                    </td>
                    <td>
                      <code>{derivationFor("pythagorean", note.semitone)}</code>
                      <StringLengthDiagram temperament="pythagorean" semitone={note.semitone} />
                    </td>
                    <td>
                      <code>{derivationFor("just", note.semitone)}</code>
                      <StringLengthDiagram temperament="just" semitone={note.semitone} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="temperament-spelling-note">
            Note: in the unequal systems, enharmonic spellings need not be the
            same pitch. The conventional chromatic sets above use E♭, A♭, and
            B♭ for the piano keys labelled D♯, G♯, and A♯.
          </p>
        </div>
      </section>

      <section className="temperament-derivations temperament-fifths" aria-labelledby="temperament-fifths-title">
        <span className="eyebrow">From a vibrating string to harmony</span>
        <h2 id="temperament-fifths-title">Why the perfect fifth—and why just intonation?</h2>
        <p className="temperament-generated-note">
          Every playback button generates oscillator frequencies with Web Audio
          in your browser. No recordings or audio files are used.
        </p>
        <div className="temperament-info-flow">
          <section className="temperament-info-item">
            <span>01 · String acoustics</span>
            <h3>Why 3:2 sounds so settled</h3>
            <p>
              For strings of equal tension and thickness, shortening the
              vibrating length raises frequency by the inverse ratio. The
              octave (2:1) is the simplest ratio; the perfect fifth (3:2) is
              the next simple, strongly consonant interval.
            </p>
            <code className="temperament-formula">length ×2/3 ⇒ frequency ×3/2 = perfect fifth ↑</code>
            <p>
              The third harmonic of a string lies an octave and a fifth above
              its fundamental. Folding it down by an octave gives 3 ÷ 2 =
              3/2, so the notes share many overtones and produce little
              roughness or beating.
            </p>
            <p>
              The <strong>fundamental frequency f₀</strong> is the lowest
              sinusoidal component and usually determines perceived pitch.
              Harmonics are integer multiples 2f₀, 3f₀, 4f₀…; their balance
              shapes timbre.
            </p>
            <code className="temperament-formula">f(n) = n × f₀ · C4 f₀ = 261.626 Hz</code>
            <div className="temperament-demo-buttons">
              <button
                type="button"
                onClick={() =>
                  playDemo([1, 2, 3, 4].map((n) => REFERENCE_C4 * n), "sequence")
                }
              >
                Play f₀, 2f₀, 3f₀, 4f₀
              </button>
              <button
                type="button"
                onClick={() =>
                  playDemo([0, 7].map((n) => frequencyFor("pythagorean", n)), "chord")
                }
              >
                Play pure C–G fifth
              </button>
            </div>
            <small className="temperament-demo-caption">
              Sine sequence: C4 fundamental → C5 octave → G5 octave+fifth →
              C6 two octaves.
            </small>
            <div className="temperament-vibration-grid">
              {[
                { mode: 1, label: "f₀ · fundamental · 1 loop" },
                { mode: 2, label: "2f₀ · octave · 2 loops" },
                { mode: 3, label: "3f₀ · octave+fifth · 3 loops" },
                { mode: 4, label: "4f₀ · 2 octaves · 4 loops" },
              ].map((item) => (
                <VibratingString key={item.mode} mode={item.mode} label={item.label} />
              ))}
            </div>
            <small className="temperament-vibration-note">
              Same string, different standing-wave modes. Animation is a
              slow-motion schematic, not an audio-rate simulation.
            </small>
          </section>
          <section className="temperament-info-item">
            <span>02 · Pythagoras</span>
            <h3>A scale built from fifths</h3>
            <p>
              In the monochord account traditionally attributed to Pythagoras,
              stopping a string at two-thirds of its length produces the
              perfect fifth. Three-quarters produces the complementary
              perfect fourth.
            </p>
            <code className="temperament-formula">fifth ÷ fourth = 3/2 ÷ 4/3 = 9/8 whole tone</code>
            <div className="temperament-vibration-comparison">
              <VibratingString label="C4 · length L · f₀" />
              <VibratingString lengthRatio={2 / 3} label="G4 · length 2/3 L · 3/2 f₀" />
            </div>
            <p>
              This made 3/2 a natural generator: repeat fifths, use 4/3 to
              complete the octave, and reduce by powers of 2 when notes leave
              the original octave. The result preserves beautiful fifths—but
              not equally simple thirds.
            </p>
            <h4>Why the Pythagorean third beats against the chord</h4>
            <p>
              The C–G fifth stays perfectly aligned: C’s third harmonic equals
              G’s second harmonic. The problem is the sharp major third E.
              Its fourth harmonic overshoots C’s fifth harmonic, so those
              upper partials create dissonance; the E and G fundamentals do
              not themselves cross over.
            </p>
            <code className="temperament-formula">
              Just: 4E = 4 × 5/4 f₀ = 5f₀ = 5C · partials coincide
            </code>
            <code className="temperament-formula">
              Pyth: 4E = 4 × 81/64 f₀ = 81/16 f₀ = 5.0625f₀
            </code>
            <code className="temperament-formula">
              Beat rate = 4E − 5C = f₀/16 ≈ 16.35 Hz
            </code>
            <div className="temperament-demo-buttons">
              <button
                type="button"
                onClick={() =>
                  playDemo([5 * REFERENCE_C4, 5 * REFERENCE_C4], "sine-chord")
                }
              >
                Aligned just partials
              </button>
              <button
                type="button"
                onClick={() =>
                  playDemo([5 * REFERENCE_C4, (81 / 16) * REFERENCE_C4], "sine-chord")
                }
              >
                Clashing Pythagorean partials
              </button>
            </div>
            <small className="temperament-demo-caption">
              These two isolated sine-wave pairs let you hear the interference
              directly, without the other notes of the triad.
            </small>
          </section>
          <section className="temperament-info-item">
            <span>03 · The need for just intonation</span>
            <h3>Purer thirds for chords</h3>
            <p>
              Four Pythagorean fifths make the major third 81/64. That is
              wider and more restless than the naturally simple 5/4 major
              third. As sustained chords and polyphony became central,
              musicians sought triads with less beating.
            </p>
            <code className="temperament-formula">(81/64) ÷ (5/4) = 81/80 · about 21.51 cents</code>
            <code className="temperament-formula">Just C major = C–E–G = 4 : 5 : 6</code>
            <p>
              Just intonation therefore admits 5-based ratios: major third
              5/4 and minor third 6/5. Chords become more resonant, but the
              trade-off is unequal semitones, key-dependent ratios, and
              awkward intervals in some harmonic contexts.
            </p>
            <div className="temperament-demo-buttons">
              <button
                type="button"
                onClick={() =>
                  playDemo([0, 4].map((n) => frequencyFor("pythagorean", n)), "chord")
                }
              >
                C–E third · 81/64
              </button>
              <button
                type="button"
                onClick={() =>
                  playDemo([0, 4].map((n) => frequencyFor("just", n)), "chord")
                }
              >
                C–E third · 5/4
              </button>
            </div>
            <small className="temperament-demo-caption">
              Both dyads keep the same C4 fundamental. Compare them with the
              full C-major chords above.
            </small>
          </section>
        </div>
        <section className="temperament-info-item temperament-just-disadvantage">
          <span>Hear the disadvantage · wolf interference</span>
          <h3>One just scale cannot make every chord equally pure</h3>
          <p>
            Keep the C-based just notes fixed and form D major. D–F♯ is a
            pure 5/4 third, but the fifth D–A is narrower than 3/2:
          </p>
          <code className="temperament-formula">
            D–A = (5/3) ÷ (9/8) = 40/27 ≠ 3/2 · narrow by 81/80 ≈ 21.51 cents
          </code>
          <p>
            In just C major, A belongs to the pure F-major triad rather than
            D’s pure fifth. The mismatch between D’s third harmonic and A’s
            second harmonic creates audible roughness—the <strong>wolf fifth</strong>.
            Switching keys may therefore require retuning; equal temperament
            avoids wolves by slightly detuning most intervals instead.
          </p>
          <div className="temperament-demo-buttons" aria-label="Wolf fifth audio comparison">
            <button
              type="button"
              onClick={() =>
                playDemo([0, 7].map((n) => frequencyFor("just", n)), "chord")
              }
            >
              Pure C–G fifth
            </button>
            <button
              type="button"
              onClick={() =>
                playDemo([2, 9].map((n) => frequencyFor("just", n)), "chord")
              }
            >
              Wolf D–A fifth
            </button>
            <button
              type="button"
              onClick={() =>
                playDemo([0, 4, 7].map((n) => frequencyFor("just", n)), "chord")
              }
            >
              Just C-major triad
            </button>
            <button
              type="button"
              onClick={() =>
                playDemo([2, 6, 9].map((n) => frequencyFor("just", n)), "chord")
              }
            >
              D-major triad on C tuning
            </button>
          </div>
          <small className="temperament-demo-caption">
            Listen especially to the second and fourth buttons. All notes are
            generated simultaneously from the exact ratios shown in the table.
          </small>
        </section>
      </section>

      <p className="temperament-ratio-note">
        Ratios compare each note with its reference C. Octave up doubles every
        piano frequency without changing those ratios. Derivation tables and
        theory demonstrations use C4.
      </p>
    </section>
  );
}
