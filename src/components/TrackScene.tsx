import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  HALF_TRACK,
  TOTAL_SAMPLES,
  TrackData,
  WALL_OFFSET,
} from '../game/track';
import { TimeOfDay, WeatherMode } from '../game/store';
import {
  getAsphaltPBR,
  getCrowdTexture,
  getGrassTexture,
  getGravelTexture,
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

function buildStripGeometry(
  track: TrackData,
  innerOffset: number,
  outerOffset: number,
  y: number,
  uvRepeatLength: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= TOTAL_SAMPLES; i++) {
    const s = track.samples[i % TOTAL_SAMPLES];
    const pL = s.position.clone().addScaledVector(s.right, innerOffset);
    const pR = s.position.clone().addScaledVector(s.right, outerOffset);

    positions.push(pL.x, y, pL.z);
    positions.push(pR.x, y, pR.z);
    normals.push(0, 1, 0, 0, 1, 0);

    const v = (i / TOTAL_SAMPLES) * (track.totalLength / uvRepeatLength);
    uvs.push(0, v, 1, v);

    if (i < TOTAL_SAMPLES) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // FIXED CCW winding viewed from +Y so asphalt & gravel normals face UP (+Y)!
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function TrackScene({
  track,
  weather,
  timeOfDay,
}: {
  track: TrackData;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
}) {
  const isWet = weather === 'wet';
  const isNight = timeOfDay === 'night';
  const isSunset = timeOfDay === 'sunset';

  const kerbRef = useRef<THREE.InstancedMesh>(null);
  const barrierRef = useRef<THREE.InstancedMesh>(null);
  const sponsorRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const crownTopRef = useRef<THREE.InstancedMesh>(null);
  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const mountainRef = useRef<THREE.InstancedMesh>(null);
  const flagRef = useRef<THREE.InstancedMesh>(null);
  const blimpRef = useRef<THREE.Group>(null);
  const cloudsRef = useRef<THREE.Group>(null);

  const asphaltPbr = useMemo(() => getAsphaltPBR(4), []);
  const grassTex = useMemo(() => getGrassTexture(), []);
  const gravelTex = useMemo(() => getGravelTexture(), []);
  const crowdTex = useMemo(() => getCrowdTexture(), []);
  const sponsorTex = useMemo(() => getSponsorTexture(), []);
  const checkerTex = useMemo(() => createCheckeredTexture(), []);

  const roadGeo = useMemo(
    () => buildStripGeometry(track, -HALF_TRACK, HALF_TRACK, 0.06, 16),
    [track]
  );
  const runoffGeo = useMemo(
    () => buildStripGeometry(track, -WALL_OFFSET, WALL_OFFSET, 0.02, 16),
    [track]
  );

  const decor = useMemo(() => {
    const kerbs: { x: number; z: number; yaw: number; red: boolean }[] = [];
    const barriers: { x: number; z: number; yaw: number; red: boolean }[] = [];
    const sponsors: { x: number; z: number; yaw: number }[] = [];
    const trees: { x: number; z: number; scale: number; tint: number }[] = [];
    const lamps: { x: number; z: number; yaw: number }[] = [];
    const bridges: { x: number; z: number; yaw: number }[] = [];
    const flags: { x: number; z: number; yaw: number; color: string }[] = [];

    for (let i = 0; i < TOTAL_SAMPLES; i++) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const isCorner = Math.abs(s.curvature) > 0.01;

      if (isCorner) {
        const leftKerb = s.position.clone().addScaledVector(s.right, -HALF_TRACK - 0.55);
        const rightKerb = s.position.clone().addScaledVector(s.right, HALF_TRACK + 0.55);
        kerbs.push({ x: leftKerb.x, z: leftKerb.z, yaw, red: i % 2 === 0 });
        kerbs.push({ x: rightKerb.x, z: rightKerb.z, yaw, red: i % 2 === 0 });
      }

      if (i % 2 === 0) {
        const bL = s.position.clone().addScaledVector(s.right, -WALL_OFFSET);
        const bR = s.position.clone().addScaledVector(s.right, WALL_OFFSET);
        barriers.push({ x: bL.x, z: bL.z, yaw, red: Math.floor(i / 2) % 2 === 0 });
        barriers.push({ x: bR.x, z: bR.z, yaw, red: Math.floor(i / 2) % 2 === 0 });
      }

      if (i % 6 === 0) {
        for (const side of [-1, 1]) {
          const sp = s.position.clone().addScaledVector(s.right, side * (WALL_OFFSET + 1.8));
          sponsors.push({ x: sp.x, z: sp.z, yaw });
        }
      }

      if (i % 16 === 0) {
        const side = (i / 16) % 2 === 0 ? 1 : -1;
        const lp = s.position.clone().addScaledVector(s.right, side * (WALL_OFFSET + 5.5));
        lamps.push({ x: lp.x, z: lp.z, yaw: yaw + (side > 0 ? Math.PI : 0) });
      }

      // Waving marshal flags near corners
      if (i % 28 === 0) {
        const fp = s.position.clone().addScaledVector(s.right, WALL_OFFSET + 1.2);
        flags.push({
          x: fp.x,
          z: fp.z,
          yaw,
          color: i % 56 === 0 ? '#facc15' : '#22c55e',
        });
      }

      if (i === 140 || i === 280) {
        bridges.push({ x: s.position.x, z: s.position.z, yaw });
      }

      if (i % 3 === 0) {
        for (const side of [-1, 1]) {
          const hash = Math.abs(Math.sin(i * 12.9898 + side * 78.233) * 43758.5453) % 1;
          const dist = WALL_OFFSET + 10 + hash * 48;
          const p = s.position.clone().addScaledVector(s.right, side * dist);
          const check = track.findClosest(p.x, p.z);
          if (Math.abs(check.lateral) > WALL_OFFSET + 7.5) {
            trees.push({ x: p.x, z: p.z, scale: 0.78 + hash * 1.15, tint: hash });
          }
        }
      }
    }

    const mountains: {
      x: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      yaw: number;
      tint: number;
    }[] = [];
    for (let i = 0; i < 40; i++) {
      const ang = (i / 40) * Math.PI * 2;
      const rad = 370 + Math.sin(i * 3.7) * 48;
      mountains.push({
        x: 80 + Math.cos(ang) * rad,
        z: -20 + Math.sin(ang) * rad,
        sx: 72 + (i % 3) * 28,
        sy: 52 + Math.abs(Math.sin(i * 1.9)) * 78,
        sz: 68 + (i % 4) * 24,
        yaw: ang,
        tint: (i % 5) / 5,
      });
    }

    // Painted starting grid boxes (2x3 F1 formation)
    const gridBoxes = [
      { idxOffset: -5, lane: -3.2 },
      { idxOffset: -3, lane: 3.2 },
      { idxOffset: -7, lane: 3.2 },
      { idxOffset: -9, lane: -3.2 },
      { idxOffset: -11, lane: 3.2 },
      { idxOffset: -13, lane: -3.2 },
    ].map((g) => {
      const s = track.samples[(g.idxOffset + TOTAL_SAMPLES) % TOTAL_SAMPLES];
      return {
        x: s.position.x + s.right.x * g.lane,
        z: s.position.z + s.right.z * g.lane,
        yaw: Math.atan2(s.tangent.x, s.tangent.z),
      };
    });

    const clouds = Array.from({ length: 14 }, (_, i) => ({
      x: -220 + (i % 5) * 145 + Math.sin(i * 2.3) * 40,
      y: 88 + (i % 3) * 18,
      z: -260 + Math.floor(i / 5) * 175,
      sx: 26 + (i % 4) * 10,
      sy: 5.5 + (i % 2) * 2.5,
      sz: 14 + (i % 3) * 6,
    }));

    return { kerbs, barriers, sponsors, trees, lamps, bridges, flags, mountains, gridBoxes, clouds };
  }, [track]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (kerbRef.current) {
      decor.kerbs.forEach((k, i) => {
        dummy.position.set(k.x, 0.095, k.z);
        dummy.rotation.set(0, k.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        kerbRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(k.red ? '#dc2626' : '#f8fafc');
        kerbRef.current!.setColorAt(i, color);
      });
      kerbRef.current.instanceMatrix.needsUpdate = true;
      if (kerbRef.current.instanceColor) kerbRef.current.instanceColor.needsUpdate = true;
    }

    if (barrierRef.current) {
      decor.barriers.forEach((b, i) => {
        dummy.position.set(b.x, 0.65, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barrierRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(b.red ? '#e2e8f0' : '#ef4444');
        barrierRef.current!.setColorAt(i, color);
      });
      barrierRef.current.instanceMatrix.needsUpdate = true;
      if (barrierRef.current.instanceColor) barrierRef.current.instanceColor.needsUpdate = true;
    }

    if (sponsorRef.current) {
      decor.sponsors.forEach((sp, i) => {
        dummy.position.set(sp.x, 1.35, sp.z);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sponsorRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sponsorRef.current.instanceMatrix.needsUpdate = true;
    }

    if (trunkRef.current && crownRef.current && crownTopRef.current) {
      decor.trees.forEach((t, i) => {
        dummy.position.set(t.x, 1.9 * t.scale, t.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, 4.4 * t.scale, t.z);
        dummy.scale.set(t.scale * 1.1, t.scale * 0.9, t.scale * 1.1);
        dummy.updateMatrix();
        crownRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, 6.7 * t.scale, t.z);
        dummy.scale.set(t.scale * 0.72, t.scale * 0.85, t.scale * 0.72);
        dummy.updateMatrix();
        crownTopRef.current!.setMatrixAt(i, dummy.matrix);

        // Varied natural forest greens
        const gBase = isNight ? 0.14 : isWet ? 0.25 : 0.34;
        color.setRGB(0.08 + t.tint * 0.08, gBase + t.tint * 0.14, 0.1 + t.tint * 0.06);
        crownRef.current!.setColorAt(i, color);
        crownTopRef.current!.setColorAt(i, color.clone().multiplyScalar(1.18));
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      crownRef.current.instanceMatrix.needsUpdate = true;
      crownTopRef.current.instanceMatrix.needsUpdate = true;
      if (crownRef.current.instanceColor) crownRef.current.instanceColor.needsUpdate = true;
      if (crownTopRef.current.instanceColor) crownTopRef.current.instanceColor.needsUpdate = true;
    }

    if (lampPoleRef.current && lampHeadRef.current) {
      decor.lamps.forEach((l, i) => {
        dummy.position.set(l.x, 7.5, l.z);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(l.x, 15.2, l.z);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.updateMatrix();
        lampHeadRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampPoleRef.current.instanceMatrix.needsUpdate = true;
      lampHeadRef.current.instanceMatrix.needsUpdate = true;
    }

    if (mountainRef.current) {
      decor.mountains.forEach((m, i) => {
        dummy.position.set(m.x, m.sy * 0.42, m.z);
        dummy.rotation.set(0, m.yaw, 0);
        dummy.scale.set(m.sx, m.sy, m.sz);
        dummy.updateMatrix();
        mountainRef.current!.setMatrixAt(i, dummy.matrix);
        const shade = isNight ? 0.12 : isSunset ? 0.28 : isWet ? 0.26 : 0.34;
        color.setRGB(shade + m.tint * 0.09, shade + 0.04 + m.tint * 0.07, shade + 0.08 + m.tint * 0.08);
        mountainRef.current!.setColorAt(i, color);
      });
      mountainRef.current.instanceMatrix.needsUpdate = true;
      if (mountainRef.current.instanceColor) mountainRef.current.instanceColor.needsUpdate = true;
    }

    if (flagRef.current) {
      decor.flags.forEach((f, i) => {
        dummy.position.set(f.x, 3.1, f.z);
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
  }, [decor, isNight, isSunset, isWet]);

  const flagDummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (blimpRef.current) {
      const a = t * 0.08;
      blimpRef.current.position.set(80 + Math.cos(a) * 140, 62, -20 + Math.sin(a) * 140);
      blimpRef.current.rotation.y = -a;
    }
    if (cloudsRef.current) {
      cloudsRef.current.position.x = Math.sin(t * 0.015) * 45;
    }
    if (flagRef.current) {
      decor.flags.forEach((f, i) => {
        flagDummy.position.set(f.x, 3.1, f.z);
        flagDummy.rotation.set(0, f.yaw + Math.sin(t * 5.2 + i) * 0.35, 0);
        flagDummy.scale.set(1, 1, 1);
        flagDummy.updateMatrix();
        flagRef.current!.setMatrixAt(i, flagDummy.matrix);
      });
      flagRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const startSample = track.samples[0];
  const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);
  const pitSample = track.samples[18];
  const pitYaw = Math.atan2(pitSample.tangent.x, pitSample.tangent.z);

  const grassTint = isNight ? '#1e3528' : isWet ? '#648269' : isSunset ? '#a8b08a' : '#d8f0d8';

  return (
    <group>
      {/* Textured Mowed Grass Terrain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[80, -0.05, -20]} receiveShadow>
        <planeGeometry args={[1600, 1600]} />
        <meshStandardMaterial
          map={grassTex}
          color={grassTint}
          roughness={isWet ? 0.65 : 0.96}
        />
      </mesh>

      {/* Gravel / Runoff Shoulder (CCW upward-facing!) */}
      <mesh geometry={runoffGeo} receiveShadow>
        <meshStandardMaterial
          map={gravelTex}
          color={isNight ? '#525660' : isWet ? '#888578' : '#e6dcc8'}
          roughness={isWet ? 0.45 : 0.96}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Main PBR Asphalt Circuit (FIXED CCW winding + normalMap + roughnessMap!) */}
      <mesh geometry={roadGeo} receiveShadow>
        <meshStandardMaterial
          map={asphaltPbr.map}
          normalMap={asphaltPbr.normalMap}
          normalScale={new THREE.Vector2(isWet ? 0.45 : 1.0, isWet ? 0.45 : 1.0)}
          roughnessMap={asphaltPbr.roughnessMap}
          color={isWet ? '#b8c8db' : isNight ? '#94a6be' : '#ffffff'}
          roughness={isWet ? 0.2 : 0.85}
          metalness={isWet ? 0.42 : 0.08}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Start/Finish Checkered Line */}
      <mesh
        position={[startSample.position.x, 0.085, startSample.position.z]}
        rotation={[-Math.PI / 2, 0, -startYaw]}
      >
        <planeGeometry args={[HALF_TRACK * 2, 4.0]} />
        <meshStandardMaterial map={checkerTex} roughness={isWet ? 0.25 : 0.68} />
      </mesh>

      {/* Painted F1 Starting Grid Boxes (2x3) */}
      {decor.gridBoxes.map((g, i) => (
        <mesh key={`grid-${i}`} position={[g.x, 0.08, g.z]} rotation={[-Math.PI / 2, 0, -g.yaw]}>
          <planeGeometry args={[2.5, 4.8]} />
          <meshStandardMaterial color="#f8fafc" transparent opacity={0.45} />
        </mesh>
      ))}

      {/* Glowing Pit Service Zone Marker */}
      <mesh
        position={[
          pitSample.position.x + pitSample.right.x * (HALF_TRACK + 0.9),
          0.08,
          pitSample.position.z + pitSample.right.z * (HALF_TRACK + 0.9),
        ]}
        rotation={[-Math.PI / 2, 0, -pitYaw]}
      >
        <planeGeometry args={[4.6, 46]} />
        <meshStandardMaterial
          color="#22c55e"
          emissive="#22c55e"
          emissiveIntensity={0.8}
          transparent
          opacity={0.45}
        />
      </mesh>

      {/* Start/Finish Gantry Arch + Overhead Lights */}
      <group
        position={[startSample.position.x, 0, startSample.position.z]}
        rotation={[0, startYaw, 0]}
      >
        <mesh position={[-HALF_TRACK - 2.4, 4.5, 0]} castShadow>
          <boxGeometry args={[1.2, 9, 1.2]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.55} />
        </mesh>
        <mesh position={[HALF_TRACK + 2.4, 4.5, 0]} castShadow>
          <boxGeometry args={[1.2, 9, 1.2]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.55} />
        </mesh>
        <mesh position={[0, 8.2, 0]} castShadow>
          <boxGeometry args={[HALF_TRACK * 2 + 6, 2.2, 1.6]} />
          <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.6} />
        </mesh>
        <mesh position={[0, 7.3, 0.84]}>
          <boxGeometry args={[HALF_TRACK * 2 + 4.8, 0.3, 0.1]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.6} />
        </mesh>
        <mesh position={[0, 7.3, -0.84]}>
          <boxGeometry args={[HALF_TRACK * 2 + 4.8, 0.3, 0.1]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.6} />
        </mesh>
      </group>

      {/* Sector 2 & 3 Overhead Bridges */}
      {decor.bridges.map((br, i) => (
        <group key={`br-${i}`} position={[br.x, 0, br.z]} rotation={[0, br.yaw, 0]}>
          <mesh position={[-HALF_TRACK - 3.6, 5, 0]} castShadow>
            <boxGeometry args={[1.8, 10, 2.4]} />
            <meshStandardMaterial color="#334155" roughness={0.6} />
          </mesh>
          <mesh position={[HALF_TRACK + 3.6, 5, 0]} castShadow>
            <boxGeometry args={[1.8, 10, 2.4]} />
            <meshStandardMaterial color="#334155" roughness={0.6} />
          </mesh>
          <mesh position={[0, 8.8, 0]} castShadow>
            <boxGeometry args={[HALF_TRACK * 2 + 9, 2.2, 2.6]} />
            <meshStandardMaterial map={sponsorTex} roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Multi-Tier Main Grandstand */}
      <group position={[-22, 0, -28]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[68, 9, 13]} />
          <meshStandardMaterial map={crowdTex} roughness={0.8} />
        </mesh>
        <mesh position={[0, 10.2, -1.5]} castShadow>
          <boxGeometry args={[72, 1.2, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.5} />
        </mesh>
      </group>

      {/* Pit Complex, Garages & Tall Timing Tower */}
      <group position={[20, 0, -26]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, 2.8, 0]} castShadow receiveShadow>
          <boxGeometry args={[62, 5.6, 10]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.58} />
        </mesh>
        <mesh position={[0, 5.9, 0]}>
          <boxGeometry args={[64, 0.8, 11]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        <mesh position={[0, 1.5, 5.1]}>
          <boxGeometry args={[52, 2.4, 0.2]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={isNight ? 1.5 : 0.4}
          />
        </mesh>
        <mesh position={[-26, 12, -2]} castShadow>
          <boxGeometry args={[7, 24, 7]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position={[-26, 20, 1.6]}>
          <boxGeometry args={[5.5, 5, 0.2]} />
          <meshStandardMaterial
            color="#f97316"
            emissive="#f97316"
            emissiveIntensity={isNight ? 1.8 : 0.65}
          />
        </mesh>
      </group>

      {/* Cruising Overhead Blimp */}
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

      {/* Drifting Sky Clouds (hidden in deep night) */}
      {!isNight && (
        <group ref={cloudsRef}>
          {decor.clouds.map((cl, i) => (
            <mesh key={`cloud-${i}`} position={[cl.x, cl.y, cl.z]} scale={[cl.sx, cl.sy, cl.sz]}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshBasicMaterial
                color={isWet ? '#94a3b8' : isSunset ? '#fed7aa' : '#ffffff'}
                transparent
                opacity={isWet ? 0.48 : 0.65}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Instanced Kerbs */}
      <instancedMesh
        key={`kerb-${track.id}`}
        ref={kerbRef}
        args={[undefined, undefined, decor.kerbs.length]}
        receiveShadow
      >
        <boxGeometry args={[1.15, 0.12, 2.6]} />
        <meshStandardMaterial roughness={isWet ? 0.28 : 0.6} />
      </instancedMesh>

      {/* Instanced Barriers */}
      <instancedMesh
        key={`barrier-${track.id}`}
        ref={barrierRef}
        args={[undefined, undefined, decor.barriers.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.7, 1.3, 4.9]} />
        <meshStandardMaterial roughness={0.62} />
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

      {/* Multi-Tiered Varied Forest Trees */}
      <instancedMesh
        key={`trunk-${track.id}`}
        ref={trunkRef}
        args={[undefined, undefined, decor.trees.length]}
        castShadow
      >
        <cylinderGeometry args={[0.32, 0.45, 3.8, 7]} />
        <meshStandardMaterial color="#5c3a21" roughness={0.92} />
      </instancedMesh>
      <instancedMesh
        key={`crown-${track.id}`}
        ref={crownRef}
        args={[undefined, undefined, decor.trees.length]}
        castShadow
      >
        <coneGeometry args={[2.7, 5.4, 8]} />
        <meshStandardMaterial roughness={0.86} />
      </instancedMesh>
      <instancedMesh
        key={`crowntop-${track.id}`}
        ref={crownTopRef}
        args={[undefined, undefined, decor.trees.length]}
        castShadow
      >
        <coneGeometry args={[2.2, 4.8, 8]} />
        <meshStandardMaterial roughness={0.84} />
      </instancedMesh>

      {/* Distant Varied Mountain Horizon Ring */}
      <instancedMesh
        key={`mtn-${track.id}`}
        ref={mountainRef}
        args={[undefined, undefined, decor.mountains.length]}
      >
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial roughness={0.96} />
      </instancedMesh>
    </group>
  );
}
