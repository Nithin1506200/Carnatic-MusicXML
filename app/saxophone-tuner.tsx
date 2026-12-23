import { useEffect, useRef, useState } from "react";

type Point = { time: number; frequency: number; note: string; cents: number };
const noteNames = [
  "C",
  "C♯",
  "D",
  "E♭",
  "E",
  "F",
  "F♯",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
];

function pitch(frequency: number) {
  const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
  const name = `${noteNames[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
  const target = 440 * 2 ** ((midi - 69) / 12);
  return { note: name, cents: 1200 * Math.log2(frequency / target) };
}

function detect(buffer: Float32Array, sampleRate: number) {
  let energy = 0;
  for (const value of buffer) energy += value * value;
  if (Math.sqrt(energy / buffer.length) < 0.012) return null;
  let bestLag = 0;
  let best = 0;
  const minLag = Math.floor(sampleRate / 1200);
  const maxLag = Math.min(Math.floor(sampleRate / 180), buffer.length >> 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let score = 0;
    for (let i = 0; i < buffer.length - lag; i += 2)
      score += buffer[i] * buffer[i + lag];
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  if (!bestLag) return null;
  const frequency = sampleRate / bestLag;
  return frequency >= 180 && frequency <= 1200 ? frequency : null;
}

export default function SaxophoneTuner() {
  const [running, setRunning] = useState(false);
  const [current, setCurrent] = useState<Point | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [error, setError] = useState("");
  const [hovered, setHovered] = useState<Point | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    const buffer = new Float32Array(analyserRef.current!.fftSize);
    const tick = () => {
      const analyser = analyserRef.current;
      const context = contextRef.current;
      if (!analyser || !context) return;
      analyser.getFloatTimeDomainData(buffer);
      const frequency = detect(buffer, context.sampleRate);
      if (frequency) {
        const p = pitch(frequency);
        const point = {
          time: (performance.now() - startRef.current) / 1000,
          frequency,
          ...p,
        };
        setCurrent(point);
        setPoints((old) => [...old, point]);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    const left = 62,
      right = width - 18,
      top = 18,
      bottom = height - 36;
    const lowMidi = 47,
      highMidi = 89;
    const y = (midi: number) =>
      bottom - ((midi - lowMidi) / (highMidi - lowMidi)) * (bottom - top);
    ctx.font = "11px sans-serif";
    ctx.textAlign = "right";
    for (let midi = lowMidi; midi <= highMidi; midi++) {
      const yy = y(midi);
      ctx.strokeStyle = midi % 12 === 0 ? "#d1d5db" : "#edf0f3";
      ctx.beginPath();
      ctx.moveTo(left, yy);
      ctx.lineTo(right, yy);
      ctx.stroke();
      if (midi % 2 === 0) {
        ctx.fillStyle = "#657083";
        ctx.fillText(`${noteNames[midi % 12]}${Math.floor(midi / 12) - 1}`, left - 8, yy + 4);
      }
    }
    ctx.strokeStyle = "#a5b0bf";
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, bottom);
    ctx.lineTo(right, bottom);
    ctx.stroke();
    const now = points.at(-1)?.time ?? 0;
    ctx.strokeStyle = "#c1272d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    let started = false;
    for (const point of points) {
      const x = right - ((now - point.time) / 30) * (right - left);
      const midi = 69 + 12 * Math.log2(point.frequency / 440);
      if (x < left) continue;
      if (!started) {
        ctx.moveTo(x, y(midi));
        started = true;
      } else ctx.lineTo(x, y(midi));
    }
    ctx.stroke();
    ctx.fillStyle = "#657083";
    ctx.textAlign = "center";
    ctx.fillText("Time · last 30 seconds", (left + right) / 2, height - 8);
  }, [points]);

  function inspectGraph(event: React.MouseEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const left = 62, right = rect.width - 18, bottom = rect.height - 36;
    const now = points.at(-1)?.time ?? 0;
    const targetTime = now - ((event.clientX - rect.left - left) / (right - left)) * 30;
    setHovered(points.reduce<Point | null>((nearest, point) =>
      Math.abs(point.time - targetTime) < Math.abs((nearest?.time ?? Infinity) - targetTime) ? point : nearest, null));
  }

  const centsPosition = current ? Math.max(0, Math.min(100, 50 + current.cents)) : 50;
  const pitchHistory = points.filter((point) => point.time >= (points.at(-1)?.time ?? 0) - 5).slice(-100);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      void contextRef.current?.close();
    },
    [],
  );

  async function start() {
    try {
      setError("");
      setPoints([]);
      startRef.current = performance.now();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 8192;
      context.createMediaStreamSource(stream).connect(analyser);
      streamRef.current = stream;
      contextRef.current = context;
      analyserRef.current = analyser;
      setRunning(true);
    } catch {
      setError(
        "Microphone access is unavailable. Allow microphone permission and try again.",
      );
    }
  }

  function stop() {
    setRunning(false);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function savePdf() {
    const canvas = canvasRef.current;
    if (!canvas || !points.length) return;
    const image = canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
    const binary = atob(image);
    const imageBytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const encoder = new TextEncoder();
    const chunks: Uint8Array[] = [];
    const offsets: number[] = [];
    const push = (value: string | Uint8Array) =>
      chunks.push(typeof value === "string" ? encoder.encode(value) : value);
    const length = () => chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    push("%PDF-1.4\n");
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>",
    ];
    objects.forEach((obj, i) => {
      offsets[i + 1] = length();
      push(`${i + 1} 0 obj\n${obj}\nendobj\n`);
    });
    offsets[4] = length();
    push(
      `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imageBytes.length} >>\nstream\n`,
    );
    push(imageBytes);
    push("\nendstream\nendobj\n");
    const contents =
      "BT /F1 16 Tf 40 580 Td (Alto Saxophone Pitch Session) Tj /F1 9 Tf 0 -18 Td (Equal temperament · A4 = 440 Hz · note trace with frequency scale) Tj ET q 712 0 0 498 40 54 cm /Im0 Do Q";
    offsets[5] = length();
    push(
      `5 0 obj\n<< /Length ${contents.length} >>\nstream\n${contents}\nendstream\nendobj\n`,
    );
    const xref = length();
    push("xref\n0 6\n0000000000 65535 f \n");
    for (let i = 1; i <= 5; i++)
      push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const pdfBytes = new Uint8Array(length());
    let cursor = 0;
    for (const chunk of chunks) {
      pdfBytes.set(chunk, cursor);
      cursor += chunk.length;
    }
    const blob = new Blob([pdfBytes.buffer], { type: "application/pdf" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "saxophone-pitch-session.pdf";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <main className="sax-tuner">
      <header>
        <div>
          <span className="sax-tuner-kicker">PRACTICE TOOL</span>
          <h1>Alto Saxophone Tuner</h1>
          <p>
            Live pitch in concert frequency, with an equal-tempered note trace.
          </p>
        </div>
        <span className="sax-tuner-ref">A4 · 440 Hz</span>
      </header>
      <section className="sax-tuner-card">
        <div className="sax-tuner-live">
          <div>
            <span>{running ? "HEARING" : "READY"}</span>
            <div className="sax-tuner-readout">
              <div><strong>{current?.note ?? "—"}</strong><span>NOTE</span></div>
              <div><strong>{current ? `${current.cents > 0 ? "+" : ""}${current.cents.toFixed(0)}` : "—"}</strong><span>CENTS</span></div>
              <div><strong>{current?.frequency.toFixed(1) ?? "—"}</strong><span>HZ</span></div>
            </div>
            <div className="sax-tuner-mini-graph" aria-label="Recent pitch history, last five seconds">
              <span>−50¢</span>
              <div className="sax-tuner-mini-track">
                <i className="sax-tuner-mini-center" />
                <svg viewBox="0 0 240 64" preserveAspectRatio="none" role="img" aria-label="Pitch deviation over the last five seconds">
                  {pitchHistory.length > 1 && <polyline points={pitchHistory.map((point) => `${Math.max(0, 240 - ((points.at(-1)!.time - point.time) / 5) * 240)},${32 - Math.max(-50, Math.min(50, point.cents)) * 0.58}`).join(" ")} />}
                  {current && <circle cx="240" cy={32 - Math.max(-50, Math.min(50, current.cents)) * 0.58} r="3" />}
                </svg>
              </div>
              <span>+50¢</span><small>Recent pitch · 5 seconds</small>
            </div>
            <div className="sax-cents-meter" aria-label={current ? `${current.cents.toFixed(0)} cents` : "Pitch deviation"}>
              <span>♭</span><div><i style={{ left: `${centsPosition}%` }} /></div><span>♯</span>
            </div>
            <small className="sax-cents-value">{current ? `${current.cents > 0 ? "+" : ""}${current.cents.toFixed(0)} cents` : "In tune"}</small>
          </div>
          <div className="sax-tuner-controls">
            <button
              className="sax-tuner-start"
              onClick={running ? stop : start}
            >
              {running ? "Stop listening" : "Start listening"}
            </button>
            <button onClick={savePdf} disabled={!points.length}>
              Save graph as PDF
            </button>
          </div>
        </div>
        {error && (
          <p className="sax-tuner-error" role="alert">
            {error}
          </p>
        )}
        <div className="sax-tuner-chart">
          <canvas
            ref={canvasRef}
            onMouseMove={inspectGraph}
            onMouseLeave={() => setHovered(null)}
            aria-label="Rolling graph of detected equal-tempered notes by time and frequency"
          />
        </div>
        <footer>
          <span>{hovered ? `${hovered.note} · ${hovered.frequency.toFixed(1)} Hz · ${hovered.time.toFixed(1)} s` : "Hover over the trace to inspect frequency"}</span>
          <span>Horizontal scale: rolling 30 seconds</span>
        </footer>
      </section>
      <p className="sax-tuner-note">
        Microphone input is analyzed in your browser. Pitch is shown at concert
        frequency, regardless of written saxophone pitch.
      </p>
    </main>
  );
}
