import * as THREE from 'three';

export const TRACK_WIDTH = 14.8;
export const HALF_TRACK = TRACK_WIDTH / 2;
export const WALL_OFFSET = HALF_TRACK + 5.2;
export const TOTAL_SAMPLES = 600;
export const TOTAL_LAPS = 3;

export type TrackId = 'monza' | 'monaco' | 'silverstone';

export interface TrackDefinition {
  id: TrackId;
  name: string;
  subtitle: string;
  points: [number, number, number][];
}

// Smooth 3D Grand Prix circuits: start/pit straight stays flat at y=0, back sectors feature realistic crests & dips
export const TRACK_DEFS: TrackDefinition[] = [
  {
    id: 'monza',
    name: 'Monza',
    subtitle: 'High-speed temple of speed',
    points: [
      [0, 0, 0],
      [0, 0, -90],
      [6, 0.8, -172],
      [48, 3.2, -228],
      [122, 4.4, -220],
      [168, 2.2, -162],
      [146, -1.2, -92],
      [112, -1.8, -40],
      [142, 0.6, 26],
      [194, 3.0, 74],
      [176, 2.4, 150],
      [108, 1.1, 180],
      [36, 0.2, 152],
      [6, 0, 96],
    ],
  },
  {
    id: 'monaco',
    name: 'Monaco',
    subtitle: 'Harbor climb & tight hairpins',
    points: [
      [0, 0, 0],
      [0, 0, -70],
      [26, 2.4, -118],
      [82, 5.6, -112],
      [104, 6.2, -68],
      [58, 3.8, -44],
      [54, 1.4, 6],
      [116, -0.8, 28],
      [138, -1.2, 88],
      [96, 0.5, 132],
      [48, 1.8, 108],
      [28, 1.2, 150],
      [-24, 0.4, 146],
      [-32, 0, 72],
    ],
  },
  {
    id: 'silverstone',
    name: 'Silverstone',
    subtitle: 'Fast flowing aero S-curves',
    points: [
      [0, 0, 0],
      [0, 0, -96],
      [-42, 1.4, -160],
      [8, 3.8, -218],
      [76, 4.2, -198],
      [104, 1.8, -138],
      [160, -0.6, -118],
      [200, -1.5, -62],
      [158, 0.4, -4],
      [112, 2.2, 32],
      [166, 3.4, 98],
      [126, 1.9, 168],
      [54, 0.6, 158],
      [12, 0, 94],
    ],
  },
];

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3; // unit horizontal XZ tangent
  right: THREE.Vector3; // unit horizontal XZ right vector
  curvature: number;
  slope: number; // dy/ds road pitch
  banking: number; // subtle corner roll angle in radians
  t: number;
  s: number;
}

export interface ClosestTrackHit {
  index: number;
  lateral: number;
  distSq: number;
  pointX: number;
  pointY: number;
  pointZ: number;
  tangentX: number;
  tangentZ: number;
  rightX: number;
  rightZ: number;
  curvature: number;
  slope: number;
  banking: number;
  t: number;
  s: number;
  sample: TrackSample;
}

export interface MinimapPoint {
  x: number;
  y: number;
}

export interface TrackData {
  id: TrackId;
  name: string;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  minimapPath: string;
  worldToMinimap: (x: number, z: number) => MinimapPoint;
  sampleAtT: (t: number) => TrackSample;
  findClosest: (
    x: number,
    z: number,
    hintIndex?: number,
    window?: number
  ) => ClosestTrackHit;
}

const trackCache = new Map<TrackId, TrackData>();

