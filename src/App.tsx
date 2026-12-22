import React, { useCallback, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { GameScene } from './components/GameScene';
import { GarageScene } from './components/GarageScene';
import { HUD } from './components/HUD';
import {
  CameraMode,
  Difficulty,
  GamePhase,
  GraphicsQuality,
  HudSnapshot,
  inputState,
  LIVERIES,
  MenuTab,
  RaceMode,
  StandingEntry,
  TimeOfDay,
  TireCompound,
  WeatherMode,
} from './game/store';
import {
  applyRaceResultsToSave,
  CareerSave,
  CarSetup,
  loadCareerSave,
  PaintFinish,
  persistCareerSave,
  RaceRewardSummary,
  STORE_ITEMS,
} from './game/career';
import { racingAudio } from './game/audio';
import { TrackId } from './game/track';

const CAMERAS: CameraMode[] = ['chase', 'low', 'cockpit', 'wing', 'helmet', 'tv'];

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#0b101b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#94a3b8',
            fontSize: 12,
          }}
        >
          WebGL context recovering…
        </div>
      );
    }
    return this.props.children;
  }
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  countdown: 3,
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.2,
  boost: 100,
  boosting: false,
  drsAvailable: false,
  slipstreaming: false,
  lap: 1,
  totalLaps: 5,
  position: 1,
  totalCars: 6,
  raceTimeMs: 0,
  currentLapMs: 0,
  bestLapMs: Infinity,
  gapToLeaderSec: 0,
  tireWear: 100,
  tireTemp: 72,
  damage: 0,
  damageFlash: false,
  tireCompound: 'medium',
  onKerb: false,
  inPitZone: false,
  offTrack: false,
  wrongWay: false,
  gyroEnabled: false,
  lastSectorColor: 'none',
  lastSectorMs: 0,
  cameraMode: 'chase',
  muted: false,
  selectedLiveryId: LIVERIES[0].id,
  selectedTrackId: 'monza',
  weather: 'dry',
  timeOfDay: 'day',
  difficulty: 'medium',
  quality: 'medium',
  customGlbName: null,
  minimapDots: [],
  standings: [],
};

