import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function markSubtreeDynamic(obj: THREE.Object3D): void {
  obj.userData.dynamic = true;
  obj.traverse((child) => {
    child.userData.dynamic = true;
  });
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only canonical attributes so mergeGeometries never fails on mismatched tangent/color attrs
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/**
 * Collapses hundreds of static meshes sharing identical materials into single batched BufferGeometries.
 * Dynamic/interactive subtrees must be excluded so doors, switches, props, and fans remain animated.
 */
export function batchStaticMeshes(
  root: THREE.Group,
  dynamicObjects: THREE.Object3D[],
): { mergedDrawCalls: number; removedMeshes: number } {
  for (const obj of dynamicObjects) {
    markSubtreeDynamic(obj);
  }
  root.updateMatrixWorld(true);

  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      geometries: THREE.BufferGeometry[];
      meshes: THREE.Mesh[];
      castShadow: boolean;
      receiveShadow: boolean;
    }
  >();

  const toVisit: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (obj.userData.dynamic || obj.userData.interact) return;
    if (Array.isArray(obj.material)) return;
    if (!obj.geometry || !obj.visible) return;
    // Skip sky/moon/backside large spheres so culling & sorting stay explicit
    if (obj.material.side === THREE.BackSide) return;
    toVisit.push(obj);
  });

  for (const mesh of toVisit) {
    const mat = mesh.material;
    if (Array.isArray(mat)) continue;
    const key = mat.uuid;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        geometries: [],
        meshes: [],
        castShadow: false,
        receiveShadow: false,
      };
      buckets.set(key, bucket);
    }
    const g = normalizeForMerge(mesh.geometry);
    const relMatrix = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
    g.applyMatrix4(relMatrix);
    bucket.geometries.push(g);
    bucket.meshes.push(mesh);
    if (mesh.castShadow) bucket.castShadow = true;
    if (mesh.receiveShadow) bucket.receiveShadow = true;
  }

  let mergedDrawCalls = 0;
  let removedMeshes = 0;
  const batchedGroup = new THREE.Group();
  batchedGroup.name = 'batched_static_world';

  for (const bucket of buckets.values()) {
    // Skip singletons — nothing to save
    if (bucket.geometries.length < 2) {
      for (const g of bucket.geometries) g.dispose();
      continue;
    }
    const merged = mergeGeometries(bucket.geometries, false);
    for (const g of bucket.geometries) g.dispose();
    if (!merged) continue;

    merged.computeBoundingSphere();
    const batchMesh = new THREE.Mesh(merged, bucket.material);
    batchMesh.castShadow = bucket.castShadow;
    batchMesh.receiveShadow = bucket.receiveShadow;
    batchMesh.frustumCulled = true;
    batchedGroup.add(batchMesh);
    mergedDrawCalls++;

    for (const old of bucket.meshes) {
      old.parent?.remove(old);
      removedMeshes++;
    }
  }

  root.add(batchedGroup);
  return { mergedDrawCalls, removedMeshes };
}