export function getTrackData(id: TrackId = 'monza'): TrackData {
  const existing = trackCache.get(id);
  if (existing) return existing;

  const def = TRACK_DEFS.find((d) => d.id === id) ?? TRACK_DEFS[0];

  const curve = new THREE.CatmullRomCurve3(
    def.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    'catmullrom',
    0.45
  );

  const rawPoints: THREE.Vector3[] = [];
  const rawTangents3D: THREE.Vector3[] = [];
  const rawTangentsXZ: THREE.Vector3[] = [];
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const t = i / TOTAL_SAMPLES;
    rawPoints.push(curve.getPointAt(t));
    const tan3 = curve.getTangentAt(t);
    rawTangents3D.push(tan3);
    rawTangentsXZ.push(new THREE.Vector3(tan3.x, 0, tan3.z).normalize());
  }

  let cumulative = 0;
  const samples: TrackSample[] = [];
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const prev = (i - 1 + TOTAL_SAMPLES) % TOTAL_SAMPLES;
    const next = (i + 1) % TOTAL_SAMPLES;
    if (i > 0) {
      cumulative += rawPoints[i].distanceTo(rawPoints[prev]);
    }
    const tangent = rawTangentsXZ[i];
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

    const tPrev = rawTangentsXZ[prev];
    const tNext = rawTangentsXZ[next];
    const crossY = tPrev.x * tNext.z - tPrev.z * tNext.x;
    const dot = THREE.MathUtils.clamp(tPrev.dot(tNext), -1, 1);
    const curvature = Math.atan2(crossY, dot);

    const tan3 = rawTangents3D[i];
    const horizLen = Math.max(0.001, Math.hypot(tan3.x, tan3.z));
    const slope = Math.atan2(tan3.y, horizLen);
    // Subtle authentic camber into corners (max ~3.2 degrees)
    const banking = THREE.MathUtils.clamp(curvature * 1.4, -0.056, 0.056);

    samples.push({
      position: rawPoints[i],
      tangent,
      right,
      curvature,
      slope,
      banking,
      t: i / TOTAL_SAMPLES,
      s: cumulative,
    });
  }

  const totalLength = cumulative + rawPoints[0].distanceTo(rawPoints[TOTAL_SAMPLES - 1]);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of samples) {
    if (s.position.x < minX) minX = s.position.x;
    if (s.position.x > maxX) maxX = s.position.x;
    if (s.position.z < minZ) minZ = s.position.z;
    if (s.position.z > maxZ) maxZ = s.position.z;
  }
  const pad = 26;
  const spanX = maxX - minX + pad * 2;
  const spanZ = maxZ - minZ + pad * 2;
  const scale = 100 / Math.max(spanX, spanZ);
  const offsetX = (100 - spanX * scale) / 2;
  const offsetZ = (100 - spanZ * scale) / 2;

  const worldToMinimap = (x: number, z: number): MinimapPoint => ({
    x: offsetX + (x - minX + pad) * scale,
    y: offsetZ + (z - minZ + pad) * scale,
  });

  const minimapPath =
    samples
      .filter((_, idx) => idx % 4 === 0)
      .map((s, i) => {
        const p = worldToMinimap(s.position.x, s.position.z);
        return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ') + ' Z';

  const sampleAtT = (t: number): TrackSample => {
    const wrapped = ((t % 1) + 1) % 1;
    const idx = Math.floor(wrapped * TOTAL_SAMPLES) % TOTAL_SAMPLES;
    return samples[idx];
  };

  // Continuous segment-interpolated closest point lookup (zero heap Vector3 allocations, zero 1.5m stepping jitter!)
  const findClosest = (
    x: number,
    z: number,
    hintIndex?: number,
    window = 38
  ): ClosestTrackHit => {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex !== undefined && hintIndex >= 0) {
      for (let off = -window; off <= window; off++) {
        const idx = (hintIndex + off + TOTAL_SAMPLES) % TOTAL_SAMPLES;
        const p = samples[idx].position;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      if (bestDistSq > 42 * 42) {
        bestDistSq = Infinity;
        for (let i = 0; i < TOTAL_SAMPLES; i++) {
          const p = samples[i].position;
          const dx = x - p.x;
          const dz = z - p.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < TOTAL_SAMPLES; i++) {
        const p = samples[i].position;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    // Project continuously onto either [prev -> best] or [best -> next]
    const prevIdx = (bestIdx - 1 + TOTAL_SAMPLES) % TOTAL_SAMPLES;
    const nextIdx = (bestIdx + 1) % TOTAL_SAMPLES;

    const projectSeg = (i0: number, i1: number) => {
      const a = samples[i0].position;
      const b = samples[i1].position;
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      const u = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq)) : 0;
      const px = a.x + abx * u;
      const pz = a.z + abz * u;
      const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
      return { i0, i1, u, px, pz, dSq };
    };

    const segA = projectSeg(prevIdx, bestIdx);
    const segB = projectSeg(bestIdx, nextIdx);
    const chosen = segA.dSq < segB.dSq ? segA : segB;

    const s0 = samples[chosen.i0];
    const s1 = samples[chosen.i1];
    const u = chosen.u;

    const pointX = chosen.px;
    const pointY = s0.position.y + (s1.position.y - s0.position.y) * u;
    const pointZ = chosen.pz;

    let tx = s0.tangent.x + (s1.tangent.x - s0.tangent.x) * u;
    let tz = s0.tangent.z + (s1.tangent.z - s0.tangent.z) * u;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;
    const rx = -tz;
    const rz = tx;

    const curvature = s0.curvature + (s1.curvature - s0.curvature) * u;
    const slope = s0.slope + (s1.slope - s0.slope) * u;
    const banking = s0.banking + (s1.banking - s0.banking) * u;

    let dtT = s1.t - s0.t;
    if (dtT < -0.5) dtT += 1;
    const interpT = (s0.t + dtT * u + 1) % 1;
    const interpS = s0.s + ((chosen.i1 === 0 ? totalLength : s1.s) - s0.s) * u;

    const lateral = (x - pointX) * rx + (z - pointZ) * rz;

    return {
      index: bestIdx,
      lateral,
      distSq: chosen.dSq,
      pointX,
      pointY,
      pointZ,
      tangentX: tx,
      tangentZ: tz,
      rightX: rx,
      rightZ: rz,
      curvature,
      slope,
      banking,
      t: interpT,
      s: interpS,
      sample: samples[bestIdx],
    };
  };

  const data: TrackData = {
    id: def.id,
    name: def.name,
    curve,
    samples,
    totalLength,
    minimapPath,
    worldToMinimap,
    sampleAtT,
    findClosest,
  };
  trackCache.set(id, data);
  return data;
}

export function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '--:--.---';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const millis = Math.floor(ms % 1000);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