export function App() {
  const [phase, setPhase] = useState<GamePhase>('menu');
  const [menuTab, setMenuTab] = useState<MenuTab>('race');
  const [raceMode, setRaceMode] = useState<RaceMode>('quick');
  const [career, setCareer] = useState<CareerSave>(() => loadCareerSave());
  const [lastRewards, setLastRewards] = useState<RaceRewardSummary | null>(null);
  const [selectedLiveryId, setSelectedLiveryId] = useState<string>(LIVERIES[0].id);
  const [selectedTrackId, setSelectedTrackId] = useState<TrackId>('monza');
  const [weather, setWeather] = useState<WeatherMode>('dry');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [quality, setQuality] = useState<GraphicsQuality>('medium');
  const [tireCompound, setTireCompound] = useState<TireCompound>('medium');
  const [totalLaps, setTotalLaps] = useState<number>(5);
  const [gyroEnabled, setGyroEnabled] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [customGlbUrl, setCustomGlbUrl] = useState<string | null>(null);
  const [customGlbName, setCustomGlbName] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState(0);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const playerLivery = LIVERIES.find((l) => l.id === selectedLiveryId) ?? LIVERIES[0];

  const toggleCamera = useCallback(() => {
    setCameraMode((prev) => CAMERAS[(CAMERAS.indexOf(prev) + 1) % CAMERAS.length]);
  }, []);

  const toggleWeather = useCallback(() => {
    setWeather((prev) => (prev === 'dry' ? 'wet' : 'dry'));
  }, []);

  const togglePause = useCallback(() => {
    setPhase((prev) => (prev === 'racing' ? 'paused' : prev === 'paused' ? 'racing' : prev));
  }, []);

  const exitToMenu = useCallback(() => {
    setPhase('menu');
    setResetToken((n) => n + 1);
  }, []);

  const toggleMute = useCallback(() => {
    racingAudio.unlock();
    const next = !racingAudio.isMuted();
    racingAudio.setMuted(next);
    setHud((prev) => ({ ...prev, muted: next }));
  }, []);

  const handleSelectFinish = useCallback((f: PaintFinish) => {
    setCareer((prev) => {
      const next = { ...prev, paintFinish: f };
      persistCareerSave(next);
      return next;
    });
  }, []);

  const handleUpdateSetup = useCallback((patch: Partial<CarSetup>) => {
    setCareer((prev) => {
      const next = { ...prev, setup: { ...prev.setup, ...patch } };
      persistCareerSave(next);
      return next;
    });
  }, []);

  const handleBuyStoreItem = useCallback((itemId: string) => {
    const item = STORE_ITEMS.find((i) => i.id === itemId);
    if (!item) return;
    setCareer((prev) => {
      if (prev.unlockedItems.includes(itemId) || prev.credits < item.priceCr) return prev;
      const next: CareerSave = {
        ...prev,
        credits: prev.credits - item.priceCr,
        unlockedItems: [...prev.unlockedItems, itemId],
      };
      persistCareerSave(next);
      return next;
    });
  }, []);

  const handleRaceFinished = useCallback(
    (standings: StandingEntry[], bestLapMs: number, topSpeedKmh: number) => {
      const playerPos = standings.find((s) => s.isPlayer)?.pos ?? 1;
      setCareer((prev) => {
        const { next, rewards } = applyRaceResultsToSave(
          prev,
          playerPos,
          standings.map((s) => s.name),
          selectedTrackId,
          bestLapMs,
          weather === 'wet',
          totalLaps,
          topSpeedKmh,
          raceMode === 'championship'
        );
        setLastRewards(rewards);
        return next;
      });
    },
    [selectedTrackId, weather, totalLaps, raceMode]
  );

  const toggleGyro = useCallback(async () => {
    if (gyroEnabled) {
      setGyroEnabled(false);
      inputState.gyroSteer = 0;
      return;
    }
    try {
      const DOE = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DOE?.requestPermission === 'function') {
        const perm = await DOE.requestPermission();
        if (perm !== 'granted') return;
      }
      setGyroEnabled(true);
    } catch {
      setGyroEnabled(true);
    }
  }, [gyroEnabled]);

  useEffect(() => {
    if (!gyroEnabled) {
      inputState.gyroSteer = 0;
      return;
    }
    let smoothed = 0;
    const onOrientation = (e: DeviceOrientationEvent) => {
      const isLandscape = window.innerWidth > window.innerHeight;
      let rawTilt = 0;
      if (isLandscape) {
        const angle = (window.screen?.orientation?.angle ?? 90) % 360;
        rawTilt = (e.beta ?? 0) * (angle === 270 ? -1 : 1);
      } else {
        rawTilt = e.gamma ?? 0;
      }
      const deadzone = 2.5;
      if (Math.abs(rawTilt) < deadzone) {
        rawTilt = 0;
      } else {
        rawTilt = Math.sign(rawTilt) * (Math.abs(rawTilt) - deadzone);
      }
      const normalized = Math.max(-1, Math.min(1, rawTilt / 26));
      smoothed = smoothed + (normalized - smoothed) * 0.25;
      inputState.gyroSteer = smoothed;
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      inputState.gyroSteer = 0;
    };
  }, [gyroEnabled]);

  const handleLoadGlb = useCallback((file: File) => {
    setCustomGlbUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setCustomGlbName(file.name);
  }, []);

  const handleResetGlb = useCallback(() => {
    setCustomGlbUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCustomGlbName(null);
  }, []);

  const startRace = useCallback(() => {
    racingAudio.unlock();
    setLastRewards(null);
    if (raceMode === 'endurance' && totalLaps < 10) setTotalLaps(10);
    if (raceMode === 'qualifying') setTotalLaps(1);
    setResetToken((n) => n + 1);
    setPhase('countdown');
  }, [raceMode, totalLaps]);

  const restartRace = useCallback(() => {
    racingAudio.unlock();
    setLastRewards(null);
    inputState.left = false;
    inputState.right = false;
    inputState.throttle = false;
    inputState.brake = false;
    inputState.boost = false;
    setResetToken((n) => n + 1);
    setPhase('countdown');
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent, down: boolean) => {
      if (down) racingAudio.unlock();
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          inputState.left = down;
          break;
        case 'ArrowRight':
        case 'KeyD':
          inputState.right = down;
          break;
        case 'ArrowUp':
        case 'KeyW':
          inputState.throttle = down;
          break;
        case 'ArrowDown':
        case 'KeyS':
          inputState.brake = down;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
        case 'Space':
          inputState.boost = down;
          if (down && e.code === 'Space') e.preventDefault();
          break;
        case 'KeyC':
          if (down) toggleCamera();
          break;
        case 'KeyP':
        case 'Escape':
          if (down && (phase === 'racing' || phase === 'paused')) togglePause();
          break;
        case 'KeyR':
          if (down && phase !== 'menu') restartRace();
          break;
      }
    };
    const handleDown = (e: KeyboardEvent) => onKey(e, true);
    const handleUp = (e: KeyboardEvent) => onKey(e, false);
    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    return () => {
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
    };
  }, [phase, restartRace, toggleCamera, togglePause]);

  const showGarage = phase === 'menu' && (menuTab === 'garage' || menuTab === 'store');
  const dpr: [number, number] =
    quality === 'ultra' ? [1, 2] : quality === 'medium' ? [1, 1.5] : [1, 1];

  return (
    <div className="game-shell">
      <CanvasErrorBoundary>
        <Canvas
          shadows={quality === 'low' ? false : 'percentage'}
          dpr={dpr}
          camera={{ fov: 56, near: 0.2, far: 1400, position: [0, 3.2, 7.5] }}
          gl={{ antialias: quality !== 'low', powerPreference: 'high-performance' }}
        >
          {showGarage ? (
            <GarageScene
              livery={playerLivery}
              tireCompound={tireCompound}
              paintFinish={career.paintFinish}
              customGlbUrl={customGlbUrl}
            />
          ) : (
            <GameScene
              phase={phase}
              selectedLiveryId={selectedLiveryId}
              selectedTrackId={selectedTrackId}
              weather={weather}
              timeOfDay={timeOfDay}
              difficulty={difficulty}
              raceMode={raceMode}
              paintFinish={career.paintFinish}
              carSetup={career.setup}
              tireCompound={tireCompound}
              totalLaps={totalLaps}
              gyroEnabled={gyroEnabled}
              quality={quality}
              cameraMode={cameraMode}
              customGlbUrl={customGlbUrl}
              customGlbName={customGlbName}
              resetToken={resetToken}
              onHudUpdate={setHud}
              onPhaseChange={setPhase}
              onRaceFinished={handleRaceFinished}
            />
          )}
        </Canvas>
      </CanvasErrorBoundary>

      <HUD
        hud={{
          ...hud,
          phase,
          selectedLiveryId,
          selectedTrackId,
          weather,
          timeOfDay,
          difficulty,
          quality,
          tireCompound,
          totalLaps,
          gyroEnabled,
          customGlbName,
          cameraMode,
        }}
        menuTab={menuTab}
        raceMode={raceMode}
        career={career}
        lastRewards={lastRewards}
        onSetMenuTab={setMenuTab}
        onSelectRaceMode={setRaceMode}
        onStartRace={startRace}
        onRestart={restartRace}
        onPauseToggle={togglePause}
        onExitToMenu={exitToMenu}
        onSelectLivery={setSelectedLiveryId}
        onSelectFinish={handleSelectFinish}
        onBuyStoreItem={handleBuyStoreItem}
        onUpdateSetup={handleUpdateSetup}
        onSelectTrack={setSelectedTrackId}
        onToggleWeather={toggleWeather}
        onSelectTimeOfDay={setTimeOfDay}
        onSelectDifficulty={setDifficulty}
        onSelectQuality={setQuality}
        onSelectTire={setTireCompound}
        onSelectLaps={setTotalLaps}
        onToggleGyro={toggleGyro}
        onLoadGlb={handleLoadGlb}
        onResetGlb={handleResetGlb}
        onToggleCamera={toggleCamera}
        onToggleMute={toggleMute}
      />
    </div>
  );
}

export default App;
