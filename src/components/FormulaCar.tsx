import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Livery, TIRE_SPECS, TireCompound } from '../game/store';
import { PaintFinish } from '../game/career';
import { getCarbonPBR } from '../game/materials';

export interface FormulaCarHandle {
  sync: (
    x: number,
    z: number,
    heading: number,
    roll: number,
    pitch: number,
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

function createSideProfileBodyGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  // Side profile (x = +Z rear -> -Z front in local space after rotateY(-PI/2))
  s.moveTo(-2.15, 0.14); // nose tip bottom
  s.quadraticCurveTo(-1.3, 0.12, -0.4, 0.12); // floor underside
  s.lineTo(1.75, 0.14); // rear diffuser entry
  s.lineTo(2.05, 0.34); // diffuser kickup
  s.lineTo(1.85, 0.56); // tail exit
  s.quadraticCurveTo(1.3, 0.72, 0.72, 0.92); // engine cover slope
  s.lineTo(0.18, 0.94); // airbox top
  s.quadraticCurveTo(-0.08, 0.88, -0.18, 0.62); // cockpit opening rear
  s.lineTo(-0.72, 0.58); // cockpit front bulkhead
  s.quadraticCurveTo(-1.35, 0.44, -2.18, 0.24); // sculpted drooping nose
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.56,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.06,
    bevelThickness: 0.06,
  });
  geo.center();
  // Rotate so profile X maps to Z and depth maps to X
  geo.rotateY(-Math.PI / 2);
  geo.translate(0, 0.42, -0.05);
  return geo;
}

function createSidepodGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.72, 0.16);
  s.lineTo(0.88, 0.18);
  s.quadraticCurveTo(1.18, 0.24, 1.15, 0.42);
  s.quadraticCurveTo(0.65, 0.56, -0.1, 0.52);
  s.lineTo(-0.78, 0.46);
  s.quadraticCurveTo(-0.88, 0.3, -0.72, 0.16);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.44,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.05,
    bevelThickness: 0.05,
  });
  geo.center();
  geo.rotateY(-Math.PI / 2);
  return geo;
}

