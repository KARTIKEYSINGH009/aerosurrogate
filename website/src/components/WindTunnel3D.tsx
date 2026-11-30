'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { BodyType } from '@/lib/features';
import { IconRotateCcw } from './Icons';

interface WindTunnel3DProps {
  cd: number;
  bodyType: BodyType;
  /** The six slider deltas plus the pinned geometry, as the model sees them. */
  geometry: Record<string, number>;
  windSpeedKmh: number;
}

type CameraPreset = 'hero' | 'side' | 'rear' | 'top';

/**
 * Car roofline height y(x). x runs nose (-2.15) to tail (+2.15) at the
 * baseline length of 4,610 mm; the length delta scales the whole profile.
 * Roof height, rear window, and windscreen deltas reshape the roofline;
 * body type sets the rear deck shape. All deltas are the real DrivAerNet++
 * morphing deltas, so the 3D shape and the model prediction stay coupled.
 */
function carUpperProfile(
  x: number,
  bodyType: BodyType,
  geometry: Record<string, number>,
): number {
  const roofLift = (geometry.a_car_roof_height / 100) * 0.12;
  const peakY = 1.02 + roofLift;
  // Rear window delta (-1.79 to +2.5 deg) steepens or flattens the backlight.
  const rearSlope = 1 + (geometry.d_rear_window_inclination / 2.5) * 0.3;
  // Windscreen delta (-1.8 to +2.5 deg) steepens or flattens the front glass.
  const frontSlope = 1 + (geometry.d_winscreen_inclination / 2.5) * 0.25;
  if (x < -2.15 || x > 2.15) return 0.18;

  // Front nose & hood (-2.15 to -0.85)
  if (x < -1.75) {
    const t = (x + 2.15) / 0.4;
    return 0.24 + 0.34 * Math.pow(t, 0.55);
  }
  if (x < -0.85) {
    const t = (x + 1.75) / 0.9;
    return 0.58 + 0.1 * t;
  }
  // Windscreen (-0.85 to -0.15)
  if (x < -0.15) {
    const t = (x + 0.85) / 0.7;
    // frontSlope reshapes how steeply the glass rises, staying continuous
    // at both ends (0.68 at the hood, peakY at the roof).
    return 0.68 + (peakY - 0.68) * Math.pow(Math.sin((t * Math.PI) / 2), 1 / frontSlope);
  }
  // Roofline (-0.15 to rear transition)
  if (bodyType === 'estateback') {
    if (x < 1.55) return peakY - 0.03 * ((x + 0.15) / 1.7);
    const t = (x - 1.55) / 0.6;
    return peakY - 0.03 - 0.42 * Math.pow(t, 1.4);
  }
  if (bodyType === 'notchback') {
    if (x < 0.75) return peakY - 0.02 * ((x + 0.15) / 0.9);
    if (x < 1.35) {
      const t = (x - 0.75) / 0.6;
      return peakY - 0.02 - 0.34 * t * rearSlope;
    }
    const t = (x - 1.35) / 0.8;
    return peakY - 0.36 - 0.06 * t;
  }
  // Fastback (continuous sloping backlight)
  if (x < 0.45) return peakY - 0.02 * ((x + 0.15) / 0.6);
  const t = (x - 0.45) / 1.7;
  return Math.max(0.56, peakY - 0.02 - 0.44 * Math.pow(t, 1.15) * rearSlope);
}

