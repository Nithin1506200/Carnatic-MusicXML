interface TemperamentAudioOptions {
  contextFactory?: () => AudioContext;
}

interface TemperamentToneOptions {
  waveform?: OscillatorType;
  delay?: number;
  duration?: number;
  level?: number;
}

type Voice = {
  oscillator: OscillatorNode;
  gain: GainNode;
};

/** Lightweight polyphonic oscillator playback; no audio is created on import. */
export function createTemperamentAudio(options: TemperamentAudioOptions = {}) {
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let disposed = false;
  let generation = 0;
  const voices = new Set<Voice>();

  function removeVoice(voice: Voice) {
    voice.oscillator.onended = null;
    voice.oscillator.disconnect();
    voice.gain.disconnect();
    voices.delete(voice);
  }

  function stop() {
    generation++;
    for (const voice of voices) {
      try {
        voice.oscillator.stop();
      } catch {
        // The voice has already ended.
      }
      removeVoice(voice);
    }
  }

  async function play(frequency: number, tone: TemperamentToneOptions = {}) {
    if (!Number.isFinite(frequency) || frequency <= 0) {
      throw new Error("A positive note frequency is required.");
    }
    if (disposed) throw new Error("Audio playback is no longer available.");
    const token = generation;
    if (!context) {
      context = options.contextFactory?.() ?? new AudioContext();
      master = context.createGain();
      master.gain.value = 0.65;
      master.connect(context.destination);
    }
    if (context.state !== "running") await context.resume();
    if (disposed || token !== generation || !context || !master) return;

    const delay = Number.isFinite(tone.delay) ? Math.max(0, tone.delay ?? 0) : 0;
    const duration =
      Number.isFinite(tone.duration) && (tone.duration ?? 0) > 0
        ? tone.duration!
        : 2.4;
    const level = Number.isFinite(tone.level)
      ? Math.max(0, Math.min(1, tone.level ?? 0.2))
      : 0.2;
    const attack = Math.min(0.015, duration / 4);
    const sustain = Math.min(0.16, duration / 3);
    const now = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = tone.waveform ?? "triangle";
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + attack);
    gain.gain.linearRampToValueAtTime(level * 0.72, now + sustain);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    oscillator.connect(gain);
    gain.connect(master);

    const voice = { oscillator, gain };
    voices.add(voice);
    oscillator.onended = () => removeVoice(voice);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  return {
    play,
    stop,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      if (context) void context.close();
      master?.disconnect();
      context = undefined;
      master = undefined;
    },
  };
}

export type TemperamentAudio = ReturnType<typeof createTemperamentAudio>;
