import {
  HALF_TRACK,
  TOTAL_SAMPLES,
  TrackData,
  WALL_OFFSET,
} from './track';
import {
  CarState,
  Difficulty,
  InputState,
  Livery,
  LIVERIES,
  RaceMode,
  TIRE_SPECS,
  TireCompound,
  WeatherMode,
} from './store';
import { CarSetup } from './career';

// Heading convention: forward = (sin(h), 0, -cos(h))
// Increasing h turns RIGHT (+X), decreasing h turns LEFT (-X)
export function forwardFromHeading(heading: number): [number, number] {
  return [Math.sin(heading), -Math.cos(heading)];
}

export function headingFromTangent(tx: number, tz: number): number {
  return Math.atan2(tx, -tz);
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + normalizeAngle(b - a) * t);
}

const DIFFICULTY_MULT: Record<Difficulty, number> = {
  easy: 0.86,
  medium: 0.96,
  hard: 1.05,
  expert: 1.13,
};

export function createInitialCars(
  track: TrackData,
  playerLivery: Livery,
  difficulty: Difficulty,
  playerCompound: TireCompound,
  raceMode: RaceMode = 'quick'
): CarState[] {
  const aiLiveries = LIVERIES.filter((l) => l.id !== playerLivery.id);
  const diffMult = DIFFICULTY_MULT[difficulty];

  const isSolo = raceMode === 'timetrial' || raceMode === 'practice';
  // Scaled indices for 600-sample spline (~1.5m per sample -> 8 samples = 12m grid spacing)
  const allSlots = [
    { name: 'YOU', isPlayer: true, livery: playerLivery, idxOffset: -7, lane: -3.2, pace: 1, tire: playerCompound },
    { name: 'V. ROSSI', isPlayer: false, livery: aiLiveries[0], idxOffset: -4, lane: 3.2, pace: 0.98 * diffMult, tire: 'soft' as TireCompound },
    { name: 'L. KANE', isPlayer: false, livery: aiLiveries[1], idxOffset: -10, lane: 3.2, pace: 0.94 * diffMult, tire: 'medium' as TireCompound },
    { name: 'S. ITO', isPlayer: false, livery: aiLiveries[2], idxOffset: -13, lane: -3.2, pace: 0.91 * diffMult, tire: 'medium' as TireCompound },
    { name: 'M. SILVA', isPlayer: false, livery: aiLiveries[3], idxOffset: -16, lane: 3.2, pace: 0.88 * diffMult, tire: 'hard' as TireCompound },
    { name: 'A. VANCE', isPlayer: false, livery: aiLiveries[4], idxOffset: -19, lane: -3.2, pace: 0.84 * diffMult, tire: 'hard' as TireCompound },
  ];
  const gridSlots = isSolo ? [allSlots[0]] : allSlots;

  return gridSlots.map((slot, i) => {
    const idx = (slot.idxOffset + TOTAL_SAMPLES) % TOTAL_SAMPLES;
    const sample = track.samples[idx];
    const x = sample.position.x + sample.right.x * slot.lane;
    const y = sample.position.y;
    const z = sample.position.z + sample.right.z * slot.lane;
    const heading = headingFromTangent(sample.tangent.x, sample.tangent.z);
    const pitch = -sample.slope;
    const roll = sample.banking;

    return {
      id: slot.isPlayer ? 'player' : `ai-${i}`,
      name: slot.name,
      isPlayer: slot.isPlayer,
      livery: slot.livery,
      x,
      y,
      z,
      heading,
      speed: 0,
      vx: 0,
      vz: 0,
      smoothSteer: 0,
      steerAngle: 0,
      roll,
      pitch,
      suspOffset: 0,
      suspVel: 0,
      wheelSpin: 0,
      prevX: x,
      prevY: y,
      prevZ: z,
      prevHeading: heading,
      prevRoll: roll,
      prevPitch: pitch,
      prevSteerAngle: 0,
      prevWheelSpin: 0,
      prevSuspOffset: 0,
      renderX: x,
      renderY: y,
      renderZ: z,
      renderHeading: heading,
      trackIndex: idx,
      lateral: slot.lane,
      lap: 1,
      maxProgressInLap: 0,
      totalProgress: slot.idxOffset / TOTAL_SAMPLES,
      lapStartTime: 0,
      bestLapMs: Infinity,
      finished: false,
      finishTimeMs: 0,
      boost: 100,
      boosting: false,
      slipstreaming: false,
      offTrack: false,
      onKerb: false,
      inPitZone: false,
      braking: false,
      slipAmount: 0,
      tireWear: 100,
      tireTemp: 76,
      damage: 0,
      tireCompound: slot.tire,
      currentSector: 0,
      sectorStartTime: 0,
      lastSectorColor: 'none',
      lastSectorMs: 0,
      sectorBestMs: [Infinity, Infinity, Infinity],
      aiLaneOffset: slot.lane,
      aiPace: slot.pace,
    };
  });
}