function CarMesh({
  bodyType,
  geometry,
}: {
  bodyType: BodyType;
  geometry: Record<string, number>;
}) {
  const bodyGeo = useMemo(() => {
    const stations = 34;
    const radialSegs = 14;
    const positions: number[] = [];
    const indices: number[] = [];
    const lengthScale = (4610 + geometry.a_car_length) / 4610;

    for (let i = 0; i <= stations; i++) {
      const u = i / stations;
      const x = (-2.15 + u * 4.3) * lengthScale;
      const topY = carUpperProfile(x / lengthScale, bodyType, geometry);
      const bottomY =
        x / lengthScale > 1.5
          ? 0.2 + ((x / lengthScale - 1.5) / 0.65) * (geometry.b_diffusor_angle / 15) * 0.18
          : 0.2;

      let halfW = 0.86;
      const xn = x / lengthScale;
      if (xn < -1.55) halfW = 0.86 * (0.68 + 0.32 * Math.sin((((xn + 2.15) / 0.6) * Math.PI) / 2));
      else if (xn > 1.55) halfW = 0.86 * (0.76 + 0.24 * Math.cos((((xn - 1.55) / 0.6) * Math.PI) / 2));

      for (let j = 0; j <= radialSegs; j++) {
        const theta = (j / radialSegs) * Math.PI * 2;
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta);
        const heightFrac = Math.max(0, sinT);
        const tumblehome = 1 - 0.24 * Math.pow(heightFrac, 1.6);
        const z = cosT * halfW * tumblehome;
        const midY = (topY + bottomY) * 0.5;
        const halfH = (topY - bottomY) * 0.5;
        const y = midY + sinT * halfH;
        positions.push(x, Math.max(bottomY, y), z);
      }
    }

    const ring = radialSegs + 1;
    for (let i = 0; i < stations; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * ring + j;
        const b = (i + 1) * ring + j;
        const c = (i + 1) * ring + j + 1;
        const d = i * ring + j + 1;
        indices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, [bodyType, geometry]);

  const lengthScale = (4610 + geometry.a_car_length) / 4610;
  const wheelPositions: [number, number, number][] = [
    [-1.32 * lengthScale, 0.33, 0.82],
    [-1.32 * lengthScale, 0.33, -0.82],
    [1.32 * lengthScale, 0.33, 0.82],
    [1.32 * lengthScale, 0.33, -0.82],
  ];

  return (
    <group>
      <mesh geometry={bodyGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#22312a" metalness={0.3} roughness={0.42} />
      </mesh>

      {/* Dark greenhouse canopy stripe */}
      <mesh position={[0.05 * lengthScale, 0.84 + (geometry.a_car_roof_height / 100) * 0.08, 0]}>
        <boxGeometry args={[1.55 * lengthScale, 0.22, 1.18]} />
        <meshStandardMaterial color="#17191b" metalness={0.2} roughness={0.25} />
      </mesh>

      {/* Rear lightbar accent */}
      <mesh position={[2.13 * lengthScale, 0.54, 0]}>
        <boxGeometry args={[0.04, 0.05, 1.32]} />
        <meshStandardMaterial color="#166b45" metalness={0.1} roughness={0.4} />
      </mesh>

      {wheelPositions.map((pos, idx) => (
        <group key={idx} position={pos} rotation={[Math.PI / 2, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.33, 0.33, 0.24, 24]} />
            <meshStandardMaterial color="#17191b" roughness={0.85} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.21, 0.21, 0.25, 16]} />
            <meshStandardMaterial color="#8a9088" metalness={0.5} roughness={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function AirflowStreamlines({
  cd,
  bodyType,
  geometry,
  windSpeedKmh,
  showStreamlines,
}: {
  cd: number;
  bodyType: BodyType;
  geometry: Record<string, number>;
  windSpeedKmh: number;
  showStreamlines: boolean;
}) {
  const particleRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const zOffsets = [-0.62, -0.31, 0, 0.31, 0.62];
  const yLanes = [0.22, 0.44, 0.68, 0.94];
  const particlesPerLine = 10;

  const lines = useMemo(() => {
    const wakeScale = Math.max(0.6, Math.min(2.2, (cd - 0.18) / 0.09));
    const objects: THREE.Line[] = [];

    for (const z of zOffsets) {
      for (let li = 0; li < yLanes.length; li++) {
        const baseY = yLanes[li];
        const pts: THREE.Vector3[] = [];
        for (let s = 0; s <= 44; s++) {
          const x = -4.2 + (s / 44) * 9.4;
          const roof = carUpperProfile(x, bodyType, geometry);
          const overCar = x >= -2.25 && x <= 2.25 && Math.abs(z) <= 0.78;
          let y = baseY;

          if (overCar) {
            const clearance = 0.12 + li * 0.14;
            const targetY = roof + clearance;
            y = Math.max(baseY, targetY * 0.92 + baseY * 0.08);
          } else if (x > 2.25) {
            const dx = x - 2.25;
            const decay = Math.exp(-dx * 0.38);
            const swirl = Math.sin(dx * 2.6 + li * 1.4 + z * 3.0) * 0.14 * wakeScale * decay;
            y = Math.max(0.14, baseY + swirl + (li === 0 ? 0.12 * decay : 0));
          }
          pts.push(new THREE.Vector3(x, y, z));
        }
        const isFast = li <= 1;
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({
          color: isFast ? '#166b45' : '#8a9088',
          transparent: true,
          opacity: isFast ? 0.7 : 0.45,
        });
        objects.push(new THREE.Line(geo, mat));
      }
    }
    return objects;
  }, [cd, bodyType, geometry]);

  useFrame(({ clock }) => {
    if (!particleRef.current || !showStreamlines) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tBase = prefersReduced ? 0.25 : clock.getElapsedTime() * (windSpeedKmh / 110) * 0.42;

    let idx = 0;
    for (let c = 0; c < lines.length; c++) {
      const pos = lines[c].geometry.getAttribute('position') as THREE.BufferAttribute;
      const count = pos.count;
      for (let p = 0; p < particlesPerLine; p++) {
        const u = (tBase + p / particlesPerLine + c * 0.07) % 1;
        const fIdx = Math.min(count - 2, Math.floor(u * (count - 1)));
        const frac = u * (count - 1) - fIdx;
        const ax = pos.getX(fIdx);
        const ay = pos.getY(fIdx);
        const az = pos.getZ(fIdx);
        const bx = pos.getX(fIdx + 1);
        const by = pos.getY(fIdx + 1);
        const bz = pos.getZ(fIdx + 1);
        dummy.position.set(ax + (bx - ax) * frac, ay + (by - ay) * frac, az + (bz - az) * frac);
        const overRoof = dummy.position.x > -0.9 && dummy.position.x < 1.2;
        dummy.scale.set(overRoof ? 0.28 : 0.18, 0.018, 0.018);
        dummy.updateMatrix();
        particleRef.current.setMatrixAt(idx++, dummy.matrix);
      }
    }
    particleRef.current.instanceMatrix.needsUpdate = true;
  });

  if (!showStreamlines) return null;

  return (
    <group>
      {lines.map((line, i) => (
        <primitive key={i} object={line} />
      ))}
      <instancedMesh
        ref={particleRef}
        args={[undefined, undefined, lines.length * particlesPerLine]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#166b45" />
      </instancedMesh>
    </group>
  );
}

export function WindTunnel3D({ cd, bodyType, geometry, windSpeedKmh }: WindTunnel3DProps) {
  const [preset, setPreset] = useState<CameraPreset>('hero');
  const [showStreamlines, setShowStreamlines] = useState(true);

  const camPos: Record<CameraPreset, [number, number, number]> = {
    hero: [-4.4, 2.0, 4.1],
    side: [0, 1.15, 5.8],
    rear: [4.8, 1.65, 2.2],
    top: [0, 6.2, 0.01],
  };

  return (
    <div className="bg-surface border border-borderSubtle rounded-md overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-surface border-b border-borderSubtle">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs uppercase tracking-wider text-textPrimary">
            Wind tunnel viewport
          </span>
          <span className="text-xs font-mono text-textMuted">
            {bodyType} · {windSpeedKmh} km/h · Cd {cd.toFixed(3)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="3D camera views">
          {(['hero', 'side', 'rear', 'top'] as CameraPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              aria-pressed={preset === p}
              className={`px-2 py-1 text-xs font-mono rounded-sm border transition-colors ${
                preset === p
                  ? 'bg-accent text-[var(--accent-on-solid)] border-accent'
                  : 'bg-surface text-textSecondary border-borderStrong hover:text-textPrimary'
              }`}
            >
              {p === 'hero' ? '3/4 view' : p === 'side' ? 'Side' : p === 'rear' ? 'Wake' : 'Top'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowStreamlines((v) => !v)}
            aria-pressed={showStreamlines}
            className="btn-secondary px-2 py-1 text-xs font-mono"
          >
            {showStreamlines ? 'Streamlines: on' : 'Streamlines: off'}
          </button>
          <button
            type="button"
            onClick={() => setPreset('hero')}
            aria-label="Reset camera view"
            className="btn-secondary p-1"
          >
            <IconRotateCcw size={14} />
          </button>
        </div>
      </div>

      <div className="relative h-[340px] sm:h-[400px] w-full">
        <Canvas
          key={preset}
          camera={{ position: camPos[preset], fov: 36 }}
          dpr={[1, 2]}
          gl={{ antialias: true }}
        >
          <color attach="background" args={['#e9ebe8']} />
          <ambientLight intensity={0.75} />
          <directionalLight position={[4, 7, 5]} intensity={1.1} />
          <directionalLight position={[-5, 3, -4]} intensity={0.4} />

          <gridHelper args={[14, 28, '#b9beb6', '#d3d6d1']} position={[0, 0, 0]} />

          <CarMesh bodyType={bodyType} geometry={geometry} />
          <AirflowStreamlines
            cd={cd}
            bodyType={bodyType}
            geometry={geometry}
            windSpeedKmh={windSpeedKmh}
            showStreamlines={showStreamlines}
          />

          <OrbitControls
            enableDamping
            dampingFactor={0.08}
            minDistance={3.2}
            maxDistance={10}
            maxPolarAngle={Math.PI / 2 - 0.04}
            target={[0.2, 0.55, 0]}
          />
        </Canvas>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-surface border-t border-borderSubtle text-xs font-mono text-textMuted">
        <span>Drag to orbit · Scroll to zoom · Streamlines react to Cd</span>
        <span>Illustrative wind-tunnel flow field, not a live CFD solve</span>
      </div>
    </div>
  );
}
