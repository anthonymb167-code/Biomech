export type CueSoundType = 'tick' | 'work_start' | 'rest_start' | 'complete';

class AudioCueEngine {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(frequency: number, durationMs: number, delayMs = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const startTime = ctx.currentTime + delayMs / 1000;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, startTime);

      gain.gain.setValueAtTime(0.16, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationMs / 1000);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + durationMs / 1000);
    } catch {
      // Ignore restricted audio environments
    }
  }

  public play(type: CueSoundType, enabled: boolean): void {
    if (!enabled) return;
    if (type === 'tick') {
      this.playTone(600, 85);
    } else if (type === 'work_start') {
      this.playTone(880, 130, 0);
      this.playTone(1100, 180, 140);
    } else if (type === 'rest_start') {
      this.playTone(520, 150, 0);
      this.playTone(440, 210, 160);
    } else if (type === 'complete') {
      this.playTone(523.25, 130, 0);
      this.playTone(659.25, 130, 140);
      this.playTone(783.99, 260, 280);
    }
  }
}

export const audioCue = new AudioCueEngine();
