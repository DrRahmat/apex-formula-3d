import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getTrackData, TrackId } from '../game/track';
import {
  CameraMode,
  CarState,
  Difficulty,
  GamePhase,
  HudSnapshot,
  inputState,
  LIVERIES,
  StandingEntry,
  TimeOfDay,
  TireCompound,
  WeatherMode,
} from '../game/store';
import {
  createInitialCars,
  forwardFromHeading,
  getGearAndRpm,
  resetOverallSectors,
  stepCars,
} from '../game/physics';
import { racingAudio } from '../game/audio';
import { FormulaCar, FormulaCarHandle } from './FormulaCar';
import { TrackScene } from './TrackScene';
import { TrackEffects } from './TrackEffects';

interface GameSceneProps {
  phase: GamePhase;
  selectedLiveryId: string;
  selectedTrackId: TrackId;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
  difficulty: Difficulty;
  tireCompound: TireCompound;
  totalLaps: number;
  gyroEnabled: boolean;
  cameraMode: CameraMode;
  customGlbUrl: string | null;
  customGlbName: string | null;
  resetToken: number;
  onHudUpdate: (snap: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
}

export function GameScene({
  phase,
  selectedLiveryId,
  selectedTrackId,
  weather,
  timeOfDay,
  difficulty,
  tireCompound,
  totalLaps,
  gyroEnabled,
  cameraMode,
  customGlbUrl,
  customGlbName,
  resetToken,
  onHudUpdate,
  onPhaseChange,
}: GameSceneProps) {
  const { camera } = useThree();
  const isWet = weather === 'wet';
  const isNight = timeOfDay === 'night';
  const isSunset = timeOfDay === 'sunset';
  const track = useMemo(() => getTrackData(selectedTrackId), [selectedTrackId]);

  const playerLivery = useMemo(
    () => LIVERIES.find((l) => l.id === selectedLiveryId) ?? LIVERIES[0],
    [selectedLiveryId]
  );

  const carsRef = useRef<CarState[]>(
    createInitialCars(track, playerLivery, difficulty, tireCompound)
  );
  const carHandles = useRef<(FormulaCarHandle | null)[]>([]);

  const raceTimeRef = useRef(0);
  const countdownRef = useRef(3.2);
  const lastBeepRef = useRef(4);
  const hudTimerRef = useRef(0);
  const shakeRef = useRef(0);
  const menuOrbitRef = useRef(0);

  const camPos = useRef(new THREE.Vector3(0, 6, 12));
  const camLook = useRef(new THREE.Vector3(0, 1, -10));

  useEffect(() => {
    resetOverallSectors();
    carsRef.current = createInitialCars(track, playerLivery, difficulty, tireCompound);
    raceTimeRef.current = 0;
    countdownRef.current = 3.2;
    lastBeepRef.current = 4;
    shakeRef.current = 0;
  }, [track, playerLivery, difficulty, tireCompound, resetToken]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const cars = carsRef.current;

    let countdownInt = 0;
    if (phase === 'countdown') {
      countdownRef.current -= dt;
      countdownInt = Math.max(0, Math.ceil(countdownRef.current));
      if (countdownInt < lastBeepRef.current && countdownInt >= 0 && countdownInt <= 3) {
        lastBeepRef.current = countdownInt;
        racingAudio.playCountdownBeep(countdownInt === 0);
      }
      if (countdownRef.current <= 0) {
        onPhaseChange('racing');
      }
    }

    const canMove = phase === 'racing' || phase === 'finished';
    if (phase === 'racing') {
      raceTimeRef.current += dt * 1000;
    }

    const res = stepCars(
      cars,
      track,
      inputState,
      dt,
      raceTimeRef.current,
      canMove,
      weather,
      difficulty,
      totalLaps
    );
    if (res.lapCompleted) racingAudio.playLapChime();
    if (res.gearShiftedUp && phase === 'racing') racingAudio.playGearShift();
    if (res.raceFinished && phase === 'racing') {
      racingAudio.playFinishFanfare();
      onPhaseChange('finished');
    }
    if (res.impactStrength > 0) {
      shakeRef.current = Math.max(shakeRef.current, res.impactStrength * 0.48);
    }
    if (res.onKerb) {
      shakeRef.current = Math.max(shakeRef.current, 0.14);
    }
    shakeRef.current = Math.max(0, shakeRef.current - dt * 2.1);

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const handle = carHandles.current[i];
      if (handle) {
        handle.sync(
          c.x,
          c.z,
          c.heading,
          c.roll,
          c.steerAngle,
          c.wheelSpin,
          c.braking,
          c.boosting
        );
      }
    }

    const player = cars[0];
    const speedKmh = Math.max(0, Math.round(player.speed * 3.6));
    const { gear, rpmRatio } = getGearAndRpm(speedKmh);

    racingAudio.updateEngine(
      rpmRatio,
      speedKmh,
      player.boosting,
      player.slipAmount,
      player.onKerb,
      phase === 'racing' || phase === 'countdown'
    );

    const [fx, fz] = forwardFromHeading(player.heading);
    const pCam = camera as THREE.PerspectiveCamera;

    if (phase === 'menu') {
      menuOrbitRef.current += dt * 0.28;
      const dist = 11.2;
      const targetX = player.x + Math.sin(menuOrbitRef.current) * dist;
      const targetZ = player.z + Math.cos(menuOrbitRef.current) * dist;
      camera.position.lerp(new THREE.Vector3(targetX, 4.3, targetZ), 0.08);
      camera.lookAt(player.x, 0.8, player.z);
      if (Math.abs(pCam.fov - 56) > 0.1) {
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 56, 0.1);
        pCam.updateProjectionMatrix();
      }
    } else if (cameraMode === 'cockpit') {
      const sx = (Math.random() - 0.5) * shakeRef.current * 0.18;
      const sy = (Math.random() - 0.5) * shakeRef.current * 0.18;
      camera.position.set(player.x + fx * 0.05 + sx, 1.05 + sy, player.z + fz * 0.05);
      camera.lookAt(player.x + fx * 22, 0.75, player.z + fz * 22);
      const targetFov = 66 + (speedKmh / 340) * 19 + (player.boosting ? 8 : 0);
      pCam.fov = THREE.MathUtils.lerp(pCam.fov, targetFov, 0.1);
      pCam.updateProjectionMatrix();
    } else if (cameraMode === 'tv') {
      const sweep = state.clock.elapsedTime * 0.35;
      const tx = player.x + Math.cos(sweep) * 16 - fx * 6;
      const tz = player.z + Math.sin(sweep) * 16 - fz * 6;
      camPos.current.lerp(new THREE.Vector3(tx, 9.5, tz), Math.min(1, dt * 4.5));
      camera.position.copy(camPos.current);
      camLook.current.lerp(new THREE.Vector3(player.x, 0.9, player.z), Math.min(1, dt * 8));
      camera.lookAt(camLook.current);
      pCam.fov = THREE.MathUtils.lerp(pCam.fov, 50, 0.08);
      pCam.updateProjectionMatrix();
    } else {
      const backDist = 7.6 + (player.boosting ? 1.2 : 0);
      const desiredX = player.x - fx * backDist;
      const desiredZ = player.z - fz * backDist;
      const desiredY = 3.2;

      const shakeX = (Math.random() - 0.5) * shakeRef.current;
      const shakeY = (Math.random() - 0.5) * shakeRef.current * 0.6;

      camPos.current.lerp(new THREE.Vector3(desiredX, desiredY, desiredZ), Math.min(1, dt * 11));
      camera.position.set(camPos.current.x + shakeX, camPos.current.y + shakeY, camPos.current.z);

      camLook.current.lerp(
        new THREE.Vector3(player.x + fx * 8, 0.9, player.z + fz * 8),
        Math.min(1, dt * 14)
      );
      camera.lookAt(camLook.current);

      const targetFov = 58 + (speedKmh / 340) * 17 + (player.boosting ? 9 : 0);
      pCam.fov = THREE.MathUtils.lerp(pCam.fov, targetFov, 0.1);
      pCam.updateProjectionMatrix();
    }

