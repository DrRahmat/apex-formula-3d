import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  HALF_TRACK,
  TOTAL_SAMPLES,
  TrackData,
  WALL_OFFSET,
} from '../game/track';
import { GraphicsQuality, TimeOfDay, WeatherMode } from '../game/store';
import {
  getAsphaltPBR,
  getBrakeBoardTexture,
  getCatchFenceTexture,
  getCrowdTexture,
  getGrassTexture,
  getGravelTexture,
  getKerbTexture,
  getSponsorTexture,
} from '../game/materials';

function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function build3DStripGeometry(
  track: TrackData,
  innerOffset: number,
  outerOffset: number,
  yInnerAdd: number,
  yOuterAdd: number,
  uvRepeatLength: number,
  useTrackYInner = true,
  useTrackYOuter = true
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= TOTAL_SAMPLES; i++) {
    const s = track.samples[i % TOTAL_SAMPLES];
    const pL = s.position.clone().addScaledVector(s.right, innerOffset);
    const pR = s.position.clone().addScaledVector(s.right, outerOffset);

    const yL = (useTrackYInner ? s.position.y - innerOffset * s.banking * 0.35 : 0) + yInnerAdd;
    const yR = (useTrackYOuter ? s.position.y - outerOffset * s.banking * 0.35 : 0) + yOuterAdd;

    positions.push(pL.x, yL, pL.z);
    positions.push(pR.x, yR, pR.z);

    const v = (i / TOTAL_SAMPLES) * (track.totalLength / uvRepeatLength);
    uvs.push(0, v, 1, v);

    if (i < TOTAL_SAMPLES) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Continuous 3D raised kerb ribbon along corners
function buildCornerKerbsGeometry(track: TrackData): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertCount = 0;

  for (const side of [-1, 1]) {
    const inner = side * (HALF_TRACK - 0.15);
    const outer = side * (HALF_TRACK + 1.1);
    const oMin = Math.min(inner, outer);
    const oMax = Math.max(inner, outer);

    let runStart = -1;
    for (let i = 0; i <= TOTAL_SAMPLES; i++) {
      const s = track.samples[i % TOTAL_SAMPLES];
      const isCorner = Math.abs(s.curvature) > 0.0075;
      if (isCorner && i < TOTAL_SAMPLES) {
        if (runStart < 0) runStart = i;
      } else if (runStart >= 0) {
        const len = i - runStart;
        if (len >= 3) {
          const baseV = vertCount;
          for (let k = runStart; k <= i; k++) {
            const sk = track.samples[k % TOTAL_SAMPLES];
            const pL = sk.position.clone().addScaledVector(sk.right, oMin);
            const pR = sk.position.clone().addScaledVector(sk.right, oMax);
            const yL = sk.position.y - oMin * sk.banking * 0.35 + 0.088;
            const yR = sk.position.y - oMax * sk.banking * 0.35 + 0.11;
            positions.push(pL.x, yL, pL.z, pR.x, yR, pR.z);
            const v = (k - runStart) * 0.32;
            uvs.push(0, v, 1, v);
            vertCount += 2;
          }
          const steps = i - runStart;
          for (let m = 0; m < steps; m++) {
            const a = baseV + m * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            indices.push(a, b, c, b, d, c);
          }
        }
        runStart = -1;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Vertical translucent debris catch-fencing mounted above concrete barriers
function buildCatchFenceGeometry(track: TrackData, side: -1 | 1): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= TOTAL_SAMPLES; i += 2) {
    const s = track.samples[i % TOTAL_SAMPLES];
    const p = s.position.clone().addScaledVector(s.right, side * (WALL_OFFSET + 0.15));
    const baseY = s.position.y + 1.25;
    const topY = baseY + 2.55;

    positions.push(p.x, baseY, p.z, p.x, topY, p.z);
    const u = (i / TOTAL_SAMPLES) * (track.totalLength / 6.0);
    uvs.push(u, 0, u, 1);
  }

  const steps = Math.floor(TOTAL_SAMPLES / 2);
  for (let i = 0; i < steps; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Continuous 360-degree 3D Alpine Mountain Range (replaces low-poly horizon cones!)
function buildAlpineMountainGeometry(
  timeOfDay: TimeOfDay,
  weather: WeatherMode
): THREE.BufferGeometry {
  const angSegs = 144;
  const radRings = [275, 335, 395, 465, 550];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const isNight = timeOfDay === 'night';
  const isSunset = timeOfDay === 'sunset';
  const isWet = weather === 'wet';

  const dim = isNight ? 0.22 : isWet ? 0.62 : isSunset ? 0.82 : 1.0;
  const tmpColor = new THREE.Color();

  for (let rIdx = 0; rIdx < radRings.length; rIdx++) {
    const baseR = radRings[rIdx];
    const ringProfile = rIdx === 0 ? 0 : rIdx === 1 ? 0.48 : rIdx === 2 ? 1.0 : rIdx === 3 ? 0.72 : 0.1;

    for (let aIdx = 0; aIdx <= angSegs; aIdx++) {
      const theta = (aIdx / angSegs) * Math.PI * 2;
      // Multi-octave ridged alpine synthesis
      const n1 = 1 - Math.abs(Math.sin(theta * 5 + 0.4));
      const n2 = 1 - Math.abs(Math.sin(theta * 11 - 1.2 + rIdx * 0.7));
      const n3 = Math.sin(theta * 23 + rIdx * 1.9) * 0.5 + 0.5;
      const ridge = Math.pow(n1 * 0.58 + n2 * 0.3 + n3 * 0.12, 1.45);

      const jitterR = baseR + Math.sin(theta * 7 + rIdx) * 16;
      const x = 80 + Math.cos(theta) * jitterR;
      const z = -20 + Math.sin(theta) * jitterR;
      const y = -2.3 + ringProfile * (16 + ridge * 92);

      positions.push(x, y, z);

      if (y > 54) {
        // Alpine snow & granite cap
        tmpColor.setRGB(
          (isSunset ? 0.94 : 0.86) * dim,
          (isSunset ? 0.76 : 0.89) * dim,
          (isSunset ? 0.72 : 0.94) * dim
        );
      } else if (y > 20) {
        // Rugged slate cliff
        const t = (y - 20) / 34;
        tmpColor.setRGB(
          (0.26 + t * 0.22) * dim,
          (0.3 + t * 0.21) * dim,
          (0.35 + t * 0.22) * dim
        );
      } else {
        // Pine forest foothills
        tmpColor.setRGB(0.14 * dim, 0.29 * dim, 0.17 * dim);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const stride = angSegs + 1;
  for (let r = 0; r < radRings.length - 1; r++) {
    for (let a = 0; a < angSegs; a++) {
      const i0 = r * stride + a;
      const i1 = i0 + 1;
      const i2 = (r + 1) * stride + a;
      const i3 = i2 + 1;
      indices.push(i0, i1, i2, i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Atmospheric vertex-colored Sky Dome (eliminates flat single-color background!)
function buildSkyDomeGeometry(timeOfDay: TimeOfDay, weather: WeatherMode): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(760, 32, 20);
  const pos = geo.attributes.position;
  const colors: number[] = [];

  const zenith = new THREE.Color(
    timeOfDay === 'night'
      ? '#040814'
      : timeOfDay === 'sunset'
        ? '#1e1b4b'
        : weather === 'wet'
          ? '#334155'
          : '#1d4ed8'
  );
  const midSky = new THREE.Color(
    timeOfDay === 'night'
      ? '#0f172a'
      : timeOfDay === 'sunset'
        ? '#c2410c'
        : weather === 'wet'
          ? '#64748b'
          : '#60a5fa'
  );
  const horizon = new THREE.Color(
    timeOfDay === 'night'
      ? '#1e293b'
      : timeOfDay === 'sunset'
        ? '#fdba74'
        : weather === 'wet'
          ? '#94a3b8'
          : '#dbeafe'
  );

  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = THREE.MathUtils.clamp(pos.getY(i) / 760, -0.2, 1);
    if (ny < 0.22) {
      c.copy(horizon).lerp(midSky, THREE.MathUtils.clamp((ny + 0.05) / 0.27, 0, 1));
    } else {
      c.copy(midSky).lerp(zenith, THREE.MathUtils.clamp((ny - 0.22) / 0.78, 0, 1));
    }
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

export function TrackScene({
  track,
  weather,
  timeOfDay,
  quality = 'medium',
  countdownLights = -1,
}: {
  track: TrackData;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
  quality?: GraphicsQuality;
  countdownLights?: number;
}) {
  const isWet = weather === 'wet';
  const isNight = timeOfDay === 'night';
  const isSunset = timeOfDay === 'sunset';

  const barrierRef = useRef<THREE.InstancedMesh>(null);
  const sponsorRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const crownTopRef = useRef<THREE.InstancedMesh>(null);
  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const flagRef = useRef<THREE.InstancedMesh>(null);
  const blimpRef = useRef<THREE.Group>(null);
  const cloudsRef = useRef<THREE.Group>(null);

  const asphaltPbr = useMemo(() => getAsphaltPBR(quality === 'low' ? 2 : 8), [quality]);
  const kerbTex = useMemo(() => getKerbTexture(), []);
  const fenceTex = useMemo(() => getCatchFenceTexture(), []);
  const grassTex = useMemo(() => getGrassTexture(), []);
  const gravelTex = useMemo(() => getGravelTexture(), []);
  const crowdTex = useMemo(() => getCrowdTexture(), []);
  const sponsorTex = useMemo(() => getSponsorTexture(), []);
  const checkerTex = useMemo(() => createCheckeredTexture(), []);
  const board150Tex = useMemo(() => getBrakeBoardTexture('150'), []);
  const board100Tex = useMemo(() => getBrakeBoardTexture('100'), []);
  const board50Tex = useMemo(() => getBrakeBoardTexture('50'), []);

  // 3D circuit ribbon, gravel runoff, continuous kerbs, embankment skirts & catch-fencing
  const roadGeo = useMemo(
    () => build3DStripGeometry(track, -HALF_TRACK, HALF_TRACK, 0.065, 0.065, 15),
    [track]
  );
  const runoffGeo = useMemo(
    () => build3DStripGeometry(track, -WALL_OFFSET, WALL_OFFSET, 0.02, 0.02, 15),
    [track]
  );
  const kerbGeo = useMemo(() => buildCornerKerbsGeometry(track), [track]);
  const leftSkirtGeo = useMemo(
    () => build3DStripGeometry(track, -(WALL_OFFSET + 32), -WALL_OFFSET, -2.25, 0.0, 24, false, true),
    [track]
  );
  const rightSkirtGeo = useMemo(
    () => build3DStripGeometry(track, WALL_OFFSET, WALL_OFFSET + 32, 0.0, -2.25, 24, true, false),
    [track]
  );
  const fenceLeftGeo = useMemo(() => buildCatchFenceGeometry(track, -1), [track]);
  const fenceRightGeo = useMemo(() => buildCatchFenceGeometry(track, 1), [track]);

  const mountainGeo = useMemo(
    () => buildAlpineMountainGeometry(timeOfDay, weather),
    [timeOfDay, weather]
  );
  const skyDomeGeo = useMemo(
    () => buildSkyDomeGeometry(timeOfDay, weather),
    [timeOfDay, weather]
  );

  const treeStride = quality === 'low' ? 8 : quality === 'medium' ? 5 : 4;

  const decor = useMemo(() => {
    const barriers: { x: number; y: number; z: number; yaw: number; red: boolean }[] = [];
    const sponsors: { x: number; y: number; z: number; yaw: number }[] = [];
    const trees: { x: number; y: number; z: number; scale: number; tint: number }[] = [];
    const lamps: { x: number; y: number; z: number; yaw: number }[] = [];
    const bridges: { x: number; y: number; z: number; yaw: number }[] = [];
    const flags: { x: number; y: number; z: number; yaw: number; color: string }[] = [];
    const brakeBoards: { x: number; y: number; z: number; yaw: number; label: '150' | '100' | '50' }[] = [];

    let lastBrakeCorner = -80;

    for (let i = 0; i < TOTAL_SAMPLES; i++) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      if (i % 3 === 0) {
        const bL = s.position.clone().addScaledVector(s.right, -WALL_OFFSET);
        const bR = s.position.clone().addScaledVector(s.right, WALL_OFFSET);
        const isRed = Math.floor(i / 3) % 2 === 0;
        barriers.push({ x: bL.x, y: s.position.y + 0.65, z: bL.z, yaw, red: isRed });
        barriers.push({ x: bR.x, y: s.position.y + 0.65, z: bR.z, yaw, red: isRed });
      }

      if (i % 9 === 0) {
        for (const side of [-1, 1]) {
          const sp = s.position.clone().addScaledVector(s.right, side * (WALL_OFFSET + 2.0));
          sponsors.push({ x: sp.x, y: s.position.y + 1.35, z: sp.z, yaw });
        }
      }

      if (i % 24 === 0) {
        const side = (i / 24) % 2 === 0 ? 1 : -1;
        const lp = s.position.clone().addScaledVector(s.right, side * (WALL_OFFSET + 5.8));
        lamps.push({ x: lp.x, y: s.position.y, z: lp.z, yaw: yaw + (side > 0 ? Math.PI : 0) });
      }

      if (i % 38 === 0) {
        const fp = s.position.clone().addScaledVector(s.right, WALL_OFFSET + 1.2);
        flags.push({
          x: fp.x,
          y: s.position.y + 3.4,
          z: fp.z,
          yaw,
          color: i % 76 === 0 ? '#facc15' : '#22c55e',
        });
      }

      // Place 150m / 100m / 50m braking markers ahead of sharp corners
      if (Math.abs(s.curvature) > 0.022 && i - lastBrakeCorner > 65 && i > 45) {
        lastBrakeCorner = i;
        const outsideSide = s.curvature > 0 ? -1 : 1;
        for (const [stepsBack, lbl] of [
          [28, '150'],
          [19, '100'],
          [10, '50'],
        ] as const) {
          const bs = track.samples[(i - stepsBack + TOTAL_SAMPLES) % TOTAL_SAMPLES];
          const bp = bs.position.clone().addScaledVector(bs.right, outsideSide * (HALF_TRACK + 2.3));
          brakeBoards.push({
            x: bp.x,
            y: bs.position.y + 0.9,
            z: bp.z,
            yaw: Math.atan2(bs.tangent.x, bs.tangent.z),
            label: lbl,
          });
        }
      }

      if (i === 200 || i === 400) {
        bridges.push({ x: s.position.x, y: s.position.y, z: s.position.z, yaw });
      }

      if (i % treeStride === 0) {
        for (const side of [-1, 1]) {
          const hash = Math.abs(Math.sin(i * 12.9898 + side * 78.233) * 43758.5453) % 1;
          const dist = WALL_OFFSET + 14 + hash * 62;
          const p = s.position.clone().addScaledVector(s.right, side * dist);
          const check = track.findClosest(p.x, p.z);
          if (Math.abs(check.lateral) > WALL_OFFSET + 10) {
            const groundY = dist < WALL_OFFSET + 30 ? THREE.MathUtils.lerp(s.position.y, -2.25, (dist - WALL_OFFSET) / 32) : -2.25;
            trees.push({ x: p.x, y: groundY, z: p.z, scale: 0.85 + hash * 1.25, tint: hash });
          }
        }
      }
    }

    const gridBoxes = [
      { idxOffset: -7, lane: -3.2 },
      { idxOffset: -4, lane: 3.2 },
      { idxOffset: -10, lane: 3.2 },
      { idxOffset: -13, lane: -3.2 },
      { idxOffset: -16, lane: 3.2 },
      { idxOffset: -19, lane: -3.2 },
    ].map((g) => {
      const s = track.samples[(g.idxOffset + TOTAL_SAMPLES) % TOTAL_SAMPLES];
      return {
        x: s.position.x + s.right.x * g.lane,
        y: s.position.y + 0.085,
        z: s.position.z + s.right.z * g.lane,
        yaw: Math.atan2(s.tangent.x, s.tangent.z),
      };
    });

    const clouds = Array.from({ length: quality === 'low' ? 7 : 14 }, (_, i) => ({
      x: -240 + (i % 5) * 145 + Math.sin(i * 2.3) * 40,
      y: 96 + (i % 3) * 18,
      z: -260 + Math.floor(i / 5) * 185,
      sx: 32 + (i % 4) * 12,
      sy: 5.5 + (i % 2) * 2.5,
      sz: 16 + (i % 3) * 7,
    }));

    return { barriers, sponsors, trees, lamps, bridges, flags, brakeBoards, gridBoxes, clouds };
  }, [track, treeStride, quality]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (barrierRef.current) {
      decor.barriers.forEach((b, i) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barrierRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(b.red ? '#cbd5e1' : '#dc2626');
        barrierRef.current!.setColorAt(i, color);
      });
      barrierRef.current.instanceMatrix.needsUpdate = true;
      if (barrierRef.current.instanceColor) barrierRef.current.instanceColor.needsUpdate = true;
    }

    if (sponsorRef.current) {
      decor.sponsors.forEach((sp, i) => {
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sponsorRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sponsorRef.current.instanceMatrix.needsUpdate = true;
    }

    if (trunkRef.current && crownRef.current && crownTopRef.current) {
      decor.trees.forEach((t, i) => {
        dummy.position.set(t.x, t.y + 1.8 * t.scale, t.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        // Full organic rounded tree canopy (dodecahedron foliage clusters instead of sharp toy cones!)
        dummy.position.set(t.x, t.y + 4.4 * t.scale, t.z);
        dummy.scale.set(t.scale * 1.15, t.scale * 1.05, t.scale * 1.15);
        dummy.updateMatrix();
        crownRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x + 0.35 * t.scale, t.y + 6.1 * t.scale, t.z - 0.25 * t.scale);
        dummy.scale.set(t.scale * 0.82, t.scale * 0.85, t.scale * 0.82);
        dummy.updateMatrix();
        crownTopRef.current!.setMatrixAt(i, dummy.matrix);

        const gBase = isNight ? 0.13 : isWet ? 0.24 : 0.32;
        color.setRGB(0.08 + t.tint * 0.08, gBase + t.tint * 0.15, 0.09 + t.tint * 0.06);
        crownRef.current!.setColorAt(i, color);
        crownTopRef.current!.setColorAt(i, color.clone().multiplyScalar(1.16));
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      crownRef.current.instanceMatrix.needsUpdate = true;
      crownTopRef.current.instanceMatrix.needsUpdate = true;
      if (crownRef.current.instanceColor) crownRef.current.instanceColor.needsUpdate = true;
      if (crownTopRef.current.instanceColor) crownTopRef.current.instanceColor.needsUpdate = true;
    }

    if (lampPoleRef.current && lampHeadRef.current) {
      decor.lamps.forEach((l, i) => {
        dummy.position.set(l.x, l.y + 7.5, l.z);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(l.x, l.y + 15.2, l.z);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.updateMatrix();
        lampHeadRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampPoleRef.current.instanceMatrix.needsUpdate = true;
      lampHeadRef.current.instanceMatrix.needsUpdate = true;
    }

    if (flagRef.current) {
      decor.flags.forEach((f, i) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        flagRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(f.color);
        flagRef.current!.setColorAt(i, color);
      });
      flagRef.current.instanceMatrix.needsUpdate = true;
      if (flagRef.current.instanceColor) flagRef.current.instanceColor.needsUpdate = true;
    }
  }, [decor, isNight, isWet]);

  const flagDummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (blimpRef.current) {
      const a = t * 0.06;
      blimpRef.current.position.set(80 + Math.cos(a) * 145, 68, -20 + Math.sin(a) * 145);
      blimpRef.current.rotation.y = -a;
    }
    if (cloudsRef.current) {
      cloudsRef.current.position.x = Math.sin(t * 0.012) * 42;
    }
    if (flagRef.current && quality !== 'low') {
      decor.flags.forEach((f, i) => {
        flagDummy.position.set(f.x, f.y, f.z);
        flagDummy.rotation.set(0, f.yaw + Math.sin(t * 5.0 + i) * 0.32, 0);
        flagDummy.scale.set(1, 1, 1);
        flagDummy.updateMatrix();
        flagRef.current!.setMatrixAt(i, flagDummy.matrix);
      });
      flagRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const startSample = track.samples[0];
  const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);
  const pitSample = track.samples[24];
  const pitYaw = Math.atan2(pitSample.tangent.x, pitSample.tangent.z);

  const grassTint = isNight ? '#1e3528' : isWet ? '#648269' : isSunset ? '#a8b08a' : '#d2ebd2';

  return (
    <group>
      {/* Atmospheric Gradient Sky Dome */}
      <mesh geometry={skyDomeGeo} position={[80, 0, -20]}>
        <meshBasicMaterial vertexColors side={THREE.BackSide} fog={false} />
      </mesh>

      {/* Outer Valley Mowed Grass Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[80, -2.25, -20]} receiveShadow>
        <planeGeometry args={[1600, 1600]} />
        <meshStandardMaterial map={grassTex} color={grassTint} roughness={isWet ? 0.65 : 0.96} />
      </mesh>

      {/* 3D Grass Embankment Skirts supporting elevated circuit sectors */}
      <mesh geometry={leftSkirtGeo} receiveShadow>
        <meshStandardMaterial
          map={grassTex}
          color={grassTint}
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={rightSkirtGeo} receiveShadow>
        <meshStandardMaterial
          map={grassTex}
          color={grassTint}
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Continuous 360° 3D Alpine Mountain Range */}
      <mesh geometry={mountainGeo}>
        <meshStandardMaterial vertexColors roughness={0.94} metalness={0.04} />
      </mesh>

      {/* 3D Gravel / Runoff Shoulder */}
      <mesh geometry={runoffGeo} receiveShadow>
        <meshStandardMaterial
          map={gravelTex}
          color={isNight ? '#525660' : isWet ? '#888578' : '#e6dcc8'}
          roughness={isWet ? 0.45 : 0.96}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Main 3D PBR Asphalt Circuit */}
      <mesh geometry={roadGeo} receiveShadow>
        <meshStandardMaterial
          map={asphaltPbr.map}
          normalMap={asphaltPbr.normalMap}
          normalScale={new THREE.Vector2(isWet ? 0.45 : 1.05, isWet ? 0.45 : 1.05)}
          roughnessMap={asphaltPbr.roughnessMap}
          color={isWet ? '#b8c8db' : isNight ? '#94a6be' : '#ffffff'}
          roughness={isWet ? 0.2 : 0.84}
          metalness={isWet ? 0.44 : 0.08}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Continuous 3D Serrated Corner Kerbs */}
      <mesh geometry={kerbGeo} receiveShadow>
        <meshStandardMaterial
          map={kerbTex}
          roughness={isWet ? 0.26 : 0.58}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Trackside Galvanized Debris Catch-Fencing */}
      {quality !== 'low' && (
        <>
          <mesh geometry={fenceLeftGeo}>
            <meshBasicMaterial
              map={fenceTex}
              transparent
              opacity={0.72}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh geometry={fenceRightGeo}>
            <meshBasicMaterial
              map={fenceTex}
              transparent
              opacity={0.72}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </>
      )}

      {/* 150m / 100m / 50m Braking Distance Marker Boards */}
      {decor.brakeBoards.map((b, i) => (
        <mesh key={`bb-${i}`} position={[b.x, b.y, b.z]} rotation={[0, b.yaw, 0]}>
          <boxGeometry args={[1.35, 0.9, 0.12]} />
          <meshStandardMaterial
            map={b.label === '150' ? board150Tex : b.label === '100' ? board100Tex : board50Tex}
            roughness={0.45}
          />
        </mesh>
      ))}

      {/* Start/Finish Checkered Line */}
      <mesh
        position={[startSample.position.x, startSample.position.y + 0.09, startSample.position.z]}
        rotation={[-Math.PI / 2, 0, -startYaw]}
      >
        <planeGeometry args={[HALF_TRACK * 2, 4.0]} />
        <meshStandardMaterial map={checkerTex} roughness={isWet ? 0.25 : 0.68} />
      </mesh>

      {/* Painted F1 Starting Grid Boxes (2x3) */}
      {decor.gridBoxes.map((g, i) => (
        <mesh key={`grid-${i}`} position={[g.x, g.y, g.z]} rotation={[-Math.PI / 2, 0, -g.yaw]}>
          <planeGeometry args={[2.5, 4.8]} />
          <meshStandardMaterial color="#f8fafc" transparent opacity={0.45} />
        </mesh>
      ))}

      {/* Glowing Pit Service Zone Marker */}
      <mesh
        position={[
          pitSample.position.x + pitSample.right.x * (HALF_TRACK + 0.9),
          pitSample.position.y + 0.085,
          pitSample.position.z + pitSample.right.z * (HALF_TRACK + 0.9),
        ]}
        rotation={[-Math.PI / 2, 0, -pitYaw]}
      >
        <planeGeometry args={[4.6, 48]} />
        <meshStandardMaterial
          color="#22c55e"
          emissive="#22c55e"
          emissiveIntensity={0.8}
          transparent
          opacity={0.42}
        />
      </mesh>

      {/* Start/Finish Truss Gantry + 3D 5-Pod F1 Start Lights */}
      <group
        position={[startSample.position.x, startSample.position.y, startSample.position.z]}
        rotation={[0, startYaw, 0]}
      >
        <mesh position={[-HALF_TRACK - 2.4, 4.6, 0]} castShadow>
          <boxGeometry args={[1.2, 9.2, 1.2]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.55} />
        </mesh>
        <mesh position={[HALF_TRACK + 2.4, 4.6, 0]} castShadow>
          <boxGeometry args={[1.2, 9.2, 1.2]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.55} />
        </mesh>
        <mesh position={[0, 8.3, 0]} castShadow>
          <boxGeometry args={[HALF_TRACK * 2 + 6, 2.1, 1.6]} />
          <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.6} />
        </mesh>
        {/* 5 F1 Start Light Pods hanging under the gantry */}
        {[-2.4, -1.2, 0, 1.2, 2.4].map((lx, idx) => {
          const isGreen = countdownLights === 0;
          const isRed = countdownLights > 0 && idx < (4 - countdownLights) * 2;
          const col = isGreen ? '#22c55e' : isRed ? '#ef4444' : '#1f2937';
          return (
            <group key={idx} position={[lx, 6.75, 0.78]}>
              <mesh>
                <boxGeometry args={[0.72, 1.05, 0.25]} />
                <meshStandardMaterial color="#090d16" roughness={0.5} />
              </mesh>
              <mesh position={[0, -0.15, 0.14]}>
                <sphereGeometry args={[0.21, 12, 10]} />
                <meshStandardMaterial
                  color={col}
                  emissive={col}
                  emissiveIntensity={isGreen || isRed ? 3.0 : 0.1}
                />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* Sector 2 & 3 Overhead Bridges */}
      {decor.bridges.map((br, i) => (
        <group key={`br-${i}`} position={[br.x, br.y, br.z]} rotation={[0, br.yaw, 0]}>
          <mesh position={[-HALF_TRACK - 3.6, 5.2, 0]} castShadow>
            <boxGeometry args={[1.8, 10.4, 2.4]} />
            <meshStandardMaterial color="#334155" roughness={0.6} />
          </mesh>
          <mesh position={[HALF_TRACK + 3.6, 5.2, 0]} castShadow>
            <boxGeometry args={[1.8, 10.4, 2.4]} />
            <meshStandardMaterial color="#334155" roughness={0.6} />
          </mesh>
          <mesh position={[0, 9.0, 0]} castShadow>
            <boxGeometry args={[HALF_TRACK * 2 + 9, 2.2, 2.6]} />
            <meshStandardMaterial map={sponsorTex} roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Covered Multi-Tier Main Grandstand */}
      <group position={[-23, 0, -28]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[74, 9, 13]} />
          <meshStandardMaterial map={crowdTex} roughness={0.8} />
        </mesh>
        {/* Cantilevered Stadium Roof & Support Pillars */}
        <mesh position={[0, 10.8, 1.2]} rotation={[0.08, 0, 0]} castShadow>
          <boxGeometry args={[78, 0.85, 17]} />
          <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.6} />
        </mesh>
        {[-32, -16, 0, 16, 32].map((px, i) => (
          <mesh key={i} position={[px, 5.4, -5.8]}>
            <boxGeometry args={[0.9, 10.8, 0.9]} />
            <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.5} />
          </mesh>
        ))}
      </group>

      {/* Modern Two-Story F1 Pit Building, Glass Paddock Club & Timing Tower */}
      <group position={[21, 0, -26]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, 2.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[66, 4.8, 10]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>
        {/* Upper Glass Hospitality Suite */}
        <mesh position={[0, 6.4, 0.4]} castShadow>
          <boxGeometry args={[64, 3.0, 9.2]} />
          <meshPhysicalMaterial
            color="#0f172a"
            roughness={0.12}
            metalness={0.85}
            clearcoat={1.0}
          />
        </mesh>
        <mesh position={[0, 8.2, 0.8]}>
          <boxGeometry args={[68, 0.65, 11]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
        {/* Glowing Garage Bays */}
        {[-22, -11, 0, 11, 22].map((gx, i) => (
          <mesh key={i} position={[gx, 1.45, 5.08]}>
            <boxGeometry args={[7.5, 2.6, 0.15]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#38bdf8"
              emissiveIntensity={isNight ? 1.5 : 0.45}
            />
          </mesh>
        ))}
        {/* Race Control / Timing Tower */}
        <mesh position={[-28, 12.5, -2]} castShadow>
          <boxGeometry args={[6.8, 25, 6.8]} />
          <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.65} />
        </mesh>
        <mesh position={[-28, 20.5, 1.5]}>
          <boxGeometry args={[5.4, 5.2, 0.2]} />
          <meshStandardMaterial
            color="#f97316"
            emissive="#f97316"
            emissiveIntensity={isNight ? 1.8 : 0.7}
          />
        </mesh>
      </group>

      {/* Cruising Overhead Broadcast Blimp */}
      <group ref={blimpRef}>
        <mesh scale={[2.4, 1, 1]}>
          <sphereGeometry args={[5.5, 16, 12]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.25} />
        </mesh>
        <mesh position={[0, -5.8, 0]}>
          <boxGeometry args={[4.2, 1.6, 2.2]} />
          <meshStandardMaterial color="#ef4444" roughness={0.5} />
        </mesh>
      </group>

      {/* Drifting Sky Clouds */}
      {!isNight && (
        <group ref={cloudsRef}>
          {decor.clouds.map((cl, i) => (
            <mesh key={`cloud-${i}`} position={[cl.x, cl.y, cl.z]} scale={[cl.sx, cl.sy, cl.sz]}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshBasicMaterial
                color={isWet ? '#94a3b8' : isSunset ? '#fed7aa' : '#ffffff'}
                transparent
                opacity={isWet ? 0.46 : 0.62}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Instanced Safety Barriers */}
      <instancedMesh
        key={`barrier-${track.id}`}
        ref={barrierRef}
        args={[undefined, undefined, decor.barriers.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.7, 1.3, 4.9]} />
        <meshStandardMaterial roughness={0.58} metalness={0.2} />
      </instancedMesh>

      {/* Instanced Branded Sponsor Hoardings */}
      <instancedMesh
        key={`sponsor-${track.id}`}
        ref={sponsorRef}
        args={[undefined, undefined, decor.sponsors.length]}
      >
        <boxGeometry args={[0.35, 1.4, 8.5]} />
        <meshStandardMaterial map={sponsorTex} roughness={0.45} />
      </instancedMesh>

      {/* Animated Waving Trackside Flags */}
      <instancedMesh
        key={`flag-${track.id}`}
        ref={flagRef}
        args={[undefined, undefined, decor.flags.length]}
      >
        <boxGeometry args={[1.6, 0.9, 0.08]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>

      {/* Instanced Stadium Floodlight Towers */}
      <instancedMesh
        key={`lamppole-${track.id}`}
        ref={lampPoleRef}
        args={[undefined, undefined, decor.lamps.length]}
      >
        <cylinderGeometry args={[0.25, 0.4, 15, 6]} />
        <meshStandardMaterial color="#334155" roughness={0.6} metalness={0.5} />
      </instancedMesh>
      <instancedMesh
        key={`lamphead-${track.id}`}
        ref={lampHeadRef}
        args={[undefined, undefined, decor.lamps.length]}
      >
        <boxGeometry args={[3.4, 1.1, 1.1]} />
        <meshStandardMaterial
          color="#fff7ed"
          emissive="#fde68a"
          emissiveIntensity={isNight ? 3.4 : isSunset ? 1.2 : 0.15}
        />
      </instancedMesh>

      {/* Organic Multi-Canopy Forest Trees (Dodecahedron foliage clusters instead of sharp cones!) */}
      <instancedMesh
        key={`trunk-${track.id}-${treeStride}`}
        ref={trunkRef}
        args={[undefined, undefined, decor.trees.length]}
      >
        <cylinderGeometry args={[0.28, 0.42, 3.8, 7]} />
        <meshStandardMaterial color="#553720" roughness={0.92} />
      </instancedMesh>
      <instancedMesh
        key={`crown-${track.id}-${treeStride}`}
        ref={crownRef}
        args={[undefined, undefined, decor.trees.length]}
        castShadow={quality === 'ultra'}
      >
        <dodecahedronGeometry args={[2.35, 1]} />
        <meshStandardMaterial roughness={0.86} />
      </instancedMesh>
      <instancedMesh
        key={`crowntop-${track.id}-${treeStride}`}
        ref={crownTopRef}
        args={[undefined, undefined, decor.trees.length]}
      >
        <dodecahedronGeometry args={[1.95, 1]} />
        <meshStandardMaterial roughness={0.84} />
      </instancedMesh>
    </group>
  );
}
