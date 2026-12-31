export type CarCategory =
  | 'supercar'
  | 'hypercar'
  | 'sports'
  | 'muscle'
  | 'racing'
  | 'electric';

export type EngineAudioType = 'v8' | 'v10' | 'v12' | 'turbo4' | 'gt3' | 'electric';

export type PaintFinish = 'metallic' | 'matte' | 'pearl' | 'chrome';

export type LiveryId = 'none' | 'racing_stripes' | 'side_number' | 'two_tone';

export interface CarUpgrades {
  engine: number; // 0..3
  brakes: number; // 0..3
  suspension: number; // 0..3
  tires: number; // 0..3
}

export interface PaintConfig {
  hex: string;
  finish: PaintFinish;
  wheelHex: string;
  livery?: LiveryId;
}

export type TimeOfDayPreset = 'sunrise' | 'morning' | 'afternoon' | 'sunset' | 'night';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCredits: number;
}

export interface PaintPreset {
  id: string;
  name: string;
  hex: string;
  finish: PaintFinish;
  stripe?: string;
}

export interface CarSpec {
  id: string;
  name: string;
  brand: string;
  category: CarCategory;
  year: number;
  price: number;
  defaultPaint: string;
  engineType: EngineAudioType;
  powerHp: number;
  weightKg: number;
  topSpeedKmh: number;
  zeroToHundred: number;
  // Physics tuning
  engineForce: number; // N equivalent scaled for game units
  brakeForce: number;
  maxSteerRad: number;
  gripLateral: number; // lateral tire grip coeff
  driftGripFactor: number; // grip retained during handbrake/drift
  aeroDownforce: number; // adds grip at speed
  nitroPower: number;
  gearCount: number;
  redlineRpm: number;
  idleRpm: number;
  gearRatios: number[];
  // Visual proportions (meters)
  bodyLength: number;
  bodyWidth: number;
  bodyHeight: number;
  wheelRadius: number;
  wheelWidth: number;
  wheelbase: number;
  trackWidth: number;
  wingStyle: 'none' | 'lip' | 'gt' | 'hyper' | 'ducktail';
  // Display ratings (1-10)
  stats: {
    speed: number;
    acceleration: number;
    handling: number;
    braking: number;
    nitro: number;
  };
  description: string;
}

export type TrackId =
  | 'city'
  | 'mountain'
  | 'desert'
  | 'coastal'
  | 'circuit'
  | 'night_city';

export type WeatherId =
  | 'sunny'
  | 'cloudy'
  | 'light_rain'
  | 'heavy_rain'
  | 'rain'
  | 'fog'
  | 'night'
  | 'dynamic';

export type GameModeId =
  | 'quick_race'
  | 'time_trial'
  | 'championship'
  | 'drift_challenge'
  | 'traffic_race'
  | 'endurance'
  | 'free_roam'
  | 'ai_competition';

export type DifficultyId = 'easy' | 'pro' | 'legend';

export type CameraModeId = 'chase' | 'cockpit' | 'hood' | 'wheel' | 'cinematic';

export type GraphicsQuality = 'high' | 'balanced' | 'performance';

export type TransmissionMode = 'auto' | 'manual';

export type AppScreen =
  | 'title'
  | 'playing'
  | 'paused'
  | 'gameover';

export type MenuModal =
  | 'none'
  | 'garage'
  | 'modes'
  | 'career'
  | 'profile'
  | 'settings';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackSpec {
  id: TrackId;
  name: string;
  region: string;
  description: string;
  lengthLabel: string;
  roadWidth: number;
  defaultWeather: WeatherId;
  laps: number;
  difficulty: 'Beginner' | 'Intermediate' | 'Expert';
  theme: {
    groundColor: string;
    roadColor: string;
    curbColorA: string;
    curbColorB: string;
    barrierColor: string;
    accentColor: string;
    skyTop: string;
    skyBottom: string;
    fogColor: string;
  };
  controlPoints: Vec3[];
}

export interface WeatherSpec {
  id: WeatherId;
  name: string;
  description: string;
  gripMultiplier: number;
  visibilityLabel: string;
}

export interface GameModeSpec {
  id: GameModeId;
  name: string;
  shortDesc: string;
  laps: number;
  aiCount: number;
  trafficCount: number;
  hasCountdown: boolean;
  rewardMultiplier: number;
}

export interface CareerEvent {
  id: string;
  tier: number;
  title: string;
  subtitle: string;
  mode: GameModeId;
  trackId: TrackId;
  weatherId: WeatherId;
  difficulty: DifficultyId;
  laps: number;
  targetPosition: number;
  rewardCredits: number;
  rewardXp: number;
  requiredCategory?: CarCategory;
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  adaptiveQuality?: boolean;
  transmission: TransmissionMode;
  absEnabled: boolean;
  tractionControl: boolean;
  masterVolume: number; // 0..1
  engineVolume: number; // 0..1
  musicEnabled: boolean;
  defaultCamera: CameraModeId;
  touchControls: 'auto' | 'on' | 'off';
  dynamicWeatherSpeed: number; // multiplier
}

