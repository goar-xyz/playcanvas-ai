class ArcadeAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.12,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playUiClick(): void {
    this.tone(540, 720, 0.06, 'sine', 0.07);
  }

  public playBoost(): void {
    this.tone(180, 620, 0.22, 'sawtooth', 0.09);
    this.tone(360, 880, 0.18, 'triangle', 0.06, 0.03);
  }

  public playLaser(): void {
    this.tone(860, 210, 0.11, 'sawtooth', 0.07);
  }

  public playShoot(): void {
    this.tone(760, 240, 0.09, 'sawtooth', 0.075);
  }

  public playBounce(): void {
    this.tone(290, 440, 0.07, 'triangle', 0.09);
  }

  public playJump(): void {
    this.tone(240, 560, 0.14, 'triangle', 0.1);
  }

  public playDash(): void {
    this.tone(420, 140, 0.12, 'sawtooth', 0.08);
    this.tone(680, 960, 0.1, 'sine', 0.06, 0.02);
  }

  public playCollect(combo = 1): void {
    const base = 440 * Math.pow(1.06, Math.min(combo, 14));
    this.tone(base, base * 1.25, 0.11, 'triangle', 0.1);
    this.tone(base * 1.5, base * 1.8, 0.12, 'sine', 0.07, 0.045);
  }

  public playHit(heavy = false): void {
    if (heavy) {
      this.tone(130, 38, 0.28, 'sawtooth', 0.16);
      this.tone(90, 30, 0.32, 'square', 0.1, 0.02);
    } else {
      this.tone(220, 75, 0.14, 'square', 0.1);
    }
  }

  public playFlipper(): void {
    this.tone(190, 420, 0.08, 'triangle', 0.12);
  }

  public playBumper(combo = 1): void {
    const f = 320 + Math.min(combo, 12) * 38;
    this.tone(f, f * 1.4, 0.12, 'sine', 0.12);
    this.tone(f * 0.5, f * 0.7, 0.09, 'triangle', 0.08);
  }

  public playPlaceTower(): void {
    this.tone(260, 520, 0.1, 'triangle', 0.1);
    this.tone(520, 780, 0.12, 'sine', 0.08, 0.06);
  }

  public playStack(perfect: boolean, streak: number): void {
    const semitone = Math.min(streak, 16);
    const root = 330 * Math.pow(2, semitone / 12);
    if (perfect) {
      this.tone(root, root * 1.02, 0.18, 'triangle', 0.13);
      this.tone(root * 1.5, root * 1.52, 0.22, 'sine', 0.09, 0.04);
    } else {
      this.tone(root * 0.85, root * 0.72, 0.12, 'triangle', 0.1);
    }
  }

  public playBeat(step: number): void {
    const accent = step % 4 === 0;
    this.tone(accent ? 115 : 82, 42, 0.09, 'sine', accent ? 0.09 : 0.05);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.01, 0.22, 'triangle', 0.11, i * 0.085);
    });
  }

  public playGameOver(): void {
    const notes = [330, 277.18, 220, 164.81];
    notes.forEach((n, i) => {
      this.tone(n, n * 0.96, 0.22, 'sawtooth', 0.09, i * 0.09);
    });
  }
}

export const arcadeAudio = new ArcadeAudioEngine();
