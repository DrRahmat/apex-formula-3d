import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Livery, TIRE_SPECS, TireCompound } from '../game/store';
import { PaintFinish } from '../game/career';
import { getCarbonPBR, getContactShadowTexture } from '../game/materials';

export interface FormulaCarHandle {
  sync: (
    x: number,
    y: number,
    z: number,
    heading: number,
    roll: number,
    pitch: number,
    suspOffset: number,
    steerAngle: number,
    wheelSpin: number,
    braking: boolean,
    boosting: boolean
  ) => void;
}

interface FormulaCarProps {
  livery: Livery;
  tireCompound?: TireCompound;
  paintFinish?: PaintFinish;
  customGlbUrl?: string | null;
}

interface LoftSection {
  z: number;
  yBottom: number;
  yTop: number;
  halfWidthBottom: number;
  halfWidthTop: number;
  xCenter?: number;
}

function buildLoftedGeometry(sections: LoftSection[], radialSegs = 16): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = sections[0].z;
  const zSpan = Math.max(0.01, sections[sections.length - 1].z - zMin);

  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const xc = sec.xCenter ?? 0;
    const cy = (sec.yBottom + sec.yTop) * 0.5;
    const ry = Math.max(0.01, (sec.yTop - sec.yBottom) * 0.5);
    const v = (sec.z - zMin) / zSpan;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // +1 top, -1 bottom
      // Smooth rounded superellipse profile (wider flat floor, rounded aero top)
      const topBlend = cosT * 0.5 + 0.5;
      const rx = sec.halfWidthBottom + (sec.halfWidthTop - sec.halfWidthBottom) * topBlend;
      const sgnSin = Math.sign(sinT);
      const sgnCos = Math.sign(cosT);
      const px = xc + sgnSin * Math.pow(Math.abs(sinT), 0.82) * rx;
      const py = cy + sgnCos * Math.pow(Math.abs(cosT), 0.86) * ry;

      positions.push(px, py, sec.z);
      uvs.push(u, v);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = a + 1;
      const c = (i + 1) * ringStride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Front & rear endcaps
  const frontCenterIdx = positions.length / 3;
  const fSec = sections[0];
  positions.push(fSec.xCenter ?? 0, (fSec.yBottom + fSec.yTop) * 0.5, fSec.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(frontCenterIdx, j, j + 1);
  }

  const rearCenterIdx = positions.length / 3;
  const rSec = sections[sections.length - 1];
  const lastRing = (sections.length - 1) * ringStride;
  positions.push(rSec.xCenter ?? 0, (rSec.yBottom + rSec.yTop) * 0.5, rSec.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(rearCenterIdx, lastRing + j + 1, lastRing + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

let cachedMonocoqueGeo: THREE.BufferGeometry | null = null;
function getMonocoqueGeometry(): THREE.BufferGeometry {
  if (cachedMonocoqueGeo) return cachedMonocoqueGeo;
  // 3D sculpted F1 nose, survival cell, airbox & coke-bottle engine cover
  cachedMonocoqueGeo = buildLoftedGeometry(
    [
      { z: -2.36, yBottom: 0.20, yTop: 0.27, halfWidthBottom: 0.08, halfWidthTop: 0.06 },
      { z: -1.95, yBottom: 0.19, yTop: 0.36, halfWidthBottom: 0.15, halfWidthTop: 0.13 },
      { z: -1.45, yBottom: 0.18, yTop: 0.48, halfWidthBottom: 0.22, halfWidthTop: 0.20 },
      { z: -0.95, yBottom: 0.16, yTop: 0.59, halfWidthBottom: 0.28, halfWidthTop: 0.26 },
      { z: -0.48, yBottom: 0.15, yTop: 0.63, halfWidthBottom: 0.34, halfWidthTop: 0.31 },
      { z: 0.02, yBottom: 0.15, yTop: 0.66, halfWidthBottom: 0.35, halfWidthTop: 0.30 },
      { z: 0.22, yBottom: 0.15, yTop: 0.96, halfWidthBottom: 0.33, halfWidthTop: 0.17 },
      { z: 0.62, yBottom: 0.15, yTop: 0.88, halfWidthBottom: 0.29, halfWidthTop: 0.13 },
      { z: 1.15, yBottom: 0.16, yTop: 0.72, halfWidthBottom: 0.22, halfWidthTop: 0.09 },
      { z: 1.65, yBottom: 0.18, yTop: 0.54, halfWidthBottom: 0.14, halfWidthTop: 0.07 },
      { z: 1.98, yBottom: 0.24, yTop: 0.46, halfWidthBottom: 0.09, halfWidthTop: 0.06 },
    ],
    18
  );
  return cachedMonocoqueGeo;
}

let cachedLeftSidepodGeo: THREE.BufferGeometry | null = null;
let cachedRightSidepodGeo: THREE.BufferGeometry | null = null;
function getSidepodGeometry(side: -1 | 1): THREE.BufferGeometry {
  if (side === -1 && cachedLeftSidepodGeo) return cachedLeftSidepodGeo;
  if (side === 1 && cachedRightSidepodGeo) return cachedRightSidepodGeo;

  const geo = buildLoftedGeometry(
    [
      { z: -0.58, yBottom: 0.25, yTop: 0.55, halfWidthBottom: 0.17, halfWidthTop: 0.23, xCenter: side * 0.53 },
      { z: -0.32, yBottom: 0.18, yTop: 0.57, halfWidthBottom: 0.23, halfWidthTop: 0.28, xCenter: side * 0.58 },
      { z: 0.12, yBottom: 0.16, yTop: 0.54, halfWidthBottom: 0.25, halfWidthTop: 0.26, xCenter: side * 0.56 },
      { z: 0.62, yBottom: 0.16, yTop: 0.47, halfWidthBottom: 0.22, halfWidthTop: 0.19, xCenter: side * 0.46 },
      { z: 1.12, yBottom: 0.16, yTop: 0.39, halfWidthBottom: 0.16, halfWidthTop: 0.13, xCenter: side * 0.34 },
      { z: 1.48, yBottom: 0.18, yTop: 0.33, halfWidthBottom: 0.10, halfWidthTop: 0.08, xCenter: side * 0.24 },
    ],
    14
  );
  if (side === -1) cachedLeftSidepodGeo = geo;
  else cachedRightSidepodGeo = geo;
  return geo;
}

const tireGeoCache = new Map<string, THREE.BufferGeometry>();
function getRoundedTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const key = `${radius}-${width}`;
  const existing = tireGeoCache.get(key);
  if (existing) return existing;

  // LatheGeometry revolves around Y (X=radius, Y=axial offset). Rotate Z by PI/2 so axle is X!
  const hw = width * 0.5;
  const rimR = radius * 0.55;
  const shoulder = width * 0.16;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR, -hw * 0.86),
    new THREE.Vector2(radius * 0.82, -hw),
    new THREE.Vector2(radius * 0.96, -hw + shoulder * 0.45),
    new THREE.Vector2(radius, -hw + shoulder),
    new THREE.Vector2(radius, hw - shoulder),
    new THREE.Vector2(radius * 0.96, hw - shoulder * 0.45),
    new THREE.Vector2(radius * 0.82, hw),
    new THREE.Vector2(rimR, hw * 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  tireGeoCache.set(key, geo);
  return geo;
}

// Helper for 3D carbon suspension wishbone / pushrod tubes connecting two 3D points
function SuspensionLink({
  from,
  to,
  radius = 0.017,
}: {
  from: [number, number, number];
  to: [number, number, number];
  radius?: number;
}) {
  const { pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    const l = dir.length();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
    return { pos: [mid.x, mid.y, mid.z] as [number, number, number], quat: q, len: l };
  }, [from, to]);

  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[radius, radius, len, 6]} />
      <meshStandardMaterial color="#151922" roughness={0.38} metalness={0.65} />
    </mesh>
  );
}

