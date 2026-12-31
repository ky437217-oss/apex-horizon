import { CAR_CATALOG, PAINT_PRESETS } from './catalog';
import type { GameSettings, PlayerProfile } from './types';

const PROFILE_KEY = 'apex_horizon_profile_v1';
const SETTINGS_KEY = 'apex_horizon_settings_v1';

export function createDefaultProfile(): PlayerProfile {
  const defaultPaints: PlayerProfile['carPaints'] = {};
  const defaultUpgrades: PlayerProfile['carUpgrades'] = {};
  for (const car of CAR_CATALOG) {
    const preset = PAINT_PRESETS.find((p) => p.hex === car.defaultPaint);
    defaultPaints[car.id] = {
      hex: car.defaultPaint,
      finish: preset?.finish ?? 'metallic',
      wheelHex: '#b8c0cc',
      livery: 'none',
    };
    defaultUpgrades[car.id] = { engine: 0, brakes: 0, suspension: 0, tires: 0 };
  }
  return {
    driverName: 'Alex Vance',
    credits: 35000,
    xp: 0,
    level: 1,
    ownedCars: ['apex_gt_r', 'stratos_ev'],
    selectedCarId: 'apex_gt_r',
    carPaints: defaultPaints,
    carUpgrades: defaultUpgrades,
    totalRaces: 0,
    wins: 0,
    podiums: 0,
    totalDriftScore: 0,
    totalDistanceKm: 0,
    bestLaps: {},
    completedCareerEvents: [],
    unlockedAchievements: [],
    championshipPoints: 0,
    topSpeedRecordKmh: 0,
  };
}

export function createDefaultSettings(): GameSettings {
  return {
    graphicsQuality: 'balanced',
    adaptiveQuality: true,
    transmission: 'auto',
    absEnabled: true,
    tractionControl: true,
    masterVolume: 0.75,
    engineVolume: 0.85,
    musicEnabled: true,
    defaultCamera: 'chase',
    touchControls: 'auto',
    dynamicWeatherSpeed: 1.0,
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    if (!parsed || typeof parsed !== 'object') return createDefaultProfile();
    const base = createDefaultProfile();
    return {
      ...base,
      ...parsed,
      credits: typeof parsed.credits === 'number' && Number.isFinite(parsed.credits) ? Math.max(0, parsed.credits) : base.credits,
      ownedCars: Array.isArray(parsed.ownedCars) && parsed.ownedCars.length > 0
        ? parsed.ownedCars
        : base.ownedCars,
      carPaints: { ...base.carPaints, ...(parsed.carPaints ?? {}) },
      carUpgrades: { ...base.carUpgrades, ...(parsed.carUpgrades ?? {}) },
      bestLaps: { ...(parsed.bestLaps ?? {}) },
      completedCareerEvents: Array.isArray(parsed.completedCareerEvents)
        ? parsed.completedCareerEvents
        : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return createDefaultSettings();
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return { ...createDefaultSettings(), ...parsed };
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatLapTime(ms: number): string {
  if (!ms || ms <= 0 || !Number.isFinite(ms)) return '--:--.---';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const millis = Math.floor(ms % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
