import { clamp } from '../core/math';
import { WALL_SEGMENTS } from '../data/mapLayout';
import type { GameSettings, SurfaceType, Vec3 } from '../core/types';

function segIntersects(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): boolean {
  const denom = (dx - cx) * (az - bz) - (ax - bx) * (dz - cz);
  if (Math.abs(denom) < 1e-6) return false;
  const s = ((dx - cx) * (az - cz) - (ax - cx) * (dz - cz)) / denom;
  const t = ((ax - cx) * (az - bz) - (ax - bx) * (az - cz)) / denom;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private ambientStarted = false;
  private menuMusicPlaying = false;
  private menuOscs: OscillatorNode[] = [];
  private ambientTimer: number | null = null;
  private silenceUntil = 0;

  private listenerPos: Vec3 = { x: 0, y: 1.6, z: 28 };
  private settings: GameSettings;
  private radioSource: AudioBufferSourceNode | null = null;
  private radioGain: GainNode | null = null;
  private radioBand: BiquadFilterNode | null = null;
  private heartbeatTimer = 0;
  private dripTimer = 0;
  private currentReverb: 'exterior' | 'wood' | 'tile' = 'exterior';
  private insectGain: GainNode | null = null;
  private captureDest: MediaStreamAudioDestinationNode | null = null;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  getCaptureStream(): MediaStream | null {
    this.unlock();
    return this.captureDest?.stream ?? null;
  }

  getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  getMasterGain(): GainNode | null {
    return this.masterGain;
  }

  getReverbNode(): ConvolverNode | null {
    return this.reverbNode;
  }

  getCurrentReverbType(): 'exterior' | 'wood' | 'tile' {
    return this.currentReverb;
  }

  isPathOccluded(
    posA: Vec3,
    posB: Vec3,
    closedDoorSegments: Array<{ x1: number; z1: number; x2: number; z2: number }> = [],
  ): boolean {
    for (const w of WALL_SEGMENTS) {
      if (!w.occludesAudio) continue;
      if (segIntersects(posA.x, posA.z, posB.x, posB.z, w.x1, w.z1, w.x2, w.z2)) {
        return true;
      }
    }
    for (const d of closedDoorSegments) {
      if (segIntersects(posA.x, posA.z, posB.x, posB.z, d.x1, d.z1, d.x2, d.z2)) {
        return true;
      }
    }
    return false;
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.reverbWet = this.ctx.createGain();
      this.reverbWet.gain.value = 0.22;

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createImpulseResponse('exterior');

      this.sfxGain.connect(this.masterGain);
      this.sfxGain.connect(this.reverbNode);
      this.reverbNode.connect(this.reverbWet);
      this.reverbWet.connect(this.masterGain);

      this.ambientGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Tap master bus cleanly for MediaRecorder audio+video gameplay captures
      if (typeof this.ctx.createMediaStreamDestination === 'function') {
        this.captureDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.captureDest);
      }

      this.noiseBuffer = this.buildNoiseBuffer(2.5);
      this.applySettings(this.settings);
      this.startAmbientLayers();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  applySettings(settings: GameSettings): void {
    this.settings = settings;
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambientGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(settings.masterVolume, t, 0.05);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVolume, t, 0.05);
    this.ambientGain.gain.setTargetAtTime(settings.ambientVolume, t, 0.05);
    this.musicGain.gain.setTargetAtTime(settings.ambientVolume * 0.45, t, 0.08);
  }

  private buildNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createImpulseResponse(type: 'exterior' | 'wood' | 'tile'): AudioBuffer {
    const ctx = this.ctx!;
    const dur = type === 'exterior' ? 1.8 : type === 'wood' ? 0.58 : 0.72;
    const decay = type === 'exterior' ? 2.4 : type === 'wood' ? 4.2 : 2.8;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env * (type === 'tile' ? 0.55 : 0.4);
      }
    }
    return buf;
  }

  setReverbEnvironment(type: 'exterior' | 'wood' | 'tile'): void {
    if (this.currentReverb === type || !this.ctx || !this.reverbNode || !this.reverbWet) return;
    this.currentReverb = type;
    this.reverbNode.buffer = this.createImpulseResponse(type);
    const wet = type === 'exterior' ? 0.14 : type === 'wood' ? 0.24 : 0.42;
    this.reverbWet.gain.setTargetAtTime(wet, this.ctx.currentTime, 0.25);

    if (this.insectGain) {
      const insectLevel = type === 'exterior' ? 0.2 : type === 'wood' ? 0.065 : 0.04;
      this.insectGain.gain.setTargetAtTime(insectLevel, this.ctx.currentTime, 0.35);
    }
  }

  updateListener(pos: Vec3, forward: Vec3, up: Vec3 = { x: 0, y: 1, z: 0 }): void {
    this.listenerPos = pos;
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    }
  }

  private countOccludingWalls(pos: Vec3): number {
    let hits = 0;
    for (const w of WALL_SEGMENTS) {
      if (!w.occludesAudio) continue;
      if (segIntersects(this.listenerPos.x, this.listenerPos.z, pos.x, pos.z, w.x1, w.z1, w.x2, w.z2)) {
        hits++;
      }
    }
    return hits;
  }

  private createSpatialChain(pos: Vec3, refDist = 2.0, maxDist = 28): { input: AudioNode; panner: PannerNode } {
    const ctx = this.ctx!;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDist;
    panner.maxDistance = maxDist;
    panner.rolloffFactor = 1.45;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const walls = this.countOccludingWalls(pos);
    filter.frequency.value = walls === 0 ? 11000 : walls === 1 ? 1650 : 620;

    filter.connect(panner);
    panner.connect(this.sfxGain!);
    return { input: filter, panner };
  }

  private startAmbientLayers(): void {
    if (this.ambientStarted || !this.ctx || !this.noiseBuffer || !this.ambientGain) return;
    this.ambientStarted = true;

    // Tropical crickets / cicadas shimmer
    const insectSrc = this.ctx.createBufferSource();
    insectSrc.buffer = this.noiseBuffer;
    insectSrc.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 4150;
    bp.Q.value = 9.0;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 3.8;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.06;

    this.insectGain = this.ctx.createGain();
    this.insectGain.gain.value = 0.16;
    lfo.connect(lfoGain);
    lfoGain.connect(this.insectGain.gain);

    insectSrc.connect(bp);
    bp.connect(this.insectGain);
    this.insectGain.connect(this.ambientGain);
    insectSrc.start();
    lfo.start();

    // Soft night wind bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windLp = this.ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 260;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.11;
    windSrc.connect(windLp);
    windLp.connect(windGain);
    windGain.connect(this.ambientGain);
    windSrc.start();

    // Periodic jungle frogs & distant night birds
    this.ambientTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (performance.now() < this.silenceUntil) return;
      if (Math.random() < 0.45) this.playFrogCroak();
      if (Math.random() < 0.16) this.playRoofCreak();
    }, 3400);
  }

  triggerDeadSilence(durationSec: number): void {
    this.silenceUntil = performance.now() + durationSec * 1000;
    if (!this.ctx || !this.insectGain) return;
    const t = this.ctx.currentTime;
    this.insectGain.gain.cancelScheduledValues(t);
    this.insectGain.gain.setTargetAtTime(0.0001, t, 0.25);
    window.setTimeout(() => {
      if (!this.ctx || !this.insectGain) return;
      const lvl = this.currentReverb === 'exterior' ? 0.2 : 0.065;
      this.insectGain.gain.setTargetAtTime(lvl, this.ctx.currentTime, 0.9);
    }, durationSec * 1000);
  }

  startMenuMusic(): void {
    this.unlock();
    if (this.menuMusicPlaying || !this.ctx || !this.musicGain) return;
    this.menuMusicPlaying = true;
    // Original brooding SE-Asian Pelog-influenced dark ambient drone (no copyrighted melodies)
    const freqs = [55.0, 82.41, 116.54, 164.81];
    this.menuOscs = [];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'sine';
      osc.frequency.value = freqs[i];
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = i === 0 ? 140 : 420;
      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? 0.14 : 0.06 / (i + 0.5);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.musicGain);
      osc.start();
      this.menuOscs.push(osc);
    }
    this.musicGain.gain.setTargetAtTime(this.settings.ambientVolume * 0.42, this.ctx.currentTime, 1.2);
  }

  stopMenuMusic(): void {
    if (!this.menuMusicPlaying || !this.ctx || !this.musicGain) return;
    this.menuMusicPlaying = false;
    const t = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(0.0001, t, 0.6);
    const oldOscs = this.menuOscs;
    this.menuOscs = [];
    window.setTimeout(() => {
      for (const o of oldOscs) {
        try {
          o.stop();
        } catch {
          // ignore
        }
      }
    }, 1800);
  }

  private playFrogCroak(): void {
    if (!this.ctx || !this.ambientGain) return;
    const t = this.ctx.currentTime;
    const angle = Math.random() * Math.PI * 2;
    const pos: Vec3 = {
      x: Math.cos(angle) * 30,
      y: 0.4,
      z: Math.sin(angle) * 32,
    };
    const { input } = this.createSpatialChain(pos, 6, 54);
    for (let k = 0; k < 2; k++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const base = 135 + Math.random() * 45;
      osc.frequency.setValueAtTime(base, t + k * 0.19);
      osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + k * 0.19 + 0.12);
      g.gain.setValueAtTime(0.0001, t + k * 0.19);
      g.gain.linearRampToValueAtTime(0.055, t + k * 0.19 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.19 + 0.13);
      osc.connect(g);
      g.connect(input);
      osc.start(t + k * 0.19);
      osc.stop(t + k * 0.19 + 0.15);
    }
  }

  playRoofCreak(): void {
    if (!this.ctx) return;
    const pos: Vec3 = {
      x: (Math.random() - 0.5) * 17,
      y: 4.7,
      z: (Math.random() - 0.5) * 20 - 3.8,
    };
    const { input } = this.createSpatialChain(pos, 3.5, 30);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const t = this.ctx.currentTime;
    osc.frequency.setValueAtTime(195 + Math.random() * 70, t);
    osc.frequency.exponentialRampToValueAtTime(112, t + 0.42);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 380;
    bp.Q.value = 4;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.connect(bp);
    bp.connect(g);
    g.connect(input);
    osc.start(t);
    osc.stop(t + 0.48);
  }

  playThunder(): void {
    if (!this.ctx || !this.noiseBuffer || !this.ambientGain) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(140, t);
    lp.frequency.exponentialRampToValueAtTime(48, t + 2.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.32);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.ambientGain);
    src.start(t);
    src.stop(t + 2.9);
  }

  playWaterDrip(pos: Vec3): void {
    if (!this.ctx) return;
    const { input } = this.createSpatialChain(pos, 1.4, 14);
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const startF = 1050 + Math.random() * 240;
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(startF * 1.42, t + 0.06);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(g);
    g.connect(input);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  playFootstep(surface: SurfaceType, volumeScale = 1.0, spatialPos?: Vec3): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = surface === 'tile' ? 'bandpass' : 'lowpass';
    filter.frequency.value = surface === 'mud' ? 420 : surface === 'wood' ? 240 : 1250;
    const g = this.ctx.createGain();
    const amp = clamp(0.11 * volumeScale, 0.015, 0.25);
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (surface === 'mud' ? 0.13 : 0.095));

    src.connect(filter);
    filter.connect(g);
    if (spatialPos) {
      const { input } = this.createSpatialChain(spatialPos, 1.8, 22);
      g.connect(input);
    } else {
      g.connect(this.sfxGain);
    }
    src.start(t);
    src.stop(t + 0.15);

    // Subtle hollow timber resonance inside kampung house
    if (surface === 'wood') {
      const thud = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(78 + Math.random() * 14, t);
      thud.frequency.exponentialRampToValueAtTime(42, t + 0.08);
      tg.gain.setValueAtTime(amp * 0.6, t);
      tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      thud.connect(tg);
      if (spatialPos) {
        const { input } = this.createSpatialChain(spatialPos, 1.8, 22);
        tg.connect(input);
      } else {
        tg.connect(this.sfxGain);
      }
      thud.start(t);
      thud.stop(t + 0.1);
    }
  }

  playDoorCreak(pos: Vec3, slam = false): void {
    if (!this.ctx) return;
    const { input } = this.createSpatialChain(pos, 1.8, 24);
    const t = this.ctx.currentTime;
    if (slam) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.24);
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      osc.connect(g);
      g.connect(input);
      osc.start(t);
      osc.stop(t + 0.28);
      return;
    }
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(310 + Math.random() * 60, t);
    osc.frequency.linearRampToValueAtTime(185, t + 0.5);
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 6.0;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    osc.connect(bp);
    bp.connect(g);
    g.connect(input);
    osc.start(t);
    osc.stop(t + 0.55);
  }

  playSwitchClick(pos?: Vec3): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.032);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
    osc.connect(g);
    if (pos) {
      const { input } = this.createSpatialChain(pos, 1.2, 12);
      g.connect(input);
    } else {
      g.connect(this.sfxGain);
    }
    osc.start(t);
    osc.stop(t + 0.04);
  }

  playEmfBeep(level: number): void {
    if (!this.ctx || !this.sfxGain || level < 2) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = level >= 5 ? 'sawtooth' : 'sine';
    const freq = 420 + level * 165;
    osc.frequency.setValueAtTime(freq, t);
    const vol = 0.035 + level * 0.012;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  setSpiritRadioStatic(active: boolean, sweepFreqRatio = 0.5): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    if (!active) {
      if (this.radioSource) {
        try {
          this.radioSource.stop();
        } catch {
          // ignore
        }
        this.radioSource = null;
        this.radioGain = null;
        this.radioBand = null;
      }
      return;
    }
    if (!this.radioSource) {
      this.radioSource = this.ctx.createBufferSource();
      this.radioSource.buffer = this.noiseBuffer;
      this.radioSource.loop = true;
      this.radioBand = this.ctx.createBiquadFilter();
      this.radioBand.type = 'bandpass';
      this.radioBand.Q.value = 3.2;
      this.radioGain = this.ctx.createGain();
      this.radioGain.gain.value = 0.065;
      this.radioSource.connect(this.radioBand);
      this.radioBand.connect(this.radioGain);
      this.radioGain.connect(this.sfxGain);
      this.radioSource.start();
    }
    if (this.radioBand) {
      this.radioBand.frequency.setTargetAtTime(750 + sweepFreqRatio * 1850, this.ctx.currentTime, 0.06);
    }
  }

  playParanormalKnock(pos: Vec3, count = 3): void {
    if (!this.ctx) return;
    const { input } = this.createSpatialChain(pos, 1.8, 25);
    const base = this.ctx.currentTime;
    for (let i = 0; i < count; i++) {
      const t = base + i * 0.24;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      g.gain.setValueAtTime(0.26, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(g);
      g.connect(input);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  playWhisperEvent(pos: Vec3): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const { input } = this.createSpatialChain(pos, 1.5, 22);
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(620, t);
    f1.frequency.exponentialRampToValueAtTime(1250, t + 0.35);
    f1.frequency.exponentialRampToValueAtTime(480, t + 0.9);
    f1.Q.value = 5.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);

    src.connect(f1);
    f1.connect(g);
    g.connect(input);
    src.start(t);
    src.stop(t + 1.1);
  }

  playRadioResponseBurst(pos: Vec3): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const { input } = this.createSpatialChain(pos, 1.5, 16);
    const t = this.ctx.currentTime;
    // Garbled formant-shifted vocal cadence simulating eerie radio spirit reply
    for (let s = 0; s < 3; s++) {
      const st = t + s * 0.24;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 + s * 190, st);
      bp.frequency.exponentialRampToValueAtTime(280 + s * 120, st + 0.18);
      bp.Q.value = 9.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.28, st + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.21);
      src.connect(bp);
      bp.connect(g);
      g.connect(input);
      src.start(st);
      src.stop(st + 0.22);
    }
  }

  playTensionSting(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const freqs = [110, 116.54, 233.08];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, t + 1.6);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      lp.frequency.exponentialRampToValueAtTime(120, t + 1.6);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 1.9);
    }
  }

  playHuntDrone(pos: Vec3, active: boolean): void {
    if (!active || !this.ctx) return;
    const { input } = this.createSpatialChain(pos, 2.5, 28);
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(62, t);
    osc.frequency.linearRampToValueAtTime(54, t + 0.45);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    osc.connect(lp);
    lp.connect(g);
    g.connect(input);
    osc.start(t);
    osc.stop(t + 0.56);
  }

  updateDynamicLoops(dt: number, fear: number, inHouse: boolean, isHunting: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    // Periodic heartbeat based on fear / hunt
    const intensity = clamp(fear / 100 + (isHunting ? 0.35 : 0), 0, 1);
    if (intensity > 0.38) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = clamp(1.12 - intensity * 0.58, 0.42, 1.12);
        this.playHeartbeatBeat(intensity);
      }
    }
    // Spatial water drip from expanded bathroom kolam
    if (inHouse && performance.now() > this.silenceUntil) {
      this.dripTimer -= dt;
      if (this.dripTimer <= 0) {
        this.dripTimer = 3.2 + Math.random() * 2.4;
        this.playWaterDrip({ x: 8.5, y: 1.95, z: -14.1 });
      }
    }
  }

  private playHeartbeatBeat(intensity: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    for (const [offset, freq, vol] of [
      [0, 58, 0.24 * intensity],
      [0.2, 48, 0.16 * intensity],
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + offset);
      osc.frequency.exponentialRampToValueAtTime(28, t + offset + 0.13);
      g.gain.setValueAtTime(vol, t + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.16);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t + offset);
      osc.stop(t + offset + 0.18);
    }
  }

  /** Phase 2.1: Walkie-talkie TX start / end squelch click (distinct from Spirit Radio). */
  playRadioClick(isStart: boolean, huntInterference = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isStart ? 1320 : 940, t);
    osc.frequency.exponentialRampToValueAtTime(isStart ? 1780 : 620, t + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.06);

    // Crisp short squelch tail
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = huntInterference ? 1150 : 2100;
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(huntInterference ? 0.08 : 0.045, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + (huntInterference ? 0.14 : 0.075));
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t, Math.random() * 1.2, 0.15);
  }

  /** Subtle walkie-talkie carrier static pulse during radio transmission. */
  playWalkieStaticPulse(huntInterference = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = huntInterference ? 900 + Math.random() * 1200 : 1850;
    bp.Q.value = huntInterference ? 3.0 : 1.2;
    const g = this.ctx.createGain();
    const vol = huntInterference ? 0.055 : 0.014;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (huntInterference ? 0.16 : 0.28));
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(t, Math.random() * 1.5, 0.3);
  }

  /** Phase 2.1: Spatial HRTF teammate footsteps with surface-dependent timbres. */
  playTeammateFootstep(pos: Vec3, surface: SurfaceType, isRunning: boolean): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const { input } = this.createSpatialChain(pos, 1.2, 16);
    const t = this.ctx.currentTime;
    const vol = isRunning ? 0.22 : 0.13;

    // Low heel thud
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const baseHz = surface === 'wood' ? 98 : surface === 'tile' ? 145 : 72;
    osc.frequency.setValueAtTime(baseHz + Math.random() * 14, t);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.45, t + 0.09);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(vol, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(og);
    og.connect(input);
    osc.start(t);
    osc.stop(t + 0.12);

    // Surface texture burst (wood creak / mud squish / tile tap)
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = surface === 'wood' ? 620 : surface === 'tile' ? 2350 : 920;
    filt.Q.value = surface === 'tile' ? 2.4 : 1.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.55, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + (surface === 'mud' ? 0.14 : 0.08));
    n.connect(filt);
    filt.connect(ng);
    ng.connect(input);
    n.start(t, Math.random() * 1.4, 0.15);
  }

  /**
   * Phase 2.1: Original synthesized Malaysian Malay / Sabah atmospheric paranormal whisper
   * (shared across all ghost species — never reveals ghost identity).
   */
  playMalayParanormalWhisper(pos: Vec3): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const { input } = this.createSpatialChain(pos, 1.8, 22);
    const t = this.ctx.currentTime;
    // 3-syllable breathy Malay cadence (e.g. "ja-ngan ma-suk" / "ba-lik-lah")
    const syllables = [
      { off: 0.0, dur: 0.34, f1: 720, f2: 1450 },
      { off: 0.38, dur: 0.30, f1: 540, f2: 1220 },
      { off: 0.74, dur: 0.48, f1: 610, f2: 1080 },
    ];
    for (const syl of syllables) {
      const st = t + syl.off;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp1 = this.ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.setValueAtTime(syl.f1, st);
      bp1.frequency.linearRampToValueAtTime(syl.f2, st + syl.dur);
      bp1.Q.value = 5.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.15, st + syl.dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, st + syl.dur);
      src.connect(bp1);
      bp1.connect(g);
      g.connect(input);
      src.start(st, Math.random() * 1.2, syl.dur + 0.05);
    }
  }

  dispose(): void {
    this.setSpiritRadioStatic(false);
    this.stopMenuMusic();
    if (this.ambientTimer !== null) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
