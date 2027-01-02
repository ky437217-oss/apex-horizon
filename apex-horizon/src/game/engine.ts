import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ACHIEVEMENTS_CATALOG,
  AI_DRIVER_NAMES,
  AI_PERSONALITIES,
  CAR_CATALOG,
  getCarById,
  getEffectiveCarSpec,
  getModeById,
  getTimeOfDayHour,
  getTrackById,
  getWeatherById,
  PAINT_PRESETS,
} from './catalog';
import { buildCarModel, type CarRig } from './carBuilder';
import { buildEnvironment, type EnvironmentRig } from './environmentBuilder';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { compileTrack, sampleTrackAtS, type CompiledTrack } from './trackMath';
import {
  computeAiInput,
  createVehicleState,
  resolveVehicleCollision,
  stepTrafficVehicle,
  stepVehiclePhysics,
} from './physics';
import { RacingAudioEngine } from './audio';
import { advanceRaceCountdown, GO_CUE_DURATION_SECONDS } from './countdown';
import type { PbrMaterialSettings, PbrSurfaceId } from './pbr';
import type {
  AppScreen,
  CameraModeId,
  GameSettings,
  HudSnapshot,
  LiveryId,
  PaintFinish,
  PlayerProfile,
  RaceConfig,
  RaceResults,
  ReplayFrame,
  VehicleInput,
  VehicleState,
  WeatherId,
} from './types';

interface VehicleEntity {
  state: VehicleState;
  rig: CarRig;
  spec: ReturnType<typeof getCarById>;
}

