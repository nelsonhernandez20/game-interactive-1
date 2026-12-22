'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { Center, ContactShadows, Html, useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CART_MENU } from '../../lib/cartMenu';
import { clipModelUrl, type DeliveryClip } from '../../lib/deliveryFromGift';
import { deliveryTiming } from '../../lib/deliveryTiming';
import { prepareDeliveryRoot, uniformScaleForMaxDim } from '../../lib/fitDeliveryModel';
import CartMenuBoard from './CartMenuBoard';
import DeliveryFloatCard from './DeliveryFloatCard';

const CART_URL = '/models/cart/cart.glb';

/** Mostrador; Z alto = hacia la cámara, delante del carrito. */
const SPAWN = new THREE.Vector3(0.08, 0.84, 0.92);
function fixMeshMaterials(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      if ('map' in mat && mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
      if (mat.side === THREE.DoubleSide) mat.side = THREE.DoubleSide;
      else mat.side = THREE.FrontSide;
    }
  });
}

/** Evita que la comida quede oculta por la malla del carrito en el depth buffer. */
function drawDeliveryInFront(root: THREE.Object3D, itemId: string) {
  const soda = itemId.startsWith('soda');
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.renderOrder = 12;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = soda ? -1 : -5;
      mat.polygonOffsetUnits = soda ? -1 : -5;
      mat.depthWrite = true;
    }
  });
}

function CartStand() {
  const { scene } = useGLTF(CART_URL);
  const root = useMemo(() => {
    const clone = scene.clone(true);
    fixMeshMaterials(clone);
    return clone;
  }, [scene]);

  return (
    <group position={[0, 0.22, 0]}>
      <Center>
        <group rotation={[0, -0.28, 0]}>
          <primitive object={root} scale={0.88} />
        </group>
      </Center>
    </group>
  );
}

