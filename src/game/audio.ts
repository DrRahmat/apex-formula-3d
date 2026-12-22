export class RacingAudio {
  private ctx: AudioContext | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private osc3: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Multi-harmonic Formula V10 synthesizer
      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.osc3 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.osc3.type = 'square';

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.28;

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 550;
      this.engineFilter.Q.value = 2.6;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0001;

      this.osc1.connect(this.engineFilter);
      this.osc2.connect(this.engineFilter);
      this.osc3.connect(subGain);
      subGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);

      this.osc1.start();
      this.osc2.start();
      this.osc3.start();

      // White-noise tire screech / rain hiss channel
      const bufferSize = this.ctx.sampleRate * 1.5;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const screechFilter = this.ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1450;
      screechFilter.Q.value = 4.2;

      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0.0001;

      noise.connect(screechFilter);
      screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.ctx.destination);
      noise.start();

      this.initialized = true;
    } catch {
      // Ignore audio failures on restricted devices
    }
  }

  setMuted(mute: boolean) {
    this.muted = mute;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(mute ? 0.0001 : 0.05, this.ctx.currentTime, 0.04);
    }
    if (this.screechGain && this.ctx && mute) {
      this.screechGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    }
  }

  isMuted() {
    return this.muted;
  }

  updateEngine(
    rpmRatio: number,
    speedKmh: number,
    boosting: boolean,
    slipAmount: number,
    onKerb: boolean,
    active: boolean
  ) {
    if (
      !this.ctx ||
      !this.osc1 ||
      !this.osc2 ||
      !this.osc3 ||
      !this.engineGain ||
      !this.engineFilter ||
      !this.screechGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }

    const kerbMod = onKerb ? Math.sin(now * 85) * 14 : 0;
    const baseFreq = 98 + rpmRatio * 360 + (boosting ? 62 : 0) + kerbMod;
    this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.028);
    this.osc2.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.028);
    this.osc3.frequency.setTargetAtTime(baseFreq * 0.502, now, 0.03);
    this.engineFilter.frequency.setTargetAtTime(
      450 + rpmRatio * 1550 + speedKmh * 2.8 + (boosting ? 400 : 0),
      now,
      0.045
    );
    const vol = 0.032 + rpmRatio * 0.042 + (boosting ? 0.026 : 0);
    this.engineGain.gain.setTargetAtTime(vol, now, 0.045);

    const screechVol = slipAmount > 0.45 && speedKmh > 40 ? (slipAmount - 0.45) * 0.05 : 0.0001;
    this.screechGain.gain.setTargetAtTime(screechVol, now, 0.06);
  }

  playTone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.09) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // noop
    }
  }

  playGearShift() {
    this.playTone(140, 0.055, 'sawtooth', 0.045);
  }

  playCountdownBeep(go: boolean) {
    this.playTone(go ? 880 : 440, go ? 0.38 : 0.16, go ? 'triangle' : 'sine', go ? 0.12 : 0.09);
  }

  playLapChime() {
    this.playTone(660, 0.12, 'triangle', 0.09);
    setTimeout(() => this.playTone(990, 0.22, 'triangle', 0.09), 90);
  }

  playFinishFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 0.28, 'triangle', 0.1), i * 110);
    });
  }
}

export const racingAudio = new RacingAudio();
