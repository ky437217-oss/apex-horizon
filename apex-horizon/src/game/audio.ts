import type { EngineAudioType } from './types';

/**
 * 100% procedural Web Audio API synthesizer for realistic racing sound effects:
 * - RPM-mapped multi-oscillator engine notes per vehicle class (V8/V10/V12/GT3/Turbo4/EV)
 * - Turbo spool whistle & blow-off valve ("pssht") on upshift / lift-off
 * - Tire screech filtered noise scaled by slip angle
 * - Road/tire rolling hum (with wet spray hiss on damp/rainy asphalt)
 * - Brake friction/squeal cue when discs heat up under heavy braking
 * - Wind rush scaled by velocity
 * - Nitro booster roar
 * - Gear shift thump, collision metallic crunch, countdown beeps, rain ambiance
 * - Subtle driving synth pulse music (toggleable)
 */
export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private brakeOsc: OscillatorNode | null = null;
  private brakeGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private initialized = false;
  private muted = false;
  private masterVolume = 0.75;
  private engineVolume = 0.85;
  private musicEnabled = true;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private engineType: EngineAudioType = 'v10';
  private lastBlowOffTime = 0;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.masterVolume * 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic stack
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 480;
      engFilter.Q.value = 2.4;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;
      engFilter.connect(engGain);
      engGain.connect(master);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const sub = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      sub.type = 'sine';
      osc1.connect(engFilter);
      osc2.connect(engFilter);
      sub.connect(engFilter);
      osc1.start();
      osc2.start();
      sub.start();

      this.engineFilter = engFilter;
      this.engineGain = engGain;
      this.osc1 = osc1;
      this.osc2 = osc2;
      this.subOsc = sub;

      // Turbo / EV whine oscillator
      const tOsc = ctx.createOscillator();
      tOsc.type = 'sine';
      const tGain = ctx.createGain();
      tGain.gain.value = 0;
      tOsc.connect(tGain);
      tGain.connect(master);
      tOsc.start();
      this.turboOsc = tOsc;
      this.turboGain = tGain;

      // Brake disc squeal oscillator (subtle high-pitched friction on hot brakes)
      const bOsc = ctx.createOscillator();
      bOsc.type = 'sine';
      bOsc.frequency.value = 3400;
      const bGain = ctx.createGain();
      bGain.gain.value = 0;
      bOsc.connect(bGain);
      bGain.connect(master);
      bOsc.start();
      this.brakeOsc = bOsc;
      this.brakeGain = bGain;

      // Shared white noise buffer for tire screech, road hum, wind, nitro, rain, BOV
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = noiseBuf;

      // Tire screech chain
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1450;
      tireFilter.Q.value = 6.0;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0;
      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(master);
      tireSrc.start();
      this.tireFilter = tireFilter;
      this.tireGain = tireGain;

      // Road/tire rolling hum + wet asphalt spray hiss
      const roadSrc = ctx.createBufferSource();
      roadSrc.buffer = noiseBuf;
      roadSrc.loop = true;
      const roadFilter = ctx.createBiquadFilter();
      roadFilter.type = 'lowpass';
      roadFilter.frequency.value = 190;
      const roadGain = ctx.createGain();
      roadGain.gain.value = 0;
      roadSrc.connect(roadFilter);
      roadFilter.connect(roadGain);
      roadGain.connect(master);
      roadSrc.start();
      this.roadFilter = roadFilter;
      this.roadGain = roadGain;

      // Wind noise chain
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 650;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      this.windGain = windGain;

      // Nitro roar chain
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 280;
      nitroFilter.Q.value = 1.1;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(nitroGain);
      nitroGain.connect(master);
      nitroSrc.start();
      this.nitroGain = nitroGain;

      // Rain ambiance chain
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 1900;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSrc.start();
      this.rainGain = rainGain;

      this.initialized = true;
      this.startMusicLoop();
    } catch {
      // Web Audio blocked or unavailable
    }
  }

  public setEngineType(type: EngineAudioType): void {
    this.engineType = type;
    if (!this.osc1 || !this.osc2) return;
    if (type === 'electric') {
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
    } else if (type === 'v8') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'square';
    } else {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'sawtooth';
    }
  }

  public setConfig(opts: {
    muted?: boolean;
    masterVolume?: number;
    engineVolume?: number;
    musicEnabled?: boolean;
  }): void {
    if (opts.muted !== undefined) this.muted = opts.muted;
    if (opts.masterVolume !== undefined) this.masterVolume = opts.masterVolume;
    if (opts.engineVolume !== undefined) this.engineVolume = opts.engineVolume;
    if (opts.musicEnabled !== undefined) this.musicEnabled = opts.musicEnabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume * 0.42,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public update(params: {
    active: boolean;
    rpmNorm: number; // 0..1
    speedKmh: number;
    throttle: number;
    slipRatio: number; // 0..1
    nitroActive: boolean;
    raining: boolean;
    wetLevel?: number; // 0..1
    braking?: boolean;
    brakeHeat?: number; // 0..1
    offTrack?: boolean;
  }): void {
    if (!this.initialized || !this.ctx || !this.engineGain || !this.osc1 || !this.osc2 || !this.subOsc) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!params.active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.06);
      this.roadGain?.gain.setTargetAtTime(0, now, 0.08);
      this.brakeGain?.gain.setTargetAtTime(0, now, 0.05);
      this.windGain?.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.06);
      this.rainGain?.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    const r = Math.max(0, Math.min(1.08, params.rpmNorm));
    let baseFreq = 58;
    let harmonic = 2.0;
    switch (this.engineType) {
      case 'v8':
        baseFreq = 42 + r * 145;
        harmonic = 1.5;
        break;
      case 'v10':
        baseFreq = 62 + r * 245;
        harmonic = 2.5;
        break;
      case 'v12':
        baseFreq = 72 + r * 280;
        harmonic = 3.0;
        break;
      case 'gt3':
        baseFreq = 68 + r * 270;
        harmonic = 2.0;
        break;
      case 'turbo4':
        baseFreq = 50 + r * 190;
        harmonic = 2.0;
        break;
      case 'electric':
        baseFreq = 140 + Math.min(1, params.speedKmh / 320) * 680;
        harmonic = 1.98;
        break;
    }

    this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.osc2.frequency.setTargetAtTime(baseFreq * harmonic, now, 0.03);
    this.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.03);

    const filterCut =
      this.engineType === 'electric'
        ? 1400 + r * 1800
        : 240 + r * 1280 + params.throttle * 650;
    this.engineFilter?.frequency.setTargetAtTime(filterCut, now, 0.04);

    const vol =
      (this.engineType === 'electric' ? 0.12 : 0.17) *
      (0.45 + params.throttle * 0.55) *
      this.engineVolume;
    this.engineGain.gain.setTargetAtTime(vol, now, 0.04);

    // Turbo spool whine
    if (this.turboOsc && this.turboGain) {
      const turboFreq = this.engineType === 'electric' ? 420 + r * 1900 : 1200 + r * 2450;
      const turboVol =
        (this.engineType === 'electric' ? 0.06 : this.engineType === 'turbo4' ? 0.048 : 0.028) *
        r *
        params.throttle *
        this.engineVolume;
      this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.05);
      this.turboGain.gain.setTargetAtTime(turboVol, now, 0.05);
    }

    // Tire screech scaled by slip angle
    const wetLevel = params.wetLevel ?? (params.raining ? 1.0 : 0.0);
    if (this.tireGain && this.tireFilter) {
      const screech = Math.max(0, Math.min(1, (params.slipRatio - 0.16) * 2.2));
      const wetMute = 1.0 - wetLevel * 0.45;
      this.tireGain.gain.setTargetAtTime(screech * 0.17 * wetMute, now, 0.03);
      this.tireFilter.frequency.setTargetAtTime(1250 + screech * 520, now, 0.04);
    }

    // Road/tire rolling hum + wet hiss boost + rumble on off-track shoulders
    if (this.roadGain && this.roadFilter) {
      const speedNorm = Math.max(0, Math.min(1, params.speedKmh / 240));
      const targetFreq = (params.offTrack ? 420 : 165) + speedNorm * 220 + wetLevel * 850;
      const targetVol = speedNorm * (params.offTrack ? 0.12 : 0.055 + wetLevel * 0.06);
      this.roadFilter.frequency.setTargetAtTime(targetFreq, now, 0.06);
      this.roadGain.gain.setTargetAtTime(targetVol, now, 0.08);
    }

    // Subtle carbon-ceramic brake friction squeal when rotors heat up under heavy braking
    if (this.brakeOsc && this.brakeGain) {
      const bHeat = params.brakeHeat ?? 0;
      const squeal =
        params.braking && bHeat > 0.28 && params.speedKmh > 25 && params.speedKmh < 240
          ? Math.min(1, (bHeat - 0.28) * 1.4) * 0.018
          : 0;
      this.brakeOsc.frequency.setTargetAtTime(3100 + params.speedKmh * 3.5, now, 0.05);
      this.brakeGain.gain.setTargetAtTime(squeal, now, 0.06);
    }

    // Wind rush
    if (this.windGain) {
      const wind = Math.max(0, Math.min(1, (params.speedKmh - 60) / 300));
      this.windGain.gain.setTargetAtTime(wind * 0.14, now, 0.08);
    }

    // Nitro roar
    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(params.nitroActive ? 0.24 : 0, now, 0.04);
    }

    // Rain ambiance scaled by intensity
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(wetLevel * 0.11, now, 0.15);
    }
  }

  public playBlowOff(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted || this.engineType === 'electric') {
      return;
    }
    const now = this.ctx.currentTime;
    if (now - this.lastBlowOffTime < 0.28) return;
    this.lastBlowOffTime = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(2800, now);
    filt.frequency.exponentialRampToValueAtTime(980, now + 0.19);
    filt.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08 * intensity * this.engineVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.22);
  }

  public playGearShift(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
    g.gain.setValueAtTime(0.22 * this.engineVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playCollision(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.45, Math.max(0.08, intensity * 0.42));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110 + intensity * 60, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.16));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.38 : 0.18));
  }

  public playLapChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.08);
      g.gain.setValueAtTime(0.14, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.3);
    });
  }

  private musicActive = false;
  public setMusicPlaying(playing: boolean): void {
    this.musicActive = playing;
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    const bassSeq = [55, 55, 65.41, 55, 73.42, 73.42, 61.74, 49]; // Driving A1 minor synth groove
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || !this.musicEnabled || this.muted || !this.musicActive) {
        return;
      }
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const freq = bassSeq[this.musicStep % bassSeq.length];
      this.musicStep++;
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(360, now);
      filt.frequency.exponentialRampToValueAtTime(140, now + 0.19);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.22);
    }, 240);
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
