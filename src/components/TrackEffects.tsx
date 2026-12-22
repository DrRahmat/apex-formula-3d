import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CarState, WeatherMode } from '../game/store';
import { forwardFromHeading } from '../game/physics';

const MAX_SKIDS = 520;
const MAX_SMOKE = 180;
const MAX_RAIN = 260;

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  scale: number;
}

interface TrackEffectsProps {
  carsRef: React.MutableRefObject<CarState[]>;
  weather: WeatherMode;
  resetToken: number;
}

export function TrackEffects({ carsRef, weather, resetToken }: TrackEffectsProps) {
  const { camera } = useThree();
  const isWet = weather === 'wet';

  const skidMeshRef = useRef<THREE.InstancedMesh>(null);
  const smokeMeshRef = useRef<THREE.InstancedMesh>(null);
  const rainMeshRef = useRef<THREE.InstancedMesh>(null);

  const skidCursor = useRef(0);
  const smokeCursor = useRef(0);
  const spawnAccum = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  const smokePool = useRef<SmokeParticle[]>(
    Array.from({ length: MAX_SMOKE }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.7,
      scale: 0.5,
    }))
  );

  const rainOffsets = useMemo(
    () =>
      Array.from({ length: MAX_RAIN }, () => ({
        ox: (Math.random() - 0.5) * 68,
        oy: Math.random() * 28,
        oz: (Math.random() - 0.5) * 68,
        speed: 26 + Math.random() * 14,
      })),
    []
  );

  // Clear skid marks & smoke whenever track resets
  useEffect(() => {
    dummy.position.set(0, -100, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    if (skidMeshRef.current) {
      for (let i = 0; i < MAX_SKIDS; i++) {
        skidMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      skidMeshRef.current.instanceMatrix.needsUpdate = true;
    }
    if (smokeMeshRef.current) {
      for (let i = 0; i < MAX_SMOKE; i++) {
        smokeMeshRef.current.setMatrixAt(i, dummy.matrix);
        smokePool.current[i].active = false;
      }
      smokeMeshRef.current.instanceMatrix.needsUpdate = true;
    }
    skidCursor.current = 0;
    smokeCursor.current = 0;
  }, [resetToken, dummy]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const cars = carsRef.current;

    spawnAccum.current += dt;
    const shouldSpawn = spawnAccum.current >= 0.032;
    if (shouldSpawn) {
      spawnAccum.current = 0;

      for (const car of cars) {
        const speedAbs = Math.abs(car.speed);
        if (speedAbs < 6) continue;

        const [fx, fz] = forwardFromHeading(car.heading);
        // right vector from forward (fx, fz): (-fz, fx)
        const rx = -fz;
        const rz = fx;
        const rearDist = -1.32;
        const wheelSpread = 0.96;

        // Skid marks in dry or hard braking / slip
        if (skidMeshRef.current && car.slipAmount > 0.34 && !car.offTrack) {
          for (const side of [-1, 1]) {
            const wx = car.x + fx * rearDist + rx * (side * wheelSpread);
            const wz = car.z + fz * rearDist + rz * (side * wheelSpread);
            dummy.position.set(wx, 0.032, wz);
            dummy.rotation.set(-Math.PI / 2, 0, -car.heading);
            dummy.scale.set(0.36, Math.min(1.8, 0.7 + speedAbs * 0.015), 1);
            dummy.updateMatrix();
            const idx = skidCursor.current;
            skidMeshRef.current.setMatrixAt(idx, dummy.matrix);
            color.set(isWet ? '#1e293b' : '#09090b');
            skidMeshRef.current.setColorAt(idx, color);
            skidCursor.current = (idx + 1) % MAX_SKIDS;
          }
          skidMeshRef.current.instanceMatrix.needsUpdate = true;
          if (skidMeshRef.current.instanceColor) {
            skidMeshRef.current.instanceColor.needsUpdate = true;
          }
        }

        // Tire smoke (dry) or water spray roostertail (wet)
        const wantsSpray = isWet ? speedAbs > 14 : car.slipAmount > 0.42;
        if (wantsSpray) {
          for (const side of [-1, 1]) {
            const p = smokePool.current[smokeCursor.current];
            smokeCursor.current = (smokeCursor.current + 1) % MAX_SMOKE;
            const wx = car.x + fx * (rearDist - 0.35) + rx * (side * wheelSpread);
            const wz = car.z + fz * (rearDist - 0.35) + rz * (side * wheelSpread);
            p.active = true;
            p.x = wx + (Math.random() - 0.5) * 0.25;
            p.y = isWet ? 0.32 : 0.28;
            p.z = wz + (Math.random() - 0.5) * 0.25;
            p.vx = -fx * (isWet ? 4.5 : 1.5) + (Math.random() - 0.5) * 2.2;
            p.vy = (isWet ? 2.2 : 1.4) + Math.random() * 1.4;
            p.vz = -fz * (isWet ? 4.5 : 1.5) + (Math.random() - 0.5) * 2.2;
            p.age = 0;
            p.maxAge = isWet ? 0.45 + Math.random() * 0.2 : 0.55 + Math.random() * 0.35;
            p.scale = (isWet ? 0.42 : 0.36) + car.slipAmount * 0.35;
          }
        }
      }
    }

    // Update smoke/spray particles
    if (smokeMeshRef.current) {
      for (let i = 0; i < MAX_SMOKE; i++) {
        const p = smokePool.current[i];
        if (!p.active) {
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          smokeMeshRef.current.setMatrixAt(i, dummy.matrix);
          continue;
        }
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          smokeMeshRef.current.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const life = p.age / p.maxAge;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const s = p.scale * (0.65 + life * 1.45) * (1 - life * 0.6);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        smokeMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      smokeMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // Update 3D falling rain streaks around camera
    if (rainMeshRef.current) {
      rainMeshRef.current.visible = isWet;
      if (isWet) {
        const cx = camera.position.x;
        const cz = camera.position.z;
        for (let i = 0; i < MAX_RAIN; i++) {
          const r = rainOffsets[i];
          r.oy -= r.speed * dt;
          if (r.oy < 0) r.oy = 26 + Math.random() * 6;
          dummy.position.set(cx + r.ox, r.oy, cz + r.oz);
          dummy.rotation.set(0.12, 0, 0.08);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          rainMeshRef.current.setMatrixAt(i, dummy.matrix);
        }
        rainMeshRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      {/* Persistent Skid Marks Pool */}
      <instancedMesh ref={skidMeshRef} args={[undefined, undefined, MAX_SKIDS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          color="#111827"
          transparent
          opacity={isWet ? 0.28 : 0.42}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Tire Smoke / Wet Rain Spray Pool */}
      <instancedMesh ref={smokeMeshRef} args={[undefined, undefined, MAX_SMOKE]} frustumCulled={false}>
        <icosahedronGeometry args={[0.7, 0]} />
        <meshBasicMaterial
          color={isWet ? '#cfe8ff' : '#e2e8f0'}
          transparent
          opacity={isWet ? 0.36 : 0.32}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Falling Rain Streaks */}
      <instancedMesh
        ref={rainMeshRef}
        args={[undefined, undefined, MAX_RAIN]}
        frustumCulled={false}
        visible={isWet}
      >
        <boxGeometry args={[0.04, 1.45, 0.04]} />
        <meshBasicMaterial color="#bfdbfe" transparent opacity={0.48} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
