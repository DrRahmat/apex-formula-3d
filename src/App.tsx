import { useCallback, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { GameScene } from './components/GameScene';
import { HUD } from './components/HUD';
import {
  CameraMode,
  Difficulty,
  GamePhase,
  GraphicsQuality,
  HudSnapshot,
  inputState,
  LIVERIES,
  TimeOfDay,
  TireCompound,
  WeatherMode,
} from './game/store';
import { racingAudio } from './game/audio';
import { TrackId } from './game/track';

const CAMERAS: CameraMode[] = ['chase', 'cockpit', 'wing', 'helmet', 'tv'];

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  countdown: 3,
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.2,
  boost: 100,
  boosting: false,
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
  difficulty: 'pro',
  quality: 'medium',
  customGlbName: null,
  minimapDots: [],
  standings: [],
};

export function App() {
  const [phase, setPhase] = useState<GamePhase>('menu');
  const [selectedLiveryId, setSelectedLiveryId] = useState<string>(LIVERIES[0].id);
  const [selectedTrackId, setSelectedTrackId] = useState<TrackId>('monza');
  const [weather, setWeather] = useState<WeatherMode>('dry');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [difficulty, setDifficulty] = useState<Difficulty>('pro');
  const [quality, setQuality] = useState<GraphicsQuality>('medium');
  const [tireCompound, setTireCompound] = useState<TireCompound>('medium');
  const [totalLaps, setTotalLaps] = useState<number>(5);
  const [gyroEnabled, setGyroEnabled] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [customGlbUrl, setCustomGlbUrl] = useState<string | null>(null);
  const [customGlbName, setCustomGlbName] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState(0);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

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
    setResetToken((n) => n + 1);
    setPhase('countdown');
  }, []);

  const restartRace = useCallback(() => {
    racingAudio.unlock();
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

  const dpr: [number, number] =
    quality === 'ultra' ? [1, 2] : quality === 'medium' ? [1, 1.5] : [1, 1];

  return (
    <div className="game-shell">
      <Canvas
        shadows={quality === 'low' ? false : 'percentage'}
        dpr={dpr}
        camera={{ fov: 58, near: 0.2, far: 900, position: [0, 5, 14] }}
        gl={{ antialias: quality !== 'low', powerPreference: 'high-performance' }}
      >
        <GameScene
          phase={phase}
          selectedLiveryId={selectedLiveryId}
          selectedTrackId={selectedTrackId}
          weather={weather}
          timeOfDay={timeOfDay}
          difficulty={difficulty}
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
        />
      </Canvas>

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
        onStartRace={startRace}
        onRestart={restartRace}
        onPauseToggle={togglePause}
        onExitToMenu={exitToMenu}
        onSelectLivery={setSelectedLiveryId}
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
