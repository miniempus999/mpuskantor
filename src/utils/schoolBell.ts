export type SchoolBellKind = 'masuk' | 'ganti_jam' | 'istirahat' | 'upacara' | 'pulang';

export const BELL_LABELS: Record<SchoolBellKind, string> = {
  masuk: 'Bel Masuk Kelas',
  ganti_jam: 'Bel Pergantian Jam',
  istirahat: 'Bel Istirahat',
  upacara: 'Bel Upacara Bendera',
  pulang: 'Bel Pulang Sekolah',
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

function triggerChimeNote(
  ctx: AudioContext,
  startAt: number,
  freq: number,
  duration: number,
  volume: number,
) {
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const gain = ctx.createGain();

  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(freq, startAt);

  // Warm bell overtone (octave harmonic)
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(freq * 2, startAt);

  const overtoneGain = ctx.createGain();
  overtoneGain.gain.setValueAtTime(0.16, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0008, startAt + duration);

  osc1.connect(gain);
  osc2.connect(overtoneGain);
  overtoneGain.connect(gain);
  gain.connect(ctx.destination);

  osc1.start(startAt);
  osc2.start(startAt);
  osc1.stop(startAt + duration + 0.05);
  osc2.stop(startAt + duration + 0.05);
}

const MELODIES: Record<SchoolBellKind, Array<{ freq: number; offset: number; dur: number }>> = {
  // C5 - E5 - G5 - C6 (uplifting morning entry chime)
  masuk: [
    { freq: 523.25, offset: 0.0, dur: 0.65 },
    { freq: 659.25, offset: 0.28, dur: 0.65 },
    { freq: 783.99, offset: 0.56, dur: 0.7 },
    { freq: 1046.5, offset: 0.86, dur: 1.25 },
  ],
  // G5 - E5 (clean transition two-tone chime)
  ganti_jam: [
    { freq: 783.99, offset: 0.0, dur: 0.65 },
    { freq: 659.25, offset: 0.34, dur: 0.95 },
  ],
  // E5 - C5 - D5 - G4 (relaxed recess chime)
  istirahat: [
    { freq: 659.25, offset: 0.0, dur: 0.55 },
    { freq: 523.25, offset: 0.28, dur: 0.55 },
    { freq: 587.33, offset: 0.56, dur: 0.55 },
    { freq: 783.99, offset: 0.86, dur: 1.1 },
  ],
  // D5 - F#5 - A5 - D6 (formal ceremony chime)
  upacara: [
    { freq: 587.33, offset: 0.0, dur: 0.7 },
    { freq: 739.99, offset: 0.34, dur: 0.7 },
    { freq: 880.0, offset: 0.68, dur: 0.7 },
    { freq: 1174.66, offset: 1.02, dur: 1.45 },
  ],
  // C6 - G5 - E5 - C5 (warm home-time descending chime)
  pulang: [
    { freq: 1046.5, offset: 0.0, dur: 0.55 },
    { freq: 783.99, offset: 0.28, dur: 0.55 },
    { freq: 659.25, offset: 0.56, dur: 0.65 },
    { freq: 523.25, offset: 0.88, dur: 1.4 },
  ],
};

export async function playSchoolBell(kind: SchoolBellKind, volume = 0.22): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return false;

    const now = ctx.currentTime + 0.03;
    for (const note of MELODIES[kind]) {
      triggerChimeNote(ctx, now + note.offset, note.freq, note.dur, volume);
    }
    return true;
  } catch {
    return false;
  }
}

export async function unlockSchoolBellAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}
