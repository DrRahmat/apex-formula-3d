import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Livery, TireCompound } from '../game/store';
import { PaintFinish } from '../game/career';
import { getEnvironmentTexture } from '../game/materials';
import { FormulaCar } from './FormulaCar';

interface GarageSceneProps {
  livery: Livery;
  tireCompound: TireCompound;
  paintFinish: PaintFinish;
  customGlbUrl: string | null;
}

export function GarageScene({
  livery,
  tireCompound,
  paintFinish,
  customGlbUrl,
}: GarageSceneProps) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const env = getEnvironmentTexture(gl, 'night', 'dry');
    scene.environment = env;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.2;
    gl.outputColorSpace = THREE.SRGBColorSpace;
  }, [gl, scene]);

  return (
    <>
      <color attach="background" args={['#090d16']} />
      <fog attach="fog" args={['#090d16', 14, 34]} />

      {/* Showroom Overhead Lighting Rig */}
      <hemisphereLight args={['#e2e8f0', '#0f172a', 0.85]} />
      <directionalLight
        position={[4, 8, 5]}
        intensity={2.4}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <spotLight
        position={[-5, 6, -4]}
        angle={0.65}
        penumbra={0.8}
        intensity={28}
        color="#38bdf8"
      />
      <spotLight
        position={[5, 5, -5]}
        angle={0.65}
        penumbra={0.8}
        intensity={22}
        color="#f97316"
      />

      {/* Polished Dark Showroom Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[42, 42]} />
        <meshStandardMaterial color="#111827" roughness={0.18} metalness={0.65} />
      </mesh>

      {/* Elevated Rotating Display Turntable + Glowing LED Rim */}
      <mesh position={[0, -0.01, 0]} receiveShadow>
        <cylinderGeometry args={[3.5, 3.65, 0.14, 48]} />
        <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.55} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.065, 0]}>
        <ringGeometry args={[3.42, 3.55, 64]} />
        <meshStandardMaterial
          color={livery.primary}
          emissive={livery.primary}
          emissiveIntensity={2.0}
        />
      </mesh>

      {/* Overhead LED Light Strips */}
      {[-2.2, 0, 2.2].map((lx, i) => (
        <mesh key={i} position={[lx, 4.6, 0]}>
          <boxGeometry args={[0.18, 0.08, 7.2]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive="#f8fafc"
            emissiveIntensity={2.2}
          />
        </mesh>
      ))}

      {/* Back Garage Wall & Motorsport Panels */}
      <mesh position={[0, 2.6, -8.5]} receiveShadow>
        <boxGeometry args={[24, 5.6, 0.4]} />
        <meshStandardMaterial color="#0f172a" roughness={0.75} metalness={0.25} />
      </mesh>
      <mesh position={[-8.5, 2.6, 0]} receiveShadow>
        <boxGeometry args={[0.4, 5.6, 20]} />
        <meshStandardMaterial color="#111827" roughness={0.75} />
      </mesh>
      <mesh position={[8.5, 2.6, 0]} receiveShadow>
        <boxGeometry args={[0.4, 5.6, 20]} />
        <meshStandardMaterial color="#111827" roughness={0.75} />
      </mesh>

      {/* Tool Cabinets & Spare Tire Rack */}
      <mesh position={[-6.2, 0.65, -6.8]} castShadow>
        <boxGeometry args={[2.6, 1.3, 0.9]} />
        <meshStandardMaterial color="#dc2626" roughness={0.35} metalness={0.45} />
      </mesh>
      <mesh position={[6.2, 0.85, -6.8]} castShadow>
        <boxGeometry args={[2.8, 1.7, 0.9]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.5} />
      </mesh>
      {[0, 0.46, 0.92].map((off, i) => (
        <mesh key={i} position={[5.6 + off * 1.1, 2.05, -6.8]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.38, 0.38, 0.36, 20]} />
          <meshStandardMaterial color="#14171d" roughness={0.88} />
        </mesh>
      ))}

      {/* The Player's Detailed Formula Car */}
      <group position={[0, 0.06, 0]}>
        <FormulaCar
          livery={livery}
          tireCompound={tireCompound}
          paintFinish={paintFinish}
          customGlbUrl={customGlbUrl}
        />
      </group>

      {/* Smooth 360° Touch & Mouse Orbit Inspection */}
      <OrbitControls
        enablePan={false}
        minDistance={3.8}
        maxDistance={10.5}
        minPolarAngle={0.35}
        maxPolarAngle={Math.PI / 2.1}
        autoRotate
        autoRotateSpeed={0.9}
      />
    </>
  );
}