export function getGearAndRpm(speedKmh: number): { gear: number; rpmRatio: number } {
  const s = Math.max(0, speedKmh);
  const ranges = [0, 54, 96, 138, 178, 218, 258, 298, 360];
  let gear = 1;
  for (let g = 1; g <= 8; g++) {
    if (s >= ranges[g - 1]) gear = g;
  }
  const low = gear === 1 ? 0 : ranges[gear - 1] * 0.78;
  const high = ranges[gear];
  const rpmRatio = Math.min(1, Math.max(0.18, (s - low) / Math.max(20, high - low)));
  return { gear, rpmRatio };
}

export interface StepResult {
  lapCompleted: boolean;
  raceFinished: boolean;
  wrongWay: boolean;
  impactStrength: number;
  damagedThisTick: boolean;
  gearShiftedUp: boolean;
  onKerb: boolean;
}

const overallBestSector: [number, number, number] = [Infinity, Infinity, Infinity];
export function resetOverallSectors() {
  overallBestSector[0] = Infinity;
  overallBestSector[1] = Infinity;
  overallBestSector[2] = Infinity;
}

export function stepCars(
  cars: CarState[],
  track: TrackData,
  input: InputState,
  dt: number,
  raceTimeMs: number,
  canMove: boolean,
  weather: WeatherMode,
  difficulty: Difficulty,
  totalLaps: number,
  setup?: CarSetup
): StepResult {
  const clampedDt = Math.min(dt, 0.05);
  const isWet = weather === 'wet';
  const setupDf = (setup?.downforce ?? 55) / 100;
  const setupSteer = setup?.steeringSensitivity ?? 1.0;
  const setupBrake = 0.88 + ((setup?.brakeBias ?? 55) / 100) * 0.24;

  let lapCompleted = false;
  let raceFinished = false;
  let wrongWay = false;
  let impactStrength = 0;
  let damagedThisTick = false;
  let gearShiftedUp = false;
  let playerOnKerb = false;

  // 1. Snapshot exact previous-tick state on ALL cars for sub-frame interpolation
  for (const car of cars) {
    car.prevX = car.x;
    car.prevY = car.y;
    car.prevZ = car.z;
    car.prevHeading = car.heading;
    car.prevRoll = car.roll;
    car.prevPitch = car.pitch;
    car.prevSteerAngle = car.steerAngle;
    car.prevWheelSpin = car.wheelSpin;
    car.prevSuspOffset = car.suspOffset;
  }

  for (const car of cars) {
    if (!canMove) {
      car.braking = true;
      car.slipAmount = 0;
      car.onKerb = false;
      continue;
    }

    const prevGear = car.isPlayer ? getGearAndRpm(car.speed * 3.6).gear : 0;

    let throttle = 0;
    let brake = 0;
    let rawSteerTarget = 0;
    let wantsBoost = false;

    if (car.isPlayer && !car.finished) {
      throttle = input.throttle || setup?.autoGas ? 1 : 0;
      brake = input.brake ? 1 : 0;
      const digitalSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const rawSteer = digitalSteer !== 0 ? digitalSteer : input.gyroSteer;
      rawSteerTarget = Math.max(-1, Math.min(1, rawSteer * setupSteer));
      wantsBoost = input.boost;
    } else {
      const lookAheadSteps = Math.max(11, Math.min(24, Math.round(car.speed * 0.25)));
      const targetIdx = (car.trackIndex + lookAheadSteps) % TOTAL_SAMPLES;
      const farIdx = (car.trackIndex + 34) % TOTAL_SAMPLES;
      const targetSample = track.samples[targetIdx];
      const farSample = track.samples[farIdx];

      const apexBias = Math.max(-4.8, Math.min(4.8, targetSample.curvature * 74));

      let avoidOffset = 0;
      for (const other of cars) {
        if (other.id === car.id) continue;
        const dIdx = (other.trackIndex - car.trackIndex + TOTAL_SAMPLES) % TOTAL_SAMPLES;
        if (dIdx > 0 && dIdx < 16) {
          const latDiff = other.lateral - car.lateral;
          if (Math.abs(latDiff) < 3.4) {
            avoidOffset = other.lateral > 0 ? -4.2 : 4.2;
          }
        }
      }

      const desiredLat =
        avoidOffset !== 0
          ? avoidOffset
          : Math.max(-5.1, Math.min(5.1, apexBias + car.aiLaneOffset * 0.24));
      const tx = targetSample.position.x + targetSample.right.x * desiredLat;
      const tz = targetSample.position.z + targetSample.right.z * desiredLat;

      const desiredHeading = Math.atan2(tx - car.x, -(tz - car.z));
      const angleError = normalizeAngle(desiredHeading - car.heading);
      rawSteerTarget = Math.max(-1, Math.min(1, angleError * 2.65));

      const curveSeverity =
        Math.abs(targetSample.curvature) + Math.abs(farSample.curvature) * 1.2;
      const gripPenalty = isWet ? 0.87 : 1.0;
      const baseTop = (car.finished ? 44 : 84.5) * car.aiPace * gripPenalty;
      const cornerSpeed = Math.max(26, baseTop - curveSeverity * (isWet ? 195 : 155));

      if (car.speed < cornerSpeed) {
        throttle = 1.0;
      } else {
        brake = 0.62;
      }

      if (
        !car.finished &&
        difficulty !== 'easy' &&
        curveSeverity < 0.018 &&
        car.speed > 45 &&
        car.boost > (difficulty === 'expert' ? 18 : difficulty === 'hard' ? 32 : 52)
      ) {
        wantsBoost = true;
      }
    }

    // Progressive analog steering filter (eliminates abrupt digital button jerk!)
    const steerFilterRate = rawSteerTarget === 0 ? 18.0 : 12.5;
    car.smoothSteer +=
      (rawSteerTarget - car.smoothSteer) * (1 - Math.exp(-steerFilterRate * clampedDt));
    const steerInput = car.smoothSteer;

    // Tire compound grip, temperature curve, aero damage & speed-squared downforce
    const tireSpec = TIRE_SPECS[car.tireCompound];
    const wearGripFactor = 0.74 + 0.26 * (car.tireWear / 100);
    const tempGrip =
      car.tireTemp < 78 ? 0.94 + (car.tireTemp / 78) * 0.06 : car.tireTemp > 112 ? 0.92 : 1.03;
    const damageFactor = 1 - (car.damage / 100) * 0.16;
    const downforceBonus =
      1 +
      Math.min(
        0.5,
        ((car.speed * car.speed) / 13500) * (car.isPlayer ? 0.75 + setupDf * 0.55 : 1.0)
      );
    const totalTireGrip = tireSpec.grip * wearGripFactor * tempGrip * downforceBonus;

    // Slipstream / drafting detection
    let inSlipstream = false;
    if (car.speed > 28) {
      for (const other of cars) {
        if (other.id === car.id) continue;
        const dIdx = (other.trackIndex - car.trackIndex + TOTAL_SAMPLES) % TOTAL_SAMPLES;
        if (dIdx > 1 && dIdx < 17 && Math.abs(other.lateral - car.lateral) < 3.0) {
          inSlipstream = true;
          break;
        }
      }
    }
    car.slipstreaming = inSlipstream;

    // ERS / DRS Boost
    if (wantsBoost && car.boost > 4 && car.speed > 10) {
      car.boosting = true;
      car.boost = Math.max(0, car.boost - 28 * clampedDt);
    } else {
      car.boosting = false;
      const recharge = car.offTrack ? 4 : inSlipstream ? 18 : 10;
      car.boost = Math.min(100, car.boost + recharge * clampedDt);
    }

    // Longitudinal acceleration & progressive braking
    const slipstreamBonus = inSlipstream ? 1.065 : 1.0;
    const maxSpeed = car.offTrack
      ? 32
      : (car.boosting ? 101 : 89) *
        slipstreamBonus *
        damageFactor *
        (car.isPlayer ? 1.03 - setupDf * 0.05 : 1.0) *
        (isWet ? 0.94 : 1.0) *
        (0.94 + 0.06 * wearGripFactor);
    const accelBase = car.boosting ? 44.5 : 32;
    const accel =
      accelBase *
      damageFactor *
      (isWet ? 0.88 : 1.0) *
      (0.9 + 0.1 * totalTireGrip) *
      (1 - 0.3 * Math.min(1, Math.max(0, car.speed) / 100));
    const brakeDecel = (isWet ? 35 : 50) * totalTireGrip * (car.isPlayer ? setupBrake : 1.0);
    const drag = car.offTrack ? 0.62 : 0.08;

    car.braking = brake > 0.1 && car.speed > 2;

    const prevSpeed = car.speed;
    if (throttle > 0) {
      car.speed += throttle * accel * clampedDt;
    }
    if (brake > 0) {
      if (car.speed > 0.5) {
        car.speed -= brake * brakeDecel * clampedDt;
      } else {
        car.speed -= brake * 18 * clampedDt;
      }
    }

    car.speed -= car.speed * drag * clampedDt;
    if (throttle === 0 && brake === 0) {
      car.speed *= Math.exp(-0.5 * clampedDt);
    }
    if (car.speed > maxSpeed) {
      car.speed += (maxSpeed - car.speed) * (1 - Math.exp(-3.4 * clampedDt));
    }
    if (car.speed < -16) car.speed = -16;

    // Speed-dependent progressive steering sensitivity (stable at 320 km/h, agile in hairpins)
    const lowSpeedEngagement = Math.min(1, Math.abs(car.speed) / 6.5);
    const highSpeedStability = 1 / (1 + Math.pow(Math.abs(car.speed) / 76, 1.25));
    const steerRate = (isWet ? 2.45 : 2.85) * (0.42 + 0.58 * highSpeedStability);

    const targetWheelSteer = -steerInput * (0.24 + 0.2 * highSpeedStability);
    car.steerAngle +=
      (targetWheelSteer - car.steerAngle) * (1 - Math.exp(-16 * clampedDt));

    const dirSign = car.speed >= 0 ? 1 : -1;
    car.heading = normalizeAngle(
      car.heading + steerInput * steerRate * lowSpeedEngagement * dirSign * clampedDt
    );

    const [fx, fz] = forwardFromHeading(car.heading);
    const targetVx = fx * car.speed;
    const targetVz = fz * car.speed;

    // Frame-rate-independent exponential tire lateral grip
    const grip = (car.offTrack ? 3.2 : isWet ? 5.2 : 12.0) * totalTireGrip;
    const gripBlend = 1 - Math.exp(-grip * clampedDt);
    car.vx += (targetVx - car.vx) * gripBlend;
    car.vz += (targetVz - car.vz) * gripBlend;

    car.x += car.vx * clampedDt;
    car.z += car.vz * clampedDt;
    car.wheelSpin += (car.speed / 0.36) * clampedDt;

    // Continuous segment-interpolated track projection (zero discrete polygon snapping!)
    const prevIdx = car.trackIndex;
    const closest = track.findClosest(car.x, car.z, prevIdx);
    car.trackIndex = closest.index;
    car.lateral = closest.lateral;
    const absLat = Math.abs(closest.lateral);
    car.offTrack = absLat > HALF_TRACK + 0.15;
    car.onKerb =
      Math.abs(closest.curvature) > 0.008 &&
      absLat > HALF_TRACK - 0.55 &&
      absLat < HALF_TRACK + 1.15;

    // Smooth vertical road contact + critically damped suspension
    car.y += (closest.pointY - car.y) * (1 - Math.exp(-28 * clampedDt));
    const kerbRipple =
      car.onKerb && Math.abs(car.speed) > 8
        ? Math.sin(closest.s * 3.8) * 0.015 * Math.min(1, Math.abs(car.speed) / 35)
        : 0;
    const suspForce = (kerbRipple - car.suspOffset) * 210 - car.suspVel * 26;
    car.suspVel += suspForce * clampedDt;
    car.suspOffset = Math.max(-0.04, Math.min(0.04, car.suspOffset + car.suspVel * clampedDt));

    // Smooth chassis roll (cornering G + track banking) and pitch (road slope + weight transfer)
    const cornerRoll = steerInput * Math.min(1, Math.abs(car.speed) / 48) * 0.075;
    const targetRoll = cornerRoll + closest.banking * 0.6;
    car.roll += (targetRoll - car.roll) * (1 - Math.exp(-11 * clampedDt));

    const longAccel = (car.speed - prevSpeed) / Math.max(0.001, clampedDt);
    const weightPitch = Math.max(-0.038, Math.min(0.032, longAccel * 0.0011));
    const targetPitch = -closest.slope + weightPitch;
    car.pitch += (targetPitch - car.pitch) * (1 - Math.exp(-13 * clampedDt));

    // Slip & Tire Wear
    const lateralSlip = Math.hypot(car.vx - targetVx, car.vz - targetVz);
    const cornerLoad = Math.abs(steerInput) * Math.min(1, Math.abs(car.speed) / 55);
    const brakeSlip = car.braking && car.speed > 20 ? 0.8 : 0;
    const offTrackDust = car.offTrack && Math.abs(car.speed) > 10 ? 0.88 : 0;
    car.slipAmount = Math.min(
      1,
      Math.max(lateralSlip / 8.0, cornerLoad * (isWet ? 0.92 : 0.68), brakeSlip, offTrackDust)
    );

    if (!car.finished && Math.abs(car.speed) > 12) {
      const wearDelta = (0.32 + car.slipAmount * 0.8) * tireSpec.wearRate * clampedDt;
      car.tireWear = Math.max(12, car.tireWear - wearDelta);
      const targetTemp = (isWet ? 76 : 92) + car.slipAmount * 26;
      car.tireTemp += (targetTemp - car.tireTemp) * (1 - Math.exp(-0.35 * clampedDt));
      if (!car.isPlayer && car.tireWear <= 20) {
        car.tireWear = 100;
        car.tireTemp = 82;
      }
    }

    // Pit lane service zone
    car.inPitZone =
      closest.index > 8 && closest.index < 46 && closest.lateral > HALF_TRACK - 1.5;
    if (car.inPitZone && Math.abs(car.speed) < 38) {
      car.tireWear = Math.min(100, car.tireWear + 38 * clampedDt);
      car.boost = Math.min(100, car.boost + 42 * clampedDt);
      car.damage = Math.max(0, car.damage - 35 * clampedDt);
      car.tireTemp = 85;
    }

    if (car.isPlayer) {
      playerOnKerb = car.onKerb && Math.abs(car.speed) > 14;
      const newGear = getGearAndRpm(car.speed * 3.6).gear;
      if (newGear > prevGear && car.speed > 18) gearShiftedUp = true;
    }

    // Smooth tangent-sliding barrier containment (no jagged wall bounce!)
    const maxWallLat = WALL_OFFSET - 1.15;
    if (absLat > maxWallLat) {
      const sign = Math.sign(closest.lateral);
      const clampedLat = sign * maxWallLat;
      car.x = closest.pointX + closest.rightX * clampedLat;
      car.z = closest.pointZ + closest.rightZ * clampedLat;

      // Project velocity smoothly along barrier tangent
      const normalSpeed = car.vx * closest.rightX + car.vz * closest.rightZ;
      if (normalSpeed * sign > 0) {
        car.vx -= closest.rightX * normalSpeed;
        car.vz -= closest.rightZ * normalSpeed;
      }
      if (car.isPlayer && Math.abs(normalSpeed) > 3.5) {
        const hit = Math.min(1, Math.abs(normalSpeed) / 22);
        impactStrength = Math.max(impactStrength, hit);
        car.damage = Math.min(100, car.damage + hit * 8.5);
        damagedThisTick = true;
      }
      car.speed *= 1 - Math.min(0.18, Math.abs(normalSpeed) * 0.015);
      car.lateral = clampedLat;
      // Gently align heading away from wall
      const wallHeading = headingFromTangent(closest.tangentX, closest.tangentZ);
      car.heading = lerpAngle(car.heading, wallHeading, 1 - Math.exp(-5.5 * clampedDt));
    }

    if (car.isPlayer) {
      const dot = fx * closest.tangentX + fz * closest.tangentZ;
      wrongWay = car.speed > 5 && dot < -0.35;
    }

    // Sector split timing (S1 / S2 / S3)
    const currentT = closest.t;
    const newSector = Math.min(2, Math.floor(currentT * 3));
    if (newSector !== car.currentSector && currentT > 0.08) {
      const finishedSec = car.currentSector;
      const secMs = raceTimeMs - car.sectorStartTime;
      if (secMs > 3000) {
        car.lastSectorMs = secMs;
        if (secMs < overallBestSector[finishedSec]) {
          overallBestSector[finishedSec] = secMs;
          car.lastSectorColor = 'purple';
        } else if (secMs < car.sectorBestMs[finishedSec]) {
          car.lastSectorColor = 'green';
        } else {
          car.lastSectorColor = 'yellow';
        }
        if (secMs < car.sectorBestMs[finishedSec]) {
          car.sectorBestMs[finishedSec] = secMs;
        }
      }
      car.currentSector = newSector;
      car.sectorStartTime = raceTimeMs;
    }

    // Anti-cheat Lap counting
    if (currentT > car.maxProgressInLap && currentT - car.maxProgressInLap < 0.35) {
      car.maxProgressInLap = currentT;
    }

    if (
      prevIdx > TOTAL_SAMPLES * 0.8 &&
      closest.index < TOTAL_SAMPLES * 0.2 &&
      car.maxProgressInLap > 0.72
    ) {
      const lapDuration = raceTimeMs - car.lapStartTime;
      if (lapDuration > 4000 && lapDuration < car.bestLapMs) {
        car.bestLapMs = lapDuration;
      }
      car.lapStartTime = raceTimeMs;
      car.sectorStartTime = raceTimeMs;
      car.currentSector = 0;
      car.maxProgressInLap = currentT;
      if (car.lap < totalLaps) {
        car.lap += 1;
        if (car.isPlayer) lapCompleted = true;
      } else if (!car.finished) {
        car.finished = true;
        car.finishTimeMs = raceTimeMs;
        if (car.isPlayer) raceFinished = true;
      }
    }

    let adjustedT = currentT;
    if (car.lap === 1 && car.maxProgressInLap < 0.2 && currentT > 0.8) {
      adjustedT = currentT - 1;
    }
    car.totalProgress = car.finished
      ? totalLaps + 1 + 1 / Math.max(1, car.finishTimeMs)
      : car.lap - 1 + adjustedT;
  }

  // Smooth damped car-to-car collision separation & momentum transfer
  const minDist = 2.65;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 0.0001 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const relVx = b.vx - a.vx;
        const relVz = b.vz - a.vz;
        const sepSpeed = relVx * nx + relVz * nz;
        if (sepSpeed < 0) {
          const impulse = sepSpeed * 0.45;
          a.vx += nx * impulse;
          a.vz += nz * impulse;
          b.vx -= nx * impulse;
          b.vz -= nz * impulse;
          a.speed *= 0.97;
          b.speed *= 0.97;
          if (a.isPlayer || b.isPlayer) {
            const hit = Math.min(0.6, Math.abs(sepSpeed) / 25);
            impactStrength = Math.max(impactStrength, hit);
            if (hit > 0.22) damagedThisTick = true;
          }
        }
      }
    }
  }

  return {
    lapCompleted,
    raceFinished,
    wrongWay,
    impactStrength,
    damagedThisTick,
    gearShiftedUp,
    onKerb: playerOnKerb,
  };
}
