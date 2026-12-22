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
import { getAsphaltPBR, getCrowdTexture, getSponsorTexture } from '../game/materials';

function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#262b34';
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const v = 28 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Dark rubberized racing groove
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.28, 'rgba(0,0,0,0.28)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.14)');
  grad.addColorStop(0.72, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // Crisp track edge white lines + faint yellow shoulder accent
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(7, 0, 6, 512);
  ctx.fillRect(243, 0, 6, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(126, y + 6, 4, 30);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCrowdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 128);
  const palette = ['#ef4444', '#f8fafc', '#facc15', '#3b82f6', '#f97316', '#22c55e', '#cbd5e1'];
  for (let r = 0; r < 16; r++) {
    for (let c = 0; c < 42; c++) {
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
      ctx.fillRect(c * 6 + 1, r * 8 + 1, 4, 5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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
      indices.push(a, c, b, b, c, d);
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
  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const mountainRef = useRef<THREE.InstancedMesh>(null);
  const blimpRef = useRef<THREE.Group>(null);

  const asphaltPbr = useMemo(() => getAsphaltPBR(4), []);
  const crowdTex = useMemo(() => getCrowdTexture(), []);
  const sponsorTex = useMemo(() => getSponsorTexture(), []);
  const checkerTex = useMemo(() => createCheckeredTexture(), []);

  const roadGeo = useMemo(
    () => buildStripGeometry(track, -HALF_TRACK, HALF_TRACK, 0.02, 16),
    [track]
  );
  const runoffGeo = useMemo(
    () => buildStripGeometry(track, -WALL_OFFSET, WALL_OFFSET, 0.005, 16),
    [track]
  );

  const decor = useMemo(() => {
    const kerbs: { x: number; z: number; yaw: number; red: boolean }[] = [];
    const barriers: { x: number; z: number; yaw: number; red: boolean }[] = [];
    const sponsors: { x: number; z: number; yaw: number; color: string }[] = [];
    const trees: { x: number; z: number; scale: number }[] = [];
    const lamps: { x: number; z: number; yaw: number }[] = [];
    const bridges: { x: number; z: number; yaw: number }[] = [];

    const sponsorColors = ['#ef4444', '#0ea5e9', '#facc15', '#10b981', '#f97316', '#f8fafc'];

    for (let i = 0; i < TOTAL_SAMPLES; i++) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const isCorner = Math.abs(s.curvature) > 0.011;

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

      // Sponsor hoardings behind barriers
      if (i % 6 === 0) {
        for (const side of [-1, 1]) {
          const sp = s.position.clone().addScaledVector(s.right, side * (WALL_OFFSET + 1.8));
          sponsors.push({
            x: sp.x,
            z: sp.z,
            yaw,
            color: sponsorColors[(i + (side > 0 ? 2 : 0)) % sponsorColors.length],
          });
        }
      }

      // Stadium floodlight towers around the whole circuit
      if (i % 16 === 0) {
        const side = (i / 16) % 2 === 0 ? 1 : -1;
        const lp = s.position.clone().addScaledVector(s.right, side * (WALL_OFFSET + 5.5));
        lamps.push({ x: lp.x, z: lp.z, yaw: yaw + (side > 0 ? Math.PI : 0) });
      }

      // Overhead sponsor/pedestrian bridges at sectors 1, 2
      if (i === 140 || i === 280) {
        bridges.push({ x: s.position.x, z: s.position.z, yaw });
      }

      // Dense forest of trees outside the circuit
      if (i % 3 === 0) {
        for (const side of [-1, 1]) {
          const hash = Math.abs(Math.sin(i * 12.9898 + side * 78.233) * 43758.5453) % 1;
          const dist = WALL_OFFSET + 10 + hash * 48;
          const p = s.position.clone().addScaledVector(s.right, side * dist);
          const check = track.findClosest(p.x, p.z);
          if (Math.abs(check.lateral) > WALL_OFFSET + 7.5) {
            trees.push({ x: p.x, z: p.z, scale: 0.75 + hash * 1.15 });
          }
        }
      }
    }

    // Distant mountain / skyline ring
    const mountains: { x: number; z: number; sx: number; sy: number; sz: number; yaw: number }[] = [];
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const rad = 360 + Math.sin(i * 3.7) * 45;
      mountains.push({
        x: 80 + Math.cos(ang) * rad,
        z: -20 + Math.sin(ang) * rad,
        sx: 70 + (i % 3) * 28,
        sy: 48 + Math.abs(Math.sin(i * 1.9)) * 72,
        sz: 65 + (i % 4) * 22,
        yaw: ang,
      });
    }

    return { kerbs, barriers, sponsors, trees, lamps, bridges, mountains };
  }, [track]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (kerbRef.current) {
      decor.kerbs.forEach((k, i) => {
        dummy.position.set(k.x, 0.055, k.z);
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
        color.set(sp.color);
        sponsorRef.current!.setColorAt(i, color);
      });
      sponsorRef.current.instanceMatrix.needsUpdate = true;
      if (sponsorRef.current.instanceColor) sponsorRef.current.instanceColor.needsUpdate = true;
    }

    if (trunkRef.current && crownRef.current) {
      decor.trees.forEach((t, i) => {
        dummy.position.set(t.x, 1.9 * t.scale, t.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, 5.2 * t.scale, t.z);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        crownRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      crownRef.current.instanceMatrix.needsUpdate = true;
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
      });
      mountainRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [decor]);

  // Animated sky blimp orbiting high above the circuit
  useFrame((state) => {
    if (blimpRef.current) {
      const t = state.clock.elapsedTime * 0.08;
      blimpRef.current.position.set(80 + Math.cos(t) * 140, 62, -20 + Math.sin(t) * 140);
      blimpRef.current.rotation.y = -t;
    }
  });

  const startSample = track.samples[0];
  const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);
  const pitSample = track.samples[18];
  const pitYaw = Math.atan2(pitSample.tangent.x, pitSample.tangent.z);

  const grassColor = isNight ? '#112218' : isWet ? '#204229' : isSunset ? '#2e5d34' : '#2d6e3d';
  const mtnColor = isNight ? '#111827' : isSunset ? '#47344f' : isWet ? '#334155' : '#4b6b58';

  return (
    <group>
      {/* Massive Ground Plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[80, -0.05, -20]} receiveShadow>
        <planeGeometry args={[1600, 1600]} />
        <meshStandardMaterial color={grassColor} roughness={isWet ? 0.65 : 0.96} />
      </mesh>

      {/* Runoff Shoulder */}
      <mesh geometry={runoffGeo} receiveShadow>
        <meshStandardMaterial color={isNight ? '#33363f' : isWet ? '#5b5950' : '#9c937a'} roughness={isWet ? 0.45 : 0.98} />
      </mesh>

      {/* Main Asphalt Circuit (high-res PBR albedo + normal + roughness maps) */}
      <mesh geometry={roadGeo} receiveShadow>
        <meshStandardMaterial
          map={asphaltPbr.map}
          normalMap={asphaltPbr.normalMap}
          normalScale={new THREE.Vector2(isWet ? 0.45 : 0.9, isWet ? 0.45 : 0.9)}
          roughnessMap={asphaltPbr.roughnessMap}
          color={isWet ? '#b8c6d8' : isNight ? '#8da0b8' : '#ffffff'}
          roughness={isWet ? 0.24 : 0.88}
          metalness={isWet ? 0.42 : 0.06}
        />
      </mesh>

      {/* Start/Finish Checkered Line */}
      <mesh
        position={[startSample.position.x, 0.04, startSample.position.z]}
        rotation={[-Math.PI / 2, 0, -startYaw]}
      >
        <planeGeometry args={[HALF_TRACK * 2, 3.8]} />
        <meshStandardMaterial map={checkerTex} roughness={isWet ? 0.3 : 0.7} />
      </mesh>

      {/* Glowing Pit Service Zone Marker */}
      <mesh
        position={[
          pitSample.position.x + pitSample.right.x * (HALF_TRACK + 0.8),
          0.045,
          pitSample.position.z + pitSample.right.z * (HALF_TRACK + 0.8),
        ]}
        rotation={[-Math.PI / 2, 0, -pitYaw]}
      >
        <planeGeometry args={[4.5, 44]} />
        <meshStandardMaterial
          color="#22c55e"
          emissive="#22c55e"
          emissiveIntensity={0.65}
          transparent
          opacity={0.42}
        />
      </mesh>

      {/* Start/Finish Gantry Arch */}
      <group
        position={[startSample.position.x, 0, startSample.position.z]}
        rotation={[0, startYaw, 0]}
      >
        <mesh position={[-HALF_TRACK - 2.4, 4.5, 0]} castShadow>
          <boxGeometry args={[1.2, 9, 1.2]} />
          <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.5} />
        </mesh>
        <mesh position={[HALF_TRACK + 2.4, 4.5, 0]} castShadow>
          <boxGeometry args={[1.2, 9, 1.2]} />
          <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.5} />
        </mesh>
        <mesh position={[0, 8.2, 0]} castShadow>
          <boxGeometry args={[HALF_TRACK * 2 + 6, 2.1, 1.6]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.5} />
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
            <meshStandardMaterial color={i === 0 ? '#0284c7' : '#dc2626'} roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Multi-Tier Main Grandstand with Animated-feel Crowd Texture */}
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
          <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
        </mesh>
        <mesh position={[0, 5.9, 0]}>
          <boxGeometry args={[64, 0.8, 11]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        {/* Glowing Garage Bays */}
        <mesh position={[0, 1.5, 5.1]}>
          <boxGeometry args={[52, 2.4, 0.2]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={isNight ? 1.5 : 0.35}
          />
        </mesh>
        {/* Race Control / Timing Tower */}
        <mesh position={[-26, 12, -2]} castShadow>
          <boxGeometry args={[7, 24, 7]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position={[-26, 20, 1.6]}>
          <boxGeometry args={[5.5, 5, 0.2]} />
          <meshStandardMaterial
            color="#f97316"
            emissive="#f97316"
            emissiveIntensity={isNight ? 1.8 : 0.6}
          />
        </mesh>
      </group>

      {/* Cruising Overhead Blimp */}
      <group ref={blimpRef}>
        <mesh scale={[2.4, 1, 1]}>
          <sphereGeometry args={[5.5, 16, 12]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} metalness={0.2} />
        </mesh>
        <mesh position={[0, -5.8, 0]}>
          <boxGeometry args={[4.2, 1.6, 2.2]} />
          <meshStandardMaterial color="#ef4444" roughness={0.5} />
        </mesh>
      </group>

      {/* Instanced Kerbs */}
      <instancedMesh
        key={`kerb-${track.id}`}
        ref={kerbRef}
        args={[undefined, undefined, decor.kerbs.length]}
        receiveShadow
      >
        <boxGeometry args={[1.15, 0.1, 2.6]} />
        <meshStandardMaterial roughness={isWet ? 0.3 : 0.6} />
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
        <meshStandardMaterial roughness={0.65} />
      </instancedMesh>

      {/* Instanced Sponsor Hoardings */}
      <instancedMesh
        key={`sponsor-${track.id}`}
        ref={sponsorRef}
        args={[undefined, undefined, decor.sponsors.length]}
      >
        <boxGeometry args={[0.35, 1.4, 8.5]} />
        <meshStandardMaterial map={sponsorTex} roughness={0.45} />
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
          emissiveIntensity={isNight ? 3.2 : isSunset ? 1.2 : 0.15}
        />
      </instancedMesh>

      {/* Instanced Scenic Forest */}
      <instancedMesh
        key={`trunk-${track.id}`}
        ref={trunkRef}
        args={[undefined, undefined, decor.trees.length]}
        castShadow
      >
        <cylinderGeometry args={[0.32, 0.45, 3.8, 7]} />
        <meshStandardMaterial color="#5c3a21" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        key={`crown-${track.id}`}
        ref={crownRef}
        args={[undefined, undefined, decor.trees.length]}
        castShadow
      >
        <coneGeometry args={[2.6, 6.6, 7]} />
        <meshStandardMaterial color={isNight ? '#0f2918' : isWet ? '#173d25' : '#1e5631'} roughness={0.85} />
      </instancedMesh>

      {/* Distant Mountain Horizon Ring */}
      <instancedMesh
        key={`mtn-${track.id}`}
        ref={mountainRef}
        args={[undefined, undefined, decor.mountains.length]}
      >
        <coneGeometry args={[1, 1, 6]} />
        <meshStandardMaterial color={mtnColor} roughness={0.98} />
      </instancedMesh>
    </group>
  );
}
