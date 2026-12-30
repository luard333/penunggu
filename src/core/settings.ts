import type { FpsLimit, GameSettings, MobileControlsMode, QualityPreset } from './types';

const STORAGE_KEY = 'penunggu_settings_v2';

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touchPts = navigator.maxTouchPoints ?? 0;
  return coarse || touchPts > 0;
}

export function shouldShowMobileControls(settings: GameSettings): boolean {
  if (settings.mobileControlsMode === 'on') return true;
  if (settings.mobileControlsMode === 'off') return false;
  return isTouchDevice();
}

export function makeDefaultSettings(mobile = isTouchDevice()): GameSettings {
  return {
    quality: 'medium',
    shadowQuality: 'medium',
    textureQuality: 'medium',
    fogQuality: 'medium',
    vegetationDensity: 'medium',
    particleQuality: 'medium',
    antiAliasing: !mobile,
    postProcessing: true,
    resolutionScale: mobile ? 0.85 : 1.0,
    fpsLimit: mobile ? 30 : 60,
    fov: 68,
    brightness: 1.0,
    mouseSensitivity: 1.0,
    touchSensitivity: 1.1,
    touchControlSize: 1.0,
    touchControlOpacity: 0.72,
    leftHanded: false,
    mobileControlsMode: 'auto',
    masterVolume: 0.85,
    sfxVolume: 0.9,
    ambientVolume: 0.75,
    voiceEnabled: true,
    voiceMode: 'ptt',
    micDeviceId: '',
    micSensitivity: 0.35,
    proximityVolume: 0.95,
    radioVolume: 0.85,
    selfMuted: false,
    language: 'en',
    showFps: false,
    subtitles: true,
  };
}

export const DEFAULT_SETTINGS: GameSettings = makeDefaultSettings(false);

export function applyQualityPreset(current: GameSettings, preset: QualityPreset): GameSettings {
  if (preset === 'mobile_perf') {
    return {
      ...current,
      quality: 'mobile_perf',
      shadowQuality: 'low',
      textureQuality: 'low',
      fogQuality: 'low',
      vegetationDensity: 'low',
      particleQuality: 'low',
      antiAliasing: false,
      postProcessing: false,
      resolutionScale: 0.7,
      fpsLimit: 30,
    };
  }
  if (preset === 'low') {
    return {
      ...current,
      quality: 'low',
      shadowQuality: 'low',
      textureQuality: 'low',
      fogQuality: 'low',
      vegetationDensity: 'low',
      particleQuality: 'low',
      antiAliasing: false,
      postProcessing: false,
      resolutionScale: 0.65,
    };
  }
  if (preset === 'medium') {
    return {
      ...current,
      quality: 'medium',
      shadowQuality: 'medium',
      textureQuality: 'medium',
      fogQuality: 'medium',
      vegetationDensity: 'medium',
      particleQuality: 'medium',
      antiAliasing: !isTouchDevice(),
      postProcessing: true,
      resolutionScale: isTouchDevice() ? 0.85 : 1.0,
    };
  }
  if (preset === 'high') {
    return {
      ...current,
      quality: 'high',
      shadowQuality: 'high',
      textureQuality: 'high',
      fogQuality: 'high',
      vegetationDensity: 'high',
      particleQuality: 'high',
      antiAliasing: true,
      postProcessing: true,
      resolutionScale: 1.0,
    };
  }
  return {
    ...current,
    quality: 'ultra',
    shadowQuality: 'ultra',
    textureQuality: 'ultra',
    fogQuality: 'ultra',
    vegetationDensity: 'ultra',
    particleQuality: 'ultra',
    antiAliasing: true,
    postProcessing: true,
    resolutionScale: 1.0,
  };
}

export function presetToShadowSize(preset: QualityPreset): number {
  if (preset === 'mobile_perf' || preset === 'low') return 256;
  if (preset === 'medium') return 1024;
  if (preset === 'high') return 1536;
  return 2048;
}

export function presetToTextureSize(preset: QualityPreset): number {
  if (preset === 'mobile_perf' || preset === 'low') return 256;
  if (preset === 'medium') return 512;
  if (preset === 'high') return 512;
  return 1024;
}