function easeOutBack(x: number) {
  const c1 = 1.6;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

function PoofBurst({
  timeRef,
  poofDuration,
}: {
  timeRef: React.MutableRefObject<number>;
  poofDuration: number;
}) {
  const core = useRef<THREE.Mesh>(null);
  const puffs = useRef<THREE.Mesh[]>([]);

  useFrame(() => {
    const t = timeRef.current;
    if (t > poofDuration) {
      if (core.current) core.current.visible = false;
      puffs.current.forEach((m) => {
        m.visible = false;
      });
      return;
    }
    const p = t / poofDuration;
    const fade = 1 - p;
    const spread = 0.15 + p * 0.55;
    if (core.current) {
      core.current.visible = true;
      const s = 0.25 + p * 1.4;
      core.current.scale.setScalar(s);
      const mat = core.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.35 * fade;
    }
    puffs.current.forEach((mesh, i) => {
      if (!mesh) return;
      mesh.visible = true;
      const a = (i / 14) * Math.PI * 2;
      mesh.position.set(Math.cos(a) * spread, 0.08 + p * 0.2, Math.sin(a) * spread);
      const ps = 0.15 + p * 0.9;
      mesh.scale.setScalar(ps);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.55 * fade;
    });
  });

  return (
    <group position={[SPAWN.x, SPAWN.y + 0.06, SPAWN.z]}>
      <mesh ref={core}>
        <sphereGeometry args={[0.22, 16, 16]} />
        <meshBasicMaterial color="#fff9db" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      {Array.from({ length: 14 }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m) puffs.current[i] = m;
          }}
        >
          <sphereGeometry args={[0.06, 8, 8]} />
          <meshBasicMaterial
            color={i % 3 === 0 ? '#ffd60a' : '#ffffff'}
            transparent
            opacity={0.5}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function DeliveryProp({ clip, onDone }: { clip: DeliveryClip; onDone: () => void }) {
  const url = clipModelUrl(clip.itemId);
  const timing = useMemo(() => deliveryTiming(clip.itemId), [clip.itemId]);
  const { scene } = useGLTF(url);
  const { root, baseScale } = useMemo(() => {
    const prepared = prepareDeliveryRoot(scene, clip.itemId, clip.id);
    fixMeshMaterials(prepared);
    drawDeliveryInFront(prepared, clip.itemId);
    const scale = uniformScaleForMaxDim(prepared, clip.itemId);
    return { root: prepared, baseScale: scale };
  }, [scene, url, clip.itemId, clip.id]);
  const rig = useRef<THREE.Group>(null);
  const food = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  const timeRef = useRef(0);
  const [showLabel, setShowLabel] = useState(false);

  useFrame((_, delta) => {
    elapsed.current += delta;
    const t = elapsed.current;
    timeRef.current = t;

    const rigNode = rig.current;
    const foodNode = food.current;
    if (!rigNode || !foodNode) return;

    const bob = Math.sin(t * 1.6) * 0.025;

    if (t < timing.poof) {
      const p = t / timing.poof;
      const pop = easeOutBack(Math.min(1, p * 1.1));
      rigNode.position.copy(SPAWN);
      rigNode.position.y += p * 0.06;
      foodNode.scale.setScalar(baseScale * Math.max(0.02, pop));
      foodNode.rotation.y = 0;
      if (p > 0.32 && !showLabel) setShowLabel(true);
    } else {
      const floatT = t - timing.poof;
      foodNode.scale.setScalar(baseScale);
      foodNode.rotation.y += delta * 0.55;
      if (!showLabel) setShowLabel(true);

      if (floatT < timing.holdAfterPoof) {
        rigNode.position.set(SPAWN.x, SPAWN.y + bob, SPAWN.z);
      } else {
        const riseT = floatT - timing.holdAfterPoof;
        const span = Math.max(0.6, timing.total - timing.poof - timing.holdAfterPoof - 0.55);
        const rise = Math.min(1, riseT / span);
        const ease = 1 - (1 - rise) ** timing.risePower;
        rigNode.position.set(
          SPAWN.x,
          THREE.MathUtils.lerp(SPAWN.y, timing.floatEndY, ease) + bob,
          SPAWN.z,
        );
      }
    }

    if (t >= timing.total) onDone();
  });

  return (
    <>
      <PoofBurst timeRef={timeRef} poofDuration={timing.poof} />
      <group ref={rig} renderOrder={12}>
        <group ref={food}>
          <primitive object={root} />
        </group>
        {showLabel ? (
          <Html position={[0, 0.38, 0]} center distanceFactor={2.35} zIndexRange={[80, 0]} transform sprite>
            <DeliveryFloatCard clip={clip} />
          </Html>
        ) : null}
      </group>
    </>
  );
}

function World({
  delivery,
  onDeliveryDone,
}: {
  delivery: DeliveryClip | null;
  onDeliveryDone: () => void;
}) {
  return (
    <>
      <color attach="background" args={['#8ecae6']} />
      <fog attach="fog" args={['#8ecae6', 10, 24]} />
      <hemisphereLight args={['#fffaf0', '#457b9d', 1]} />
      <directionalLight position={[4, 7, 4]} intensity={1.25} />
      <directionalLight position={[-3, 4, -2]} intensity={0.4} />
      <ambientLight intensity={0.32} />
      <CartStand />
      <ContactShadows position={[0, -0.02, 0]} opacity={0.32} scale={4.2} blur={2.5} far={1.4} />
      {delivery ? <DeliveryProp key={delivery.id} clip={delivery} onDone={onDeliveryDone} /> : null}
    </>
  );
}

export default function CartScene({
  delivery,
  onDeliveryDone,
}: {
  delivery: DeliveryClip | null;
  onDeliveryDone: () => void;
}) {
  useEffect(() => {
    useGLTF.preload(CART_URL);
    for (const item of CART_MENU) useGLTF.preload(item.modelUrl);
  }, []);

  return (
    <div className="hotdog-canvas-wrap cart-scene-wrap">
      <div className="cart-menu-overlay">
        <CartMenuBoard />
      </div>
      <Canvas
        camera={{ position: [0.1, 1.42, 3.25], fov: 40, near: 0.08, far: 40 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
      >
        <Suspense
          fallback={
            <>
              <color attach="background" args={['#8ecae6']} />
              <ambientLight intensity={0.6} />
            </>
          }
        >
          <World delivery={delivery} onDeliveryDone={onDeliveryDone} />
        </Suspense>
      </Canvas>
    </div>
  );
}