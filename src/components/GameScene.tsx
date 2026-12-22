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
  lerpAngle,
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
  const impactVibRef = useRef(0);
  const damageFlashTimerRef = useRef(0);
  const menuOrbitRef = useRef(0);
  const wrongWayRef = useRef(false);

  // Zero-jitter camera state anchored directly to interpolated car coordinates
  const camYawRef = useRef(0);
  const camDistRef = useRef(7.2);
  const camHeightRef = useRef(2.85);
  const camInitializedRef = useRef(false);
  const scratchVec = useRef(new THREE.Vector3());
  const tvPosRef = useRef(new THREE.Vector3(0, 9, 12));
  const tvLookRef = useRef(new THREE.Vector3(0, 1, 0));

  useEffect(() => {
    resetOverallSectors();
    const initial = createInitialCars(track, playerLivery, difficulty, tireCompound, raceMode);
    carsRef.current = initial;
    raceTimeRef.current = 0;
    physicsAccumRef.current = 0;
    countdownRef.current = 3.2;
    lastBeepRef.current = 4;
    impactVibRef.current = 0;
    damageFlashTimerRef.current = 0;
    topSpeedRef.current = 0;
    reportedFinishRef.current = false;
    wrongWayRef.current = false;
    if (initial[0]) {
      camYawRef.current = initial[0].heading;
      camInitializedRef.current = true;
    }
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

      // 60 Hz fixed-timestep simulation (cap max steps per frame at 4 to prevent spiral-of-death)
      physicsAccumRef.current = Math.min(physicsAccumRef.current + dt, FIXED_DT * 4);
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
        wrongWayRef.current = res.wrongWay;
        if (res.lapCompleted) racingAudio.playLapChime();
        if (res.gearShiftedUp && phase === 'racing') racingAudio.playGearShift();
        if (res.damagedThisTick) {
          damageFlashTimerRef.current = 2.6;
        }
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
          impactVibRef.current = Math.max(impactVibRef.current, res.impactStrength * 0.065);
        }
      }

      impactVibRef.current = Math.max(0, impactVibRef.current - dt * 0.18);
      damageFlashTimerRef.current = Math.max(0, damageFlashTimerRef.current - dt);

      // Sub-frame interpolation factor [0..1] eliminates 100% of temporal physics-vs-render jitter!
      const alpha = THREE.MathUtils.clamp(physicsAccumRef.current / FIXED_DT, 0, 1);

      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        const rx = c.prevX + (c.x - c.prevX) * alpha;
        const ry = c.prevY + (c.y - c.prevY) * alpha;
        const rz = c.prevZ + (c.z - c.prevZ) * alpha;
        const rHeading = lerpAngle(c.prevHeading, c.heading, alpha);
        const rRoll = c.prevRoll + (c.roll - c.prevRoll) * alpha;
        const rPitch = c.prevPitch + (c.pitch - c.prevPitch) * alpha;
        const rSusp = c.prevSuspOffset + (c.suspOffset - c.prevSuspOffset) * alpha;
        const rSteer = c.prevSteerAngle + (c.steerAngle - c.prevSteerAngle) * alpha;
        const rSpin = c.prevWheelSpin + (c.wheelSpin - c.prevWheelSpin) * alpha;

        c.renderX = rx;
        c.renderY = ry;
        c.renderZ = rz;
        c.renderHeading = rHeading;

        const handle = carHandles.current[i];
        if (handle) {
          handle.sync(
            rx,
            ry,
            rz,
            rHeading,
            rRoll,
            rPitch,
            rSusp,
            rSteer,
            rSpin,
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

      // Zero-jitter camera system anchored directly to player's interpolated (renderX, renderY, renderZ, renderHeading)
      const px = player.renderX;
      const py = player.renderY;
      const pz = player.renderZ;
      const pHeading = player.renderHeading;
      const [fx, fz] = forwardFromHeading(pHeading);
      const pCam = camera as THREE.PerspectiveCamera;

      // Subtle intentional harmonic vibration ONLY on impacts or fast kerb riding (never random white noise!)
      const kerbAmp = player.onKerb && speedKmh > 45 ? 0.008 : 0;
      const vibAmp = impactVibRef.current + kerbAmp;
      const vibY = vibAmp > 0 ? Math.sin(state.clock.elapsedTime * 52) * vibAmp : 0;
      const vibX = vibAmp > 0 ? Math.cos(state.clock.elapsedTime * 39) * vibAmp * 0.5 : 0;

      if (!camInitializedRef.current) {
        camYawRef.current = pHeading;
        camInitializedRef.current = true;
      }

      if (phase === 'menu') {
        menuOrbitRef.current += dt * 0.24;
        const dist = 9.6;
        scratchVec.current.set(
          px + Math.sin(menuOrbitRef.current) * dist,
          py + 3.2,
          pz + Math.cos(menuOrbitRef.current) * dist
        );
        camera.position.lerp(scratchVec.current, 1 - Math.exp(-5 * dt));
        camera.lookAt(px, py + 0.68, pz);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 52, 1 - Math.exp(-6 * dt));
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'cockpit') {
        camera.position.set(px + fx * 0.02 + vibX * 0.4, py + 1.0 + vibY * 0.6, pz + fz * 0.02);
        camera.lookAt(px + fx * 24, py + 0.72 - player.pitch * 18, pz + fz * 24);
        const targetFov = 64 + (speedKmh / 350) * 16 + (player.boosting ? 6 : 0);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, targetFov, 1 - Math.exp(-8 * dt));
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'wing') {
        camera.position.set(px + fx * 2.1, py + 0.48 + vibY * 0.5, pz + fz * 2.1);
        camera.lookAt(px + fx * 30, py + 0.44 - player.pitch * 22, pz + fz * 30);
        const targetFov = 70 + (speedKmh / 350) * 16 + (player.boosting ? 8 : 0);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, targetFov, 1 - Math.exp(-8 * dt));
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'helmet') {
        camera.position.set(px - fx * 0.14 + vibX * 0.4, py + 1.22 + vibY * 0.6, pz - fz * 0.14);
        camera.lookAt(px + fx * 24, py + 0.78 - player.pitch * 16, pz + fz * 24);
        const targetFov = 60 + (speedKmh / 350) * 15 + (player.boosting ? 6 : 0);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, targetFov, 1 - Math.exp(-8 * dt));
        pCam.updateProjectionMatrix();
      } else if (cameraMode === 'tv') {
        const sweep = state.clock.elapsedTime * 0.3;
        scratchVec.current.set(px + Math.cos(sweep) * 17 - fx * 6, py + 9.2, pz + Math.sin(sweep) * 17 - fz * 6);
        tvPosRef.current.lerp(scratchVec.current, 1 - Math.exp(-4.5 * dt));
        camera.position.copy(tvPosRef.current);
        scratchVec.current.set(px, py + 0.85, pz);
        tvLookRef.current.lerp(scratchVec.current, 1 - Math.exp(-9 * dt));
        camera.lookAt(tvLookRef.current);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, 47, 1 - Math.exp(-6 * dt));
        pCam.updateProjectionMatrix();
      } else {
        // Refined Chase & Low-Chase Camera: locked radial distance around interpolated car position!
        const isLow = cameraMode === 'low';
        const yawSmooth = 1 - Math.exp(-8.5 * dt);
        camYawRef.current = lerpAngle(camYawRef.current, pHeading, yawSmooth);

        const targetDist = (isLow ? 5.6 : 7.0) + (speedKmh / 340) * 0.55 + (player.boosting ? 0.45 : 0);
        const targetHeight = isLow ? 1.85 : 2.75;
        const offsetSmooth = 1 - Math.exp(-10 * dt);
        camDistRef.current += (targetDist - camDistRef.current) * offsetSmooth;
        camHeightRef.current += (targetHeight - camHeightRef.current) * offsetSmooth;

        const [cfx, cfz] = forwardFromHeading(camYawRef.current);
        const crx = -cfz;
        const crz = cfx;

        camera.position.set(
          px - cfx * camDistRef.current + crx * vibX,
          py + camHeightRef.current + vibY,
          pz - cfz * camDistRef.current + crz * vibX
        );
        camera.lookAt(
          px + fx * (isLow ? 7.5 : 6.0),
          py + (isLow ? 0.72 : 0.86),
          pz + fz * (isLow ? 7.5 : 6.0)
        );

        const baseFov = isLow ? 61 : 56;
        const targetFov = baseFov + (speedKmh / 350) * 14 + (player.boosting ? 6 : 0);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, targetFov, 1 - Math.exp(-7.5 * dt));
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
          drsAvailable: player.boost > 12 && speedKmh > 65,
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
          damageFlash: damageFlashTimerRef.current > 0,
          tireCompound: player.tireCompound,
          onKerb: player.onKerb,
          inPitZone: player.inPitZone,
          offTrack: player.offTrack,
          wrongWay: wrongWayRef.current,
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
            const p = track.worldToMinimap(c.renderX, c.renderZ);
            return { x: p.x, y: p.y, color: c.livery.primary, isPlayer: c.isPlayer };
          }),
          standings,
        });
      }
    } else {
      racingAudio.updateEngine(0, 0, false, 0, false, false);
    }
  });

  const fogColor = isNight
    ? '#0f172a'
    : isWet
      ? '#64748b'
      : isSunset
        ? '#f97316'
        : '#bfd9f5';
  const shadowSize = quality === 'ultra' ? 2048 : quality === 'medium' ? 1024 : 512;
  const activeCountdownLights =
    phase === 'countdown' ? Math.max(0, Math.ceil(countdownRef.current)) : -1;

  return (
    <>
      <color attach="background" args={[fogColor]} />
      <fog
        attach="fog"
        args={[fogColor, isWet || isNight ? 85 : 190, isWet || isNight ? 420 : 760]}
      />

      <hemisphereLight
        args={[
          isNight ? '#38bdf8' : isSunset ? '#fed7aa' : isWet ? '#94a3b8' : '#e0f2fe',
          isNight ? '#0f172a' : isWet ? '#1e293b' : '#365314',
          isNight ? 0.65 : isWet ? 1.15 : 0.95,
        ]}
      />
      <directionalLight
        position={isSunset ? [-130, 52, 95] : [95, 145, 65]}
        color={isNight ? '#bfdbfe' : isSunset ? '#fdba74' : '#fffbeb'}
        intensity={isNight ? 0.78 : isWet ? 1.25 : isSunset ? 1.9 : 2.35}
        castShadow={quality !== 'low'}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-bias={-0.0004}
        shadow-camera-left={-180}
        shadow-camera-right={180}
        shadow-camera-top={180}
        shadow-camera-bottom={-180}
        shadow-camera-near={20}
        shadow-camera-far={440}
      />

      <TrackScene
        track={track}
        weather={weather}
        timeOfDay={timeOfDay}
        quality={quality}
        countdownLights={activeCountdownLights}
      />
      <TrackEffects
        carsRef={carsRef}
        weather={weather}
        quality={quality}
        resetToken={resetToken}
      />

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
