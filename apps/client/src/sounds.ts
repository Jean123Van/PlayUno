import { CLIENT_CONFIG } from './config';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted(): boolean {
  try {
    return localStorage.getItem(CLIENT_CONFIG.soundMutedStorageKey) === 'true';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(CLIENT_CONFIG.soundMutedStorageKey, String(muted));
  } catch {
    // ignore
  }
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delay = 0,
): void {
  if (isSoundMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export const sfx = {
  cardPlay() {
    playTone(320, 0.09, 'triangle', 0.12);
    playTone(540, 0.07, 'sine', 0.06, 0.03);
  },
  cardDraw() {
    playTone(230, 0.08, 'sine', 0.07);
    playTone(290, 0.07, 'sine', 0.05, 0.04);
  },
  yourTurn() {
    playTone(523.25, 0.12, 'triangle', 0.07);
    playTone(659.25, 0.15, 'triangle', 0.07, 0.08);
  },
  uno() {
    playTone(587.33, 0.12, 'square', 0.05);
    playTone(783.99, 0.12, 'square', 0.05, 0.09);
    playTone(1046.5, 0.24, 'triangle', 0.09, 0.18);
  },
  catch() {
    playTone(400, 0.1, 'sawtooth', 0.05);
    playTone(260, 0.2, 'sawtooth', 0.05, 0.09);
  },
  win() {
    playTone(523.25, 0.15, 'triangle', 0.09, 0);
    playTone(659.25, 0.15, 'triangle', 0.09, 0.1);
    playTone(783.99, 0.15, 'triangle', 0.09, 0.2);
    playTone(1046.5, 0.38, 'triangle', 0.11, 0.3);
  },
  chat() {
    playTone(660, 0.07, 'sine', 0.04);
  },
};
