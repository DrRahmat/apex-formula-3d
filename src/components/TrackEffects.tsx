import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CarState, GraphicsQuality, WeatherMode } from '../game/store';
import { forwardFromHeading } from '../game/physics';

const MAX_SKIDS = 520;
const MAX_SMOKE = 160;
const MAX_SPARKS = 80;
const MAX_RAIN = 240;

interface Particle {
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
  quality?: GraphicsQuality;
  resetToken: number;
}

export function TrackEffects({
  carsRef,
  weather,
  quality = 'medium',
  resetToken,
}: TrackEffectsProps) {
  const { camera } = useThree();
  const isWet = weather === 'wet';

  const skidMeshRef = useRef<THREE.InstancedMesh>(null);
  const smokeMeshRef = useRef<THREE.InstancedMesh>(null);
  const sparkMeshRef = useRef<THREE.InstancedMesh>(null);
  const rainMeshRef = useRef<THREE.InstancedMesh>(null);

  const skidCursor = useRef(0);
  const smokeCursor = useRef(0);
  const sparkCursor = useRef(0);
  const spawnAccum = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  const smokePool = useRef<Particle[]>(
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

  const sparkPool = useRef<Particle[]>(
    Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.28,
      scale: 1,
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
    if (sparkMeshRef.current) {
      for (let i = 0; i < MAX_SPARKS; i++) {
        sparkMeshRef.current.setMatrixAt(i, dummy.matrix);
        sparkPool.current[i].active = false;
      }
      sparkMeshRef.current.instanceMatrix.needsUpdate = true;
    }
    skidCursor.current = 0;
    smokeCursor.current = 0;
    sparkCursor.current = 0;
  }, [resetToken, dummy]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const cars = carsRef.current;

    spawnAccum.current += dt;
    const spawnInterval = quality === 'low' ? 0.055 : 0.032;
    if (spawnAccum.current >= spawnInterval) {
      spawnAccum.current = 0;

      for (const car of cars) {
        const speedAbs = Math.abs(car.speed);
        if (speedAbs < 6) continue;

        const cx = car.renderX;
        const cy = car.renderY;
        const cz = car.renderZ;
        const [fx, fz] = forwardFromHeading(car.renderHeading);
        const rx = -fz;
        const rz = fx;
        const rearDist = -1.34;
        const wheelSpread = 0.98;

        // Skid marks laid cleanly on the 3D asphalt surface
        if (skidMeshRef.current && car.slipAmount > 0.36 && !car.offTrack) {
          for (const side of [-1, 1]) {
            const wx = cx + fx * rearDist + rx * (side * wheelSpread);
            const wz = cz + fz * rearDist + rz * (side * wheelSpread);
            dummy.position.set(wx, cy + 0.082, wz);
            dummy.rotation.set(-Math.PI / 2, 0, -car.renderHeading);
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

        // Tire smoke (dry), gravel dust (offTrack), or water spray roostertail (wet)
        const wantsSpray = isWet ? speedAbs > 14 : car.slipAmount > 0.44;
        if (wantsSpray) {
          for (const side of [-1, 1]) {
            const p = smokePool.current[smokeCursor.current];
            smokeCursor.current = (smokeCursor.current + 1) % MAX_SMOKE;
            const wx = cx + fx * (rearDist - 0.35) + rx * (side * wheelSpread);
            const wz = cz + fz * (rearDist - 0.35) + rz * (side * wheelSpread);
            p.active = true;
            p.x = wx + (Math.random() - 0.5) * 0.24;
            p.y = cy + (isWet ? 0.34 : 0.28);
            p.z = wz + (Math.random() - 0.5) * 0.24;
            p.vx = -fx * (isWet ? 4.5 : 1.5) + (Math.random() - 0.5) * 2.0;
            p.vy = (isWet ? 2.1 : 1.35) + Math.random() * 1.2;
            p.vz = -fz * (isWet ? 4.5 : 1.5) + (Math.random() - 0.5) * 2.0;
            p.age = 0;
            p.maxAge = isWet ? 0.44 + Math.random() * 0.18 : 0.52 + Math.random() * 0.32;
            p.scale = (isWet ? 0.42 : 0.34) + car.slipAmount * 0.32;
          }
        }

        // Titanium plank sparks over high-speed kerbs or top-speed downforce bottoming!
        if (
          quality !== 'low' &&
          !isWet &&
          ((car.onKerb && speedAbs > 36) || (car.boosting && speedAbs > 84 && Math.random() < 0.45))
        ) {
          for (let k = 0; k < 2; k++) {
            const sp = sparkPool.current[sparkCursor.current];
            sparkCursor.current = (sparkCursor.current + 1) % MAX_SPARKS;
            sp.active = true;
            sp.x = cx - fx * 1.5 + (Math.random() - 0.5) * 0.5;
            sp.y = cy + 0.14;
            sp.z = cz - fz * 1.5 + (Math.random() - 0.5) * 0.5;
            sp.vx = -fx * (6 + Math.random() * 5) + (Math.random() - 0.5) * 3.5;
            sp.vy = 1.8 + Math.random() * 2.6;
            sp.vz = -fz * (6 + Math.random() * 5) + (Math.random() - 0.5) * 3.5;
            sp.age = 0;
            sp.maxAge = 0.18 + Math.random() * 0.14;
            sp.scale = 1;
          }
        }
      }
    }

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

    if (sparkMeshRef.current) {
      for (let i = 0; i < MAX_SPARKS; i++) {
        const sp = sparkPool.current[i];
        if (!sp.active) {
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          sparkMeshRef.current.setMatrixAt(i, dummy.matrix);
          continue;
        }
        sp.age += dt;
        if (sp.age >= sp.maxAge) {
          sp.active = false;
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          sparkMeshRef.current.setMatrixAt(i, dummy.matrix);
          continue;
        }
        sp.vy -= 9.8 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;
        const fade = 1 - sp.age / sp.maxAge;
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.rotation.set(0, Math.atan2(sp.vx, sp.vz), 0);
        dummy.scale.set(0.04, 0.04, 0.35 * fade);
        dummy.updateMatrix();
        sparkMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      sparkMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (rainMeshRef.current) {
      rainMeshRef.current.visible = isWet;
      if (isWet) {
        const cx = camera.position.x;
        const cy = camera.position.y;
        const cz = camera.position.z;
        const count = quality === 'low' ? 120 : MAX_RAIN;
        for (let i = 0; i < count; i++) {
          const r = rainOffsets[i];
          r.oy -= r.speed * dt;
          if (r.oy < -4) r.oy = 24 + Math.random() * 6;
          dummy.position.set(cx + r.ox, cy + r.oy - 4, cz + r.oz);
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
      <instancedMesh ref={skidMeshRef} args={[undefined, undefined, MAX_SKIDS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          color="#111827"
          transparent
          opacity={isWet ? 0.28 : 0.42}
          depthWrite={false}
        />
      </instancedMesh>

      <instancedMesh ref={smokeMeshRef} args={[undefined, undefined, MAX_SMOKE]} frustumCulled={false}>
        <icosahedronGeometry args={[0.7, 0]} />
        <meshBasicMaterial
          color={isWet ? '#cfe8ff' : '#e2e8f0'}
          transparent
          opacity={isWet ? 0.34 : 0.28}
          depthWrite={false}
        />
      </instancedMesh>

      <instancedMesh ref={sparkMeshRef} args={[undefined, undefined, MAX_SPARKS]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.92} />
      </instancedMesh>

      <instancedMesh
        ref={rainMeshRef}
        args={[undefined, undefined, MAX_RAIN]}
        frustumCulled={false}
        visible={isWet}
      >
        <boxGeometry args={[0.035, 1.4, 0.035]} />
        <meshBasicMaterial color="#bfdbfe" transparent opacity={0.45} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