interface PooledParticle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  isSpark: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRaceFinished: (results: RaceResults) => void;
  onCameraChange?: (mode: CameraModeId) => void;
  onPauseRequest?: () => void;
  onStartFromKey?: () => void;
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
  handbrake: boolean;
  nitro: boolean;
}

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class RacingGameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private audio = new RacingAudioEngine();

  private track: CompiledTrack;
  private textures: ProceduralTextureSet | null = null;
  private envRig: EnvironmentRig | null = null;
  private vehicles: VehicleEntity[] = [];
  private headlightSpot: THREE.SpotLight;
  private headlightTarget = new THREE.Object3D();

  // Particle pool (InstancedMesh for tire smoke & sparks — zero GC)
  private smokeParticles: PooledParticle[] = [];
  private smokeMesh: THREE.InstancedMesh | null = null;
  private sparkParticles: PooledParticle[] = [];
  private sparkMesh: THREE.InstancedMesh | null = null;
  private smokeCursor = 0;
  private sparkCursor = 0;

  // Replay ring buffer (for cinematic replay camera)
  private replayBuffer: ReplayFrame[] = [];
  private replayTimer = 0;

  // Runtime state
  private screen: AppScreen = 'title';
  private showGarageAngle = false;
  private cameraMode: CameraModeId = 'chase';
  private raceConfig: RaceConfig = {
    mode: 'quick_race',
    trackId: 'circuit',
    weatherId: 'sunny',
    difficulty: 'pro',
    laps: 3,
  };
  private settings: GameSettings;
  private profile: PlayerProfile;
  private activeWeather: WeatherId = 'sunny';
  private timeOfDayHour = 14.5;
  private weatherShiftTimer = 0;

  private raceTimeMs = 0;
  private countdownSec = -1;
  private lastCountdownInt = -1;
  private nearMisses = 0;
  private nearMissCooldown = new Map<string, number>();
  private nearMissToast: string | null = null;
  private nearMissToastTimer = 0;
  private lapBanner: string | null = null;
  private lapBannerTimer = 0;

  private cameraTrauma = 0;
  private titleOrbitAngle = 0;
  private garageOrbitYaw = 0.62;
  private garageOrbitPitch = 0.24;
  private maxSpeedKmh = 0;
  private slowFrameCount = 0;
  private lastHudPush = 0;
  private rafId = 0;
  private disposed = false;
  private lastFrameTime = performance.now();
  private contextLost = false;
  private prevPlayerThrottle = 0;

  // Input state
  private keys = new Set<string>();
  private shiftUpQueued = false;
  private shiftDownQueued = false;
  private touch: TouchInputState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    handbrake: false,
    nitro: false,
  };

  private smoothCamPos = new THREE.Vector3(0, 6, -12);
  private smoothCamLook = new THREE.Vector3(0, 1.5, 10);

  constructor(
    container: HTMLElement,
    initialProfile: PlayerProfile,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.profile = initialProfile;
    this.settings = initialSettings;
    this.callbacks = callbacks;
    this.cameraMode = initialSettings.defaultCamera;
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer setup per Three.js skill (ACESFilmicToneMapping + sRGB + Software-GL guard)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : this.getPixelRatioForQuality(initialSettings.graphicsQuality),
    );
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && initialSettings.graphicsQuality !== 'performance';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'game-canvas');
    container.appendChild(canvas);

    this.scene = new THREE.Scene();

    // Mandatory studio environment map for realistic PBR clearcoat/chrome car reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.25, 1300);

    // Player car forward headlight beam for night/fog/rain racing
    this.headlightSpot = new THREE.SpotLight(0xf6f9ff, 0, 120, Math.PI / 5.5, 0.45, 1.2);
    this.scene.add(this.headlightSpot);
    this.scene.add(this.headlightTarget);
    this.headlightSpot.target = this.headlightTarget;

    // Compile initial track & build scene
    this.track = compileTrack(getTrackById('circuit'));
    this.initParticlePools();
    this.rebuildWorld(this.raceConfig, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerdown', this.handleFirstGesture, { passive: true });
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.audio.setConfig({
      masterVolume: initialSettings.masterVolume,
      engineVolume: initialSettings.engineVolume,
      musicEnabled: initialSettings.musicEnabled,
    });

    this.lastFrameTime = performance.now();
    this.loop();
  }

  private getPixelRatioForQuality(q: GameSettings['graphicsQuality']): number {
    if (q === 'high') return Math.min(window.devicePixelRatio, 2);
    if (q === 'balanced') return Math.min(window.devicePixelRatio, 1.4);
    return 1.0;
  }

  private getWetLevel(weather: WeatherId): number {
    if (weather === 'heavy_rain' || weather === 'rain') return 1.0;
    if (weather === 'light_rain') return 0.45;
    return 0.0;
  }

  private isLightsOnWeather(weather: WeatherId, trackId: string): boolean {
    return (
      weather === 'night' ||
      weather === 'rain' ||
      weather === 'light_rain' ||
      weather === 'heavy_rain' ||
      weather === 'fog' ||
      trackId === 'night_city'
    );
  }

  private initParticlePools(): void {
    const smokeCount = 120;
    const smokeGeo = new THREE.SphereGeometry(0.45, 6, 5);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xe6edf5,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
    this.smokeMesh.frustumCulled = false;
    this.scene.add(this.smokeMesh);
    for (let i = 0; i < smokeCount; i++) {
      this.smokeParticles.push({
        active: false, life: 0, maxLife: 1, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, size: 1, isSpark: false,
      });
      _mat4.makeTranslation(0, -999, 0);
      this.smokeMesh.setMatrixAt(i, _mat4);
    }

    const sparkCount = 80;
    const sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.45);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffb703,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
    this.sparkMesh.frustumCulled = false;
    this.scene.add(this.sparkMesh);
    for (let i = 0; i < sparkCount; i++) {
      this.sparkParticles.push({
        active: false, life: 0, maxLife: 0.5, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, size: 1, isSpark: true,
      });
      _mat4.makeTranslation(0, -999, 0);
      this.sparkMesh.setMatrixAt(i, _mat4);
    }
  }

  private spawnSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, colorHex?: number): void {
    if (!this.smokeMesh) return;
    const p = this.smokeParticles[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokeParticles.length;
    p.active = true;
    p.life = 0;
    p.maxLife = 0.65 + Math.random() * 0.45;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    if (colorHex !== undefined) {
      this.smokeMesh.setColorAt(this.smokeCursor === 0 ? this.smokeParticles.length - 1 : this.smokeCursor - 1, _color.setHex(colorHex));
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnSpark(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const p = this.sparkParticles[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % this.sparkParticles.length;
    p.active = true;
    p.life = 0;
    p.maxLife = 0.28 + Math.random() * 0.25;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = 0.8 + Math.random() * 0.7;
  }

  private clearVehicles(): void {
    for (const v of this.vehicles) {
      this.scene.remove(v.rig.root);
    }
    this.vehicles = [];
  }

  public getCompiledTrack(): CompiledTrack {
    return this.track;
  }

  public rebuildWorld(config: RaceConfig, previewOnly = false): void {
    this.raceConfig = { ...config };
    const trackSpec = getTrackById(config.trackId);
    this.track = compileTrack(trackSpec);
    this.activeWeather =
      config.weatherId === 'dynamic' ? trackSpec.defaultWeather : config.weatherId;
    const customHour = getTimeOfDayHour(config.timeOfDay);
    this.timeOfDayHour =
      customHour !== null
        ? customHour
        : this.activeWeather === 'night' || trackSpec.id === 'night_city'
          ? 22.5
          : trackSpec.id === 'desert'
            ? 16.2
            : 15.0;

    // Tear down old environment
    if (this.envRig) {
      this.envRig.dispose();
      this.envRig = null;
    }
    if (this.textures) {
      this.textures.dispose();
      this.textures = null;
    }
    this.clearVehicles();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso, trackSpec.theme);
    this.envRig = buildEnvironment(this.track, this.textures, this.scene, this.isSoftwareGl);
    this.envRig.setWeatherLighting(this.activeWeather, this.timeOfDayHour);

    // Spawn player vehicle with REAL upgraded specs from Garage!
    const modeSpec = getModeById(config.mode);
    const basePlayerSpec = getCarById(this.profile.selectedCarId);
    const playerSpec = getEffectiveCarSpec(basePlayerSpec, this.profile.carUpgrades?.[basePlayerSpec.id]);
    const paint = this.profile.carPaints[playerSpec.id] ?? {
      hex: playerSpec.defaultPaint,
      finish: 'metallic' as PaintFinish,
      wheelHex: '#b8c0cc',
      livery: 'none' as LiveryId,
    };

    const playerState = createVehicleState({
      id: 'player',
      name: this.profile.driverName,
      spec: playerSpec,
      isPlayer: true,
      paintHex: paint.hex,
      finish: paint.finish,
      wheelHex: paint.wheelHex,
      track: this.track,
      startS: previewOnly ? 26 : 12,
      lateralOffset: previewOnly ? 0 : -2.6,
    });
    const playerRig = buildCarModel(
      playerSpec,
      paint.hex,
      paint.finish,
      paint.wheelHex,
      this.textures.carbonMap,
      this.textures.shadowDiscMap,
      this.isSoftwareGl,
      this.textures.carbonNormal,
      this.textures.tireNormal,
      this.textures.tireRoughness,
    );
    const lightsOn = this.isLightsOnWeather(this.activeWeather, trackSpec.id);
    playerRig.setHeadlights(lightsOn);
    playerRig.setLivery(paint.livery ?? 'none');
    this.scene.add(playerRig.root);
    this.vehicles.push({ state: playerState, rig: playerRig, spec: playerSpec });
    this.audio.setEngineType(playerSpec.engineType);

    // Spawn AI racing rivals with unique driving personalities
    const aiCount = previewOnly ? 2 : modeSpec.aiCount;
    for (let i = 0; i < aiCount; i++) {
      const rivalSpec = CAR_CATALOG[(i + 2) % CAR_CATALOG.length];
      const paintPreset = PAINT_PRESETS[(i + 3) % PAINT_PRESETS.length];
      const personality = AI_PERSONALITIES[i % AI_PERSONALITIES.length];
      const gridRow = Math.floor((i + 1) / 2);
      const gridCol = (i + 1) % 2 === 0 ? -2.6 : 2.6;
      const startS = previewOnly ? 55 + i * 28 : Math.max(4, 12 + gridRow * 8.5 + 8);
      const aiState = createVehicleState({
        id: `ai_${i}`,
        name: personality?.name ?? AI_DRIVER_NAMES[i % AI_DRIVER_NAMES.length],
        spec: rivalSpec,
        isPlayer: false,
        paintHex: paintPreset.hex,
        finish: paintPreset.finish,
        wheelHex: '#2e3440',
        track: this.track,
        startS,
        lateralOffset: previewOnly ? (i % 2 === 0 ? -2.5 : 2.5) : gridCol,
        aiSkill: personality?.skill ?? 0.9,
        aiAggression: personality?.aggression ?? 0.65,
        aiCornerSkill: personality?.cornerSkill ?? 1.0,
      });
      const aiRig = buildCarModel(
        rivalSpec,
        paintPreset.hex,
        paintPreset.finish,
        '#2e3440',
        this.textures.carbonMap,
        this.textures.shadowDiscMap,
        this.isSoftwareGl,
        this.textures.carbonNormal,
        this.textures.tireNormal,
        this.textures.tireRoughness,
      );
      aiRig.setHeadlights(lightsOn);
      aiRig.setLivery(i % 2 === 0 ? 'racing_stripes' : 'side_number');
      this.scene.add(aiRig.root);
      this.vehicles.push({ state: aiState, rig: aiRig, spec: rivalSpec });
    }

    // Spawn ambient road traffic cars (for Traffic Race & Free Roam)
    if (!previewOnly && modeSpec.trafficCount > 0) {
      for (let i = 0; i < modeSpec.trafficCount; i++) {
        const trafficSpec = getCarById('kuro_s8');
        const tPaint = PAINT_PRESETS[(i * 2 + 1) % PAINT_PRESETS.length];
        const lane = i % 2 === 0 ? -3.8 : 3.8;
        const startS = ((i + 1) / (modeSpec.trafficCount + 1)) * (this.track.totalLength * 0.92) + 60;
        const tState = createVehicleState({
          id: `traffic_${i}`,
          name: 'Traffic',
          spec: trafficSpec,
          isPlayer: false,
          isTraffic: true,
          paintHex: tPaint.hex,
          finish: 'metallic',
          wheelHex: '#4b5563',
          track: this.track,
          startS,
          lateralOffset: lane,
        });
        const tRig = buildCarModel(
          trafficSpec,
          tPaint.hex,
          'metallic',
          '#4b5563',
          this.textures.carbonMap,
          this.textures.shadowDiscMap,
          this.isSoftwareGl,
          this.textures.carbonNormal,
          this.textures.tireNormal,
          this.textures.tireRoughness,
        );
        tRig.setHeadlights(lightsOn);
        this.scene.add(tRig.root);
        this.vehicles.push({ state: tState, rig: tRig, spec: trafficSpec });
      }
    }

    // Reset race metrics
    this.raceTimeMs = 0;
    this.maxSpeedKmh = 0;
    this.nearMisses = 0;
    this.nearMissCooldown.clear();
    this.nearMissToast = null;
    this.lapBanner = null;
    this.replayBuffer = [];
    this.countdownSec = !previewOnly && modeSpec.hasCountdown ? 2.99 : -1;
    this.lastCountdownInt = -1;

    // Position camera cleanly on spawn (3/4 front showroom hero for title preview, chase for racing)
    const p = this.vehicles[0].state;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    if (previewOnly) {
      const ang = p.heading + 0.62;
      this.smoothCamPos.set(p.x + Math.sin(ang) * 7.4, p.y + 2.1, p.z + Math.cos(ang) * 7.4);
      this.smoothCamLook.set(p.x + 1.05, p.y + 0.72, p.z);
    } else {
      this.smoothCamPos.set(p.x - fx * 8.2, p.y + 3.0, p.z - fz * 8.2);
      this.smoothCamLook.set(p.x + fx * 10, p.y + 1.25, p.z + fz * 10);
    }
    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothCamLook);
    this.syncVehicleRigs();
    this.pushHudSnapshot();
  }

  public startRace(config: RaceConfig): void {
    if (navigator.userActivation?.hasBeenActive !== false) {
      this.audio.init();
    }
    this.audio.setMusicPlaying(true);
    this.keys.clear();
    this.screen = 'playing';
    this.showGarageAngle = false;
    this.cameraMode = this.settings.defaultCamera;
    document.body.dataset.state = 'playing';
    this.rebuildWorld(config, false);
  }

  public restartRace(): void {
    this.startRace(this.raceConfig);
  }

  public setScreen(screen: AppScreen): void {
    this.screen = screen;
    document.body.dataset.state = screen;
    if (screen !== 'playing') {
      this.keys.clear();
    }
    this.audio.setMusicPlaying(screen === 'playing');
  }

  public setGarageView(active: boolean): void {
    this.showGarageAngle = active;
    if (active) {
      this.garageOrbitYaw = 0.65;
      this.garageOrbitPitch = 0.24;
    }
  }

  public orbitGarageCamera(deltaYaw: number, deltaPitch: number): void {
    this.garageOrbitYaw += deltaYaw;
    this.garageOrbitPitch = Math.max(0.08, Math.min(0.68, this.garageOrbitPitch + deltaPitch));
  }

  public previewPbrMaterial(surface: PbrSurfaceId, settings: PbrMaterialSettings): void {
    this.vehicles[0]?.rig.setPbrPreview(surface, settings);
  }

  public previewCarInGarage(
    carId: string,
    paintHex: string,
    finish: PaintFinish,
    wheelHex: string,
    livery: LiveryId = 'none',
  ): void {
    this.profile.selectedCarId = carId;
    this.profile.carPaints[carId] = { hex: paintHex, finish, wheelHex, livery };
    const player = this.vehicles[0];
    if (!player) return;
    if (player.spec.id !== carId) {
      const spec = getEffectiveCarSpec(getCarById(carId), this.profile.carUpgrades?.[carId]);
      const pos = { x: player.state.x, y: player.state.y, z: player.state.z, heading: player.state.heading };
      this.scene.remove(player.rig.root);
      const newRig = buildCarModel(
        spec,
        paintHex,
        finish,
        wheelHex,
        this.textures?.carbonMap ?? null,
        this.textures?.shadowDiscMap ?? null,
        this.isSoftwareGl,
        this.textures?.carbonNormal ?? null,
        this.textures?.tireNormal ?? null,
        this.textures?.tireRoughness ?? null,
      );
      newRig.setLivery(livery);
      newRig.root.position.set(pos.x, pos.y, pos.z);
      newRig.root.rotation.y = pos.heading;
      this.scene.add(newRig.root);
      player.rig = newRig;
      player.spec = spec;
      player.state.carId = carId;
      this.audio.setEngineType(spec.engineType);
    } else {
      player.rig.setAppearance(paintHex, finish, wheelHex);
      player.rig.setLivery(livery);
    }
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.audio.setConfig({
      masterVolume: settings.masterVolume,
      engineVolume: settings.engineVolume,
      musicEnabled: settings.musicEnabled,
    });
    if (!this.isSoftwareGl) {
      this.renderer.setPixelRatio(this.getPixelRatioForQuality(settings.graphicsQuality));
      this.renderer.shadowMap.enabled = settings.graphicsQuality !== 'performance';
    }
  }

  public updateProfile(profile: PlayerProfile): void {
    this.profile = profile;
  }

  public setTouchInput(partial: Partial<TouchInputState>): void {
    Object.assign(this.touch, partial);
  }

  public cycleCamera(): CameraModeId {
    const order: CameraModeId[] = ['chase', 'cockpit', 'hood', 'wheel', 'cinematic'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.callbacks.onCameraChange?.(this.cameraMode);
    this.pushHudSnapshot();
    return this.cameraMode;
  }

  public toggleMute(): boolean {
    const next = !this._muted;
    this._muted = next;
    this.audio.setConfig({ muted: next });
    this.pushHudSnapshot();
    return next;
  }
  private _muted = false;

  public resetPlayerVehicle(): void {
    const player = this.vehicles[0];
    if (!player) return;
    const s = sampleTrackAtS(this.track, player.state.trackS);
    player.state.x = s.x;
    player.state.y = s.y;
    player.state.z = s.z;
    player.state.heading = Math.atan2(s.tx, s.tz);
    player.state.vx = 0;
    player.state.vz = 0;
    player.state.speedMs = 0;
    player.state.lateralSpeedMs = 0;
    player.state.yawRate = 0;
    player.state.wrongWay = false;
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleFirstGesture = (): void => {
    this.audio.init();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    if (this.screen === 'playing') {
      this.audio.init();
    }
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (this.screen === 'title' && (code === 'Enter' || code === 'Space')) {
      this.callbacks.onStartFromKey?.();
      return;
    }

    if (!this.keys.has(code)) {
      if (code === 'KeyC' && this.screen === 'playing') {
        this.cycleCamera();
      } else if (code === 'KeyR' && this.screen === 'playing') {
        this.resetPlayerVehicle();
      } else if (code === 'KeyM') {
        this.toggleMute();
      } else if (code === 'KeyE' && this.screen === 'playing') {
        this.shiftUpQueued = true;
      } else if (code === 'KeyQ' && this.screen === 'playing') {
        this.shiftDownQueued = true;
      } else if ((code === 'Escape' || code === 'KeyP') && (this.screen === 'playing' || this.screen === 'paused')) {
        this.callbacks.onPauseRequest?.();
      }
    }
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.keys.clear();
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  private readPlayerInput(): VehicleInput {
    let throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.throttle ? 1 : 0;
    let brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake ? 1 : 0;
    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right) steer -= 1;
    let handbrake = this.keys.has('Space') || this.touch.handbrake;
    let nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.nitro;

    // Optional Gamepad API support
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads?.[0];
      if (pad) {
        if (Math.abs(pad.axes[0]) > 0.12) steer = -pad.axes[0];
        if (pad.buttons[7]?.value > 0.05) throttle = Math.max(throttle, pad.buttons[7].value);
        if (pad.buttons[6]?.value > 0.05) brake = Math.max(brake, pad.buttons[6].value);
        if (pad.buttons[0]?.pressed) handbrake = true;
        if (pad.buttons[2]?.pressed || pad.buttons[5]?.pressed) nitro = true;
      }
    } catch {
      // Ignore gamepad errors
    }

    const shiftUp = this.shiftUpQueued;
    const shiftDown = this.shiftDownQueued;
    this.shiftUpQueued = false;
    this.shiftDownQueued = false;

    return { throttle, brake, steer, handbrake, nitro, shiftUp, shiftDown };
  }

  private loop = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    // Adaptive quality step-down for integrated laptops if frames drop consistently
    if (!this.isSoftwareGl && this.settings.adaptiveQuality && this.screen === 'playing') {
      if (rawDt > 0.048) {
        this.slowFrameCount++;
        if (this.slowFrameCount > 90 && this.renderer.getPixelRatio() > 1.0) {
          this.renderer.setPixelRatio(1.0);
          this.renderer.shadowMap.enabled = false;
          this.slowFrameCount = 0;
        }
      } else {
        this.slowFrameCount = Math.max(0, this.slowFrameCount - 1);
      }
    }

    if (!this.contextLost) {
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
    }

    if (now - this.lastHudPush > 80) {
      this.lastHudPush = now;
      this.pushHudSnapshot();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.rafId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.rafId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.rafId = window.setTimeout(cb, 80);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  private step(dt: number): void {
    // Advance drifting sky clouds on all active screens
    this.envRig?.updateSky(dt);
    const wetLevel = this.getWetLevel(this.activeWeather);

    // Dynamic day/night cycle & shifting weather
    if (this.raceConfig.weatherId === 'dynamic' && this.screen === 'playing') {
      this.timeOfDayHour = (this.timeOfDayHour + dt * 0.14 * this.settings.dynamicWeatherSpeed) % 24;
      this.weatherShiftTimer += dt;
      if (this.weatherShiftTimer > 28) {
        this.weatherShiftTimer = 0;
        const cycle: WeatherId[] = ['sunny', 'cloudy', 'light_rain', 'heavy_rain', 'fog', 'sunny'];
        const idx = cycle.indexOf(this.activeWeather);
        this.activeWeather = cycle[(idx + 1) % cycle.length];
      }
      this.envRig?.setWeatherLighting(this.activeWeather, this.timeOfDayHour);
    }

    // Idle title/garage showroom animation
    if (this.screen === 'title' || this.screen === 'gameover') {
      this.titleOrbitAngle += dt * (this.showGarageAngle ? 0.35 : 0.22);
      const player = this.vehicles[0];
      if (player) {
        this.updateTitleCamera(player, dt);
        this.updateHeadlight(player.state);
      }
      this.envRig?.updateRain(
        player?.state.x ?? 0,
        player?.state.y ?? 0,
        player?.state.z ?? 0,
        wetLevel,
        dt,
      );
      this.audio.update({
        active: false, rpmNorm: 0, speedKmh: 0, throttle: 0, slipRatio: 0, nitroActive: false, raining: false, wetLevel: 0,
      });
      return;
    }

    if (this.screen === 'paused') {
      this.audio.update({
        active: false, rpmNorm: 0, speedKmh: 0, throttle: 0, slipRatio: 0, nitroActive: false, raining: false, wetLevel: 0,
      });
      return;
    }

    // Advance both the countdown and its negative GO! acknowledgement window.
    // Previously the timer stopped at its first negative value, so HUD stayed at GO!.
    const countdownWasActive = this.countdownSec >= 0;
    const countdownStep = advanceRaceCountdown(this.countdownSec, dt, this.raceTimeMs);
    this.countdownSec = countdownStep.secondsRemaining;

    if (countdownWasActive) {
      const cInt = Math.ceil(this.countdownSec);
      if (cInt !== this.lastCountdownInt && cInt >= 0 && cInt <= 3) {
        this.lastCountdownInt = cInt;
        this.audio.playCountdownBeep(cInt === 0);
        // Update gantry starting light pods
        this.envRig?.startLights.forEach((mat, idx) => {
          if (cInt === 0) mat.color.setHex(0x22c55e);
          else mat.color.setHex(idx < 4 - cInt + 1 ? 0xef4444 : 0x22262e);
        });
      }
    } else {
      this.raceTimeMs = countdownStep.raceTimeMs;
      this.envRig?.startLights.forEach((mat) => mat.color.setHex(0x22c55e));
    }

    const weatherSpec = getWeatherById(this.activeWeather);
    const countingDown = this.countdownSec > 0;
    const modeSpec = getModeById(this.raceConfig.mode);
    const playerInput = this.readPlayerInput();
    const allStates = this.vehicles.map((v) => v.state);
    const playerEntity = this.vehicles[0];

    for (let i = 0; i < this.vehicles.length; i++) {
      const ent = this.vehicles[i];
      if (ent.state.isTraffic) {
        stepTrafficVehicle(ent.state, this.track, dt, 14 + (i % 4) * 3.5);
        continue;
      }

      const inp = ent.state.isPlayer
        ? playerInput
        : computeAiInput(
            ent.state,
            ent.spec,
            this.track,
            allStates,
            this.raceConfig.difficulty,
            dt,
            playerEntity.state.totalProgress,
          );

      const ev = stepVehiclePhysics(ent.state, ent.spec, inp, this.track, dt, {
        gripMultiplier: weatherSpec.gripMultiplier,
        transmission: ent.state.isPlayer ? this.settings.transmission : 'auto',
        absEnabled: this.settings.absEnabled,
        tractionControl: this.settings.tractionControl,
        totalLaps: this.raceConfig.laps,
        raceTimeMs: this.raceTimeMs,
        countingDown,
        freeRoam: modeSpec.id === 'free_roam',
      });

      if (ent.state.isPlayer) {
        if (ev.gearShifted) {
          this.audio.playGearShift();
          if (playerInput.throttle > 0.3) this.audio.playBlowOff(0.55);
        }
        if (ev.collidedBarrier && ev.collisionIntensity > 0.12) {
          this.audio.playCollision(ev.collisionIntensity);
          this.cameraTrauma = Math.min(1, this.cameraTrauma + ev.collisionIntensity * 0.85);
          this.spawnSpark(
            ent.state.x, ent.state.y + 0.55, ent.state.z,
            (Math.random() - 0.5) * 14, 4 + Math.random() * 6, (Math.random() - 0.5) * 14,
          );
        }
        if (ev.lapCompleted) {
          this.audio.playLapChime();
          this.lapBanner = ev.raceFinished ? 'Finish!' : `Lap ${ent.state.lap} / ${this.raceConfig.laps}`;
          this.lapBannerTimer = 2.6;
        }
        if (ev.raceFinished) {
          this.finishRace();
          return;
        }
      }
    }

    // Car-to-car collisions & traffic near-miss bonus
    for (let i = 0; i < this.vehicles.length; i++) {
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const a = this.vehicles[i].state;
        const b = this.vehicles[j].state;
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist < 4.5) {
          const hit = resolveVehicleCollision(a, b, 1.55, 1.55);
          if (hit > 0.1 && (a.isPlayer || b.isPlayer)) {
            this.audio.playCollision(hit);
            this.cameraTrauma = Math.min(1, this.cameraTrauma + hit * 0.75);
            for (let k = 0; k < 6; k++) {
              this.spawnSpark(
                (a.x + b.x) * 0.5, a.y + 0.55, (a.z + b.z) * 0.5,
                (Math.random() - 0.5) * 16, 4 + Math.random() * 7, (Math.random() - 0.5) * 16,
              );
            }
          }
        } else if (
          a.isPlayer &&
          b.isTraffic &&
          dist < 6.2 &&
          Math.abs(a.speedMs) > 22 &&
          !this.nearMissCooldown.has(b.id)
        ) {
          this.nearMisses += 1;
          this.nearMissCooldown.set(b.id, 3.0);
          this.nearMissToast = `Near Miss ×${this.nearMisses}`;
          this.nearMissToastTimer = 1.6;
          a.nitro = Math.min(100, a.nitro + 12);
        }
      }
    }

    // Cooldowns & timers
    for (const [id, cd] of this.nearMissCooldown.entries()) {
      if (cd - dt <= 0) this.nearMissCooldown.delete(id);
      else this.nearMissCooldown.set(id, cd - dt);
    }
    if (this.nearMissToastTimer > 0) {
      this.nearMissToastTimer -= dt;
      if (this.nearMissToastTimer <= 0) this.nearMissToast = null;
    }
    if (this.lapBannerTimer > 0) {
      this.lapBannerTimer -= dt;
      if (this.lapBannerTimer <= 0) this.lapBanner = null;
    }

    // Emit tire smoke / wet spray / damage smoke
    for (const ent of this.vehicles) {
      const s = ent.state;
      if (s.isTraffic) continue;
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      const rx = -fz;
      const rz = fx;

      if ((s.isDrifting || (playerInput.handbrake && Math.abs(s.speedMs) > 8 && s.isPlayer)) && Math.random() < 0.78) {
        const smokeColor = wetLevel > 0 ? 0xbdd7ee : 0xe2e8f0;
        for (const side of [-0.85, 0.85]) {
          this.spawnSmoke(
            s.x - fx * 1.35 + rx * side,
            s.y + 0.25,
            s.z - fz * 1.35 + rz * side,
            (Math.random() - 0.5) * 2,
            1.4 + Math.random() * 1.2,
            (Math.random() - 0.5) * 2,
            0.75 + Math.random() * 0.55,
            smokeColor,
          );
        }
      } else if (wetLevel > 0 && Math.abs(s.speedMs) > 18 && Math.random() < 0.4 * wetLevel) {
        this.spawnSmoke(
          s.x - fx * 2.1 + (Math.random() - 0.5) * 1.4,
          s.y + 0.28,
          s.z - fz * 2.1 + (Math.random() - 0.5) * 1.4,
          -fx * 2,
          1.2,
          -fz * 2,
          0.65,
          0xc8e1f5,
        );
      }

      if (s.damage > 45 && Math.random() < 0.22) {
        this.spawnSmoke(
          s.x + fx * 1.4, s.y + 0.78, s.z + fz * 1.4,
          (Math.random() - 0.5) * 1, 2.2, (Math.random() - 0.5) * 1,
          0.55, 0x3f4652,
        );
      }
    }

    this.updateParticles(dt);
    this.syncVehicleRigs();
    this.recordReplayFrame(dt);
    this.updateActiveCamera(playerEntity, dt);
    this.updateHeadlight(playerEntity.state);

    // Update rain field following player
    this.envRig?.updateRain(
      playerEntity.state.x,
      playerEntity.state.y,
      playerEntity.state.z,
      wetLevel,
      dt,
    );

    // Move shadow frustum with player on GPU for crisp shadows everywhere!
    if (this.envRig && !this.isSoftwareGl) {
      this.envRig.sunLight.target.position.set(playerEntity.state.x, playerEntity.state.y, playerEntity.state.z);
      this.envRig.sunLight.target.updateMatrixWorld();
    }

    // Update Web Audio engine synth (including BOV on lift-off, road hum, wet hiss, brake squeal)
    const ps = playerEntity.state;
    const pSpec = playerEntity.spec;
    const speedKmh = Math.abs(ps.speedMs) * 3.6;
    if (speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = speedKmh;
    const rpmNorm = (ps.rpm - pSpec.idleRpm) / Math.max(1, pSpec.redlineRpm - pSpec.idleRpm);
    if (this.prevPlayerThrottle > 0.65 && playerInput.throttle < 0.2 && rpmNorm > 0.58) {
      this.audio.playBlowOff(Math.min(1, rpmNorm));
    }
    this.prevPlayerThrottle = playerInput.throttle;

    this.audio.update({
      active: true,
      rpmNorm,
      speedKmh: Math.abs(ps.speedMs) * 3.6,
      throttle: playerInput.throttle,
      slipRatio: ps.slipAngleRad,
      nitroActive: ps.nitroActive,
      raining: wetLevel > 0,
      wetLevel,
      braking: playerInput.brake > 0.2,
      brakeHeat: ps.brakeHeat,
      offTrack: Math.abs(ps.lateralOffset) > this.track.halfWidth + 0.35,
    });

    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.8);
  }

  private updateParticles(dt: number): void {
    if (this.smokeMesh) {
      for (let i = 0; i < this.smokeParticles.length; i++) {
        const p = this.smokeParticles[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          _mat4.makeTranslation(0, -999, 0);
          this.smokeMesh.setMatrixAt(i, _mat4);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const t = p.life / p.maxLife;
        const sc = p.size * (0.6 + t * 2.2) * (1 - t * 0.45);
        _v1.set(p.x, p.y, p.z);
        _scale.set(sc, sc * 0.7, sc);
        _mat4.compose(_v1, _quat.identity(), _scale);
        this.smokeMesh.setMatrixAt(i, _mat4);
      }
      this.smokeMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.sparkMesh) {
      for (let i = 0; i < this.sparkParticles.length; i++) {
        const p = this.sparkParticles[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          _mat4.makeTranslation(0, -999, 0);
          this.sparkMesh.setMatrixAt(i, _mat4);
          continue;
        }
        p.vy -= 18 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const s = (1 - p.life / p.maxLife) * p.size;
        _v1.set(p.x, p.y, p.z);
        _scale.set(s, s, s);
        _mat4.compose(_v1, _quat.identity(), _scale);
        this.sparkMesh.setMatrixAt(i, _mat4);
      }
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncVehicleRigs(): void {
    const showLights = this.isLightsOnWeather(this.activeWeather, this.track.spec.id);

    for (const ent of this.vehicles) {
      const s = ent.state;
      const rig = ent.rig;
      const spec = ent.spec;
      rig.root.position.set(s.x, s.y, s.z);
      rig.root.rotation.y = s.heading;

      // Suspension pitch/roll/heave
      rig.bodyGroup.rotation.x = s.pitch;
      rig.bodyGroup.rotation.z = s.roll;
      rig.bodyGroup.position.y = s.heave;

      // Articulated steering & spinning wheels
      rig.wheelPivots[0].rotation.y = s.steerAngle;
      rig.wheelPivots[1].rotation.y = s.steerAngle;
      for (let w = 0; w < 4; w++) {
        rig.wheelMeshes[w].rotation.x = s.wheelSpin;
      }

      if (rig.steeringWheel) {
        rig.steeringWheel.rotation.z = -s.steerAngle * 2.2;
      }

      const rpmNorm = Math.max(0, Math.min(1, (s.rpm - spec.idleRpm) / Math.max(1, spec.redlineRpm - spec.idleRpm)));
      rig.setRpmLights(rpmNorm);
      rig.setBrakeHeat(s.brakeHeat);

      rig.brakeLightMat.emissiveIntensity = s.brakingLights ? 3.2 : showLights ? 0.9 : 0.35;
      rig.setReverseLights(s.gear === -1);
      rig.setHeadlights(showLights);
      rig.setDamageVisual(s.damage);

      for (const fl of rig.nitroFlames) {
        fl.visible = s.nitroActive;
        if (s.nitroActive) {
          fl.scale.set(1, 0.7 + Math.random() * 0.7, 1);
        }
      }
    }
  }

  private updateHeadlight(player: VehicleState): void {
    const dark =
      this.isLightsOnWeather(this.activeWeather, this.track.spec.id) ||
      this.timeOfDayHour < 6.5 ||
      this.timeOfDayHour > 19;
    this.headlightSpot.intensity = dark ? 24 : 0;
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    this.headlightSpot.position.set(player.x + fx * 2.2, player.y + 0.9, player.z + fz * 2.2);
    this.headlightTarget.position.set(player.x + fx * 38, player.y + 0.2, player.z + fz * 38);
  }

  private updateTitleCamera(player: VehicleEntity, dt: number): void {
    const s = player.state;
    const k = 1 - Math.exp(-5 * dt);
    if (this.showGarageAngle) {
      // Interactive 360° drag-orbit Garage inspection camera
      const radius = 6.1;
      const horiz = radius * Math.cos(this.garageOrbitPitch);
      const angle = s.heading + this.garageOrbitYaw;
      _v1.set(
        s.x + Math.sin(angle) * horiz,
        s.y + 0.55 + Math.sin(this.garageOrbitPitch) * radius,
        s.z + Math.cos(angle) * horiz,
      );
      _v2.set(s.x, s.y + 0.68, s.z);
    } else if (this.screen === 'gameover') {
      // Finish-line sweeping broadcast camera
      const angle = s.heading + 0.45 + Math.sin(this.titleOrbitAngle * 0.9) * 0.7;
      _v1.set(s.x + Math.sin(angle) * 9.5, s.y + 2.6, s.z + Math.cos(angle) * 9.5);
      _v2.set(s.x, s.y + 0.85, s.z);
    } else {
      const radius = 7.4;
      const angle = s.heading + 0.62 + Math.sin(this.titleOrbitAngle) * 0.35;
      _v1.set(s.x + Math.sin(angle) * radius, s.y + 2.1, s.z + Math.cos(angle) * radius);
      _v2.set(s.x + 1.05, s.y + 0.72, s.z);
    }
    this.smoothCamPos.lerp(_v1, k);
    this.smoothCamLook.lerp(_v2, k);
    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothCamLook);
    this.camera.fov += (46 - this.camera.fov) * k;
    this.camera.updateProjectionMatrix();
  }

  private updateActiveCamera(player: VehicleEntity, dt: number): void {
    const s = player.state;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const rx = -fz;
    const rz = fx;
    const speedKmh = Math.abs(s.speedMs) * 3.6;

    // Starting grid low-angle dramatic sweep during race countdown
    if (this.countdownSec > 0.8 && this.cameraMode === 'chase') {
      const t = (3.2 - this.countdownSec) / 2.4;
      _v1.set(
        s.x - fx * (7.2 + t * 1.4) + rx * (2.6 - t * 2.6),
        s.y + 1.85 + t * 1.1,
        s.z - fz * (7.2 + t * 1.4) + rz * (2.6 - t * 2.6),
      );
      _v2.set(s.x + fx * 12, s.y + 1.1, s.z + fz * 12);
      this.smoothCamPos.lerp(_v1, Math.min(1, dt * 4.5));
      this.smoothCamLook.lerp(_v2, Math.min(1, dt * 6));
      this.camera.position.copy(this.smoothCamPos);
      this.camera.lookAt(this.smoothCamLook);
      return;
    }

    // Subtle speed-based FOV kick + nitro widen
    const targetFov =
      this.cameraMode === 'cockpit'
        ? 68 + Math.min(10, speedKmh / 42) + (s.nitroActive ? 5 : 0)
        : this.cameraMode === 'wheel'
          ? 70 + Math.min(14, speedKmh / 28) + (s.nitroActive ? 6 : 0)
          : 60 + Math.min(16, speedKmh / 24) + (s.nitroActive ? 8 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    // Decaying trauma shake + subtle high-speed asphalt vibration
    const speedVib = Math.max(0, (speedKmh - 110) / 280) * 0.025 + (Math.abs(s.lateralOffset) > this.track.halfWidth + 0.35 ? 0.055 : 0);
    const shakeAmt = this.cameraTrauma * this.cameraTrauma * 0.45 + speedVib;
    const shakeX = (Math.random() - 0.5) * shakeAmt;
    const shakeY = (Math.random() - 0.5) * shakeAmt;

    if (this.cameraMode === 'wheel') {
      const a = player.rig.wheelAnchor;
      const cx = s.x + rx * a.x + fx * a.z;
      const cz = s.z + rz * a.x + fz * a.z;
      const cy = s.y + a.y + s.heave;
      this.camera.position.set(cx + shakeX * 0.5, cy + shakeY * 0.5, cz);
      this.camera.lookAt(cx + fx * 30 - rx * 0.4, cy + 0.05, cz + fz * 30 - rz * 0.4);
      return;
    }

    if (this.cameraMode === 'cockpit') {
      const a = player.rig.cockpitAnchor;
      const cx = s.x + rx * a.x + fx * a.z;
      const cz = s.z + rz * a.x + fz * a.z;
      const cy = s.y + a.y + s.heave;
      this.camera.position.set(cx + shakeX * 0.35, cy + shakeY * 0.35, cz);
      this.camera.lookAt(cx + fx * 35 + rx * (s.roll * 12), cy - 0.22 + s.pitch * 10, cz + fz * 35 + rz * (s.roll * 12));
      return;
    }

    if (this.cameraMode === 'hood') {
      const a = player.rig.hoodAnchor;
      const cx = s.x + fx * a.z;
      const cz = s.z + fz * a.z;
      const cy = s.y + a.y + s.heave;
      this.camera.position.set(cx + shakeX * 0.4, cy + shakeY * 0.4, cz);
      this.camera.lookAt(cx + fx * 42, cy - 0.34 + s.pitch * 8, cz + fz * 42);
      return;
    }

    if (this.cameraMode === 'cinematic') {
      // Sweeping low-angle TV broadcast / drone replay camera
      const orbit = this.raceTimeMs * 0.00055;
      _v1.set(
        s.x - fx * 11 + Math.cos(orbit) * 7.5,
        s.y + 3.2 + Math.sin(orbit * 0.7) * 1.4,
        s.z - fz * 11 + Math.sin(orbit) * 7.5,
      );
      _v2.set(s.x + fx * 5, s.y + 1.0, s.z + fz * 5);
      const k = 1 - Math.exp(-3.5 * dt);
      this.smoothCamPos.lerp(_v1, k);
      this.smoothCamLook.lerp(_v2, k);
      this.camera.position.copy(this.smoothCamPos);
      this.camera.lookAt(this.smoothCamLook);
      return;
    }

    // Default Third-Person Chase Camera with smooth damping & lateral drift sway
    const dist = 7.8 + Math.min(2.4, speedKmh / 150) + (s.nitroActive ? 0.8 : 0);
    const height = 2.95 + Math.min(0.65, speedKmh / 350);
    const driftOffset = Math.max(-1.6, Math.min(1.6, s.lateralSpeedMs * 0.08));

    _v1.set(
      s.x - fx * dist + rx * driftOffset,
      s.y + height,
      s.z - fz * dist + rz * driftOffset,
    );
    _v2.set(
      s.x + fx * 10,
      s.y + 1.25,
      s.z + fz * 10,
    );
    const kPos = 1 - Math.exp(-7.5 * dt);
    const kLook = 1 - Math.exp(-12 * dt);
    this.smoothCamPos.lerp(_v1, kPos);
    this.smoothCamLook.lerp(_v2, kLook);

    this.camera.position.set(
      this.smoothCamPos.x + shakeX,
      this.smoothCamPos.y + shakeY,
      this.smoothCamPos.z,
    );
    this.camera.lookAt(this.smoothCamLook);
  }

  private recordReplayFrame(dt: number): void {
    this.replayTimer += dt;
    if (this.replayTimer < 0.1) return;
    this.replayTimer = 0;
    this.replayBuffer.push({
      time: this.raceTimeMs,
      vehicles: this.vehicles.slice(0, 6).map((v) => ({
        id: v.state.id,
        x: v.state.x,
        y: v.state.y,
        z: v.state.z,
        heading: v.state.heading,
        pitch: v.state.pitch,
        roll: v.state.roll,
        steerAngle: v.state.steerAngle,
        wheelSpin: v.state.wheelSpin,
        brakingLights: v.state.brakingLights,
        nitroActive: v.state.nitroActive,
      })),
    });
    if (this.replayBuffer.length > 240) {
      this.replayBuffer.shift();
    }
  }

  private computeRaceStandings() {
    const racers = this.vehicles.filter((v) => !v.state.isTraffic);
    return [...racers].sort((a, b) => {
      if (this.raceConfig.mode === 'drift_challenge') {
        return b.state.driftTotalScore - a.state.driftTotalScore;
      }
      if (a.state.finished && b.state.finished) return a.state.finishTimeMs - b.state.finishTimeMs;
      if (a.state.finished) return -1;
      if (b.state.finished) return 1;
      return b.state.totalProgress - a.state.totalProgress;
    });
  }

  private finishRace(): void {
    const sorted = this.computeRaceStandings();
    const player = this.vehicles[0].state;
    const pos = Math.max(1, sorted.findIndex((v) => v.state.isPlayer) + 1);
    const modeSpec = getModeById(this.raceConfig.mode);

    // Bank any remaining active drift points
    if (player.driftScoreCurrent > 0) {
      player.driftTotalScore += Math.round(player.driftScoreCurrent * player.driftCombo);
      player.driftScoreCurrent = 0;
    }

    const baseReward = pos === 1 ? 10000 : pos === 2 ? 6500 : pos === 3 ? 4200 : 2000;
    const driftBonus = Math.round(player.driftTotalScore * 0.4);
    const nearMissBonus = this.nearMisses * 250;
    const creditsEarned = Math.round((baseReward + driftBonus + nearMissBonus) * modeSpec.rewardMultiplier);
    const xpEarned = Math.round((pos === 1 ? 650 : 350) * modeSpec.rewardMultiplier);

    const prevBest = this.profile.bestLaps[this.raceConfig.trackId] ?? 0;
    const isNewBestLap = player.bestLapMs > 0 && (prevBest === 0 || player.bestLapMs < prevBest);

    const leaderTime = sorted[0]?.state.finishTimeMs || this.raceTimeMs;
    const standings = sorted.map((v, idx) => {
      const estTime = v.state.finished
        ? v.state.finishTimeMs
        : this.raceTimeMs + Math.max(0, (sorted[0].state.totalProgress - v.state.totalProgress) / 48) * 1000;
      return {
        name: v.state.name,
        carName: v.spec.name,
        position: idx + 1,
        timeMs: estTime,
        isPlayer: v.state.isPlayer,
        gapMs: Math.max(0, estTime - leaderTime),
      };
    });

    const newAchievements: string[] = [];
    const unlocked = new Set(this.profile.unlockedAchievements ?? []);
    const grantAch = (id: string) => {
      if (!unlocked.has(id)) {
        unlocked.add(id);
        newAchievements.push(id);
      }
    };
    grantAch('first_race');
    if (pos === 1) grantAch('first_win');
    if (this.profile.podiums + (pos <= 3 ? 1 : 0) >= 3) grantAch('podium_club');
    if (this.maxSpeedKmh >= 300) grantAch('speed_demon');
    if (player.damage < 5) grantAch('clean_driver');
    if (player.driftTotalScore >= 2500) grantAch('drift_king');
    if (this.profile.ownedCars.length >= 4) grantAch('collector');
    if (this.raceConfig.mode === 'endurance') grantAch('endurance_hero');
    const achBonus = newAchievements.reduce((sum, id) => {
      const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
      return sum + (def?.rewardCredits ?? 0);
    }, 0);

    this.screen = 'gameover';
    document.body.dataset.state = 'gameover';
    this.audio.setMusicPlaying(false);

    this.callbacks.onRaceFinished({
      mode: this.raceConfig.mode,
      trackId: this.raceConfig.trackId,
      trackName: this.track.spec.name,
      carName: this.vehicles[0].spec.name,
      position: pos,
      totalRacers: sorted.length,
      totalTimeMs: player.finishTimeMs || this.raceTimeMs,
      bestLapMs: player.bestLapMs,
      driftScore: player.driftTotalScore,
      nearMisses: this.nearMisses,
      damagePercent: Math.round(player.damage),
      creditsEarned: creditsEarned + achBonus,
      xpEarned,
      isNewBestLap,
      maxSpeedKmh: Math.round(this.maxSpeedKmh),
      newAchievements,
      careerEventId: this.raceConfig.careerEventId,
      standings,
    });
  }

  private pushHudSnapshot(): void {
    const playerEntity = this.vehicles[0];
    if (!playerEntity) return;
    const s = playerEntity.state;
    const sorted = this.computeRaceStandings();
    const pos = Math.max(1, sorted.findIndex((v) => v.state.isPlayer) + 1);

    const totalRaceLen = Math.max(1, this.track.totalLength * Math.max(1, this.raceConfig.laps));
    const raceProgressPct = Math.max(0, Math.min(100, (s.totalProgress / totalRaceLen) * 100));

    this.callbacks.onHudUpdate({
      speedKmh: Math.round(Math.abs(s.speedMs) * 3.6),
      rpm: Math.round(s.rpm),
      redlineRpm: playerEntity.spec.redlineRpm,
      gear: s.gear,
      nitro: Math.round(s.nitro),
      nitroActive: s.nitroActive,
      absActive: s.absActive,
      tractionActive: s.tractionActive,
      brakeHeat: s.brakeHeat,
      tireTemp: s.tireTemp,
      sector: s.checkpointIndex + 1,
      raceProgressPct,
      damage: Math.round(s.damage),
      position: pos,
      totalRacers: sorted.length,
      lap: Math.min(s.lap, this.raceConfig.laps),
      totalLaps: this.raceConfig.laps,
      raceTimeMs: this.raceTimeMs,
      currentLapMs: Math.max(0, this.raceTimeMs - s.lapStartTime),
      lastLapMs: s.lastLapMs,
      bestLapMs: s.bestLapMs,
      countdown: this.countdownSec > 0 ? Math.ceil(this.countdownSec) : this.countdownSec > -GO_CUE_DURATION_SECONDS ? 0 : -1,
      cameraMode: this.cameraMode,
      wrongWay: s.wrongWay,
      isDrifting: s.isDrifting,
      driftCurrent: Math.round(s.driftScoreCurrent),
      driftCombo: s.driftCombo,
      driftTotal: s.driftTotalScore,
      nearMisses: this.nearMisses,
      nearMissToast: this.nearMissToast,
      activeWeather: this.activeWeather,
      timeOfDayHour: this.timeOfDayHour,
      muted: this._muted,
      transmission: this.settings.transmission,
      mode: this.raceConfig.mode,
      trackId: this.track.spec.id,
      trackName: this.track.spec.name,
      carName: playerEntity.spec.name,
      carCategory: playerEntity.spec.category,
      minimapRacers: this.vehicles.map((v) => ({
        id: v.state.id,
        x: v.state.x,
        z: v.state.z,
        isPlayer: v.state.isPlayer,
        isTraffic: v.state.isTraffic,
        heading: v.state.heading,
        color: v.state.isPlayer ? '#f59e0b' : v.state.isTraffic ? '#94a3b8' : '#ef4444',
      })),
      lapBanner: this.lapBanner,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearVehicles();
    this.envRig?.dispose();
    this.textures?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

const _color = new THREE.Color();
