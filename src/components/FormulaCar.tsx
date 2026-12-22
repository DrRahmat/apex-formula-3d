import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Livery } from '../game/store';

export interface FormulaCarHandle {
  sync: (
    x: number,
    z: number,
    heading: number,
    roll: number,
    steerAngle: number,
    wheelSpin: number,
    braking: boolean,
    boosting: boolean
  ) => void;
}

interface FormulaCarProps {
  livery: Livery;
  customGlbUrl?: string | null;
}

export const FormulaCar = forwardRef<FormulaCarHandle, FormulaCarProps>(
  ({ livery, customGlbUrl }, ref) => {
    const rootRef = useRef<THREE.Group>(null);
    const bodyRef = useRef<THREE.Group>(null);
    const flSteerRef = useRef<THREE.Group>(null);
    const frSteerRef = useRef<THREE.Group>(null);
    const wheelRefs = useRef<(THREE.Mesh | null)[]>([null, null, null, null]);
    const brakeLightRef = useRef<THREE.MeshStandardMaterial>(null);
    const flameRef = useRef<THREE.Mesh>(null);
    const [customScene, setCustomScene] = useState<THREE.Group | null>(null);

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
          const scale = 4.4 / maxDim;
          scene.scale.setScalar(scale);

          // Center horizontally and sit wheels on y = 0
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
      sync(x, z, heading, roll, steerAngle, wheelSpin, braking, boosting) {
        if (rootRef.current) {
          rootRef.current.position.set(x, 0, z);
          rootRef.current.rotation.y = -heading;
        }
        if (bodyRef.current) {
          bodyRef.current.rotation.z = roll;
        }
        if (flSteerRef.current) flSteerRef.current.rotation.y = steerAngle;
        if (frSteerRef.current) frSteerRef.current.rotation.y = steerAngle;
        for (const w of wheelRefs.current) {
          if (w) w.rotation.x = -wheelSpin;
        }
        if (brakeLightRef.current) {
          brakeLightRef.current.emissiveIntensity = braking ? 3.2 : 0.45;
        }
        if (flameRef.current) {
          flameRef.current.visible = boosting;
          if (boosting) {
            const s = 0.85 + Math.random() * 0.45;
            flameRef.current.scale.set(1, 1, s);
          }
        }
      },
    }));

    return (
      <group ref={rootRef}>
        <group ref={bodyRef}>
          {customScene ? (
            <primitive object={customScene} />
          ) : (
            <>
              {/* Floor / Carbon Plank */}
              <mesh position={[0, 0.16, 0.15]} castShadow>
                <boxGeometry args={[1.65, 0.08, 3.6]} />
                <meshStandardMaterial color="#111827" roughness={0.7} metalness={0.3} />
              </mesh>

              {/* Monocoque Chassis */}
              <mesh position={[0, 0.38, 0.1]} castShadow>
                <boxGeometry args={[0.72, 0.36, 2.5]} />
                <meshStandardMaterial color={livery.primary} roughness={0.28} metalness={0.45} />
              </mesh>

              {/* Tapered Nose Cone */}
              <mesh position={[0, 0.32, -1.65]} rotation={[0.08, 0, 0]} castShadow>
                <boxGeometry args={[0.42, 0.24, 1.45]} />
                <meshStandardMaterial color={livery.primary} roughness={0.28} metalness={0.45} />
              </mesh>
              <mesh position={[0, 0.44, -1.55]} rotation={[0.08, 0, 0]}>
                <boxGeometry args={[0.2, 0.03, 1.15]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.3} />
              </mesh>

              {/* Sidepods */}
              <mesh position={[-0.6, 0.34, 0.42]} castShadow>
                <boxGeometry args={[0.48, 0.3, 1.65]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} metalness={0.4} />
              </mesh>
              <mesh position={[0.6, 0.34, 0.42]} castShadow>
                <boxGeometry args={[0.48, 0.3, 1.65]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} metalness={0.4} />
              </mesh>
              <mesh position={[-0.6, 0.5, 0.42]}>
                <boxGeometry args={[0.38, 0.03, 1.25]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.3} />
              </mesh>
              <mesh position={[0.6, 0.5, 0.42]}>
                <boxGeometry args={[0.38, 0.03, 1.25]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.3} />
              </mesh>

              {/* Engine Cover / Shark Fin */}
              <mesh position={[0, 0.68, 0.72]} castShadow>
                <boxGeometry args={[0.46, 0.34, 1.3]} />
                <meshStandardMaterial color={livery.primary} roughness={0.28} metalness={0.45} />
              </mesh>
              <mesh position={[0, 0.86, 0.96]}>
                <boxGeometry args={[0.06, 0.3, 1.1]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.35} />
              </mesh>

              {/* Cockpit & Halo */}
              <mesh position={[0, 0.58, -0.05]}>
                <boxGeometry args={[0.56, 0.16, 0.9]} />
                <meshStandardMaterial color="#0f172a" roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.79, -0.2]} rotation={[0.1, 0, 0]}>
                <torusGeometry args={[0.26, 0.035, 8, 18, Math.PI]} />
                <meshStandardMaterial color="#1f2937" roughness={0.35} metalness={0.6} />
              </mesh>
              <mesh position={[0, 0.7, -0.45]} rotation={[0.45, 0, 0]}>
                <boxGeometry args={[0.05, 0.24, 0.05]} />
                <meshStandardMaterial color="#1f2937" roughness={0.35} metalness={0.6} />
              </mesh>

              {/* Driver Helmet */}
              <mesh position={[0, 0.74, -0.06]} castShadow>
                <sphereGeometry args={[0.18, 14, 12]} />
                <meshStandardMaterial color={livery.helmet} roughness={0.2} metalness={0.35} />
              </mesh>
              <mesh position={[0, 0.75, -0.2]}>
                <boxGeometry args={[0.22, 0.08, 0.08]} />
                <meshStandardMaterial color="#020617" roughness={0.1} metalness={0.9} />
              </mesh>

              {/* Front Wing */}
              <mesh position={[0, 0.18, -2.28]} castShadow>
                <boxGeometry args={[2.08, 0.06, 0.48]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.35} metalness={0.3} />
              </mesh>
              <mesh position={[0, 0.24, -2.22]}>
                <boxGeometry args={[1.92, 0.04, 0.22]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} />
              </mesh>
              <mesh position={[-1.04, 0.28, -2.26]}>
                <boxGeometry args={[0.05, 0.26, 0.56]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} />
              </mesh>
              <mesh position={[1.04, 0.28, -2.26]}>
                <boxGeometry args={[0.05, 0.26, 0.56]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} />
              </mesh>

              {/* Rear Wing */}
              <mesh position={[0, 0.62, 1.92]}>
                <boxGeometry args={[0.14, 0.52, 0.22]} />
                <meshStandardMaterial color="#111827" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.92, 1.96]} castShadow>
                <boxGeometry args={[1.5, 0.07, 0.36]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} metalness={0.4} />
              </mesh>
              <mesh position={[0, 1.05, 2.04]} rotation={[0.18, 0, 0]}>
                <boxGeometry args={[1.48, 0.05, 0.22]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.3} />
              </mesh>
              <mesh position={[-0.76, 0.96, 1.98]}>
                <boxGeometry args={[0.05, 0.44, 0.44]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} />
              </mesh>
              <mesh position={[0.76, 0.96, 1.98]}>
                <boxGeometry args={[0.05, 0.44, 0.44]} />
                <meshStandardMaterial color={livery.primary} roughness={0.3} />
              </mesh>

              {/* Suspension Struts */}
              <mesh position={[0, 0.32, -1.42]}>
                <boxGeometry args={[1.7, 0.05, 0.08]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.34, 1.32]}>
                <boxGeometry args={[1.7, 0.06, 0.1]} />
                <meshStandardMaterial color="#1f2937" roughness={0.5} />
              </mesh>
            </>
          )}

          {/* Rear Rain / Brake Light (always visible) */}
          <mesh position={[0, 0.4, 2.02]}>
            <boxGeometry args={[0.14, 0.2, 0.08]} />
            <meshStandardMaterial
              ref={brakeLightRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={0.45}
              toneMapped={false}
            />
          </mesh>

          {/* DRS / Boost Exhaust Flame (always visible when boosting) */}
          <mesh
            ref={flameRef}
            position={[0, 0.42, 2.45]}
            rotation={[Math.PI / 2, 0, 0]}
            visible={false}
          >
            <coneGeometry args={[0.22, 1.15, 10]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} />
          </mesh>
        </group>

        {/* Procedural Wheels (hidden if user loaded custom GLB car) */}
        {!customScene && (
          <>
            <group ref={flSteerRef} position={[-0.94, 0.36, -1.42]}>
              <mesh
                ref={(el) => {
                  wheelRefs.current[0] = el;
                }}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.36, 0.36, 0.36, 16]} />
                <meshStandardMaterial color="#161920" roughness={0.85} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.2, 0.2, 0.38, 12]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.35} metalness={0.6} />
              </mesh>
            </group>

            <group ref={frSteerRef} position={[0.94, 0.36, -1.42]}>
              <mesh
                ref={(el) => {
                  wheelRefs.current[1] = el;
                }}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.36, 0.36, 0.36, 16]} />
                <meshStandardMaterial color="#161920" roughness={0.85} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.2, 0.2, 0.38, 12]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.35} metalness={0.6} />
              </mesh>
            </group>

            <group position={[-0.98, 0.38, 1.32]}>
              <mesh
                ref={(el) => {
                  wheelRefs.current[2] = el;
                }}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.38, 0.38, 0.46, 16]} />
                <meshStandardMaterial color="#161920" roughness={0.85} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.21, 0.21, 0.48, 12]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.35} metalness={0.6} />
              </mesh>
            </group>

            <group position={[0.98, 0.38, 1.32]}>
              <mesh
                ref={(el) => {
                  wheelRefs.current[3] = el;
                }}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.38, 0.38, 0.46, 16]} />
                <meshStandardMaterial color="#161920" roughness={0.85} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.21, 0.21, 0.48, 12]} />
                <meshStandardMaterial color={livery.secondary} roughness={0.35} metalness={0.6} />
              </mesh>
            </group>
          </>
        )}
      </group>
    );
  }
);

FormulaCar.displayName = 'FormulaCar';
