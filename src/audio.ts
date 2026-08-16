import type { SoundCue } from './core/game';

/**
 * Every cue is synthesised with the Web Audio API — no audio files
 * (specs/progression.md). Audio never starts before the first key press, and a
 * context that refuses to start is simply dropped: the game must still run.
 */
export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private failed = false;

  unlock(): void {
    if (this.ctx || this.failed) return;
    try {
      const Ctor: typeof AudioContext =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        this.failed = true;
        return;
      }
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    } catch {
      this.failed = true;
    }
    void this.ctx?.resume().catch(() => undefined);
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    duration: number,
    gain: number,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + duration);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.02, duration * 0.3));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, gain: number, cutoff: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const frames = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const env = ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(now);
  }

  play(cue: SoundCue, muted: boolean): void {
    if (muted || this.failed) return;
    this.unlock();
    if (!this.ctx) return;
    switch (cue) {
      case 'menu':
        this.tone('square', 420, 420, 0.05, 0.12);
        break;
      case 'confirm':
        this.tone('square', 420, 840, 0.12, 0.16);
        break;
      case 'eat':
        this.tone('triangle', 720, 980, 0.06, 0.2);
        break;
      case 'bonus':
        this.tone('triangle', 520, 900, 0.1, 0.24);
        this.tone('triangle', 900, 1400, 0.14, 0.2, 0.09);
        break;
      case 'sonar':
        this.tone('sine', 1500, 380, 0.42, 0.26);
        break;
      case 'ink':
        this.noise(0.35, 0.3, 520);
        this.tone('sine', 180, 60, 0.35, 0.18);
        break;
      case 'predatorPing':
        this.tone('sine', 900, 300, 0.4, 0.16);
        break;
      case 'flare':
        this.tone('sawtooth', 300, 1200, 0.28, 0.16);
        this.noise(0.3, 0.14, 3000);
        break;
      case 'alert':
        this.tone('square', 1200, 1200, 0.07, 0.2);
        this.tone('square', 1600, 1600, 0.07, 0.2, 0.08);
        break;
      case 'caught':
        this.tone('sawtooth', 420, 60, 0.7, 0.28);
        this.noise(0.5, 0.2, 900);
        break;
      case 'descend':
        this.tone('sine', 300, 150, 0.5, 0.2);
        this.tone('sine', 450, 225, 0.5, 0.16, 0.12);
        this.tone('sine', 600, 300, 0.6, 0.14, 0.24);
        break;
      case 'gameover':
        this.tone('sawtooth', 300, 70, 1.1, 0.24);
        this.tone('sine', 200, 50, 1.3, 0.18, 0.15);
        break;
    }
  }
}
