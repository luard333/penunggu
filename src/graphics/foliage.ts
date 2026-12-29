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

function isClearFootprint(x: number, z: number): boolean {
  // Main house deck + stairs + eaves apron
  if (Math.abs(x) < 10.7 && z > -18.2 && z < 10.6) return true;
  // Side veranda stairs & west orchard path into shed
  if (x > -23.3 && x < -9.4 && z > -12.3 && z < -5.8) return true;
  // Front driveway & investigation van safe zone
  if (Math.abs(x) < 5.2 && z >= 9.6 && z < 37.5) return true;
  // East wakaf pavilion clearing
  if (x > 14.6 && x < 20.4 && z > 0.2 && z < 5.8) return true;
  // Backyard firewood/generator shed & well path
  if (x > 6.8 && x < 14.3 && z > -26.8 && z < -20.6) return true;
  if (x > -4.6 && x < -0.5 && z > -25.4 && z < -17.5) return true;
  return false;
}

/**
 * Instanced Sabah tropical vegetation scaled across the expanded 62m x 80m kampung estate:
 * West banana orchard, East coconut grove, arched fern clusters, alang-alang grass tufts,
 * layered alpha-cutout rainforest perimeter, and drifting ground mist.
 * Still uses strictly 9 draw calls total for the entire jungle!
 */