export const FormulaCar = forwardRef<FormulaCarHandle, FormulaCarProps>(
  ({ livery, tireCompound = 'medium', paintFinish = 'gloss', customGlbUrl }, ref) => {
    const paintRoughness = paintFinish === 'matte' ? 0.72 : paintFinish === 'metallic' ? 0.16 : 0.2;
    const paintMetalness = paintFinish === 'matte' ? 0.12 : paintFinish === 'metallic' ? 0.82 : 0.42;
    const paintClearcoat = paintFinish === 'matte' ? 0.08 : 1.0;
    const rootRef = useRef<THREE.Group>(null);
    const bodyRef = useRef<THREE.Group>(null);
    const flSteerRef = useRef<THREE.Group>(null);
    const frSteerRef = useRef<THREE.Group>(null);
    const drsFlapRef = useRef<THREE.Mesh>(null);
    const wheelRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
    const brakeLightRef = useRef<THREE.MeshStandardMaterial>(null);
    const flameRef = useRef<THREE.Mesh>(null);
    const [customScene, setCustomScene] = useState<THREE.Group | null>(null);

    const carbon = useMemo(() => getCarbonPBR(), []);
    const bodyGeo = useMemo(() => createSideProfileBodyGeometry(), []);
    const sidepodGeo = useMemo(() => createSidepodGeometry(), []);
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
          const scale = 4.6 / maxDim;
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
      sync(x, z, heading, roll, pitch, steerAngle, wheelSpin, braking, boosting) {
        if (rootRef.current) {
          rootRef.current.position.set(x, 0, z);
          rootRef.current.rotation.y = -heading;
        }
        if (bodyRef.current) {
          bodyRef.current.rotation.z = roll;
          bodyRef.current.rotation.x = pitch;
        }
        if (flSteerRef.current) flSteerRef.current.rotation.y = steerAngle;
        if (frSteerRef.current) frSteerRef.current.rotation.y = steerAngle;
        if (drsFlapRef.current) {
          // Animated DRS: flap visibly opens flat when boosting!
          const targetAngle = boosting ? 0.0 : 0.34;
          drsFlapRef.current.rotation.x += (targetAngle - drsFlapRef.current.rotation.x) * 0.25;
        }
        for (const w of wheelRefs.current) {
          if (w) w.rotation.x = -wheelSpin;
        }
        if (brakeLightRef.current) {
          brakeLightRef.current.emissiveIntensity = braking ? 4.2 : 0.5;
        }
        if (flameRef.current) {
          flameRef.current.visible = boosting;
          if (boosting) {
            const s = 0.85 + Math.random() * 0.5;
            flameRef.current.scale.set(1, 1, s);
          }
        }
      },
    }));

    const renderWheel = (
      idx: number,
      radius: number,
      width: number
    ) => (
      <group
        ref={(el) => {
          wheelRefs.current[idx] = el;
        }}
      >
        {/* Slick tire rubber */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[radius, radius, width, 24]} />
          <meshStandardMaterial color="#14171d" roughness={0.86} metalness={0.05} />
        </mesh>
        {/* Compound colored sidewall stripe (outer & inner) */}
        <mesh rotation={[0, Math.PI / 2, 0]} position={[width / 2 + 0.004, 0, 0]}>
          <ringGeometry args={[radius * 0.64, radius * 0.72, 24]} />
          <meshStandardMaterial color={tireColor} roughness={0.45} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[0, -Math.PI / 2, 0]} position={[-width / 2 - 0.004, 0, 0]}>
          <ringGeometry args={[radius * 0.64, radius * 0.72, 24]} />
          <meshStandardMaterial color={tireColor} roughness={0.45} side={THREE.DoubleSide} />
        </mesh>
        {/* Multi-spoke metallic wheel rim */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.56, radius * 0.56, width + 0.015, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.82} />
        </mesh>
        {/* Center-lock wheel nut */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.14, radius * 0.14, width + 0.05, 8]} />
          <meshStandardMaterial color={livery.primary} roughness={0.3} metalness={0.75} />
        </mesh>
        {/* Brake disc visible behind spokes */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.42, radius * 0.42, width * 0.3, 14]} />
          <meshStandardMaterial color="#64748b" roughness={0.45} metalness={0.88} />
        </mesh>
      </group>
    );

    return (
      <group ref={rootRef}>
        <group ref={bodyRef}>
          {customScene ? (
            <primitive object={customScene} />
          ) : (
            <>
              {/* Carbon-fiber Ground-Effect Floor & Rear Diffuser */}
              <mesh position={[0, 0.14, 0.1]} castShadow receiveShadow>
                <boxGeometry args={[1.82, 0.06, 3.65]} />
                <meshStandardMaterial
                  color="#0f131a"
                  normalMap={carbon.normalMap}
                  roughnessMap={carbon.roughnessMap}
                  roughness={0.55}
                  metalness={0.35}
                />
              </mesh>
              {/* Diffuser Strake Fins */}
              {[-0.45, -0.15, 0.15, 0.45].map((sx, i) => (
                <mesh key={i} position={[sx, 0.24, 1.98]} rotation={[0.25, 0, 0]}>
                  <boxGeometry args={[0.04, 0.22, 0.34]} />
                  <meshStandardMaterial color="#0f131a" roughness={0.5} metalness={0.4} />
                </mesh>
              ))}

              {/* Sculpted Clearcoat Monocoque & Engine Cover */}
              <mesh geometry={bodyGeo} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={livery.primary}
                  roughness={paintRoughness}
                  metalness={paintMetalness}
                  clearcoat={paintClearcoat}
                  clearcoatRoughness={0.07}
                />
              </mesh>

              {/* Sculpted Racing Livery Center Stripe */}
              <mesh position={[0, 0.56, -1.25]} rotation={[0.17, 0, 0]}>
                <boxGeometry args={[0.18, 0.03, 1.55]} />
                <meshPhysicalMaterial
                  color={livery.secondary}
                  roughness={0.2}
                  clearcoat={0.9}
                />
              </mesh>

              {/* Undercut Sculpted Sidepods (Left & Right) */}
              <mesh geometry={sidepodGeo} position={[-0.58, 0.33, 0.36]} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={livery.primary}
                  roughness={paintRoughness}
                  metalness={paintMetalness}
                  clearcoat={paintClearcoat}
                  clearcoatRoughness={0.08}
                />
              </mesh>
              <mesh geometry={sidepodGeo} position={[0.58, 0.33, 0.36]} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={livery.primary}
                  roughness={paintRoughness}
                  metalness={paintMetalness}
                  clearcoat={paintClearcoat}
                  clearcoatRoughness={0.08}
                />
              </mesh>
              {/* Dark Radiator Intakes */}
              <mesh position={[-0.58, 0.39, -0.52]}>
                <boxGeometry args={[0.38, 0.2, 0.12]} />
                <meshStandardMaterial color="#05070c" roughness={0.9} />
              </mesh>
              <mesh position={[0.58, 0.39, -0.52]}>
                <boxGeometry args={[0.38, 0.2, 0.12]} />
                <meshStandardMaterial color="#05070c" roughness={0.9} />
              </mesh>

              {/* Shark Fin & Airbox T-Cam */}
              <mesh position={[0, 0.88, 1.05]}>
                <boxGeometry args={[0.04, 0.34, 1.2]} />
                <meshPhysicalMaterial
                  color={livery.secondary}
                  roughness={0.22}
                  clearcoat={0.9}
                />
              </mesh>
              <mesh position={[0, 1.02, 0.18]}>
                <boxGeometry args={[0.38, 0.04, 0.14]} />
                <meshStandardMaterial color="#facc15" roughness={0.35} />
              </mesh>

              {/* Cockpit Interior & F1 Steering Wheel */}
              <mesh position={[0, 0.56, -0.08]}>
                <boxGeometry args={[0.52, 0.12, 0.88]} />
                <meshStandardMaterial color="#0b0f18" roughness={0.8} />
              </mesh>
              {/* Steering wheel + glowing shift LED bar */}
              <mesh position={[0, 0.61, -0.44]} rotation={[-0.35, 0, 0]}>
                <boxGeometry args={[0.26, 0.12, 0.04]} />
                <meshStandardMaterial color="#111827" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.65, -0.42]} rotation={[-0.35, 0, 0]}>
                <boxGeometry args={[0.16, 0.02, 0.02]} />
                <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.6} />
              </mesh>

              {/* Curved Titanium Halo */}
              <mesh position={[0, 0.78, -0.18]} rotation={[0.12, 0, 0]}>
                <torusGeometry args={[0.28, 0.036, 10, 22, Math.PI]} />
                <meshStandardMaterial color="#1f2937" roughness={0.28} metalness={0.78} />
              </mesh>
              <mesh position={[0, 0.68, -0.46]} rotation={[0.48, 0, 0]}>
                <boxGeometry args={[0.048, 0.28, 0.048]} />
                <meshStandardMaterial color="#1f2937" roughness={0.28} metalness={0.78} />
              </mesh>

              {/* Driver Helmet & Iridium Visor */}
              <mesh position={[0, 0.74, -0.06]} castShadow>
                <sphereGeometry args={[0.18, 18, 14]} />
                <meshPhysicalMaterial
                  color={livery.helmet}
                  roughness={0.14}
                  metalness={0.3}
                  clearcoat={1.0}
                />
              </mesh>
              <mesh position={[0, 0.75, -0.2]}>
                <boxGeometry args={[0.22, 0.075, 0.08]} />
                <meshPhysicalMaterial
                  color="#020617"
                  roughness={0.05}
                  metalness={0.95}
                  clearcoat={1.0}
                />
              </mesh>

              {/* Multi-element Front Wing */}
              <mesh position={[0, 0.16, -2.32]} castShadow>
                <boxGeometry args={[2.14, 0.05, 0.44]} />
                <meshStandardMaterial
                  color="#111827"
                  normalMap={carbon.normalMap}
                  roughness={0.45}
                  metalness={0.45}
                />
              </mesh>
              <mesh position={[0, 0.23, -2.24]}>
                <boxGeometry args={[2.0, 0.04, 0.2]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>
              <mesh position={[0, 0.28, -2.16]} rotation={[0.18, 0, 0]}>
                <boxGeometry args={[1.88, 0.035, 0.16]} />
                <meshPhysicalMaterial color={livery.secondary} roughness={0.2} clearcoat={1.0} />
              </mesh>
              <mesh position={[-1.08, 0.28, -2.26]}>
                <boxGeometry args={[0.045, 0.28, 0.58]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.22} clearcoat={1.0} />
              </mesh>
              <mesh position={[1.08, 0.28, -2.26]}>
                <boxGeometry args={[0.045, 0.28, 0.58]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.22} clearcoat={1.0} />
              </mesh>

              {/* Rear Wing & Animated DRS Flap */}
              <mesh position={[0, 0.62, 1.94]}>
                <boxGeometry args={[0.12, 0.56, 0.24]} />
                <meshStandardMaterial color="#0f131a" roughness={0.5} metalness={0.45} />
              </mesh>
              <mesh position={[0, 0.92, 1.96]} castShadow>
                <boxGeometry args={[1.56, 0.065, 0.34]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>
              <mesh
                ref={drsFlapRef}
                position={[0, 1.07, 2.02]}
                rotation={[0.34, 0, 0]}
                castShadow
              >
                <boxGeometry args={[1.54, 0.045, 0.24]} />
                <meshPhysicalMaterial color={livery.secondary} roughness={0.2} clearcoat={1.0} />
              </mesh>
              <mesh position={[-0.79, 0.96, 1.98]}>
                <boxGeometry args={[0.05, 0.46, 0.48]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>
              <mesh position={[0.79, 0.96, 1.98]}>
                <boxGeometry args={[0.05, 0.46, 0.48]} />
                <meshPhysicalMaterial color={livery.primary} roughness={0.2} clearcoat={1.0} />
              </mesh>

              {/* Double-wishbone Suspension Arms */}
              <mesh position={[0, 0.3, -1.42]}>
                <boxGeometry args={[1.82, 0.04, 0.07]} />
                <meshStandardMaterial color="#181c24" roughness={0.45} metalness={0.6} />
              </mesh>
              <mesh position={[0, 0.42, -1.4]}>
                <boxGeometry args={[1.76, 0.035, 0.06]} />
                <meshStandardMaterial color="#181c24" roughness={0.45} metalness={0.6} />
              </mesh>
              <mesh position={[0, 0.34, 1.32]}>
                <boxGeometry args={[1.82, 0.05, 0.09]} />
                <meshStandardMaterial color="#181c24" roughness={0.45} metalness={0.6} />
              </mesh>

              {/* Colored Brake Calipers */}
              <mesh position={[-0.86, 0.36, -1.52]}>
                <boxGeometry args={[0.1, 0.16, 0.1]} />
                <meshStandardMaterial color="#ef4444" roughness={0.3} metalness={0.5} />
              </mesh>
              <mesh position={[0.86, 0.36, -1.52]}>
                <boxGeometry args={[0.1, 0.16, 0.1]} />
                <meshStandardMaterial color="#ef4444" roughness={0.3} metalness={0.5} />
              </mesh>
            </>
          )}

          {/* Rear Rain / Brake Light */}
          <mesh position={[0, 0.38, 2.06]}>
            <boxGeometry args={[0.14, 0.22, 0.07]} />
            <meshStandardMaterial
              ref={brakeLightRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={0.5}
              toneMapped={false}
            />
          </mesh>

          {/* DRS / ERS Exhaust Flame */}
          <mesh
            ref={flameRef}
            position={[0, 0.42, 2.48]}
            rotation={[Math.PI / 2, 0, 0]}
            visible={false}
          >
            <coneGeometry args={[0.2, 1.2, 12]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.88} />
          </mesh>
        </group>

        {/* Detailed Wheels (hidden when user imports custom GLB car) */}
        {!customScene && (
          <>
            <group ref={flSteerRef} position={[-0.96, 0.36, -1.42]}>
              {renderWheel(0, 0.36, 0.36)}
            </group>
            <group ref={frSteerRef} position={[0.96, 0.36, -1.42]}>
              {renderWheel(1, 0.36, 0.36)}
            </group>
            <group position={[-1.0, 0.38, 1.32]}>
              {renderWheel(2, 0.38, 0.46)}
            </group>
            <group position={[1.0, 0.38, 1.32]}>
              {renderWheel(3, 0.38, 0.46)}
            </group>
          </>
        )}
      </group>
    );
  }
);

FormulaCar.displayName = 'FormulaCar';