export const FormulaCar = forwardRef<FormulaCarHandle, FormulaCarProps>(
  ({ livery, tireCompound = 'medium', paintFinish = 'gloss', customGlbUrl }, ref) => {
    const paintRoughness = paintFinish === 'matte' ? 0.68 : paintFinish === 'metallic' ? 0.14 : 0.18;
    const paintMetalness = paintFinish === 'matte' ? 0.12 : paintFinish === 'metallic' ? 0.84 : 0.44;
    const paintClearcoat = paintFinish === 'matte' ? 0.08 : 1.0;

    const rootRef = useRef<THREE.Group>(null);
    const bodyRef = useRef<THREE.Group>(null);
    const flSteerRef = useRef<THREE.Group>(null);
    const frSteerRef = useRef<THREE.Group>(null);
    const steerWheelRef = useRef<THREE.Group>(null);
    const drsFlapRef = useRef<THREE.Mesh>(null);
    const wheelRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
    const brakeLightRef = useRef<THREE.MeshStandardMaterial>(null);
    const rotorMatRef = useRef<THREE.MeshStandardMaterial>(null);
    const flameRef = useRef<THREE.Mesh>(null);
    const [customScene, setCustomScene] = useState<THREE.Group | null>(null);

    const carbon = useMemo(() => getCarbonPBR(), []);
    const contactShadowTex = useMemo(() => getContactShadowTexture(), []);
    const monocoqueGeo = useMemo(() => getMonocoqueGeometry(), []);
    const leftPodGeo = useMemo(() => getSidepodGeometry(-1), []);
    const rightPodGeo = useMemo(() => getSidepodGeometry(1), []);
    const frontTireGeo = useMemo(() => getRoundedTireGeometry(0.36, 0.36), []);
    const rearTireGeo = useMemo(() => getRoundedTireGeometry(0.375, 0.45), []);
    const tireColor = TIRE_SPECS[tireCompound].color;

    useEffect(() => {
      if (!customGlbUrl) {
        setCustomScene(null);
        return;
      }
      let cancelled = false;
      const loader = new GLTFLoader();
      loader.load(
        customGlbUrl,
        (gltf) => {
          if (cancelled) return;
          const scene = gltf.scene;
          const box = new THREE.Box3().setFromObject(scene);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const maxDim = Math.max(size.x, size.z, 0.01);
          const scale = 4.65 / maxDim;
          scene.scale.setScalar(scale);
          scene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
          scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });

          const wrapper = new THREE.Group();
          wrapper.add(scene);
          setCustomScene(wrapper);
        },
        undefined,
        () => {
          if (!cancelled) setCustomScene(null);
        }
      );

      return () => {
        cancelled = true;
      };
    }, [customGlbUrl]);

    useImperativeHandle(ref, () => ({
      sync(x, y, z, heading, roll, pitch, suspOffset, steerAngle, wheelSpin, braking, boosting) {
        if (rootRef.current) {
          rootRef.current.position.set(x, y, z);
          rootRef.current.rotation.y = -heading;
        }
        if (bodyRef.current) {
          bodyRef.current.position.y = suspOffset;
          bodyRef.current.rotation.z = roll;
          bodyRef.current.rotation.x = pitch;
        }
        if (flSteerRef.current) flSteerRef.current.rotation.y = steerAngle;
        if (frSteerRef.current) frSteerRef.current.rotation.y = steerAngle;
        if (steerWheelRef.current) steerWheelRef.current.rotation.z = steerAngle * 2.2;
        if (drsFlapRef.current) {
          const targetAngle = boosting ? 0.02 : 0.38;
          drsFlapRef.current.rotation.x += (targetAngle - drsFlapRef.current.rotation.x) * 0.25;
        }
        for (const w of wheelRefs.current) {
          if (w) w.rotation.x = -wheelSpin;
        }
        if (brakeLightRef.current) {
          brakeLightRef.current.emissiveIntensity = braking ? 4.5 : 0.55;
        }
        if (rotorMatRef.current) {
          const targetGlow = braking ? 2.4 : 0.0;
          rotorMatRef.current.emissiveIntensity +=
            (targetGlow - rotorMatRef.current.emissiveIntensity) * 0.2;
        }
        if (flameRef.current) {
          flameRef.current.visible = boosting;
          if (boosting) {
            const s = 0.85 + Math.sin(wheelSpin * 2.3) * 0.25;
            flameRef.current.scale.set(1, 1, s);
          }
        }
      },
    }));

    const spokeAngles = useMemo(() => [0, 1, 2, 3, 4].map((i) => (i / 5) * Math.PI * 2), []);

    const renderWheel = (idx: number, radius: number, width: number, isFront: boolean) => (
      <group>
        {/* Non-spinning brake rotor & caliper inside upright */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.44, radius * 0.44, width * 0.22, 16]} />
          <meshStandardMaterial
            ref={idx === 0 ? rotorMatRef : undefined}
            color="#475569"
            emissive="#f97316"
            emissiveIntensity={0}
            roughness={0.4}
            metalness={0.85}
          />
        </mesh>
        <mesh position={[0, radius * 0.22, isFront ? -0.1 : 0.1]}>
          <boxGeometry args={[width * 0.34, 0.14, 0.1]} />
          <meshStandardMaterial color={livery.accent} roughness={0.28} metalness={0.55} />
        </mesh>

        {/* Spinning rounded tire & 10-spoke concave rim */}
        <group
          ref={(el) => {
            wheelRefs.current[idx] = el;
          }}
        >
          <mesh geometry={isFront ? frontTireGeo : rearTireGeo} castShadow>
            <meshStandardMaterial color="#15181f" roughness={0.78} metalness={0.08} />
          </mesh>

          {/* Compound colored sidewall rings */}
          <mesh rotation={[0, Math.PI / 2, 0]} position={[width * 0.47, 0, 0]}>
            <ringGeometry args={[radius * 0.62, radius * 0.71, 28]} />
            <meshStandardMaterial color={tireColor} roughness={0.4} side={THREE.DoubleSide} />
          </mesh>
          <mesh rotation={[0, -Math.PI / 2, 0]} position={[-width * 0.47, 0, 0]}>
            <ringGeometry args={[radius * 0.62, radius * 0.71, 28]} />
            <meshStandardMaterial color={tireColor} roughness={0.4} side={THREE.DoubleSide} />
          </mesh>

          {/* Inner metallic wheel barrel */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[radius * 0.56, radius * 0.56, width * 0.82, 20, 1, true]} />
            <meshStandardMaterial
              color="#0f172a"
              roughness={0.26}
              metalness={0.88}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* 5 Twin-Spoke 3D Forged Alloy Rim (Outer face) */}
          {spokeAngles.map((ang, sIdx) => (
            <group key={sIdx} position={[width * 0.41, 0, 0]} rotation={[ang, 0, 0]}>
              <mesh position={[0, radius * 0.28, 0.022]}>
                <boxGeometry args={[0.026, radius * 0.5, 0.022]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.9} />
              </mesh>
              <mesh position={[0, radius * 0.28, -0.022]}>
                <boxGeometry args={[0.026, radius * 0.5, 0.022]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.9} />
              </mesh>
            </group>
          ))}

          {/* Center-lock anodized wheel nut */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[radius * 0.13, radius * 0.13, width * 0.92, 10]} />
            <meshStandardMaterial color={livery.primary} roughness={0.25} metalness={0.8} />
          </mesh>
        </group>
      </group>
    );

    return (
      <group ref={rootRef}>
        {/* Soft Ground Contact Ambient-Occlusion Shadow hugging the asphalt */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.068, -0.05]}>
          <planeGeometry args={[2.55, 5.15]} />
          <meshBasicMaterial
            map={contactShadowTex}
            transparent
            opacity={0.78}
            depthWrite={false}
          />
        </mesh>

        <group ref={bodyRef}>
          {customScene ? (
            <primitive object={customScene} />
          ) : (
            <>
              {/* Sculpted Carbon-Fiber Venturi Floor & Edge Wing */}
              <mesh position={[0, 0.13, 0.16]} castShadow receiveShadow>
                <boxGeometry args={[1.88, 0.048, 3.55]} />
                <meshStandardMaterial
                  color="#0e1219"
                  normalMap={carbon.normalMap}
                  roughnessMap={carbon.roughnessMap}
                  roughness={0.5}
                  metalness={0.4}
                />
              </mesh>
              {/* Floor Edge Aero Scroll */}
              <mesh position={[-0.95, 0.155, 0.25]}>
                <boxGeometry args={[0.05, 0.05, 2.4]} />
                <meshStandardMaterial color={livery.accent} roughness={0.35} />
              </mesh>
              <mesh position={[0.95, 0.155, 0.25]}>
                <boxGeometry args={[0.05, 0.05, 2.4]} />
                <meshStandardMaterial color={livery.accent} roughness={0.35} />
              </mesh>

              {/* 5-Channel Rear Diffuser Ramp & Strakes */}
              <mesh position={[0, 0.22, 1.92]} rotation={[0.24, 0, 0]}>
                <boxGeometry args={[1.38, 0.04, 0.44]} />
                <meshStandardMaterial
                  color="#0e1219"
                  normalMap={carbon.normalMap}
                  roughness={0.48}
                  metalness={0.42}
                />
              </mesh>
              {[-0.56, -0.28, 0, 0.28, 0.56].map((sx, i) => (
                <mesh key={i} position={[sx, 0.22, 1.95]} rotation={[0.2, 0, 0]}>
                  <boxGeometry args={[0.028, 0.2, 0.42]} />
                  <meshStandardMaterial color="#0b0f17" roughness={0.45} metalness={0.45} />
                </mesh>
              ))}

              {/* 3D Lofted Tapered Monocoque, Nose Cone & Coke-Bottle Engine Cover */}
              <mesh geometry={monocoqueGeo} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={livery.primary}
                  roughness={paintRoughness}
                  metalness={paintMetalness}
                  clearcoat={paintClearcoat}
                  clearcoatRoughness={0.06}
                />
              </mesh>

              {/* Nose & Spine Accent Livery Fin */}
              <mesh position={[0, 0.43, -1.48]} rotation={[0.21, 0, 0]}>
                <boxGeometry args={[0.14, 0.025, 1.4]} />
                <meshPhysicalMaterial color={livery.accent} roughness={0.2} clearcoat={0.9} />
              </mesh>

              {/* 3D Lofted Coke-Bottle Undercut Sidepods */}
              <mesh geometry={leftPodGeo} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={livery.primary}
                  roughness={paintRoughness}
                  metalness={paintMetalness}
                  clearcoat={paintClearcoat}
                  clearcoatRoughness={0.07}
                />
              </mesh>
              <mesh geometry={rightPodGeo} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={livery.primary}
                  roughness={paintRoughness}
                  metalness={paintMetalness}
                  clearcoat={paintClearcoat}
                  clearcoatRoughness={0.07}
                />
              </mesh>

              {/* Sidepod Secondary Lower Swoop Accent */}
              <mesh position={[-0.64, 0.27, 0.12]} rotation={[0, 0.12, 0]}>
                <boxGeometry args={[0.09, 0.07, 1.35]} />
                <meshPhysicalMaterial color={livery.accent} roughness={0.22} clearcoat={0.9} />
              </mesh>
              <mesh position={[0.64, 0.27, 0.12]} rotation={[0, -0.12, 0]}>
                <boxGeometry args={[0.09, 0.07, 1.35]} />
                <meshPhysicalMaterial color={livery.accent} roughness={0.22} clearcoat={0.9} />
              </mesh>

              {/* Deep Dark Radiator Scoops & Airbox Intake */}
              <mesh position={[-0.54, 0.42, -0.59]}>
                <boxGeometry args={[0.32, 0.18, 0.08]} />
                <meshStandardMaterial color="#04060a" roughness={0.92} />
              </mesh>
              <mesh position={[0.54, 0.42, -0.59]}>
                <boxGeometry args={[0.32, 0.18, 0.08]} />
                <meshStandardMaterial color="#04060a" roughness={0.92} />
              </mesh>
              <mesh position={[0, 0.87, 0.18]}>
                <cylinderGeometry args={[0.11, 0.11, 0.1, 14]} />
                <meshStandardMaterial color="#04060a" roughness={0.9} />
              </mesh>

              {/* Carbon Shark Fin & Broadcast T-Cam */}
              <mesh position={[0, 0.86, 0.98]} castShadow>
                <boxGeometry args={[0.032, 0.3, 1.25]} />
                <meshStandardMaterial
                  color={livery.secondary}
                  normalMap={carbon.normalMap}
                  roughness={0.35}
                  metalness={0.5}
                />
              </mesh>
              <mesh position={[0, 1.04, 0.22]}>
                <boxGeometry args={[0.34, 0.036, 0.12]} />
                <meshStandardMaterial color="#facc15" roughness={0.3} />
              </mesh>

              {/* Sculpted Cockpit Tub, Headrest & Animated F1 Steering Wheel */}
              <mesh position={[0, 0.62, -0.14]}>
                <boxGeometry args={[0.48, 0.14, 0.82]} />
                <meshStandardMaterial color="#070a11" roughness={0.85} />
              </mesh>
              <group ref={steerWheelRef} position={[0, 0.66, -0.44]} rotation={[-0.32, 0, 0]}>
                <mesh>
                  <boxGeometry args={[0.25, 0.13, 0.032]} />
                  <meshStandardMaterial color="#111827" roughness={0.45} metalness={0.5} />
                </mesh>
                <mesh position={[0, 0.042, 0.018]}>
                  <boxGeometry args={[0.15, 0.018, 0.01]} />
                  <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.8} />
                </mesh>
              </group>

              {/* Rear-View Aero Mirrors */}
              <mesh position={[-0.44, 0.66, -0.36]}>
                <boxGeometry args={[0.15, 0.055, 0.08]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>
              <mesh position={[0.44, 0.66, -0.36]}>
                <boxGeometry args={[0.15, 0.055, 0.08]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>

              {/* Curved Titanium Halo Protection Structure */}
              <mesh position={[0, 0.8, -0.18]} rotation={[0.14, 0, 0]}>
                <torusGeometry args={[0.27, 0.032, 12, 24, Math.PI]} />
                <meshStandardMaterial color="#181f2c" roughness={0.26} metalness={0.82} />
              </mesh>
              <mesh position={[0, 0.71, -0.45]} rotation={[0.46, 0, 0]}>
                <cylinderGeometry args={[0.022, 0.026, 0.28, 10]} />
                <meshStandardMaterial color="#181f2c" roughness={0.26} metalness={0.82} />
              </mesh>

              {/* Driver Shoulders, Glossy Helmet & Metallic Iridium Visor */}
              <mesh position={[0, 0.62, -0.06]}>
                <boxGeometry args={[0.36, 0.16, 0.28]} />
                <meshStandardMaterial color={livery.primary} roughness={0.65} />
              </mesh>
              <mesh position={[0, 0.76, -0.06]} castShadow>
                <sphereGeometry args={[0.175, 20, 16]} />
                <meshPhysicalMaterial
                  color={livery.helmet}
                  roughness={0.12}
                  metalness={0.32}
                  clearcoat={1.0}
                />
              </mesh>
              <mesh position={[0, 0.77, -0.17]} rotation={[0.08, 0, 0]}>
                <cylinderGeometry args={[0.165, 0.165, 0.075, 16, 1, false, -0.95, 1.9]} />
                <meshPhysicalMaterial
                  color="#020617"
                  roughness={0.04}
                  metalness={0.96}
                  clearcoat={1.0}
                />
              </mesh>

              {/* Swept V-Angle Multi-Element Front Wing + Sculpted Endplates */}
              <group position={[0, 0, 0]}>
                {/* Left swept wing elements */}
                <mesh position={[-0.54, 0.155, -2.26]} rotation={[0.06, 0.11, -0.02]} castShadow>
                  <boxGeometry args={[1.08, 0.036, 0.34]} />
                  <meshStandardMaterial
                    color="#0f141d"
                    normalMap={carbon.normalMap}
                    roughness={0.4}
                    metalness={0.48}
                  />
                </mesh>
                <mesh position={[0.54, 0.155, -2.26]} rotation={[0.06, -0.11, 0.02]} castShadow>
                  <boxGeometry args={[1.08, 0.036, 0.34]} />
                  <meshStandardMaterial
                    color="#0f141d"
                    normalMap={carbon.normalMap}
                    roughness={0.4}
                    metalness={0.48}
                  />
                </mesh>
                {/* Second & third cambered upper cascades */}
                <mesh position={[-0.52, 0.21, -2.16]} rotation={[0.2, 0.1, -0.03]}>
                  <boxGeometry args={[1.02, 0.026, 0.18]} />
                  <meshPhysicalMaterial color={livery.primary} roughness={0.18} clearcoat={1.0} />
                </mesh>
                <mesh position={[0.52, 0.21, -2.16]} rotation={[0.2, -0.1, 0.03]}>
                  <boxGeometry args={[1.02, 0.026, 0.18]} />
                  <meshPhysicalMaterial color={livery.primary} roughness={0.18} clearcoat={1.0} />
                </mesh>
                <mesh position={[-0.5, 0.26, -2.08]} rotation={[0.32, 0.09, -0.03]}>
                  <boxGeometry args={[0.96, 0.022, 0.14]} />
                  <meshPhysicalMaterial color={livery.accent} roughness={0.18} clearcoat={1.0} />
                </mesh>
                <mesh position={[0.5, 0.26, -2.08]} rotation={[0.32, -0.09, 0.03]}>
                  <boxGeometry args={[0.96, 0.022, 0.14]} />
                  <meshPhysicalMaterial color={livery.accent} roughness={0.18} clearcoat={1.0} />
                </mesh>
                {/* Curved Front Wing Endplates */}
                <mesh position={[-1.06, 0.26, -2.2]} rotation={[0, 0, -0.08]} castShadow>
                  <boxGeometry args={[0.036, 0.26, 0.56]} />
                  <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
                </mesh>
                <mesh position={[1.06, 0.26, -2.2]} rotation={[0, 0, 0.08]} castShadow>
                  <boxGeometry args={[0.036, 0.26, 0.56]} />
                  <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
                </mesh>
              </group>

              {/* Twin Swan-Neck Rear Wing + Beam Wing + Animated DRS Flap */}
              <mesh position={[-0.09, 0.68, 1.88]} rotation={[-0.14, 0, 0]}>
                <boxGeometry args={[0.03, 0.54, 0.16]} />
                <meshStandardMaterial color="#0e121a" roughness={0.45} metalness={0.5} />
              </mesh>
              <mesh position={[0.09, 0.68, 1.88]} rotation={[-0.14, 0, 0]}>
                <boxGeometry args={[0.03, 0.54, 0.16]} />
                <meshStandardMaterial color="#0e121a" roughness={0.45} metalness={0.5} />
              </mesh>
              {/* Lower Beam Wing */}
              <mesh position={[0, 0.46, 1.94]} rotation={[0.16, 0, 0]}>
                <boxGeometry args={[1.18, 0.03, 0.2]} />
                <meshStandardMaterial color="#0e121a" roughness={0.45} metalness={0.45} />
              </mesh>
              {/* Rear Wing Mainplane */}
              <mesh position={[0, 0.91, 1.95]} rotation={[0.08, 0, 0]} castShadow>
                <boxGeometry args={[1.48, 0.055, 0.3]} />
                <meshPhysicalMaterial color={livery.secondary} roughness={0.22} clearcoat={1.0} />
              </mesh>
              {/* Animated DRS Top Flap */}
              <mesh
                ref={drsFlapRef}
                position={[0, 1.05, 2.02]}
                rotation={[0.38, 0, 0]}
                castShadow
              >
                <boxGeometry args={[1.46, 0.038, 0.22]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.18} clearcoat={1.0} />
              </mesh>
              {/* DRS Center Actuator Pod */}
              <mesh position={[0, 1.02, 1.94]}>
                <boxGeometry args={[0.06, 0.14, 0.16]} />
                <meshStandardMaterial color="#0e121a" roughness={0.4} metalness={0.6} />
              </mesh>
              {/* Sculpted Rear Endplates */}
              <mesh position={[-0.75, 0.92, 1.97]} castShadow>
                <boxGeometry args={[0.038, 0.46, 0.46]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>
              <mesh position={[0.75, 0.92, 1.97]} castShadow>
                <boxGeometry args={[0.038, 0.46, 0.46]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>

              {/* 3D Multi-Link Carbon Wishbones & Diagonal Pushrods (All 4 Corners) */}
              {/* Front Left */}
              <SuspensionLink from={[-0.22, 0.44, -1.55]} to={[-0.86, 0.46, -1.42]} />
              <SuspensionLink from={[-0.24, 0.44, -1.24]} to={[-0.86, 0.46, -1.42]} />
              <SuspensionLink from={[-0.22, 0.24, -1.55]} to={[-0.86, 0.26, -1.42]} />
              <SuspensionLink from={[-0.24, 0.24, -1.24]} to={[-0.86, 0.26, -1.42]} />
              <SuspensionLink from={[-0.22, 0.52, -1.38]} to={[-0.84, 0.28, -1.42]} radius={0.013} />
              {/* Front Right */}
              <SuspensionLink from={[0.22, 0.44, -1.55]} to={[0.86, 0.46, -1.42]} />
              <SuspensionLink from={[0.24, 0.44, -1.24]} to={[0.86, 0.46, -1.42]} />
              <SuspensionLink from={[0.22, 0.24, -1.55]} to={[0.86, 0.26, -1.42]} />
              <SuspensionLink from={[0.24, 0.24, -1.24]} to={[0.86, 0.26, -1.42]} />
              <SuspensionLink from={[0.22, 0.52, -1.38]} to={[0.84, 0.28, -1.42]} radius={0.013} />
              {/* Rear Left */}
              <SuspensionLink from={[-0.18, 0.44, 1.16]} to={[-0.88, 0.47, 1.34]} />
              <SuspensionLink from={[-0.14, 0.44, 1.48]} to={[-0.88, 0.47, 1.34]} />
              <SuspensionLink from={[-0.18, 0.24, 1.16]} to={[-0.88, 0.27, 1.34]} />
              <SuspensionLink from={[-0.14, 0.24, 1.48]} to={[-0.88, 0.27, 1.34]} />
              <SuspensionLink from={[-0.16, 0.52, 1.3]} to={[-0.86, 0.29, 1.34]} radius={0.013} />
              {/* Rear Right */}
              <SuspensionLink from={[0.18, 0.44, 1.16]} to={[0.88, 0.47, 1.34]} />
              <SuspensionLink from={[0.14, 0.44, 1.48]} to={[0.88, 0.47, 1.34]} />
              <SuspensionLink from={[0.18, 0.24, 1.16]} to={[0.88, 0.27, 1.34]} />
              <SuspensionLink from={[0.14, 0.24, 1.48]} to={[0.88, 0.27, 1.34]} />
              <SuspensionLink from={[0.16, 0.52, 1.3]} to={[0.86, 0.29, 1.34]} radius={0.013} />

              {/* Central Titanium Exhaust Tailpipe */}
              <mesh position={[0, 0.43, 1.98]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.068, 0.075, 0.18, 12]} />
                <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.85} />
              </mesh>
            </>
          )}

          {/* FIA Rear Rain / Brake LED Cluster */}
          <mesh position={[0, 0.31, 2.06]}>
            <boxGeometry args={[0.1, 0.16, 0.05]} />
            <meshStandardMaterial
              ref={brakeLightRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={0.55}
              toneMapped={false}
            />
          </mesh>

          {/* Subtle ERS / DRS Exhaust Plume */}
          <mesh
            ref={flameRef}
            position={[0, 0.43, 2.38]}
            rotation={[Math.PI / 2, 0, 0]}
            visible={false}
          >
            <coneGeometry args={[0.14, 0.78, 12]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.72} />
          </mesh>
        </group>

        {/* Detailed Rounded Wheels & Forged Rims (hidden when user imports custom GLB car) */}
        {!customScene && (
          <>
            <group ref={flSteerRef} position={[-0.96, 0.36, -1.42]}>
              {renderWheel(0, 0.36, 0.36, true)}
            </group>
            <group ref={frSteerRef} position={[0.96, 0.36, -1.42]}>
              {renderWheel(1, 0.36, 0.36, true)}
            </group>
            <group position={[-1.0, 0.375, 1.34]}>
              {renderWheel(2, 0.375, 0.45, false)}
            </group>
            <group position={[1.0, 0.375, 1.34]}>
              {renderWheel(3, 0.375, 0.45, false)}
            </group>
          </>
        )}
      </group>
    );
  }
);

FormulaCar.displayName = 'FormulaCar';