export function presetToVegRatio(preset: QualityPreset): number {
  if (preset === 'mobile_perf') return 0.28;
  if (preset === 'low') return 0.42;
  if (preset === 'medium') return 0.72;
  if (preset === 'high') return 0.92;
  return 1.0;
}

export function presetToParticleRatio(preset: QualityPreset): number {
  if (preset === 'mobile_perf') return 0.15;
  if (preset === 'low') return 0.28;
  if (preset === 'medium') return 0.62;
  if (preset === 'high') return 0.85;
  return 1.0;
}

export function loadSettings(): GameSettings {
  const base = makeDefaultSettings(isTouchDevice());
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem('penunggu_settings_v1');
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const validPreset = (v: unknown, fb: QualityPreset): QualityPreset =>
      v === 'mobile_perf' || v === 'low' || v === 'medium' || v === 'high' || v === 'ultra' ? v : fb;
    const validFps = (v: unknown, fb: FpsLimit): FpsLimit =>
      v === 30 || v === 45 || v === 60 ? v : fb;
    const validMode = (v: unknown): MobileControlsMode =>
      v === 'on' || v === 'off' ? v : 'auto';

    return {
      ...base,
      ...parsed,
      quality: validPreset(parsed.quality, base.quality),
      shadowQuality: validPreset(parsed.shadowQuality, base.shadowQuality),
      textureQuality: validPreset(parsed.textureQuality, base.textureQuality),
      fogQuality: validPreset(parsed.fogQuality, base.fogQuality),
      vegetationDensity: validPreset(parsed.vegetationDensity, base.vegetationDensity),
      particleQuality: validPreset(parsed.particleQuality, base.particleQuality),
      antiAliasing: typeof parsed.antiAliasing === 'boolean' ? parsed.antiAliasing : base.antiAliasing,
      postProcessing: typeof parsed.postProcessing === 'boolean' ? parsed.postProcessing : base.postProcessing,
      resolutionScale: Math.max(0.5, Math.min(1.0, Number(parsed.resolutionScale ?? base.resolutionScale))),
      fpsLimit: validFps(parsed.fpsLimit, base.fpsLimit),
      fov: Math.max(58, Math.min(90, Number(parsed.fov ?? base.fov))),
      brightness: Math.max(0.7, Math.min(1.6, Number(parsed.brightness ?? base.brightness))),
      mouseSensitivity: Math.max(0.3, Math.min(2.5, Number(parsed.mouseSensitivity ?? 1.0))),
      touchSensitivity: Math.max(0.4, Math.min(2.4, Number(parsed.touchSensitivity ?? 1.1))),
      touchControlSize: Math.max(0.75, Math.min(1.35, Number(parsed.touchControlSize ?? 1.0))),
      touchControlOpacity: Math.max(0.35, Math.min(1.0, Number(parsed.touchControlOpacity ?? 0.72))),
      leftHanded: Boolean(parsed.leftHanded),
      mobileControlsMode: validMode(parsed.mobileControlsMode),
      masterVolume: Math.max(0, Math.min(1, Number(parsed.masterVolume ?? 0.85))),
      sfxVolume: Math.max(0, Math.min(1, Number(parsed.sfxVolume ?? 0.9))),
      ambientVolume: Math.max(0, Math.min(1, Number(parsed.ambientVolume ?? 0.75))),
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true,
      voiceMode: parsed.voiceMode === 'vad' ? 'vad' : 'ptt',
      micDeviceId: typeof parsed.micDeviceId === 'string' ? parsed.micDeviceId : '',
      micSensitivity: Math.max(0.05, Math.min(0.95, Number(parsed.micSensitivity ?? 0.35))),
      proximityVolume: Math.max(0, Math.min(1.5, Number(parsed.proximityVolume ?? 0.95))),
      radioVolume: Math.max(0, Math.min(1.5, Number(parsed.radioVolume ?? 0.85))),
      selfMuted: typeof parsed.selfMuted === 'boolean' ? parsed.selfMuted : false,
      language: parsed.language === 'ms' ? 'ms' : 'en',
    };
  } catch {
    return base;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}
