export function createOrGetAudioContext(current: AudioContext | null): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (current && current.state !== 'closed') return current;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) return null;
  return new AudioCtx();
}

export function playWarningTone(ctx: AudioContext): void {
  if (ctx.state !== 'running') return;

  const now = ctx.currentTime;

  const scheduleBeep = (offsetSec: number, frequencyHz: number, durationSec: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequencyHz, now + offsetSec);

    gain.gain.setValueAtTime(0.0001, now + offsetSec);
    gain.gain.exponentialRampToValueAtTime(0.14, now + offsetSec + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offsetSec + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + offsetSec);
    osc.stop(now + offsetSec + durationSec + 0.02);
  };

  scheduleBeep(0, 880, 0.16);
  scheduleBeep(0.22, 660, 0.22);
}
