import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCarById, getEffectiveCarSpec, getTrackById, UPGRADE_COSTS } from './game/catalog';
import { RacingGameEngine, type TouchInputState } from './game/engine';
import {
  createDefaultProfile,
  loadProfile,
  loadSettings,
  saveProfile,
  saveSettings,
} from './game/storage';
import { compileTrack } from './game/trackMath';
import type {
  AppScreen,
  CareerEvent,
  CarSpec,
  CarUpgrades,
  GameSettings,
  HudSnapshot,
  LiveryId,
  MenuModal,
  PaintFinish,
  PlayerProfile,
  RaceConfig,
  RaceResults,
} from './game/types';
import { TitleMenu } from './components/TitleMenu';
import { GarageModal } from './components/GarageModal';
import { RaceSetupModal } from './components/RaceSetupModal';
import { CareerModal } from './components/CareerModal';
import { ProfileModal } from './components/ProfileModal';
import { SettingsModal } from './components/SettingsModal';
import { RacingHud } from './components/RacingHud';
import { PauseModal } from './components/PauseModal';
import { ResultsModal } from './components/ResultsModal';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingGameEngine | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [screen, setScreen] = useState<AppScreen>('title');
  const [activeModal, setActiveModal] = useState<MenuModal>('none');
  const [raceConfig, setRaceConfig] = useState<RaceConfig>({
    mode: 'quick_race',
    trackId: 'circuit',
    weatherId: 'sunny',
    difficulty: 'pro',
    laps: 3,
  });
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [results, setResults] = useState<RaceResults | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Refs to read fresh state inside engine callbacks without recreating WebGL canvas
  const profileRef = useRef(profile);
  const settingsRef = useRef(settings);
  const screenRef = useRef(screen);
  const raceConfigRef = useRef(raceConfig);
  profileRef.current = profile;
  settingsRef.current = settings;
  screenRef.current = screen;
  raceConfigRef.current = raceConfig;

  const selectedCar = useMemo(
    () =>
      getEffectiveCarSpec(
        getCarById(profile.selectedCarId),
        profile.carUpgrades?.[profile.selectedCarId],
      ),
    [profile.selectedCarId, profile.carUpgrades],
  );
  const selectedTrack = useMemo(() => getTrackById(raceConfig.trackId), [raceConfig.trackId]);
  const minimapTrack = useMemo(() => compileTrack(selectedTrack), [selectedTrack]);

  useEffect(() => {
    setIsTouchDevice(
      window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window,
    );
  }, []);

  const persistProfile = useCallback((next: PlayerProfile) => {
    setProfile(next);
    saveProfile(next);
    engineRef.current?.updateProfile(next);
  }, []);

  const persistSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const startRaceWithConfig = useCallback((cfg: RaceConfig) => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setRaceConfig(cfg);
    setActiveModal('none');
    setResults(null);
    setScreen('playing');
    engineRef.current?.startRace(cfg);
  }, []);

  const handleRaceFinished = useCallback(
    (res: RaceResults) => {
      setResults(res);
      setScreen('gameover');

      // Update profile stats, best laps, credits, XP, and career completion
      const cur = profileRef.current;
      const newXp = cur.xp + res.xpEarned;
      const newLevel = 1 + Math.floor(newXp / 1500);
      const bestLaps = { ...cur.bestLaps };
      if (res.isNewBestLap && res.bestLapMs > 0) {
        bestLaps[res.trackId] = res.bestLapMs;
      }
      const completed = new Set(cur.completedCareerEvents);
      if (res.careerEventId && res.position <= 3) {
        completed.add(res.careerEventId);
      }
      const ptsTable = [25, 18, 15, 12, 10, 8];
      const earnedPts =
        res.mode === 'championship' ? ptsTable[Math.min(5, res.position - 1)] ?? 4 : 0;

      const unlockedSet = new Set(cur.unlockedAchievements ?? []);
      if (res.newAchievements && res.newAchievements.length > 0) {
        for (const id of res.newAchievements) unlockedSet.add(id);
      }

      const updated: PlayerProfile = {
        ...cur,
        credits: cur.credits + res.creditsEarned,
        xp: newXp,
        level: newLevel,
        totalRaces: cur.totalRaces + 1,
        wins: cur.wins + (res.position === 1 ? 1 : 0),
        podiums: cur.podiums + (res.position <= 3 ? 1 : 0),
        totalDriftScore: cur.totalDriftScore + res.driftScore,
        bestLaps,
        completedCareerEvents: Array.from(completed),
        unlockedAchievements: Array.from(unlockedSet),
        championshipPoints: cur.championshipPoints + earnedPts,
        topSpeedRecordKmh: Math.max(cur.topSpeedRecordKmh ?? 0, res.maxSpeedKmh ?? 0),
      };
      persistProfile(updated);
    },
    [persistProfile],
  );

  // Mount Three.js engine once (zero teardown across UI state changes!)
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new RacingGameEngine(
      el,
      profileRef.current,
      settingsRef.current,
      {
        onHudUpdate: (snap) => setHud(snap),
        onRaceFinished: handleRaceFinished,
        onPauseRequest: () => {
          if (screenRef.current === 'playing') {
            setScreen('paused');
            engine.setScreen('paused');
          } else if (screenRef.current === 'paused') {
            setActiveModal('none');
            setScreen('playing');
            engine.setScreen('playing');
          }
        },
        onStartFromKey: () => {
          if (screenRef.current === 'title' && activeModalRef.current === 'none') {
            startRaceWithConfig(raceConfigRef.current);
          }
        },
      },
    );
    engineRef.current = engine;

    // Support ?autostart=1 for direct verification & quick launch
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startRaceWithConfig(raceConfigRef.current);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeModalRef = useRef(activeModal);
  activeModalRef.current = activeModal;

  const openModal = useCallback((modal: MenuModal) => {
    setActiveModal(modal);
    engineRef.current?.setGarageView(modal === 'garage');
  }, []);

  const closeModal = useCallback(() => {
    const cur = profileRef.current;
    const savedPaint = cur.carPaints[cur.selectedCarId] ?? {
      hex: getCarById(cur.selectedCarId).defaultPaint,
      finish: 'metallic' as PaintFinish,
      wheelHex: '#b8c0cc',
      livery: 'none' as LiveryId,
    };
    engineRef.current?.previewCarInGarage(
      cur.selectedCarId,
      savedPaint.hex,
      savedPaint.finish,
      savedPaint.wheelHex,
      savedPaint.livery ?? 'none',
    );
    setActiveModal('none');
    engineRef.current?.setGarageView(false);
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setActiveModal('none');
    setResults(null);
    setScreen('title');
    engineRef.current?.setScreen('title');
    engineRef.current?.rebuildWorld(raceConfigRef.current, true);
  }, []);

  const handleConfigPreview = useCallback((next: RaceConfig) => {
    const trackChanged = next.trackId !== raceConfigRef.current.trackId;
    const weatherChanged = next.weatherId !== raceConfigRef.current.weatherId;
    const timeChanged = next.timeOfDay !== raceConfigRef.current.timeOfDay;
    setRaceConfig(next);
    if (screenRef.current === 'title' && (trackChanged || weatherChanged || timeChanged)) {
      engineRef.current?.rebuildWorld(next, true);
    }
  }, []);

  const handleBuyCar = useCallback(
    (car: CarSpec) => {
      if (profile.ownedCars.includes(car.id) || profile.credits < car.price) return;
      const updated: PlayerProfile = {
        ...profile,
        credits: profile.credits - car.price,
        ownedCars: [...profile.ownedCars, car.id],
        selectedCarId: car.id,
      };
      persistProfile(updated);
    },
    [profile, persistProfile],
  );

  const handleSelectCar = useCallback(
    (carId: string) => {
      const updated: PlayerProfile = { ...profile, selectedCarId: carId };
      persistProfile(updated);
    },
    [profile, persistProfile],
  );

  const handleUpdatePaint = useCallback(
    (
      carId: string,
      hex: string,
      finish: PaintFinish,
      wheelHex: string,
      livery: LiveryId = 'none',
    ) => {
      const updated: PlayerProfile = {
        ...profile,
        carPaints: { ...profile.carPaints, [carId]: { hex, finish, wheelHex, livery } },
      };
      persistProfile(updated);
    },
    [profile, persistProfile],
  );

  const handleBuyUpgrade = useCallback(
    (carId: string, part: keyof CarUpgrades) => {
      const curUpgrades: CarUpgrades = profile.carUpgrades?.[carId] ?? {
        engine: 0,
        brakes: 0,
        suspension: 0,
        tires: 0,
      };
      const nextLevel = curUpgrades[part] + 1;
      if (nextLevel > 3) return;
      const cost = UPGRADE_COSTS[nextLevel] ?? 999999;
      if (profile.credits < cost) return;
      const updated: PlayerProfile = {
        ...profile,
        credits: profile.credits - cost,
        carUpgrades: {
          ...(profile.carUpgrades ?? {}),
          [carId]: { ...curUpgrades, [part]: nextLevel },
        },
      };
      persistProfile(updated);
    },
    [profile, persistProfile],
  );

  const handleStartCareerEvent = useCallback(
    (evt: CareerEvent) => {
      startRaceWithConfig({
        mode: evt.mode,
        trackId: evt.trackId,
        weatherId: evt.weatherId,
        difficulty: evt.difficulty,
        laps: evt.laps,
        careerEventId: evt.id,
      });
    },
    [startRaceWithConfig],
  );

  const handleTouchChange = useCallback((partial: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const showTouchControls =
    settings.touchControls === 'on' ||
    (settings.touchControls === 'auto' && isTouchDevice);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#07090d]">
      {/* Isolated Full-Viewport WebGL Mount */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* Title Screen */}
      {screen === 'title' && activeModal === 'none' && (
        <TitleMenu
          profile={profile}
          selectedCar={selectedCar}
          selectedTrack={selectedTrack}
          raceConfig={raceConfig}
          onPlay={() => startRaceWithConfig(raceConfig)}
          onOpenModal={openModal}
        />
      )}

      {/* Active Racing HUD */}
      {screen === 'playing' && hud && (
        <RacingHud
          hud={hud}
          track={minimapTrack}
          showTouchControls={showTouchControls}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPause={() => {
            setScreen('paused');
            engineRef.current?.setScreen('paused');
          }}
          onReset={() => engineRef.current?.resetPlayerVehicle()}
          onTouchChange={handleTouchChange}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && activeModal === 'none' && (
        <PauseModal
          onResume={() => {
            setScreen('playing');
            engineRef.current?.setScreen('playing');
          }}
          onRestart={() => startRaceWithConfig(raceConfig)}
          onCycleCamera={() => {
            engineRef.current?.cycleCamera();
          }}
          onOpenSettings={() => openModal('settings')}
          onReturnTitle={handleReturnToTitle}
        />
      )}

      {/* Race Results */}
      {screen === 'gameover' && results && activeModal === 'none' && (
        <ResultsModal
          results={results}
          onPlayAgain={() => startRaceWithConfig(raceConfig)}
          onOpenGarage={() => {
            setScreen('title');
            engineRef.current?.setScreen('title');
            openModal('garage');
          }}
          onReturnTitle={handleReturnToTitle}
        />
      )}

      {/* Sub-Menu Modals */}
      {activeModal === 'garage' && (
        <GarageModal
          profile={profile}
          onClose={closeModal}
          onPreview={(carId, hex, finish, wheelHex, livery) =>
            engineRef.current?.previewCarInGarage(carId, hex, finish, wheelHex, livery)
          }
          onOrbit={(dx, dy) => engineRef.current?.orbitGarageCamera(dx, dy)}
          onPbrPreview={(surface, values) => engineRef.current?.previewPbrMaterial(surface, values)}
          onBuyCar={handleBuyCar}
          onSelectCar={handleSelectCar}
          onUpdatePaint={handleUpdatePaint}
          onBuyUpgrade={handleBuyUpgrade}
        />
      )}

      {activeModal === 'modes' && (
        <RaceSetupModal
          config={raceConfig}
          transmission={settings.transmission}
          onChange={handleConfigPreview}
          onTransmissionChange={(t) => persistSettings({ ...settings, transmission: t })}
          onStart={() => startRaceWithConfig(raceConfig)}
          onClose={closeModal}
        />
      )}

      {activeModal === 'career' && (
        <CareerModal
          profile={profile}
          onStartEvent={handleStartCareerEvent}
          onClose={closeModal}
        />
      )}

      {activeModal === 'profile' && (
        <ProfileModal
          profile={profile}
          onUpdateName={(driverName) => persistProfile({ ...profile, driverName })}
          onResetProfile={() => {
            const fresh = createDefaultProfile();
            persistProfile(fresh);
            engineRef.current?.rebuildWorld(raceConfig, true);
          }}
          onClose={closeModal}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={persistSettings}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
