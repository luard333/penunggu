import * as THREE from 'three';
import { SeededRng } from '../core/math';
import { presetToVegRatio } from '../core/settings';
import { getGroundHeight } from '../data/mapLayout';
import type { QualityPreset } from '../core/types';
import type { TextureBank } from './textures';

export interface FoliageController {
  group: THREE.Group;
  setDensity: (preset: QualityPreset) => void;
  update: (time: number, dt: number, windStrength: number) => void;
}

/**
 * Instanced Sabah tropical vegetation (banana stems/leaves, coconut trunks/fronds,
 * arched fern clusters, alang-alang grass tufts, layered alpha-cutout jungle canopy,
 * and drifting ground mist).
 * Uses only 9 draw calls total for the entire jungle!
 */
export function buildTropicalFoliage(textures: TextureBank): FoliageController {
  const rng = new SeededRng(9021);
  const group = new THREE.Group();
  group.name = 'tropical_foliage';

  const dummy = new THREE.Object3D();

  // 1) Banana Plants (1 stem InstancedMesh + 1 leaf InstancedMesh = 2 DC!)
  const bananaGeo = new THREE.PlaneGeometry(1.15, 2.7, 2, 5);
  bananaGeo.translate(0, 1.35, 0);
  const bp = bananaGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i);
    const t = Math.max(0, Math.min(1, y / 2.7));
    bp.setZ(i, Math.pow(t, 1.75) * 1.15);
    bp.setY(i, y - Math.pow(t, 2.2) * 0.85);
  }
  bananaGeo.computeVertexNormals();

  const bananaMat = new THREE.MeshLambertMaterial({
    map: textures.bananaLeaf,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x060f08),
    emissiveIntensity: 0.48,
  });

  const stemMat = new THREE.MeshLambertMaterial({ color: 0x263522 });
  const stemGeo = new THREE.CylinderGeometry(0.11, 0.17, 2.4, 7);
  stemGeo.translate(0, 1.2, 0);

  const bananaCoords: Array<[number, number, number]> = [
    [-7.8, 7.2, 1.0],
    [-8.4, 2.2, 1.15],
    [-7.9, -3.5, 1.08],
    [-8.8, -10.5, 1.2],
    [-6.5, -14.8, 1.05],
    [8.2, 6.8, 1.05],
    [8.5, 0.6, 1.12],
    [8.0, -5.8, 1.15],
    [7.8, -12.6, 1.22],
    [10.2, 11.4, 1.15],
    [-10.4, 12.2, 1.1],
    [-6.2, 15.8, 0.95],
    [6.6, 16.2, 1.05],
    [2.5, -16.8, 1.18],
    [-2.8, -17.4, 1.1],
  ];

  const bStems = new THREE.InstancedMesh(stemGeo, stemMat, bananaCoords.length);
  const bLeavesTotal = bananaCoords.length * 6;
  const bLeaves = new THREE.InstancedMesh(bananaGeo, bananaMat, bLeavesTotal);
  const leafBaseData: Array<{
    pos: THREE.Vector3;
    rotX: number;
    rotY: number;
    scale: number;
    phase: number;
  }> = [];

  let li = 0;
  for (let i = 0; i < bananaCoords.length; i++) {
    const [bx, bz, sc] = bananaCoords[i];
    const gy = getGroundHeight(bx, bz);
    dummy.position.set(bx, gy - 0.05, bz);
    dummy.rotation.set(0, 0, rng.range(-0.08, 0.08));
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    bStems.setMatrixAt(i, dummy.matrix);

    const phase = rng.range(0, Math.PI * 2);
    for (let f = 0; f < 6; f++) {
      const ly = gy + rng.range(1.65, 2.25) * sc;
      const rotY = (f / 6) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const rotX = rng.range(0.18, 0.52);
      const lScale = sc * rng.range(0.85, 1.25);
      dummy.position.set(bx, ly, bz);
      dummy.rotation.set(rotX, rotY, 0);
      dummy.scale.setScalar(lScale);
      dummy.updateMatrix();
      bLeaves.setMatrixAt(li, dummy.matrix);
      leafBaseData.push({ pos: new THREE.Vector3(bx, ly, bz), rotX, rotY, scale: lScale, phase });
      li++;
    }
  }
  bStems.instanceMatrix.needsUpdate = true;
  bLeaves.instanceMatrix.needsUpdate = true;
  group.add(bStems, bLeaves);

  // 2) Coconut Palms (1 trunk InstancedMesh + 1 frond InstancedMesh = 2 DC!)
  const palmGeo = new THREE.PlaneGeometry(1.75, 4.4, 2, 6);
  palmGeo.translate(0, 2.2, 0);
  const pp = palmGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) {
    const y = pp.getY(i);
    const t = Math.max(0, Math.min(1, y / 4.4));
    pp.setZ(i, Math.pow(t, 1.6) * 2.2);
    pp.setY(i, y - Math.pow(t, 2.2) * 1.45);
  }
  palmGeo.computeVertexNormals();
  const palmMat = new THREE.MeshLambertMaterial({
    map: textures.palmFrond,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x332f28 });
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 9.8, 7);
  trunkGeo.translate(0, 4.9, 0);

  const palmCoords: Array<[number, number, number]> = [
    [-12.5, 4.5, 0.09],
    [12.2, 8.2, -0.11],
    [13.4, -4.5, 0.07],
    [-12.8, -9.8, -0.08],
    [-9.5, -18.5, 0.06],
    [9.8, -18.2, -0.07],
    [11.0, 17.5, 0.08],
    [-11.5, 19.0, -0.09],
  ];

  const pTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCoords.length);
  const pFronds = new THREE.InstancedMesh(palmGeo, palmMat, palmCoords.length * 8);
  pTrunks.castShadow = true;

  let pfi = 0;
  for (let i = 0; i < palmCoords.length; i++) {
    const [px, pz, lean] = palmCoords[i];
    const gy = getGroundHeight(px, pz);
    const hScale = rng.range(0.85, 1.28);
    dummy.position.set(px, gy - 0.1, pz);
    dummy.rotation.set(0, 0, lean);
    dummy.scale.setScalar(hScale);
    dummy.updateMatrix();
    pTrunks.setMatrixAt(i, dummy.matrix);

    const cx = px - Math.sin(lean) * 9.5 * hScale;
    const cy = gy + Math.cos(lean) * 9.3 * hScale;
    for (let f = 0; f < 8; f++) {
      dummy.position.set(cx, cy, pz);
      dummy.rotation.set(rng.range(0.25, 0.72), (f / 8) * Math.PI * 2 + rng.range(-0.18, 0.18), 0);
      dummy.scale.setScalar(hScale);
      dummy.updateMatrix();
      pFronds.setMatrixAt(pfi, dummy.matrix);
      pfi++;
    }
  }
  pTrunks.instanceMatrix.needsUpdate = true;
  pFronds.instanceMatrix.needsUpdate = true;
  group.add(pTrunks, pFronds);

  // 3) Instanced Arched Tropical Fern Fronds (1 DC!)
  const fernGeo = new THREE.PlaneGeometry(0.75, 1.35, 2, 4);
  fernGeo.translate(0, 0.675, 0);
  const fp = fernGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fp.count; i++) {
    const y = fp.getY(i);
    const t = Math.max(0, Math.min(1, y / 1.35));
    fp.setZ(i, Math.pow(t, 1.55) * 0.92);
    fp.setY(i, y - Math.pow(t, 2.0) * 0.62);
  }
  fernGeo.computeVertexNormals();

  const fernMat = new THREE.MeshLambertMaterial({
    map: textures.fernLeaf,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x050c07),
    emissiveIntensity: 0.45,
  });

  const maxFerns = 180;
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, maxFerns);
  ferns.frustumCulled = true;
  let placed = 0;
  while (placed < maxFerns) {
    const cx = rng.range(-18, 18);
    const cz = rng.range(-20, 23);
    if (Math.abs(cx) < 6.4 && cz > -9.8 && cz < 6.8) continue;
    if (Math.abs(cx) < 3.6 && cz >= 6.5 && cz < 24.5) continue;
    const gy = getGroundHeight(cx, cz);
    const tuftFronds = Math.min(4, maxFerns - placed);
    const baseScale = rng.range(0.85, 1.45);
    for (let k = 0; k < tuftFronds; k++) {
      dummy.position.set(cx, gy + 0.01, cz);
      dummy.rotation.set(rng.range(0.05, 0.28), (k / tuftFronds) * Math.PI * 2 + rng.range(-0.35, 0.35), 0);
      dummy.scale.setScalar(baseScale * rng.range(0.85, 1.15));
      dummy.updateMatrix();
      ferns.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
  }
  ferns.instanceMatrix.needsUpdate = true;
  group.add(ferns);

  // 4) Instanced Wild Alang-Alang Grass Tufts along yard margins & stilts (1 DC!)
  const grassGeo = new THREE.PlaneGeometry(0.95, 0.85, 1, 1);
  grassGeo.translate(0, 0.4, 0);
  const grassMat = new THREE.MeshLambertMaterial({
    map: textures.grassTuft,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x040905),
    emissiveIntensity: 0.42,
  });
  const maxGrass = 140;
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, maxGrass);
  let gi = 0;
  while (gi < maxGrass) {
    const gx = rng.range(-18, 18);
    const gz = rng.range(-19, 22);
    // Leave walkway, house interior, and van pad bare dirt
    if (Math.abs(gx) < 5.6 && gz > -8.9 && gz < 5.9) continue;
    if (Math.abs(gx) < 2.1 && gz >= 5.6 && gz < 23.0) continue;
    if (Math.abs(gx) < 3.8 && gz >= 13.8 && gz < 22.8) continue;
    const gy = getGroundHeight(gx, gz);
    const gs = rng.range(0.75, 1.48);
    const blades = Math.min(2, maxGrass - gi);
    for (let b = 0; b < blades; b++) {
      dummy.position.set(gx, gy - 0.02, gz);
      dummy.rotation.set(rng.range(-0.1, 0.1), b * (Math.PI * 0.5) + rng.range(-0.35, 0.35), 0);
      dummy.scale.set(gs, gs * rng.range(0.75, 1.3), gs);
      dummy.updateMatrix();
      grassInst.setMatrixAt(gi, dummy.matrix);
      gi++;
    }
  }
  grassInst.instanceMatrix.needsUpdate = true;
  group.add(grassInst);

  // 5) Organic Layered Alpha-Cutout Perimeter Jungle Canopy (2 DC — NO blocky spheres, lightweight fill!)
  const canopyTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 11.5, 6);
  canopyTrunkGeo.translate(0, 5.75, 0);
  const canopyCardGeo = new THREE.PlaneGeometry(8.6, 7.2);
  const canopyTrunkMat = new THREE.MeshBasicMaterial({ color: 0x101511 });
  const canopyLeafMat = new THREE.MeshBasicMaterial({
    map: textures.canopyCluster,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    color: 0x8ea292,
  });

  const treeCount = 34;
  const treeTrunks = new THREE.InstancedMesh(canopyTrunkGeo, canopyTrunkMat, treeCount);
  const cardsPerTree = 3;
  const treeCrowns = new THREE.InstancedMesh(canopyCardGeo, canopyLeafMat, treeCount * cardsPerTree);
  let tci = 0;

  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + rng.range(-0.08, 0.08);
    const radius = rng.range(20, 33);
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius + 2.0;
    const gy = getGroundHeight(tx, tz);
    const sc = rng.range(0.88, 1.52);

    dummy.position.set(tx, gy - 0.15, tz);
    dummy.rotation.set(rng.range(-0.06, 0.06), rng.range(0, Math.PI * 2), rng.range(-0.06, 0.06));
    dummy.scale.set(sc * 0.85, sc * rng.range(0.95, 1.4), sc * 0.85);
    dummy.updateMatrix();
    treeTrunks.setMatrixAt(i, dummy.matrix);

    const crownY = gy + 9.0 * sc;
    for (let c = 0; c < cardsPerTree; c++) {
      const yaw = (c / cardsPerTree) * Math.PI + rng.range(-0.25, 0.25);
      dummy.position.set(
        tx + rng.range(-1.1, 1.1) * sc,
        crownY + rng.range(-1.1, 1.2) * sc,
        tz + rng.range(-1.1, 1.1) * sc,
      );
      dummy.rotation.set(rng.range(-0.28, 0.28), yaw, rng.range(-0.16, 0.16));
      dummy.scale.set(sc * rng.range(0.95, 1.35), sc * rng.range(0.8, 1.15), 1);
      dummy.updateMatrix();
      treeCrowns.setMatrixAt(tci, dummy.matrix);
      tci++;
    }
  }
  treeTrunks.instanceMatrix.needsUpdate = true;
  treeCrowns.instanceMatrix.needsUpdate = true;
  group.add(treeTrunks, treeCrowns);

  // 6) Drifting Ground Mist Planes (1 InstancedMesh = 1 DC!)
  const mistMat = new THREE.MeshBasicMaterial({
    map: textures.mistPuff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const mistGeo = new THREE.PlaneGeometry(14, 14);
  mistGeo.rotateX(-Math.PI * 0.5);
  const maxMist = 14;
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, maxMist);
  const mistMeta: Array<{ bx: number; by: number; bz: number; rot: number; sc: number; spd: number; ph: number }> = [];
  for (let i = 0; i < maxMist; i++) {
    const bx = rng.range(-16, 16);
    const bz = rng.range(-18, 22);
    const by = getGroundHeight(bx, bz) + rng.range(0.28, 1.05);
    const rot = rng.range(0, Math.PI * 2);
    const sc = rng.range(0.85, 1.75);
    const spd = rng.range(0.14, 0.34);
    const ph = rng.range(0, Math.PI * 2);
    mistMeta.push({ bx, by, bz, rot, sc, spd, ph });
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    mistInst.setMatrixAt(i, dummy.matrix);
  }
  mistInst.instanceMatrix.needsUpdate = true;
  group.add(mistInst);

  let windTickAccum = 0;

  return {
    group,
    setDensity: (preset: QualityPreset) => {
      const r = presetToVegRatio(preset);
      ferns.count = Math.max(36, Math.round(maxFerns * r));
      grassInst.count = Math.max(48, Math.round(maxGrass * r));
      mistInst.count = Math.max(4, Math.round(maxMist * r));
      bLeaves.count = Math.max(30, Math.round(bLeavesTotal * r));
      mistMat.opacity = preset === 'mobile_perf' || preset === 'low' ? 0.18 : preset === 'medium' ? 0.26 : 0.34;
    },
    update: (time: number, dt: number, windStrength: number) => {
      // Mist drift & banana leaf sway throttled together (~15 Hz feels silky and cuts uploads!)
      windTickAccum += dt;
      if (windTickAccum < 0.066) return;
      windTickAccum = 0;

      for (let i = 0; i < mistInst.count; i++) {
        const ms = mistMeta[i];
        dummy.position.set(
          ms.bx + Math.sin(time * ms.spd * 0.35 + ms.ph) * 2.8,
          ms.by,
          ms.bz + Math.cos(time * ms.spd * 0.28 + ms.ph) * 1.9,
        );
        dummy.rotation.set(0, ms.rot, 0);
        dummy.scale.setScalar(ms.sc);
        dummy.updateMatrix();
        mistInst.setMatrixAt(i, dummy.matrix);
      }
      mistInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < bLeaves.count; i++) {
        const ld = leafBaseData[i];
        dummy.position.copy(ld.pos);
        dummy.rotation.set(
          ld.rotX + Math.sin(time * 0.9 + ld.phase) * 0.045 * windStrength,
          ld.rotY,
          Math.cos(time * 0.72 + ld.phase) * 0.03 * windStrength,
        );
        dummy.scale.setScalar(ld.scale);
        dummy.updateMatrix();
        bLeaves.setMatrixAt(i, dummy.matrix);
      }
      bLeaves.instanceMatrix.needsUpdate = true;
    },
  };
}
