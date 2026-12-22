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
// Therefore: increasing h turns RIGHT (+X), decreasing h turns LEFT (-X)!
export function forwardFromHeading(heading: number): [number, number] {
  return [Math.sin(heading), -Math.cos(heading)];
}

export function headingFromTangent(tx: number, tz: number): number {
  return Math.atan2(tx, -tz);
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const DIFFICULTY_MULT: Record<Difficulty, number> = {
  easy: 0.86,
  medium: 0.96,
  hard: 1.05,
  expert: 1.14,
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
  const allSlots = [
    { name: 'YOU', isPlayer: true, livery: playerLivery, idxOffset: -5, lane: -3.2, pace: 1, tire: playerCompound },
    { name: 'V. ROSSI', isPlayer: false, livery: aiLiveries[0], idxOffset: -3, lane: 3.2, pace: 0.98 * diffMult, tire: 'soft' as TireCompound },
    { name: 'L. KANE', isPlayer: false, livery: aiLiveries[1], idxOffset: -7, lane: 3.2, pace: 0.94 * diffMult, tire: 'medium' as TireCompound },
    { name: 'S. ITO', isPlayer: false, livery: aiLiveries[2], idxOffset: -9, lane: -3.2, pace: 0.91 * diffMult, tire: 'medium' as TireCompound },
    { name: 'M. SILVA', isPlayer: false, livery: aiLiveries[3], idxOffset: -11, lane: 3.2, pace: 0.88 * diffMult, tire: 'hard' as TireCompound },
    { name: 'A. VANCE', isPlayer: false, livery: aiLiveries[4], idxOffset: -13, lane: -3.2, pace: 0.84 * diffMult, tire: 'hard' as TireCompound },
  ];
  const gridSlots = isSolo ? [allSlots[0]] : allSlots;

  return gridSlots.map((slot, i) => {
    const idx = (slot.idxOffset + TOTAL_SAMPLES) % TOTAL_SAMPLES;
    const sample = track.samples[idx];
    const x = sample.position.x + sample.right.x * slot.lane;
    const z = sample.position.z + sample.right.z * slot.lane;
    const heading = headingFromTangent(sample.tangent.x, sample.tangent.z);

    return {
      id: slot.isPlayer ? 'player' : `ai-${i}`,
      name: slot.name,
      isPlayer: slot.isPlayer,
      livery: slot.livery,
      x,
      z,
      heading,
      speed: 0,
      vx: 0,
      vz: 0,
      steerAngle: 0,
      roll: 0,
      pitch: 0,
      wheelSpin: 0,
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
      tireTemp: 72,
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
  const ranges = [0, 52, 95, 138, 178, 218, 256, 294, 355];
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
  const setupDf = (setup?.downforce ?? 55) / 100; // 0..1
  const setupSteer = setup?.steeringSensitivity ?? 1.0;
  const setupBrake = 0.88 + ((setup?.brakeBias ?? 55) / 100) * 0.24;
  let lapCompleted = false;
  let raceFinished = false;
  let wrongWay = false;
  let impactStrength = 0;
  let gearShiftedUp = false;
  let playerOnKerb = false;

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
    // FIXED STEERING SIGN: RIGHT = +1 (increases heading -> +X), LEFT = -1 (decreases heading -> -X)
    let steerInput = 0;
    let wantsBoost = false;

    if (car.isPlayer && !car.finished) {
      throttle = input.throttle || setup?.autoGas ? 1 : 0;
      brake = input.brake ? 1 : 0;
      const digitalSteer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const rawSteer = digitalSteer !== 0 ? digitalSteer : input.gyroSteer;
      steerInput = Math.max(-1, Math.min(1, rawSteer * setupSteer));
      wantsBoost = input.boost;
    } else {
      const lookAheadSteps = Math.max(8, Math.min(16, Math.round(car.speed * 0.17)));
      const targetIdx = (car.trackIndex + lookAheadSteps) % TOTAL_SAMPLES;
      const farIdx = (car.trackIndex + 24) % TOTAL_SAMPLES;
      const targetSample = track.samples[targetIdx];
      const farSample = track.samples[farIdx];

      const apexBias = Math.max(-4.8, Math.min(4.8, targetSample.curvature * 58));

      let avoidOffset = 0;
      for (const other of cars) {
        if (other.id === car.id) continue;
        const dIdx = (other.trackIndex - car.trackIndex + TOTAL_SAMPLES) % TOTAL_SAMPLES;
        if (dIdx > 0 && dIdx < 11) {
          const latDiff = other.lateral - car.lateral;
          if (Math.abs(latDiff) < 3.5) {
            avoidOffset = other.lateral > 0 ? -4.2 : 4.2;
          }
        }
      }

      const desiredLat =
        avoidOffset !== 0
          ? avoidOffset
          : Math.max(-5.2, Math.min(5.2, apexBias + car.aiLaneOffset * 0.25));
      const tx = targetSample.position.x + targetSample.right.x * desiredLat;
      const tz = targetSample.position.z + targetSample.right.z * desiredLat;

      const desiredHeading = Math.atan2(tx - car.x, -(tz - car.z));
      const angleError = normalizeAngle(desiredHeading - car.heading);
      steerInput = Math.max(-1, Math.min(1, angleError * 2.8));

      const curveSeverity =
        Math.abs(targetSample.curvature) + Math.abs(farSample.curvature) * 1.15;
      const gripPenalty = isWet ? 0.87 : 1.0;
      const baseTop = (car.finished ? 44 : 84) * car.aiPace * gripPenalty;
      const cornerSpeed = Math.max(26, baseTop - curveSeverity * (isWet ? 148 : 118));

      if (car.speed < cornerSpeed) {
        throttle = 1.0;
      } else {
        brake = 0.65;
      }

      if (
        !car.finished &&
        difficulty !== 'easy' &&
        curveSeverity < 0.025 &&
        car.speed > 45 &&
        car.boost > (difficulty === 'expert' ? 18 : difficulty === 'hard' ? 32 : 52)
      ) {
        wantsBoost = true;
      }
    }

    // Tire compound grip, temperature curve (optimal ~85-105°C), damage penalty & aerodynamic downforce
    const tireSpec = TIRE_SPECS[car.tireCompound];
    const wearGripFactor = 0.72 + 0.28 * (car.tireWear / 100);
    const tempGrip =
      car.tireTemp < 78 ? 0.94 + (car.tireTemp / 78) * 0.06 : car.tireTemp > 112 ? 0.92 : 1.03;
    const damageFactor = 1 - (car.damage / 100) * 0.16;
    const downforceBonus =
      1 + Math.min(0.48, ((car.speed * car.speed) / 14000) * (car.isPlayer ? 0.75 + setupDf * 0.55 : 1.0));
    const totalTireGrip = tireSpec.grip * wearGripFactor * tempGrip * downforceBonus;

    // Slipstream / drafting detection (car directly ahead within 24m)
    let inSlipstream = false;
    if (car.speed > 28) {
      for (const other of cars) {
        if (other.id === car.id) continue;
        const dIdx = (other.trackIndex - car.trackIndex + TOTAL_SAMPLES) % TOTAL_SAMPLES;
        if (dIdx > 1 && dIdx < 12 && Math.abs(other.lateral - car.lateral) < 3.0) {
          inSlipstream = true;
          break;
        }
      }
    }
    car.slipstreaming = inSlipstream;

    // ERS / DRS Boost management (slipstream charges ERS faster!)
    if (wantsBoost && car.boost > 4 && car.speed > 10) {
      car.boosting = true;
      car.boost = Math.max(0, car.boost - 30 * clampedDt);
    } else {
      car.boosting = false;
      const recharge = car.offTrack ? 4 : inSlipstream ? 18 : 10;
      car.boost = Math.min(100, car.boost + recharge * clampedDt);
    }

    // Longitudinal physics
    const slipstreamBonus = inSlipstream ? 1.065 : 1.0;
    const maxSpeed = car.offTrack
      ? 31
      : (car.boosting ? 100 : 88.5) *
        slipstreamBonus *
        damageFactor *
        (car.isPlayer ? 1.03 - setupDf * 0.05 : 1.0) *
        (isWet ? 0.94 : 1.0) *
        (0.94 + 0.06 * wearGripFactor);
    const accelBase = car.boosting ? 44 : 31.5;
    const accel =
      accelBase *
      damageFactor *
      (isWet ? 0.88 : 1.0) *
      (0.9 + 0.1 * totalTireGrip) *
      (1 - 0.32 * Math.min(1, car.speed / 99));
    const brakeDecel = (isWet ? 34 : 49) * totalTireGrip * (car.isPlayer ? setupBrake : 1.0);
    const drag = car.offTrack ? 0.65 : 0.082;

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
      car.speed *= Math.max(0, 1 - 0.52 * clampedDt);
    }
    if (car.speed > maxSpeed) {
      car.speed += (maxSpeed - car.speed) * Math.min(1, 3.2 * clampedDt);
    }
    if (car.speed < -16) car.speed = -16;

    // Steering + lateral grip
    const speedFactor = Math.min(1, Math.abs(car.speed) / 7.5);
    const highSpeedTightness = 1 - Math.min(0.45, Math.abs(car.speed) / 172);
    const steerRate = (isWet ? 2.3 : 2.7) * highSpeedTightness;
    // Visual wheel rotation around +Y: right turn (+1) is negative Y rotation
    const targetSteer = -steerInput * 0.44;
    car.steerAngle += (targetSteer - car.steerAngle) * Math.min(1, 14 * clampedDt);

    const dirSign = car.speed >= 0 ? 1 : -1;
    car.heading = normalizeAngle(
      car.heading + steerInput * steerRate * speedFactor * dirSign * clampedDt
    );

    const [fx, fz] = forwardFromHeading(car.heading);
    const targetVx = fx * car.speed;
    const targetVz = fz * car.speed;

    const grip = (car.offTrack ? 2.8 : isWet ? 4.4 : 10.6) * totalTireGrip;
    const blend = Math.min(1, grip * clampedDt);
    car.vx += (targetVx - car.vx) * blend;
    car.vz += (targetVz - car.vz) * blend;

    car.x += car.vx * clampedDt;
    car.z += car.vz * clampedDt;

    car.wheelSpin += (car.speed / 0.36) * clampedDt;
    const targetRoll = steerInput * Math.min(1, Math.abs(car.speed) / 45) * 0.105;
    car.roll += (targetRoll - car.roll) * Math.min(1, 10 * clampedDt);
    // Longitudinal weight transfer: dive forward on braking, squat back on hard acceleration
    const longAccel = (car.speed - prevSpeed) / Math.max(0.001, clampedDt);
    const targetPitch = Math.max(-0.055, Math.min(0.045, longAccel * 0.0014));
    car.pitch += (targetPitch - car.pitch) * Math.min(1, 11 * clampedDt);

    // Slip & Tire Wear
    const lateralSlip = Math.hypot(car.vx - targetVx, car.vz - targetVz);
    const cornerLoad = Math.abs(steerInput) * Math.min(1, Math.abs(car.speed) / 55);
    const brakeSlip = car.braking && car.speed > 18 ? 0.85 : 0;
    const offTrackDust = car.offTrack && Math.abs(car.speed) > 10 ? 0.9 : 0;
    car.slipAmount = Math.min(
      1,
      Math.max(lateralSlip / 7.5, cornerLoad * (isWet ? 0.95 : 0.72), brakeSlip, offTrackDust)
    );

    if (!car.finished && Math.abs(car.speed) > 12) {
      const wearDelta = (0.35 + car.slipAmount * 0.85) * tireSpec.wearRate * clampedDt;
      car.tireWear = Math.max(12, car.tireWear - wearDelta);
      // Dynamic tire temperature simulation
      const targetTemp = (isWet ? 76 : 92) + car.slipAmount * 26;
      car.tireTemp += (targetTemp - car.tireTemp) * Math.min(1, 0.35 * clampedDt);
      if (!car.isPlayer && car.tireWear <= 20) {
        car.tireWear = 100;
        car.tireTemp = 82;
      }
    }

    // Track projection, kerb detection & pit lane service
    const prevIdx = car.trackIndex;
    const closest = track.findClosest(car.x, car.z, prevIdx);
    car.trackIndex = closest.index;
    car.lateral = closest.lateral;
    const absLat = Math.abs(closest.lateral);
    car.offTrack = absLat > HALF_TRACK - 0.3;
    car.onKerb =
      Math.abs(closest.sample.curvature) > 0.012 &&
      absLat > HALF_TRACK - 1.2 &&
      absLat < HALF_TRACK + 1.3;

    // Pit lane service zone right side of start straight (repairs damage, fresh tires & ERS!)
    car.inPitZone =
      closest.index > 6 && closest.index < 32 && closest.lateral > HALF_TRACK - 1.5;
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

    if (absLat > WALL_OFFSET - 1.1) {
      const sign = Math.sign(closest.lateral);
      const clampedLat = sign * (WALL_OFFSET - 1.1);
      car.x = closest.sample.position.x + closest.sample.right.x * clampedLat;
      car.z = closest.sample.position.z + closest.sample.right.z * clampedLat;
      if (car.isPlayer && Math.abs(car.speed) > 12) {
        const hit = Math.min(1, Math.abs(car.speed) / 70);
        impactStrength = Math.max(impactStrength, hit);
        car.damage = Math.min(100, car.damage + hit * 7.5);
      }
      car.speed *= 0.82;
      car.vx *= 0.65;
      car.vz *= 0.65;
      car.lateral = clampedLat;
    }

    if (car.isPlayer) {
      const dot = fx * closest.sample.tangent.x + fz * closest.sample.tangent.z;
      wrongWay = car.speed > 5 && dot < -0.35;
    }

    // Sector split timing (S1 / S2 / S3)
    const currentT = closest.sample.t;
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

  // Soft car-to-car bumper collisions
  const minDist = 2.6;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 0.001 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;
        a.speed *= 0.96;
        b.speed *= 0.96;
        if (a.isPlayer || b.isPlayer) {
          impactStrength = Math.max(impactStrength, 0.35);
        }
      }
    }
  }

  return {
    lapCompleted,
    raceFinished,
    wrongWay,
    impactStrength,
    gearShiftedUp,
    onKerb: playerOnKerb,
  };
}
