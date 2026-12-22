import * as THREE from 'three';
import type { MenuItemId } from './cartMenu';

/** Altura/ancho máximo en unidades de la escena (junto al carrito ~1 unidad). */
export const DELIVERY_MAX_DIM: Record<MenuItemId, number> = {
  'soda-free': 0.2,
  'hotdog-classic': 0.22,
  'hotdog-loaded': 0.22,
  burger: 0.2,
  ramen: 0.26,
};

/** Pack `soda-pack.glb`: Material2 = tapas planas; Material3 = lata completa. */
function sodaPackCanNames(scene: THREE.Object3D): string[] {
  const names: string[] = [];
  scene.traverse((obj) => {
    if (/^Material3_\d+$/.test(obj.name)) names.push(obj.name);
  });
  return names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function isCanShaped(root: THREE.Object3D): boolean {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
  const [thin, mid, tall] = dims;
  if (tall < 2.5 || tall > 9) return false;
  if (mid < 1.4 || mid > 5) return false;
  if (thin < 0.8) return false;
  if (dims[2] > 12) return false;
  return true;
}

function hashPick(pool: string[], seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return pool[h % pool.length];
}

function extractSubtree(node: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  const cloned = node.clone(true);
  wrapper.add(cloned);
  const box = new THREE.Box3().setFromObject(cloned);
  const center = new THREE.Vector3();
  box.getCenter(center);
  cloned.position.sub(center);
  return wrapper;
}

function centerClone(scene: THREE.Object3D): THREE.Object3D {
  const clone = scene.clone(true);
  const box = new THREE.Box3().setFromObject(clone);
  const center = new THREE.Vector3();
  box.getCenter(center);
  clone.position.sub(center);
  return clone;
}

function prepareSoda(scene: THREE.Object3D, deliveryId: string): THREE.Object3D {
  const packCans = sodaPackCanNames(scene).filter((name) => name !== 'Material3_2');
  if (packCans.length > 0) {
    const start = hashPick(packCans, deliveryId);
    const startIdx = Math.max(0, packCans.indexOf(start));
    for (let i = 0; i < packCans.length; i += 1) {
      const pick = packCans[(startIdx + i) % packCans.length];
      const node = scene.getObjectByName(pick);
      if (!node) continue;
      const extracted = extractSubtree(node);
      if (isCanShaped(extracted)) return extracted;
    }
  }

  // Último recurso: primera malla con nombre, no todo el pack.
  let fallback: THREE.Object3D | null = null;
  scene.traverse((obj) => {
    if (fallback) return;
    if (obj instanceof THREE.Mesh && obj.name) fallback = obj;
  });
  if (fallback) return extractSubtree(fallback);
  return centerClone(scene);
}

/** Una sola pieza por entrega; los packs no se cargan enteros. */
export function prepareDeliveryRoot(
  scene: THREE.Object3D,
  itemId: MenuItemId,
  deliveryId: string,
): THREE.Object3D {
  if (itemId === 'soda-free') {
    return prepareSoda(scene, deliveryId);
  }
  if (itemId === 'ramen') {
    const bowl = scene.getObjectByName('Bol_LP');
    if (bowl?.parent && bowl.parent.type !== 'Scene') return extractSubtree(bowl.parent);
    return centerClone(scene);
  }
  return centerClone(scene);
}

export function uniformScaleForMaxDim(root: THREE.Object3D, itemId: MenuItemId): number {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const max = Math.max(size.x, size.y, size.z);
  const target = DELIVERY_MAX_DIM[itemId] ?? 0.1;
  if (max < 1e-6) return 1;
  return target / max;
}