    hudTimerRef.current += dt;
    if (hudTimerRef.current >= 0.065) {
      hudTimerRef.current = 0;

      const sorted = [...cars].sort((a, b) => b.totalProgress - a.totalProgress);
      const leaderProg = sorted[0]?.totalProgress ?? 0;
      const standings: StandingEntry[] = sorted.map((c, idx) => ({
        id: c.id,
        name: c.name,
        isPlayer: c.isPlayer,
        color: c.livery.primary,
        pos: idx + 1,
        finishTimeMs: c.finishTimeMs,
        finished: c.finished,
        tireWear: c.tireWear,
        tireCompound: c.tireCompound,
        gapSec: Math.max(0, (leaderProg - c.totalProgress) * 18.5),
      }));
      const playerPos = standings.find((s) => s.isPlayer)?.pos ?? 1;
      const gapToLeaderSec = standings.find((s) => s.isPlayer)?.gapSec ?? 0;

      onHudUpdate({
        phase,
        countdown: phase === 'countdown' ? countdownInt : 0,
        speedKmh,
        gear,
        rpmRatio,
        boost: player.boost,
        boosting: player.boosting,
        slipstreaming: player.slipstreaming,
        lap: player.lap,
        totalLaps,
        position: playerPos,
        totalCars: cars.length,
        raceTimeMs: raceTimeRef.current,
        currentLapMs: Math.max(0, raceTimeRef.current - player.lapStartTime),
        bestLapMs: player.bestLapMs,
        gapToLeaderSec,
        tireWear: player.tireWear,
        tireCompound: player.tireCompound,
        onKerb: player.onKerb,
        inPitZone: player.inPitZone,
        offTrack: player.offTrack,
        wrongWay: res.wrongWay,
        gyroEnabled,
        lastSectorColor: player.lastSectorColor,
        lastSectorMs: player.lastSectorMs,
        cameraMode,
        muted: racingAudio.isMuted(),
        selectedLiveryId,
        selectedTrackId,
        weather,
        timeOfDay,
        difficulty,
        customGlbName,
        minimapDots: cars.map((c) => {
          const p = track.worldToMinimap(c.x, c.z);
          return { x: p.x, y: p.y, color: c.livery.primary, isPlayer: c.isPlayer };
        }),
        standings,
      });
    }
  });

  const bgColor = isNight
    ? '#070b14'
    : isWet
      ? '#334155'
      : isSunset
        ? '#f97316'
        : '#6ea8e5';
  const fogColor = isNight
    ? '#0f172a'
    : isWet
      ? '#475569'
      : isSunset
        ? '#fb923c'
        : '#8fbce8';

  return (
    <>
      <color attach="background" args={[bgColor]} />
      <fog
        attach="fog"
        args={[fogColor, isWet || isNight ? 75 : 160, isWet || isNight ? 340 : 620]}
      />

      <hemisphereLight
        args={[
          isNight ? '#38bdf8' : isSunset ? '#fed7aa' : isWet ? '#94a3b8' : '#dbeafe',
          isNight ? '#0f172a' : isWet ? '#1e293b' : '#3f6212',
          isNight ? 0.55 : isWet ? 1.15 : 0.95,
        ]}
      />
      <directionalLight
        position={isSunset ? [-120, 48, 90] : [90, 140, 60]}
        color={isNight ? '#bfdbfe' : isSunset ? '#fdba74' : '#ffffff'}
        intensity={isNight ? 0.65 : isWet ? 1.15 : isSunset ? 1.75 : 2.2}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-190}
        shadow-camera-right={190}
        shadow-camera-top={190}
        shadow-camera-bottom={-190}
        shadow-camera-near={20}
        shadow-camera-far={440}
      />

      <TrackScene track={track} weather={weather} timeOfDay={timeOfDay} />
      <TrackEffects carsRef={carsRef} weather={weather} resetToken={resetToken} />

      {carsRef.current.map((car, idx) => (
        <FormulaCar
          key={`${car.id}-${car.isPlayer ? customGlbUrl ?? 'proc' : 'ai'}`}
          livery={car.livery}
          customGlbUrl={car.isPlayer ? customGlbUrl : null}
          ref={(el) => {
            carHandles.current[idx] = el;
          }}
        />
      ))}
    </>
  );
}