export function buildTropicalFoliage(textures: TextureBank): FoliageController {
  const rng = new SeededRng(9021);
  const group = new THREE.Group();
  group.name = 'tropical_foliage';

  const dummy = new THREE.Object3D();

  // 1) Banana Plants — dense West Banana Grove (`Kebun Pisang Barat`) + backyard & driveway clusters (2 DC!)
  const bananaGeo = new THREE.PlaneGeometry(1.18, 2.75, 2, 5);
  bananaGeo.translate(0, 1.375, 0);
  const bp = bananaGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i);
    const t = Math.max(0, Math.min(1, y / 2.75));
    bp.setZ(i, Math.pow(t, 1.75) * 1.18);
    bp.setY(i, y - Math.pow(t, 2.2) * 0.86);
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
  const stemGeo = new THREE.CylinderGeometry(0.11, 0.17, 2.45, 7);
  stemGeo.translate(0, 1.225, 0);

  const bananaCoords: Array<[number, number, number]> = [
    // West Banana Grove (`Kebun Pisang Barat`)
    [-12.6, 8.6, 1.08],
    [-13.4, 3.8, 1.16],
    [-12.8, -1.6, 1.12],
    [-16.8, 10.2, 1.18],
    [-17.5, 4.8, 1.24],
    [-17.2, -0.8, 1.15],
    [-16.5, -4.4, 1.06],
    [-21.8, 11.6, 1.14],
    [-22.6, 6.2, 1.22],
    [-21.5, 0.6, 1.18],
    [-25.4, 3.4, 1.25],
    [-26.2, -3.2, 1.16],
    [-26.8, -9.2, 1.2],
    [-25.5, -14.8, 1.15],
    [-19.6, -15.2, 1.12],
    [-13.8, -14.4, 1.08],
    // Backyard Banana Clusters
    [-12.4, -21.5, 1.18],
    [-16.8, -24.6, 1.22],
    [-10.2, -28.4, 1.14],
    [-4.8, -30.6, 1.2],
    [1.8, -29.8, 1.15],
    [6.4, -31.5, 1.18],
    [15.8, -28.2, 1.16],
    [18.6, -19.4, 1.12],
    [-22.4, -28.5, 1.24],
    // East Yard & Front Driveway Flanks
    [12.4, 9.8, 1.06],
    [12.8, -3.6, 1.12],
    [12.5, -11.4, 1.15],
    [22.4, -8.6, 1.18],
    [24.2, 8.8, 1.14],
    [-8.6, 15.8, 1.05],
    [-11.8, 21.4, 1.16],
    [-8.4, 28.6, 1.08],
    [8.8, 16.4, 1.1],
    [11.6, 23.2, 1.15],
    [8.6, 29.4, 1.04],
    [-16.4, 26.8, 1.2],
    [16.8, 27.5, 1.18],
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
      const ly = gy + rng.range(1.65, 2.28) * sc;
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

  // 2) Coconut Palms — East Coconut Grove (`Halaman Kelapa Timur`) + compound skyline (2 DC!)
  const palmGeo = new THREE.PlaneGeometry(1.8, 4.5, 2, 6);
  palmGeo.translate(0, 2.25, 0);
  const pp = palmGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) {
    const y = pp.getY(i);
    const t = Math.max(0, Math.min(1, y / 4.5));
    pp.setZ(i, Math.pow(t, 1.6) * 2.25);
    pp.setY(i, y - Math.pow(t, 2.2) * 1.48);
  }
  palmGeo.computeVertexNormals();
  const palmMat = new THREE.MeshLambertMaterial({
    map: textures.palmFrond,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x332f28 });
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.29, 10.2, 7);
  trunkGeo.translate(0, 5.1, 0);

  const palmCoords: Array<[number, number, number]> = [
    // East Coconut Grove
    [13.6, 12.2, -0.09],
    [18.8, 10.4, 0.08],
    [24.5, 4.2, -0.11],
    [22.2, -2.8, 0.07],
    [16.2, -6.4, -0.08],
    [25.8, -11.5, 0.09],
    [18.4, -14.8, -0.06],
    [27.2, 13.6, -0.1],
    // Driveway & Front Compound
    [-10.8, 14.2, 0.08],
    [10.6, 18.8, -0.09],
    [-13.5, 25.4, 0.1],
    [14.2, 26.8, -0.07],
    [-9.4, 35.6, 0.07],
    [10.2, 36.2, -0.08],
    [-22.5, 19.5, 0.09],
    [23.4, 21.8, -0.08],
    // West & Deep Backyard Skyline Palms
    [-24.6, 8.8, 0.09],
    [-27.5, -18.4, -0.08],
    [-15.4, -31.8, 0.07],
    [3.6, -34.2, -0.06],
    [16.5, -33.0, 0.08],
    [26.4, -23.5, -0.09],
  ];

  const pTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCoords.length);
  const pFronds = new THREE.InstancedMesh(palmGeo, palmMat, palmCoords.length * 8);
  pTrunks.castShadow = true;

  let pfi = 0;
  for (let i = 0; i < palmCoords.length; i++) {
    const [px, pz, lean] = palmCoords[i];
    const gy = getGroundHeight(px, pz);
    const hScale = rng.range(0.88, 1.32);
    dummy.position.set(px, gy - 0.1, pz);
    dummy.rotation.set(0, 0, lean);
    dummy.scale.setScalar(hScale);
    dummy.updateMatrix();
    pTrunks.setMatrixAt(i, dummy.matrix);

    const cx = px - Math.sin(lean) * 9.9 * hScale;
    const cy = gy + Math.cos(lean) * 9.7 * hScale;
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

  // 3) Instanced Arched Tropical Fern Fronds Across Expanded Compound (1 DC!)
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

  const maxFerns = 280;
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, maxFerns);
  ferns.frustumCulled = true;
  let placed = 0;
  while (placed < maxFerns) {
    const cx = rng.range(-31, 31);
    const cz = rng.range(-37, 40);
    if (isClearFootprint(cx, cz)) continue;
    const gy = getGroundHeight(cx, cz);
    const tuftFronds = Math.min(4, maxFerns - placed);
    const baseScale = rng.range(0.85, 1.5);
    for (let k = 0; k < tuftFronds; k++) {
      dummy.position.set(cx, gy + 0.01, cz);
      dummy.rotation.set(
        rng.range(0.05, 0.28),
        (k / tuftFronds) * Math.PI * 2 + rng.range(-0.35, 0.35),
        0,
      );
      dummy.scale.setScalar(baseScale * rng.range(0.85, 1.15));
      dummy.updateMatrix();
      ferns.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
  }
  ferns.instanceMatrix.needsUpdate = true;
  group.add(ferns);

  // 4) Instanced Wild Alang-Alang Grass Tufts along orchard trails, fences & stilts (1 DC!)
  const grassGeo = new THREE.PlaneGeometry(0.95, 0.85, 1, 1);
  grassGeo.translate(0, 0.4, 0);
  const grassMat = new THREE.MeshLambertMaterial({
    map: textures.grassTuft,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x040905),
    emissiveIntensity: 0.42,
  });
  const maxGrass = 240;
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, maxGrass);
  let gi = 0;
  while (gi < maxGrass) {
    const gx = rng.range(-30, 30);
    const gz = rng.range(-36, 39);
    // Keep interiors, footpaths, and van pad bare earth
    if (Math.abs(gx) < 9.7 && gz > -15.3 && gz < 7.7) continue;
    if (Math.abs(gx) < 2.4 && gz >= 7.5 && gz < 36.5) continue;
    if (Math.abs(gx) < 4.6 && gz >= 25.8 && gz < 36.8) continue;
    if (gx > -22.7 && gx < -16.2 && gz > -11.7 && gz < -6.3) continue;
    if (gx > 15.2 && gx < 19.8 && gz > 0.8 && gz < 5.2) continue;
    if (gx > 7.3 && gx < 13.7 && gz > -26.2 && gz < -21.3) continue;
    const gy = getGroundHeight(gx, gz);
    const gs = rng.range(0.78, 1.52);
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

  // 5) Organic Layered Alpha-Cutout Perimeter Jungle Canopy Ringing Expanded 62m x 80m Estate (2 DC!)
  const canopyTrunkGeo = new THREE.CylinderGeometry(0.28, 0.48, 13.5, 6);
  canopyTrunkGeo.translate(0, 6.75, 0);
  const canopyCardGeo = new THREE.PlaneGeometry(10.2, 8.4);
  const canopyTrunkMat = new THREE.MeshBasicMaterial({ color: 0x101511 });
  const canopyLeafMat = new THREE.MeshBasicMaterial({
    map: textures.canopyCluster,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    color: 0x8ea292,
  });

  const treeCount = 54;
  const treeTrunks = new THREE.InstancedMesh(canopyTrunkGeo, canopyTrunkMat, treeCount);
  const cardsPerTree = 3;
  const treeCrowns = new THREE.InstancedMesh(canopyCardGeo, canopyLeafMat, treeCount * cardsPerTree);
  let tci = 0;

  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + rng.range(-0.06, 0.06);
    const radiusX = rng.range(34, 52);
    const radiusZ = rng.range(43, 60);
    const tx = Math.cos(angle) * radiusX;
    const tz = Math.sin(angle) * radiusZ + 2.0;
    const gy = getGroundHeight(tx, tz);
    const sc = rng.range(0.92, 1.62);

    dummy.position.set(tx, gy - 0.15, tz);
    dummy.rotation.set(rng.range(-0.06, 0.06), rng.range(0, Math.PI * 2), rng.range(-0.06, 0.06));
    dummy.scale.set(sc * 0.85, sc * rng.range(0.95, 1.4), sc * 0.85);
    dummy.updateMatrix();
    treeTrunks.setMatrixAt(i, dummy.matrix);

    const crownY = gy + 10.2 * sc;
    for (let c = 0; c < cardsPerTree; c++) {
      const yaw = (c / cardsPerTree) * Math.PI + rng.range(-0.25, 0.25);
      dummy.position.set(
        tx + rng.range(-1.2, 1.2) * sc,
        crownY + rng.range(-1.1, 1.3) * sc,
        tz + rng.range(-1.2, 1.2) * sc,
      );
      dummy.rotation.set(rng.range(-0.28, 0.28), yaw, rng.range(-0.16, 0.16));
      dummy.scale.set(sc * rng.range(0.95, 1.38), sc * rng.range(0.82, 1.18), 1);
      dummy.updateMatrix();
      treeCrowns.setMatrixAt(tci, dummy.matrix);
      tci++;
    }
  }
  treeTrunks.instanceMatrix.needsUpdate = true;
  treeCrowns.instanceMatrix.needsUpdate = true;
  group.add(treeTrunks, treeCrowns);

  // 6) Drifting Ground Mist Planes Across Orchards, Backyard & Driveway (1 DC!)
  const mistMat = new THREE.MeshBasicMaterial({
    map: textures.mistPuff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const mistGeo = new THREE.PlaneGeometry(18, 18);
  mistGeo.rotateX(-Math.PI * 0.5);
  const maxMist = 24;
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, maxMist);
  const mistMeta: Array<{
    bx: number;
    by: number;
    bz: number;
    rot: number;
    sc: number;
    spd: number;
    ph: number;
  }> = [];
  for (let i = 0; i < maxMist; i++) {
    const bx = rng.range(-28, 28);
    const bz = rng.range(-34, 36);
    const by = getGroundHeight(bx, bz) + rng.range(0.28, 1.1);
    const rot = rng.range(0, Math.PI * 2);
    const sc = rng.range(0.9, 1.85);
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
      ferns.count = Math.max(52, Math.round(maxFerns * r));
      grassInst.count = Math.max(64, Math.round(maxGrass * r));
      mistInst.count = Math.max(6, Math.round(maxMist * r));
      bLeaves.count = Math.max(48, Math.round(bLeavesTotal * r));
      mistMat.opacity =
        preset === 'mobile_perf' || preset === 'low' ? 0.18 : preset === 'medium' ? 0.26 : 0.34;
    },
    update: (time: number, dt: number, windStrength: number) => {
      windTickAccum += dt;
      if (windTickAccum < 0.066) return;
      windTickAccum = 0;

      for (let i = 0; i < mistInst.count; i++) {
        const ms = mistMeta[i];
        dummy.position.set(
          ms.bx + Math.sin(time * ms.spd * 0.35 + ms.ph) * 3.2,
          ms.by,
          ms.bz + Math.cos(time * ms.spd * 0.28 + ms.ph) * 2.3,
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
