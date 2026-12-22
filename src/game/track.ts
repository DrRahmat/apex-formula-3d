import * as THREE from 'three';

export const TRACK_WIDTH = 14.5;
export const HALF_TRACK = TRACK_WIDTH / 2;
export const WALL_OFFSET = HALF_TRACK + 5.0;
export const TOTAL_SAMPLES = 420;
export const TOTAL_LAPS = 3;

export type TrackId = 'monza' | 'monaco' | 'silverstone';

export interface TrackDefinition {
  id: TrackId;
  name: string;
  subtitle: string;
  points: [number, number, number][];
}

export const TRACK_DEFS: TrackDefinition[] = [
  {
    id: 'monza',
    name: 'Monza',
    subtitle: 'High-speed straights',
    points: [
      [0, 0, 0],
      [0, 0, -90],
      [6, 0, -170],
      [48, 0, -225],
      [120, 0, -218],
      [165, 0, -162],
      [145, 0, -92],
      [112, 0, -40],
      [140, 0, 26],
      [192, 0, 74],
      [175, 0, 148],
      [108, 0, 178],
      [36, 0, 152],
      [6, 0, 96],
    ],
  },
  {
    id: 'monaco',
    name: 'Monaco',
    subtitle: 'Tight harbor hairpins',
    points: [
      [0, 0, 0],
      [0, 0, -70],
      [26, 0, -118],
      [82, 0, -112],
      [102, 0, -68],
      [58, 0, -44],
      [54, 0, 6],
      [116, 0, 28],
      [136, 0, 88],
      [96, 0, 132],
      [48, 0, 108],
      [28, 0, 150],
      [-24, 0, 146],
      [-32, 0, 72],
    ],
  },
  {
    id: 'silverstone',
    name: 'Silverstone',
    subtitle: 'Fast flowing S-curves',
    points: [
      [0, 0, 0],
      [0, 0, -96],
      [-40, 0, -158],
      [8, 0, -216],
      [76, 0, -198],
      [102, 0, -138],
      [158, 0, -118],
      [198, 0, -62],
      [158, 0, -4],
      [112, 0, 32],
      [164, 0, 98],
      [126, 0, 168],
      [54, 0, 158],
      [12, 0, 94],
    ],
  },
];

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number;
  t: number;
  s: number;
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
  ) => { index: number; lateral: number; distSq: number; sample: TrackSample };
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
  const rawTangents: THREE.Vector3[] = [];
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const t = i / TOTAL_SAMPLES;
    rawPoints.push(curve.getPointAt(t));
    rawTangents.push(curve.getTangentAt(t).setY(0).normalize());
  }

  let cumulative = 0;
  const samples: TrackSample[] = [];
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const prev = (i - 1 + TOTAL_SAMPLES) % TOTAL_SAMPLES;
    const next = (i + 1) % TOTAL_SAMPLES;
    if (i > 0) {
      cumulative += rawPoints[i].distanceTo(rawPoints[prev]);
    }
    const tangent = rawTangents[i];
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

    const tPrev = rawTangents[prev];
    const tNext = rawTangents[next];
    const crossY = tPrev.x * tNext.z - tPrev.z * tNext.x;
    const dot = THREE.MathUtils.clamp(tPrev.dot(tNext), -1, 1);
    const curvature = Math.atan2(crossY, dot);

    samples.push({
      position: rawPoints[i],
      tangent,
      right,
      curvature,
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
      .filter((_, idx) => idx % 3 === 0)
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

  const findClosest = (x: number, z: number, hintIndex?: number, window = 28) => {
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
      if (bestDistSq > 40 * 40) {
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

    const sample = samples[bestIdx];
    const dx = x - sample.position.x;
    const dz = z - sample.position.z;
    const lateral = dx * sample.right.x + dz * sample.right.z;

    return { index: bestIdx, lateral, distSq: bestDistSq, sample };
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
