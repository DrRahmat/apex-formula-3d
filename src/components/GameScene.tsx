import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getTrackData, TrackId } from '../game/track';
import {
  CameraMode,
  CarState,
  Difficulty,
  GamePhase,
  GraphicsQuality,
  HudSnapshot,
  inputState,
  LIVERIES,
  RaceMode,
  StandingEntry,
  TimeOfDay,
  TireCompound,
  WeatherMode,
} from '../game/store';
import { CarSetup, PaintFinish } from '../game/career';
import {
  createInitialCars,
  forwardFromHeading,
  getGearAndRpm,
  resetOverallSectors,
  stepCars,
} from '../game/physics';
import { racingAudio } from '../game/audio';
import { getEnvironmentTexture } from '../game/materials';
import { FormulaCar, FormulaCarHandle } from './FormulaCar';
import { TrackScene } from './TrackScene';
import { TrackEffects } from './TrackEffects';

const FIXED_DT = 1 / 60;

interface GameSceneProps {
  phase: GamePhase;
  selectedLiveryId: string;
  selectedTrackId: TrackId;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
  difficulty: Difficulty;
  raceMode: RaceMode;
  paintFinish: PaintFinish;
  carSetup: CarSetup;
  tireCompound: TireCompound;
  totalLaps: number;
  gyroEnabled: boolean;
  quality: GraphicsQuality;
  cameraMode: CameraMode;
  customGlbUrl: string | null;
  customGlbName: string | null;
  resetToken: number;
  onHudUpdate: (snap: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onRaceFinished?: (standings: StandingEntry[], bestLapMs: number, topSpeedKmh: number) => void;
}

export function GameScene({
  phase,
  selectedLiveryId,
  selectedTrackId,
  weather,
  timeOfDay,
  difficulty,
  raceMode,
  paintFinish,
  carSetup,
  tireCompound,
  totalLaps,
  gyroEnabled,
  quality,
  cameraMode,
  customGlbUrl,
  customGlbName,
  resetToken,
  onHudUpdate,
  onPhaseChange,
  onRaceFinished,
}: GameSceneProps) {
  const { camera, gl, scene } = useThree();
  const isWet = weather === 'wet';
  const isNight = timeOfDay === 'night';
  const isSunset = timeOfDay === 'sunset';
  const track = useMemo(() => getTrackData(selectedTrackId), [selectedTrackId]);

  const playerLivery = useMemo(
    () => LIVERIES.find((l) => l.id === selectedLiveryId) ?? LIVERIES[0],
    [selectedLiveryId]
  );

  // Apply procedural PMREM environment lighting for automotive clearcoat & wet reflections
  useEffect(() => {
    const envTex = getEnvironmentTexture(gl, timeOfDay, weather);
    scene.environment = envTex;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = isNight ? 1.15 : isSunset ? 1.05 : 1.0;
    gl.outputColorSpace = THREE.SRGBColorSpace;
  }, [gl, scene, timeOfDay, weather, isNight, isSunset]);

  const carsRef = useRef<CarState[]>(
    createInitialCars(track, playerLivery, difficulty, tireCompound, raceMode)
  );
  const carHandles = useRef<(FormulaCarHandle | null)[]>([]);
  const topSpeedRef = useRef(0);
  const reportedFinishRef = useRef(false);

  const raceTimeRef = useRef(0);
  const physicsAccumRef = useRef(0);
  const countdownRef = useRef(3.2);
  const lastBeepRef = useRef(4);
  const hudTimerRef = useRef(0);
  const shakeRef = useRef(0);
  const menuOrbitRef = useRef(0);

  const camPos = useRef(new THREE.Vector3(0, 6, 12));
  const camLook = useRef(new THREE.Vector3(0, 1, -10));

  useEffect(() => {
    resetOverallSectors();
    carsRef.current = createInitialCars(track, playerLivery, difficulty, tireCompound, raceMode);
    raceTimeRef.current = 0;
    physicsAccumRef.current = 0;
    countdownRef.current = 3.2;
    lastBeepRef.current = 4;
    shakeRef.current = 0;
    topSpeedRef.current = 0;
    reportedFinishRef.current = false;
  }, [track, playerLivery, difficulty, tireCompound, raceMode, resetToken]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const cars = carsRef.current;

    if (phase !== 'paused') {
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

      // Fixed-timestep physics accumulator (60 Hz independent of render frame rate!)
      physicsAccumRef.current += dt;
      let latestWrongWay = false;
      while (physicsAccumRef.current >= FIXED_DT) {
        physicsAccumRef.current -= FIXED_DT;
        if (phase === 'racing') {
          raceTimeRef.current += FIXED_DT * 1000;
        }
        const res = stepCars(
          cars,
          track,
          inputState,
          FIXED_DT,
          raceTimeRef.current,
          canMove,
          weather,
          difficulty,
          totalLaps,
          carSetup
        );
        latestWrongWay = res.wrongWay;
        if (res.lapCompleted) racingAudio.playLapChime();
        if (res.gearShiftedUp && phase === 'racing') racingAudio.playGearShift();
        if (res.raceFinished && phase === 'racing' && !reportedFinishRef.current) {
          reportedFinishRef.current = true;
          racingAudio.playFinishFanfare();
          if (onRaceFinished) {
            const sorted = [...cars].sort((a, b) => b.totalProgress - a.totalProgress);
            const leaderProg = sorted[0]?.totalProgress ?? 0;
            onRaceFinished(
              sorted.map((c, idx) => ({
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
              })),
              cars[0].bestLapMs,
              topSpeedRef.current
            );
          }
          onPhaseChange('finished');
        }
        if (res.impactStrength > 0) {
          shakeRef.current = Math.max(shakeRef.current, res.impactStrength * 0.48);
        }
        if (res.onKerb) {
          shakeRef.current = Math.max(shakeRef.current, 0.14);
        }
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
            c.pitch,
            c.steerAngle,
            c.wheelSpin,
            c.braking,
            c.boosting
          );
        }
      }

      const player = cars[0];
      const speedKmh = Math.max(0, Math.round(player.speed * 3.6));
      if (speedKmh > topSpeedRef.current) topSpeedRef.current = speedKmh;
      const { gear, rpmRatio } = getGearAndRpm(speedKmh);

      racingAudio.updateEngine(
        rpmRatio,
        speedKmh,
        player.boosting,
        player.slipAmount,
        player.onKerb,
        phase === 'racing' || phase === 'countdown'
      );

      // 5 Cinematic Cameras
      const [fx, fz] = forwardFromHeading(player.heading);
      const pCam = camera as THREE.PerspectiveCamera;
      const sx = (Math.random() - 0.5) * shakeRef.current;
      const sy = (Math.random() - 0.5) * shakeRef.current * 0.6;

      if (phase === 'menu') {
        menuOrbitRef.current += dt * 0.28;
        const dist = 10.6;
        const targetX = player.x + Math.sin(menuOrbitRef.current) * dist;
        const targetZ = player.z + Math.cos(menuOrbitRef.current) * dist;
        camera.position.lerp(new THREE.Vector3(targetX, 3.8, targetZ), 0.08);
        camera.lookAt(player.x, 0.72, player.z);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 54, 0.1);
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'cockpit') {
        camera.position.set(player.x + fx * 0.02 + sx * 0.18, 1.02 + sy * 0.18, player.z + fz * 0.02);
        camera.lookAt(player.x + fx * 22, 0.72, player.z + fz * 22);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 66 + (speedKmh / 340) * 19 + (player.boosting ? 8 : 0), 0.1);
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'wing') {
        camera.position.set(player.x + fx * 2.15 + sx * 0.22, 0.52 + sy * 0.2, player.z + fz * 2.15);
        camera.lookAt(player.x + fx * 28, 0.45, player.z + fz * 28);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 72 + (speedKmh / 340) * 18 + (player.boosting ? 10 : 0), 0.1);
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'helmet') {
        camera.position.set(player.x - fx * 0.12 + sx * 0.2, 1.24 + sy * 0.18, player.z - fz * 0.12);
        camera.lookAt(player.x + fx * 24, 0.78, player.z + fz * 24);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 62 + (speedKmh / 340) * 16 + (player.boosting ? 7 : 0), 0.1);
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'tv') {
        const sweep = state.clock.elapsedTime * 0.35;
        const tx = player.x + Math.cos(sweep) * 16 - fx * 6;
        const tz = player.z + Math.sin(sweep) * 16 - fz * 6;
        camPos.current.lerp(new THREE.Vector3(tx, 9.5, tz), Math.min(1, dt * 4.5));
        camera.position.copy(camPos.current);
        camLook.current.lerp(new THREE.Vector3(player.x, 0.9, player.z), Math.min(1, dt * 8));
        camera.lookAt(camLook.current);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 48, 0.08);
        pCam.updateProjectionMatrix();
      } else {
        const backDist = 7.4 + (player.boosting ? 1.25 : 0);
        const desiredX = player.x - fx * backDist;
        const desiredZ = player.z - fz * backDist;
        camPos.current.lerp(new THREE.Vector3(desiredX, 3.15, desiredZ), Math.min(1, dt * 11));
        camera.position.set(camPos.current.x + sx, camPos.current.y + sy, camPos.current.z);
        camLook.current.lerp(new THREE.Vector3(player.x + fx * 8, 0.88, player.z + fz * 8), Math.min(1, dt * 14));
        camera.lookAt(camLook.current);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 58 + (speedKmh / 340) * 17 + (player.boosting ? 9 : 0), 0.1);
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
          countdown: phase === 'countdown' ? Math.max(0, Math.ceil(countdownRef.current)) : 0,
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
          tireTemp: player.tireTemp,
          damage: player.damage,
          tireCompound: player.tireCompound,
          onKerb: player.onKerb,
          inPitZone: player.inPitZone,
          offTrack: player.offTrack,
          wrongWay: latestWrongWay,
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
          quality,
          customGlbName,
          minimapDots: cars.map((c) => {
            const p = track.worldToMinimap(c.x, c.z);
            return { x: p.x, y: p.y, color: c.livery.primary, isPlayer: c.isPlayer };
          }),
          standings,
        });
      }
    } else {
      racingAudio.updateEngine(0, 0, false, 0, false, false);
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
  const shadowSize = quality === 'ultra' ? 2048 : quality === 'medium' ? 1024 : 512;

  return (
    <>
      <color attach="background" args={[bgColor]} />
      <fog
        attach="fog"
        args={[fogColor, isWet || isNight ? 75 : 165, isWet || isNight ? 340 : 620]}
      />

      <hemisphereLight
        args={[
          isNight ? '#38bdf8' : isSunset ? '#fed7aa' : isWet ? '#94a3b8' : '#dbeafe',
          isNight ? '#0f172a' : isWet ? '#1e293b' : '#3f6212',
          isNight ? 0.65 : isWet ? 1.15 : 0.95,
        ]}
      />
      <directionalLight
        position={isSunset ? [-120, 48, 90] : [90, 140, 60]}
        color={isNight ? '#bfdbfe' : isSunset ? '#fdba74' : '#ffffff'}
        intensity={isNight ? 0.75 : isWet ? 1.2 : isSunset ? 1.8 : 2.25}
        castShadow={quality !== 'low'}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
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
          tireCompound={car.tireCompound}
          paintFinish={car.isPlayer ? paintFinish : 'gloss'}
          customGlbUrl={car.isPlayer ? customGlbUrl : null}
          ref={(el) => {
            carHandles.current[idx] = el;
          }}
        />
      ))}
    </>
  );
}