export interface PlayerProfile {
  driverName: string;
  credits: number;
  xp: number;
  level: number;
  ownedCars: string[];
  selectedCarId: string;
  carPaints: Record<string, PaintConfig>;
  carUpgrades: Record<string, CarUpgrades>;
  totalRaces: number;
  wins: number;
  podiums: number;
  totalDriftScore: number;
  totalDistanceKm: number;
  bestLaps: Record<string, number>; // trackId -> ms
  completedCareerEvents: string[];
  unlockedAchievements: string[];
  championshipPoints: number;
  topSpeedRecordKmh?: number;
}

export interface RaceConfig {
  mode: GameModeId;
  trackId: TrackId;
  weatherId: WeatherId;
  timeOfDay?: TimeOfDayPreset;
  difficulty: DifficultyId;
  laps: number;
  careerEventId?: string;
}

export interface VehicleInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  nitro: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
}

export interface VehicleState {
  id: string;
  name: string;
  carId: string;
  isPlayer: boolean;
  isTraffic: boolean;
  paintHex: string;
  finish: PaintFinish;
  wheelHex: string;
  // Transform
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 = +Z forward
  // Velocity (world space)
  vx: number;
  vz: number;
  speedMs: number; // forward signed speed m/s
  lateralSpeedMs: number;
  yawRate: number;
  // Steering & drivetrain
  steerAngle: number;
  gear: number; // -1 reverse, 0 neutral, 1..N
  rpm: number;
  shiftTimer: number;
  nitro: number; // 0..100
  nitroActive: boolean;
  absActive: boolean;
  tractionActive: boolean;
  // Drift & damage
  slipAngleRad: number;
  isDrifting: boolean;
  driftScoreCurrent: number;
  driftCombo: number;
  driftTotalScore: number;
  driftTimer: number;
  damage: number; // 0..100 (100 = wrecked, 0 = pristine)
  // Suspension visual state
  pitch: number;
  roll: number;
  heave: number;
  weightTransfer: number; // -1 braking (front loaded) .. +1 accel (rear loaded)
  brakeHeat: number; // 0..1 glowing rotors under heavy braking
  tireTemp: number; // 0..1 thermal window (0.55..0.85 optimal grip)
  slipRatio: number; // 0..1 longitudinal/lateral slip
  wheelSpin: number;
  brakingLights: boolean;
  // Track progress
  trackS: number; // distance along spline (m)
  trackT: number; // 0..1 normalized
  lateralOffset: number; // signed meters from centerline
  lap: number; // 1-indexed current lap
  checkpointIndex: number; // 0..3 sector checkpoint tracker
  maxProgressS: number; // monotonic progress tracker
  totalProgress: number; // laps * length + s
  lapStartTime: number;
  lastLapMs: number;
  bestLapMs: number;
  finished: boolean;
  finishTimeMs: number;
  wrongWay: boolean;
  // AI fields & personality
  aiTargetOffset: number;
  aiSkill: number;
  aiAggression?: number;
  aiCornerSkill?: number;
  aiLaneTimer: number;
}

export interface ReplayFrame {
  time: number;
  vehicles: Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    heading: number;
    pitch: number;
    roll: number;
    steerAngle: number;
    wheelSpin: number;
    brakingLights: boolean;
    nitroActive: boolean;
  }>;
}

export interface MinimapPoint {
  x: number;
  z: number;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number;
  nitro: number;
  nitroActive: boolean;
  absActive: boolean;
  tractionActive: boolean;
  damage: number;
  brakeHeat: number; // 0..1
  tireTemp: number; // 0..1
  sector: number; // 1..4
  raceProgressPct: number; // 0..100 overall race progress
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTimeMs: number;
  currentLapMs: number;
  lastLapMs: number;
  bestLapMs: number;
  countdown: number; // 3, 2, 1, 0 (GO!), -1 (racing)
  cameraMode: CameraModeId;
  wrongWay: boolean;
  isDrifting: boolean;
  driftCurrent: number;
  driftCombo: number;
  driftTotal: number;
  nearMisses: number;
  nearMissToast: string | null;
  activeWeather: WeatherId;
  timeOfDayHour: number; // 0..24
  muted: boolean;
  transmission: TransmissionMode;
  mode: GameModeId;
  trackId: TrackId;
  trackName: string;
  carName: string;
  carCategory: CarCategory;
  minimapRacers: Array<{
    id: string;
    x: number;
    z: number;
    isPlayer: boolean;
    isTraffic: boolean;
    heading: number;
    color: string;
  }>;
  lapBanner: string | null;
  championshipStandings?: Array<{ name: string; points: number; isPlayer: boolean }>;
}

export interface RaceResults {
  mode: GameModeId;
  trackId: TrackId;
  trackName: string;
  carName: string;
  position: number;
  totalRacers: number;
  totalTimeMs: number;
  bestLapMs: number;
  driftScore: number;
  nearMisses: number;
  damagePercent: number;
  creditsEarned: number;
  xpEarned: number;
  isNewBestLap: boolean;
  maxSpeedKmh?: number;
  newAchievements?: string[];
  careerEventId?: string;
  careerObjectiveMet?: boolean;
  standings: Array<{
    name: string;
    carName: string;
    position: number;
    timeMs: number;
    isPlayer: boolean;
    gapMs: number;
  }>;
}
