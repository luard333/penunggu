import * as THREE from 'three';
import {
  BACK_SHED_BOUNDS,
  CEILING_Y,
  DECK_Y,
  DOORS,
  FAMILY_PHOTO_POS,
  FUSEBOX_POS,
  getGroundHeight,
  HIDING_SPOTS,
  LIGHT_SWITCH_DEFS,
  ROOMS,
  ROOF_PEAK_Y,
  SAFE_ZONE_BOUNDS,
  SHED_BOUNDS,
  VAN_TERMINAL_POS,
  WAKAF_BOUNDS,
  WALL_SEGMENTS,
} from '../data/mapLayout';
import { presetToParticleRatio } from '../core/settings';
import type { DoorDef, QualityPreset, RoomId, Vec3 } from '../core/types';
import { batchStaticMeshes } from './batcher';
import type { TextureBank } from './textures';

export interface DoorRuntime {
  def: DoorDef;
  pivot: THREE.Group;
  traceDecal: THREE.Mesh;
  isOpen: boolean;
  currentAngle: number;
  targetAngle: number;
  hasTrace: boolean;
  interactMesh: THREE.Object3D;
}

export interface RoomLightRuntime {
  roomId: RoomId;
  lightPos: Vec3;
  lightColor: number;
  lightDistance: number;
  bulbMesh: THREE.Mesh;
  halo: THREE.Sprite;
  switchMesh: THREE.Mesh;
  switchPip: THREE.Mesh;
  isOn: boolean;
  baseIntensity: number;
  flickerTimer: number;
  flickerFactor: number;
}

export interface KampungMapRuntime {
  group: THREE.Group;
  doors: Map<string, DoorRuntime>;
  roomLights: Map<RoomId, RoomLightRuntime>;
  hidingDoorPivots: Map<string, THREE.Group>;
  ceilingFan: THREE.Group | null;
  hangingLantern: THREE.Group;
  clothesSheet: THREE.Mesh;
  curtainMeshes: THREE.Mesh[];
  familyPhotoMesh: THREE.Mesh;
  vanMonitorCanvas: HTMLCanvasElement;
  vanMonitorTex: THREE.CanvasTexture;
  fuseboxLed: THREE.Mesh;
  fuseboxMesh: THREE.Mesh;
  vanTerminalMesh: THREE.Mesh;
  movableProps: Array<{ mesh: THREE.Object3D; homePos: Vec3; homeRotY: number; id: string }>;
  dustPoints: THREE.Points;
  moonLight: THREE.DirectionalLight;
  batchStats: { mergedDrawCalls: number; removedMeshes: number };
  setParticleQuality: (preset: QualityPreset) => void;
  setFamilyPhotoAltered: (altered: boolean) => void;
  setFusePower: (powerOn: boolean) => void;
  setDoorTrace: (doorId: string, visible: boolean) => void;
  updateVanMonitor: (opts: {
    caseNumber: string;
    sanity: number;
    fear: number;
    prepRemainingSec: number;
    powerOn: boolean;
    ghostStateHint: string;
  }) => void;
  update: (time: number, dt: number, powerOn: boolean, isHunting: boolean, focusPos?: Vec3) => void;
}

export function buildKampungMap(textures: TextureBank): KampungMapRuntime {
  const group = new THREE.Group();
  group.name = 'rumah_terbiar';

  const timberMat = new THREE.MeshStandardMaterial({
    map: textures.timberWall.map,
    bumpMap: textures.timberWall.bumpMap,
    bumpScale: 0.045,
    roughnessMap: textures.timberWall.roughnessMap,
    roughness: 0.88,
    metalness: 0.05,
  });

  const darkBeamMat = new THREE.MeshStandardMaterial({
    color: 0x221f19,
    roughness: 0.92,
    metalness: 0.05,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.floorPlanks.map,
    bumpMap: textures.floorPlanks.bumpMap,
    bumpScale: 0.032,
    roughnessMap: textures.floorPlanks.roughnessMap,
    roughness: 0.72,
    metalness: 0.06,
  });

  const zincMat = new THREE.MeshStandardMaterial({
    map: textures.zincRoof.map,
    bumpMap: textures.zincRoof.bumpMap,
    bumpScale: 0.075,
    roughnessMap: textures.zincRoof.roughnessMap,
    roughness: 0.58,
    metalness: 0.42,
    side: THREE.DoubleSide,
  });

  const bambooMat = new THREE.MeshStandardMaterial({
    map: textures.bambooWall.map,
    bumpMap: textures.bambooWall.bumpMap,
    bumpScale: 0.05,
    roughnessMap: textures.bambooWall.roughnessMap,
    roughness: 0.9,
  });

  const plasterMat = new THREE.MeshStandardMaterial({
    map: textures.plasterWood.map,
    bumpMap: textures.plasterWood.bumpMap,
    bumpScale: 0.05,
    roughnessMap: textures.plasterWood.roughnessMap,
    roughness: 0.94,
  });

  const tileMat = new THREE.MeshStandardMaterial({
    map: textures.bathTile.map,
    bumpMap: textures.bathTile.bumpMap,
    bumpScale: 0.03,
    roughnessMap: textures.bathTile.roughnessMap,
    roughness: 0.46,
    metalness: 0.08,
  });

  const curtainMat = new THREE.MeshStandardMaterial({
    map: textures.curtainLace,
    transparent: true,
    alphaTest: 0.06,
    side: THREE.DoubleSide,
    roughness: 0.9,
    opacity: 0.86,
  });

  const furnitureWoodMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c1e,
    roughness: 0.74,
    metalness: 0.05,
  });

  const rattanMat = new THREE.MeshStandardMaterial({
    color: 0x5c472f,
    roughness: 0.88,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xb8bcb2,
    roughness: 0.28,
    metalness: 0.82,
  });

  const crateMat = new THREE.MeshStandardMaterial({
    color: 0x453928,
    roughness: 0.92,
  });

  const sackMat = new THREE.MeshStandardMaterial({
    color: 0x6b5c43,
    roughness: 0.96,
  });

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.7,
  });

  // 1) Expanded Sky Dome, Overcast Moon & Distant Sabah Mountain Silhouette
  const skyGeo = new THREE.SphereGeometry(122, 24, 16);
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512;
  skyCanvas.height = 256;
  const sctx = skyCanvas.getContext('2d')!;
  const sgrad = sctx.createLinearGradient(0, 0, 0, 256);
  sgrad.addColorStop(0.0, '#091114');
  sgrad.addColorStop(0.35, '#132126');
  sgrad.addColorStop(0.54, '#213438');
  sgrad.addColorStop(0.68, '#101815');
  sgrad.addColorStop(1.0, '#070a08');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 512;
    const cy = Math.random() * 140;
    const rx = 25 + Math.random() * 75;
    const g = sctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, 'rgba(66,88,92,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = g;
    sctx.fillRect(cx - rx, cy - 28, rx * 2, 56);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyMesh = new THREE.Mesh(
    skyGeo,
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
  );
  group.add(skyMesh);

  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(3.3, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xe6eee9, fog: false }),
  );
  moonMesh.position.set(-13.5, 19.5, -52);
  group.add(moonMesh);

  const moonHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowHalo,
      color: 0x9ab8bc,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      fog: false,
    }),
  );
  moonHalo.position.copy(moonMesh.position);
  moonHalo.scale.set(28, 28, 1);
  group.add(moonHalo);

  const ridgeShape = new THREE.CylinderGeometry(76, 84, 18, 36, 1, true);
  const rp = ridgeShape.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    if (rp.getY(i) > 0) {
      const ang = Math.atan2(rp.getZ(i), rp.getX(i));
      const hump =
        Math.sin(ang * 3) * 3.6 + Math.cos(ang * 7 + 1.2) * 2.1 + Math.sin(ang * 11) * 1.0;
      rp.setY(i, 6.4 + hump);
    } else {
      rp.setY(i, -1.5);
    }
  }
  ridgeShape.computeVertexNormals();
  const ridge = new THREE.Mesh(
    ridgeShape,
    new THREE.MeshBasicMaterial({ color: 0x0f1817, side: THREE.BackSide }),
  );
  group.add(ridge);

  const moonLight = new THREE.DirectionalLight(0x96b8c4, 1.85);
  moonLight.position.set(-18, 26, -26);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 3;
  moonLight.shadow.camera.far = 88;
  const sc = 30;
  moonLight.shadow.camera.left = -sc;
  moonLight.shadow.camera.right = sc;
  moonLight.shadow.camera.top = sc;
  moonLight.shadow.camera.bottom = -sc;
  moonLight.shadow.bias = -0.0008;
  group.add(moonLight);

  const hemi = new THREE.HemisphereLight(0x47646c, 0x182117, 0.94);
  group.add(hemi);

  const frontMoonFill = new THREE.DirectionalLight(0x5b7c86, 0.85);
  frontMoonFill.position.set(14, 15, 34);
  group.add(frontMoonFill);

  // 2) Expanded Organic Damp Muddy Jungle Ground, Paths, Fence Posts & Puddles
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.groundMud.map,
    bumpMap: textures.groundMud.bumpMap,
    bumpScale: 0.085,
    roughnessMap: textures.groundMud.roughnessMap,
    roughness: 0.85,
    metalness: 0.14,
  });
  const groundGeo = new THREE.PlaneGeometry(142, 152, 64, 68);
  groundGeo.rotateX(-Math.PI * 0.5);
  const gp = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gp.count; i++) {
    const gx = gp.getX(i);
    const gz = gp.getZ(i);
    gp.setY(i, getGroundHeight(gx, gz));
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  group.add(ground);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x383a35, roughness: 0.95 });

  for (let i = 0; i < 15; i++) {
    const sz = 10.6 + i * 1.05;
    const sx = Math.sin(i * 1.25) * 0.24;
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.39, 0.06, 9), concreteMat);
    stone.position.set(sx, getGroundHeight(sx, sz) + 0.015, sz);
    stone.rotation.y = i * 0.6;
    stone.scale.set(1.28, 1, 0.88);
    stone.receiveShadow = true;
    group.add(stone);
  }
  for (let i = 0; i < 4; i++) {
    const sx = -12.6 - i * 1.05;
    const sz = -8.85 + Math.sin(i * 1.5) * 0.16;
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.055, 8), concreteMat);
    stone.position.set(sx, getGroundHeight(sx, sz) + 0.015, sz);
    stone.scale.set(0.9, 1, 1.2);
    stone.receiveShadow = true;
    group.add(stone);
  }
  for (let i = 0; i < 5; i++) {
    const sz = -18.2 - i * 1.02;
    const sx = -1.6 - i * 0.16;
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.055, 8), concreteMat);
    stone.position.set(sx, getGroundHeight(sx, sz) + 0.015, sz);
    stone.receiveShadow = true;
    group.add(stone);
  }

  // Low weathered kampung boundary gateposts flanking the driveway entrance
  for (const side of [-1, 1]) {
    for (let p = 0; p < 4; p++) {
      const px = side * (3.6 + p * 2.5);
      const pz = 22.0;
      const gy = getGroundHeight(px, pz);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), darkBeamMat);
      post.position.set(px, gy + 0.5, pz);
      post.rotation.z = side * 0.02 * ((p % 2) - 0.5);
      group.add(post);
      if (p < 3) {
        const nextGy = getGroundHeight(px + side * 2.5, pz);
        const midGy = (gy + nextGy) * 0.5;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.08, 0.05), darkBeamMat);
        rail.position.set(px + side * 1.25, midGy + 0.72, pz);
        const railLow = rail.clone();
        railLow.position.y = midGy + 0.38;
        group.add(rail, railLow);
      }
    }
  }

  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x0c1415,
    roughness: 0.08,
    metalness: 0.62,
    transparent: true,
    opacity: 0.78,
  });
  for (const [px, pz, rx, rz, rot] of [
    [-1.8, 14.2, 2.3, 1.4, 0.2],
    [2.3, 20.5, 1.85, 1.2, -0.35],
    [-3.1, 24.4, 1.9, 1.1, 0.42],
    [-14.2, -3.5, 2.1, 1.45, 0.3],
    [3.4, -20.2, 2.2, 1.35, -0.22],
    [12.4, 7.6, 1.9, 1.25, 0.15],
  ]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(1, 18), puddleMat);
    p.rotation.x = -Math.PI * 0.5;
    p.rotation.z = rot;
    p.scale.set(rx, rz, 1);
    p.position.set(px, getGroundHeight(px, pz) + 0.025, pz);
    group.add(p);
  }

  // 3) Expanded Raised Timber House Deck (19.0m x 22.4m) & 42 Instanced Belian Stilts
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(19.1, 0.24, 22.46), floorMat);
  mainDeck.position.set(0, DECK_Y - 0.12, -3.8);
  mainDeck.receiveShadow = true;
  mainDeck.castShadow = true;
  group.add(mainDeck);

  const bathFloor = new THREE.Mesh(new THREE.PlaneGeometry(7.26, 3.96), tileMat);
  bathFloor.rotation.x = -Math.PI * 0.5;
  bathFloor.position.set(5.85, DECK_Y + 0.01, -13.0);
  bathFloor.receiveShadow = true;
  group.add(bathFloor);

  const stiltGeo = new THREE.BoxGeometry(0.26, DECK_Y, 0.26);
  const footGeo = new THREE.BoxGeometry(0.4, 0.16, 0.4);
  const grimeMat = new THREE.MeshStandardMaterial({ color: 0x162015, roughness: 0.98 });
  const grimeGeo = new THREE.BoxGeometry(0.29, 0.28, 0.29);
  const stiltXs = [-9.25, -6.2, -3.1, 0, 3.1, 6.2, 9.25];
  const stiltZs = [7.15, 4.15, -1.5, -6.5, -11.0, -14.75];
  const totalStilts = stiltXs.length * stiltZs.length;
  const stiltInst = new THREE.InstancedMesh(stiltGeo, darkBeamMat, totalStilts);
  const footInst = new THREE.InstancedMesh(footGeo, concreteMat, totalStilts);
  const grimeInst = new THREE.InstancedMesh(grimeGeo, grimeMat, totalStilts);
  const stDummy = new THREE.Object3D();
  let si = 0;
  for (const sx of stiltXs) {
    for (const sz of stiltZs) {
      const gy = getGroundHeight(sx, sz);
      stDummy.position.set(sx, gy + DECK_Y * 0.5, sz);
      stDummy.updateMatrix();
      stiltInst.setMatrixAt(si, stDummy.matrix);
      stDummy.position.set(sx, gy + 0.08, sz);
      stDummy.updateMatrix();
      footInst.setMatrixAt(si, stDummy.matrix);
      stDummy.position.set(sx, gy + 0.26, sz);
      stDummy.updateMatrix();
      grimeInst.setMatrixAt(si, stDummy.matrix);
      si++;
    }
  }
  stiltInst.castShadow = true;
  stiltInst.receiveShadow = true;
  group.add(stiltInst, footInst, grimeInst);

  for (const jx of [-9.25, -6.2, -3.1, 3.1, 6.2, 9.25]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 22.3), darkBeamMat);
    beam.position.set(jx, DECK_Y - 0.29, -3.8);
    group.add(beam);
  }
  for (const [bx, bz] of [
    [4.2, 6.2],
    [-4.8, 6.0],
    [6.8, -13.6],
  ]) {
    const underBasket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.74, 10), rattanMat);
    underBasket.position.set(bx, getGroundHeight(bx, bz) + 0.37, bz);
    group.add(underBasket);
  }

  // Three House Wooden Staircases
  buildStairsZ(group, 0, 7.4, 10.0, 2.6, DECK_Y, darkBeamMat, floorMat, true);
  buildStairsZ(group, -1.5, -15.0, -17.6, 2.0, DECK_Y, darkBeamMat, floorMat, false);
  buildStairsX(group, -9.5, -12.1, -8.75, 2.0, DECK_Y, darkBeamMat, floorMat, true);

  // 4) Porch & Side Veranda Columns (reaching full height to ceiling tie beams), Eave Gutters, Tempayan, Selipar & Benches
  const porchColH = CEILING_Y - DECK_Y - 0.08;
  for (const cx of [-9.35, -5.3, -1.42, 1.42, 5.3, 9.35]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.19, porchColH, 0.19), darkBeamMat);
    col.position.set(cx, DECK_Y + porchColH * 0.5, 7.3);
    col.castShadow = true;
    group.add(col);
  }
  for (const cz of [-6.62, -7.6, -9.9, -10.88]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, porchColH, 0.18), darkBeamMat);
    col.position.set(-9.38, DECK_Y + porchColH * 0.5, cz);
    col.castShadow = true;
    group.add(col);
  }

  const gutter = new THREE.Mesh(new THREE.BoxGeometry(19.8, 0.1, 0.12), zincMat);
  gutter.position.set(0, CEILING_Y - 0.34, 7.64);
  for (const dx of [-9.68, 9.68]) {
    const downspout = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, CEILING_Y - 0.3, 8), zincMat);
    downspout.position.set(dx, (CEILING_Y - 0.3) * 0.5, 7.56);
    group.add(downspout);
  }
  group.add(gutter);

  const jarMat = new THREE.MeshStandardMaterial({ color: 0x3a261c, roughness: 0.36, metalness: 0.16 });
  for (const [jx, jz] of [
    [1.95, 7.9],
    [-9.95, -7.05],
  ]) {
    const gy = getGroundHeight(jx, jz);
    const tempayan = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.46, 12), jarMat);
    tempayan.position.set(jx, gy + 0.23, jz);
    const tempayanBelly = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 10), jarMat);
    tempayanBelly.scale.set(1, 0.92, 1);
    tempayanBelly.position.set(jx, gy + 0.28, jz);
    const tempayanRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 6, 14), jarMat);
    tempayanRim.rotation.x = Math.PI * 0.5;
    tempayanRim.position.set(jx, gy + 0.47, jz);
    group.add(tempayan, tempayanBelly, tempayanRim);
  }

  const seliparBlue = new THREE.MeshStandardMaterial({ color: 0x2f4d5e, roughness: 0.88 });
  const seliparWhite = new THREE.MeshStandardMaterial({ color: 0xa2a59c, roughness: 0.9 });
  for (const [sx, sz, rot, mat] of [
    [-0.78, 4.65, 0.22, seliparBlue],
    [-0.6, 4.72, -0.18, seliparBlue],
    [0.72, 4.74, 0.45, seliparWhite],
    [0.9, 4.66, 0.12, seliparWhite],
    [-7.35, -8.15, 1.35, seliparBlue],
    [-7.4, -7.95, 1.52, seliparBlue],
  ] as Array<[number, number, number, THREE.Material]>) {
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, 0.24), mat);
    sole.position.set(sx, DECK_Y + 0.012, sz);
    sole.rotation.y = rot;
    group.add(sole);
  }

  const puaMat = new THREE.MeshStandardMaterial({
    map: textures.puaKumbu,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const porchClothW = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.88, 0.14), puaMat);
  porchClothW.position.set(-4.1, DECK_Y + 0.56, 7.4);
  const porchClothE = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.84, 0.14), puaMat);
  porchClothE.position.set(4.1, DECK_Y + 0.56, 7.4);
  const sideCloth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.82, 0.95), puaMat);
  sideCloth.position.set(-9.5, DECK_Y + 0.55, -10.4);
  group.add(porchClothW, porchClothE, sideCloth);

  // Veranda wooden benches backed neatly near front railing ends
  for (const bx of [-7.3, 7.3]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.52), furnitureWoodMat);
    bench.position.set(bx, DECK_Y + 0.44, 6.96);
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.46), darkBeamMat);
    legA.position.set(bx - 0.78, DECK_Y + 0.22, 6.96);
    const legB = legA.clone();
    legB.position.x = bx + 0.78;
    group.add(bench, legA, legB);
  }

  for (const lx of [-3.4, 3.4]) {
    const porchBasket = new THREE.Group();
    porchBasket.position.set(lx, CEILING_Y - 0.62, 6.1);
    const pbCord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 6), darkBeamMat);
    pbCord.position.y = 0.28;
    const pbShade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 9, 1, true), rattanMat);
    pbShade.material.side = THREE.DoubleSide;
    porchBasket.add(pbCord, pbShade);
    group.add(porchBasket);
  }

  // 5) All House & Outbuilding Walls, Louver Windows & Interior-Facing Lace Curtains
  const curtainMeshes: THREE.Mesh[] = [];
  for (const seg of WALL_SEGMENTS) {
    const mat =
      seg.material === 'bamboo'
        ? bambooMat
        : seg.material === 'tile'
          ? tileMat
          : seg.material === 'plaster_wood'
            ? plasterMat
            : seg.material === 'railing'
              ? darkBeamMat
              : timberMat;
    if (seg.material === 'railing') {
      buildPorchRailing(group, seg.x1, seg.z1, seg.x2, seg.z2, seg.baseY, seg.topY, darkBeamMat);
      continue;
    }
    buildWallSegment(group, seg, mat, darkBeamMat, curtainMat, curtainMeshes);
  }

  // 6) Grand Exposed Timber Rafters & Pitched Corrugated Zinc Gable Roof (19m x 24.4m)
  const roofGroup = new THREE.Group();
  const rise = ROOF_PEAK_Y - CEILING_Y;
  const run = 9.5;
  const slopeAngle = Math.atan2(rise, run);
  const overhang = 0.95;
  const halfLenX = Math.hypot(run, rise) + overhang;
  const midSlopeY = ROOF_PEAK_Y - Math.sin(slopeAngle) * (halfLenX * 0.5);
  const roofLenZ = 24.4;
  const roofCenterZ = -3.8;

  const leftRoof = new THREE.Mesh(new THREE.BoxGeometry(halfLenX, 0.09, roofLenZ), zincMat);
  leftRoof.position.set(-Math.cos(slopeAngle) * (halfLenX * 0.5), midSlopeY, roofCenterZ);
  leftRoof.rotation.z = slopeAngle;
  leftRoof.castShadow = true;
  leftRoof.receiveShadow = true;

  const rightRoof = new THREE.Mesh(new THREE.BoxGeometry(halfLenX, 0.09, roofLenZ), zincMat);
  rightRoof.position.set(Math.cos(slopeAngle) * (halfLenX * 0.5), midSlopeY, roofCenterZ);
  rightRoof.rotation.z = -slopeAngle;
  rightRoof.castShadow = true;
  rightRoof.receiveShadow = true;
  roofGroup.add(leftRoof, rightRoof);

  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.15, roofLenZ + 0.15), zincMat);
  ridgeCap.position.set(0, ROOF_PEAK_Y + 0.02, roofCenterZ);
  roofGroup.add(ridgeCap);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-9.55, 0);
  gableShape.lineTo(9.55, 0);
  gableShape.lineTo(0, rise);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false });
  const frontGable = new THREE.Mesh(gableGeo, timberMat);
  frontGable.position.set(0, CEILING_Y, 4.12);
  const backGable = new THREE.Mesh(gableGeo, timberMat);
  backGable.position.set(0, CEILING_Y, -15.08);
  roofGroup.add(frontGable, backGable);

  for (let rz = -14.6; rz <= 7.35; rz += 2.19) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(19.0, 0.17, 0.15), darkBeamMat);
    tie.position.set(0, CEILING_Y - 0.08, rz);
    roofGroup.add(tie);
  }
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, roofLenZ - 0.2), darkBeamMat);
  ridgeBeam.position.set(0, ROOF_PEAK_Y - 0.14, roofCenterZ);
  const porchFascia = new THREE.Mesh(new THREE.BoxGeometry(19.0, 0.22, 0.16), darkBeamMat);
  porchFascia.position.set(0, CEILING_Y - 0.11, 7.3);
  const sideFascia = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 4.5), darkBeamMat);
  sideFascia.position.set(-9.38, CEILING_Y - 0.11, -8.75);
  roofGroup.add(ridgeBeam, porchFascia, sideFascia);
  group.add(roofGroup);

  // 7) Interactive Hinged Doors + DOOR_TRACE Handprint Decals (12 doors total)
  const doors = new Map<string, DoorRuntime>();
  const traceMatBase = new THREE.MeshBasicMaterial({
    map: textures.doorTrace,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  for (const d of DOORS) {
    const pivot = new THREE.Group();
    pivot.position.set(d.hingePos.x, d.hingePos.y, d.hingePos.z);

    const doorPanel = new THREE.Mesh(
      new THREE.BoxGeometry(d.width, d.height, d.thickness),
      d.isExterior || d.id === 'door_shed' ? timberMat : furnitureWoodMat,
    );
    doorPanel.position.set(d.width * 0.5, d.height * 0.5, 0);
    doorPanel.castShadow = true;
    doorPanel.receiveShadow = true;
    doorPanel.userData.interact = { kind: 'door', id: d.id };

    // Door handle & backplate positioned relative to doorPanel center (latch edge = +d.width * 0.5!)
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x8b7355, metalness: 0.72, roughness: 0.38 });
    const latchX = d.width * 0.5 - 0.12;
    const handleY = -d.height * 0.5 + 1.02;
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.012), handleMat);
      plate.position.set(latchX, handleY, side * (d.thickness * 0.5 + 0.006));
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.048, 8), handleMat);
      stem.rotation.x = Math.PI * 0.5;
      stem.position.set(latchX, handleY, side * (d.thickness * 0.5 + 0.028));
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.022, 0.02), handleMat);
      // Lever points inward away from the latch edge toward door center
      lever.position.set(latchX - 0.042, handleY, side * (d.thickness * 0.5 + 0.052));
      doorPanel.add(plate, stem, lever);
    }

    const traceDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.36), traceMatBase.clone());
    traceDecal.position.set(d.width * 0.18, 0.18, d.thickness * 0.52);
    traceDecal.visible = false;
    const traceBack = traceDecal.clone();
    traceBack.position.z = -d.thickness * 0.52;
    traceBack.rotation.y = Math.PI;
    traceDecal.add(traceBack);
    doorPanel.add(traceDecal);

    pivot.add(doorPanel);
    const startAngle = d.startsOpen ? d.openAngle : d.closedAngle;
    pivot.rotation.y = startAngle;
    group.add(pivot);

    doors.set(d.id, {
      def: d,
      pivot,
      traceDecal,
      isOpen: Boolean(d.startsOpen),
      currentAngle: startAngle,
      targetAngle: startAngle,
      hasTrace: false,
      interactMesh: doorPanel,
    });
  }

  // 8) Room Light Fixtures, Flush-Mounted Oriented Wall Switches, Ceiling Fan & 4-PointLight Dynamic Pool
  const roomLights = new Map<RoomId, RoomLightRuntime>();
  let ceilingFan: THREE.Group | null = null;
  const startOnRooms = new Set<RoomId>(['porch', 'living_room', 'anjung']);

  const pooledPointLights: THREE.PointLight[] = [];
  for (let i = 0; i < 4; i++) {
    const pl = new THREE.PointLight(0xffd093, 0, 14, 1.75);
    pl.castShadow = false;
    group.add(pl);
    pooledPointLights.push(pl);
  }

  const switchPlateMat = new THREE.MeshStandardMaterial({ color: 0x8f8e82, roughness: 0.62 });
  const switchRockerMat = new THREE.MeshStandardMaterial({ color: 0xb0afa2, roughness: 0.48 });

  for (const room of ROOMS) {
    if (!room.hasLightSwitch || !room.lightPos) continue;
    const startOn = startOnRooms.has(room.id);
    const lColor = room.lightColor ?? 0xffd093;
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xd9d4c4,
      emissive: new THREE.Color(lColor),
      emissiveIntensity: startOn ? (room.id === 'porch' ? 2.6 : 1.9) : 0.05,
      roughness: 0.25,
    });
    const cordLen = Math.max(0.22, room.ceilingY - room.lightPos.y);
    const bulbHolder = new THREE.Group();
    bulbHolder.position.set(room.lightPos.x, room.lightPos.y, room.lightPos.z);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, cordLen, 6), darkBeamMat);
    cord.position.y = cordLen * 0.5;
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.06, 8), darkBeamMat);
    socket.position.y = 0.06;
    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), bulbMat);
    bulbHolder.add(cord, socket, bulbMesh);
    group.add(bulbHolder);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowHalo,
        color: lColor,
        transparent: true,
        opacity: startOn ? 0.48 : 0,
        depthWrite: false,
      }),
    );
    halo.position.set(room.lightPos.x, room.lightPos.y, room.lightPos.z);
    const hScale = room.id === 'porch' ? 1.5 : 1.12;
    halo.scale.set(hScale, hScale, 1);
    group.add(halo);

    const swDef = LIGHT_SWITCH_DEFS[room.id] ?? {
      pos: { x: room.lightPos.x, y: room.floorY + 1.32, z: room.lightPos.z },
      rotY: 0,
    };
    const switchMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.17, 0.036), switchPlateMat);
    switchMesh.position.set(swDef.pos.x, swDef.pos.y, swDef.pos.z);
    switchMesh.rotation.y = swDef.rotY;
    switchMesh.userData.interact = { kind: 'light_switch', id: room.id };

    const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.068, 0.016), switchRockerMat);
    rocker.position.set(0, -0.012, 0.02);
    switchMesh.add(rocker);

    const switchPip = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 6, 6),
      new THREE.MeshBasicMaterial({ color: startOn ? 0x6ea66e : 0x782e2e }),
    );
    switchPip.position.set(0, 0.046, 0.022);
    switchMesh.add(switchPip);
    group.add(switchMesh);

    roomLights.set(room.id, {
      roomId: room.id,
      lightPos: { ...room.lightPos },
      lightColor: lColor,
      lightDistance:
        room.id === 'porch'
          ? 17
          : room.id === 'living_room' || room.id === 'kitchen' || room.id === 'dining_room'
            ? 14
            : 11.5,
      bulbMesh,
      halo,
      switchMesh,
      switchPip,
      isOn: startOn,
      baseIntensity: room.id === 'porch' ? 8.5 : room.id === 'orchard_shed' ? 7.2 : 9.2,
      flickerTimer: 0,
      flickerFactor: 1.0,
    });

    if (room.hasCeilingFan && room.fanPos) {
      ceilingFan = buildCeilingFan(room.fanPos);
      group.add(ceilingFan);
    }
  }

  // 9) Flush-Mounted Fuse Box (`Kotak Fius`) on East Wall of Central Gallery
  const fuseboxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.44, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x353b37, roughness: 0.55, metalness: 0.55 }),
  );
  fuseboxMesh.position.set(FUSEBOX_POS.x, FUSEBOX_POS.y, FUSEBOX_POS.z);
  fuseboxMesh.userData.interact = { kind: 'fusebox', id: 'fusebox_main' };
  const fuseboxLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x5c9b64 }),
  );
  fuseboxLed.position.set(-0.078, 0.14, 0.09);
  fuseboxMesh.add(fuseboxLed);
  group.add(fuseboxMesh);

  // 10) Authentic Interior Props & Malaysian Furniture (100% Wall-Flush & Orientation-Verified)
  const movableProps: KampungMapRuntime['movableProps'] = [];
  const tikarSurfaceMat = new THREE.MeshStandardMaterial({ map: textures.tikarMat, roughness: 0.92 });
  const laceRunnerMat = new THREE.MeshStandardMaterial({
    map: textures.curtainLace,
    roughness: 0.9,
    transparent: true,
    opacity: 0.85,
  });

  // --- A. Main Living Hall (`living_room`, x ∈ [-4.0, 4.0], z ∈ [-1.5, 4.2]) ---
  const tikarMain = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.7), tikarSurfaceMat);
  tikarMain.rotation.x = -Math.PI * 0.5;
  tikarMain.position.set(-2.35, DECK_Y + 0.012, 0.25);
  tikarMain.receiveShadow = true;
  group.add(tikarMain);

  // Rattan Sofa backed flush against solid South-West wall (z = -1.435), facing +Z into the hall
  const sofa = buildRattanSofa(furnitureWoodMat, rattanMat, textures.batikCloth);
  sofa.position.set(-2.48, DECK_Y, -1.03);
  sofa.rotation.y = 0;
  group.add(sofa);
  addContactShadow(group, -2.48, DECK_Y + 0.01, -1.03, 2.2, 1.1, contactShadowMat);

  // Coffee Table rotated parallel to sofa (long 1.32m axis along X)
  const cTable = buildCoffeeTable(furnitureWoodMat);
  cTable.position.set(-2.48, DECK_Y, 0.05);
  cTable.rotation.y = Math.PI * 0.5;
  group.add(cTable);
  const cRunner = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.44), laceRunnerMat);
  cRunner.rotation.x = -Math.PI * 0.5;
  cRunner.position.set(-2.48, DECK_Y + 0.484, 0.05);
  group.add(cRunner);

  // 3-tier stainless Mangkuk Tingkat resting flush on coffee table (y = 0.48)
  const tiffinGroup = new THREE.Group();
  for (let tier = 0; tier < 3; tier++) {
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.086, 0.072, 14), steelMat);
    pan.position.y = tier * 0.078 + 0.036;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.089, 0.005, 6, 16), steelMat);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = tier * 0.078 + 0.072;
    tiffinGroup.add(pan, rim);
  }
  const lidDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.084, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45),
    steelMat,
  );
  lidDome.position.y = 0.228;
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.26, 0.018), steelMat);
  strapL.position.set(-0.092, 0.13, 0);
  const strapR = strapL.clone();
  strapR.position.x = 0.092;
  const archHandle = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.007, 6, 12, Math.PI), steelMat);
  archHandle.position.set(0, 0.26, 0);
  tiffinGroup.add(lidDome, strapL, strapR, archHandle);
  tiffinGroup.position.set(-2.22, DECK_Y + 0.482, 0.02);
  tiffinGroup.userData.interact = { kind: 'prop', id: 'prop_tiffin' };
  group.add(tiffinGroup);
  movableProps.push({
    mesh: tiffinGroup,
    homePos: { x: -2.22, y: DECK_Y + 0.482, z: 0.02 },
    homeRotY: 0,
    id: 'prop_tiffin',
  });

  // Heritage Tin Biskut resting flush on coffee table
  const tinGroup = new THREE.Group();
  const tinLabelMat = new THREE.MeshStandardMaterial({
    map: textures.biscuitTinLabel,
    roughness: 0.42,
    metalness: 0.45,
  });
  const tinBody = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.155, 16, 1, true), tinLabelMat);
  tinBody.position.y = 0.078;
  const tinLid = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.022, 16), steelMat);
  tinLid.position.y = 0.156;
  const tinBase = new THREE.Mesh(new THREE.CircleGeometry(0.095, 16), steelMat);
  tinBase.rotation.x = Math.PI * 0.5;
  tinGroup.add(tinBody, tinLid, tinBase);
  tinGroup.position.set(-2.74, DECK_Y + 0.482, 0.08);
  tinGroup.userData.interact = { kind: 'prop', id: 'prop_tin' };
  group.add(tinGroup);
  movableProps.push({
    mesh: tinGroup,
    homePos: { x: -2.74, y: DECK_Y + 0.482, z: 0.08 },
    homeRotY: 0,
    id: 'prop_tin',
  });

  // Display Cabinet (Almari) backed flush against solid South-East wall (z = -1.435), glass front facing +Z
  const almari = buildAlmariCabinet(furnitureWoodMat);
  almari.position.set(2.55, DECK_Y, -1.12);
  almari.rotation.y = 0;
  group.add(almari);
  addContactShadow(group, 2.55, DECK_Y + 0.01, -1.12, 1.4, 0.85, contactShadowMat);

  // Vintage Wall Clock mounted flush on South-West wall centered above sofa
  const clockGroup = new THREE.Group();
  clockGroup.position.set(-2.48, DECK_Y + 2.28, -1.422);
  const cCase = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.028, 20), darkBeamMat);
  cCase.rotation.x = Math.PI * 0.5;
  const cRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.02, 8, 20), darkBeamMat);
  cRim.position.z = 0.012;
  const cFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.175, 20),
    new THREE.MeshStandardMaterial({ color: 0xbcbab0, roughness: 0.82 }),
  );
  cFace.position.z = 0.016;
  const handH = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.1, 0.008), darkBeamMat);
  handH.position.set(-0.02, 0.03, 0.022);
  handH.rotation.z = 0.85;
  const handM = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.14, 0.008), darkBeamMat);
  handM.position.set(0.03, 0.04, 0.024);
  handM.rotation.z = -0.62;
  clockGroup.add(cCase, cRim, cFace, handH, handM);
  group.add(clockGroup);

  // Torn Kampung Paper Calendar mounted flush on East wall (x = 3.935)
  const calHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.12, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x6e2f2a, roughness: 0.88 }),
  );
  calHeader.position.set(3.927, DECK_Y + 1.98, 2.85);
  calHeader.rotation.y = -Math.PI * 0.5;
  const calPages = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.24, 0.014),
    new THREE.MeshStandardMaterial({ color: 0xb9b8ac, roughness: 0.94 }),
  );
  calPages.position.set(3.927, DECK_Y + 1.81, 2.85);
  calPages.rotation.y = -Math.PI * 0.5;
  group.add(calHeader, calPages);

  // Old Framed Sabah Family Photograph mounted flush on West divider wall (x = -3.935)
  const photoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.52), darkBeamMat);
  photoFrame.position.set(FAMILY_PHOTO_POS.x, FAMILY_PHOTO_POS.y, FAMILY_PHOTO_POS.z);
  const photoMat = new THREE.MeshStandardMaterial({ map: textures.familyPhotoNormal, roughness: 0.62 });
  const familyPhotoMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), photoMat);
  familyPhotoMesh.position.x = 0.034;
  familyPhotoMesh.rotation.y = Math.PI * 0.5;
  familyPhotoMesh.userData.interact = { kind: 'family_photo', id: 'family_photo' };
  photoFrame.add(familyPhotoMesh);
  group.add(photoFrame);

  // --- B. Guest Parlour (`anjung`, x ∈ [-9.5, -4.0], z ∈ [-1.5, 4.2]) ---
  const tikarAnjung = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.4), tikarSurfaceMat);
  tikarAnjung.rotation.x = -Math.PI * 0.5;
  tikarAnjung.position.set(-6.8, DECK_Y + 0.012, 1.95);
  group.add(tikarAnjung);

  const lowTeaTable = buildSimpleTable(0.86, 0.86, 0.36, furnitureWoodMat, darkBeamMat);
  lowTeaTable.position.set(-6.8, DECK_Y, 1.95);
  group.add(lowTeaTable);
  const cushionMat = new THREE.MeshStandardMaterial({ map: textures.batikCloth, roughness: 0.92 });
  for (const [cx, cz] of [
    [-6.8, 2.72],
    [-6.8, 1.18],
    [-6.02, 1.95],
    [-7.58, 1.95],
  ]) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.48), cushionMat);
    pad.position.set(cx, DECK_Y + 0.04, cz);
    group.add(pad);
  }

  // Writing desk backed flush against solid South-East wall (z = -1.435) + inward-facing chair
  const anjungDesk = buildSimpleTable(1.5, 0.72, 0.76, furnitureWoodMat, darkBeamMat);
  anjungDesk.position.set(-5.05, DECK_Y, -1.06);
  const anjungChair = buildDiningChair(furnitureWoodMat, darkBeamMat);
  anjungChair.position.set(-5.05, DECK_Y, -0.44);
  anjungChair.rotation.y = Math.PI;
  group.add(anjungDesk, anjungChair);

  // Ceramic teacup resting flush on top of desktop (tabletop surface = DECK_Y + 0.788, halfH = 0.0425)
  const teacup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.042, 0.085, 10),
    new THREE.MeshStandardMaterial({ color: 0xc9c7ba, roughness: 0.3 }),
  );
  teacup.position.set(-4.72, DECK_Y + 0.831, -1.02);
  teacup.userData.interact = { kind: 'prop', id: 'prop_teacup' };
  group.add(teacup);
  movableProps.push({
    mesh: teacup,
    homePos: { x: -4.72, y: DECK_Y + 0.831, z: -1.02 },
    homeRotY: 0,
    id: 'prop_teacup',
  });

  // --- C. Second Bedroom (`secondary_bedroom`, x ∈ [4.0, 9.5], z ∈ [-1.5, 4.2]) ---
  // Headboard flush against solid South wall (z = -1.435)
  const secBed = buildKampungBed(furnitureWoodMat, textures.batikCloth, false);
  secBed.position.set(6.2, DECK_Y, -0.44);
  secBed.rotation.y = 0;
  group.add(secBed);
  addContactShadow(group, 6.2, DECK_Y + 0.01, -0.44, 1.8, 2.15, contactShadowMat);

  // Study desk backed flush against solid North-West wall (z = 4.12) + inward-facing chair
  const studyDesk = buildSimpleTable(1.38, 0.68, 0.75, furnitureWoodMat, darkBeamMat);
  studyDesk.position.set(4.95, DECK_Y, 3.76);
  const studyChair = buildDiningChair(furnitureWoodMat, darkBeamMat);
  studyChair.position.set(4.95, DECK_Y, 3.16);
  studyChair.rotation.y = 0;
  group.add(studyDesk, studyChair);

  // --- D. Central Gallery (`hallway`, x ∈ [-2.2, 2.2], z ∈ [-6.5, -1.5]) ---
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 4.3), puaMat);
  runner.rotation.x = -Math.PI * 0.5;
  runner.position.set(0.0, DECK_Y + 0.014, -4.0);
  group.add(runner);

  // Side console table backed flush against solid North-West gallery wall (x = -2.135), clear of door_main_bed!
  const hallConsole = buildSimpleTable(0.5, 1.15, 0.78, furnitureWoodMat, darkBeamMat);
  hallConsole.position.set(-1.87, DECK_Y, -2.45);
  group.add(hallConsole);

  // Wall-mounted Nyiru (woven winnowing trays) flush against walls
  const nyiruGeo = new THREE.CylinderGeometry(0.36, 0.33, 0.04, 18);
  const nyiruMat = new THREE.MeshStandardMaterial({
    map: textures.tikarMat,
    color: 0xb5aa92,
    roughness: 0.92,
  });
  const nyiru1 = new THREE.Mesh(nyiruGeo, nyiruMat);
  const nyiruRim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 6, 20), rattanMat);
  nyiruRim.rotation.x = Math.PI * 0.5;
  nyiru1.add(nyiruRim);
  nyiru1.rotation.x = Math.PI * 0.5;
  nyiru1.position.set(2.55, DECK_Y + 2.38, -1.415);
  group.add(nyiru1);
  const nyiru2 = nyiru1.clone();
  nyiru2.rotation.set(0, 0, Math.PI * 0.5);
  nyiru2.position.set(-2.115, DECK_Y + 1.98, -5.45);
  group.add(nyiru2);

  // Hanging Hurricane Oil Lantern at South end of Central Gallery (separated from North gallery bulb)
  const hangingLantern = new THREE.Group();
  hangingLantern.position.set(0.0, CEILING_Y - 0.15, -5.15);
  const lWire = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.35, 6), darkBeamMat);
  lWire.position.y = -0.68;
  const lBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.11, 0.34, 10),
    new THREE.MeshStandardMaterial({ color: 0x3b3832, metalness: 0.6, roughness: 0.5 }),
  );
  lBody.position.y = -1.45;
  const lGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.18, 10),
    new THREE.MeshStandardMaterial({
      color: 0xd0d4b8,
      emissive: 0x775428,
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.72,
    }),
  );
  lGlass.position.y = -1.45;
  hangingLantern.add(lWire, lBody, lGlass);
  group.add(hangingLantern);

  // --- E. Master Bedroom (`main_bedroom`, x ∈ [-9.5, -2.2], z ∈ [-6.5, -1.5]) ---
  // Headboard, nightstand, vanity, and mirror all backed flush against solid South wall (z = -6.435)
  const mainBed = buildKampungBed(furnitureWoodMat, textures.batikCloth, true);
  mainBed.position.set(-7.2, DECK_Y, -5.45);
  mainBed.rotation.y = 0;
  group.add(mainBed);
  addContactShadow(group, -7.2, DECK_Y + 0.01, -5.45, 1.85, 2.15, contactShadowMat);

  const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.44), furnitureWoodMat);
  nightstand.position.set(-5.95, DECK_Y + 0.27, -6.2);
  const oldRadio = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.17, 0.15), darkBeamMat);
  oldRadio.position.set(-5.95, DECK_Y + 0.625, -6.2);
  const oldRadioDial = new THREE.Mesh(
    new THREE.PlaneGeometry(0.15, 0.048),
    new THREE.MeshBasicMaterial({ color: 0x7b8570 }),
  );
  oldRadioDial.position.set(-5.95, DECK_Y + 0.64, -6.122);
  group.add(nightstand, oldRadio, oldRadioDial);

  const vanity = buildSimpleTable(1.32, 0.64, 0.74, furnitureWoodMat, darkBeamMat);
  vanity.position.set(-4.25, DECK_Y, -6.1);
  const vanityMirror = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.88, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x384542, roughness: 0.22, metalness: 0.68 }),
  );
  vanityMirror.position.set(-4.25, DECK_Y + 1.24, -6.405);
  const vanityStool = buildRoundStool(furnitureWoodMat, darkBeamMat);
  vanityStool.position.set(-4.25, DECK_Y, -5.52);
  group.add(vanity, vanityMirror, vanityStool);

  // --- F. Third Bedroom / Sewing Room (`third_bedroom`, x ∈ [2.2, 9.5], z ∈ [-6.5, -1.5]) ---
  // Headboard flush against South-East solid wall (z = -6.435, clear of door_third_storage)
  const thirdBed = buildKampungBed(furnitureWoodMat, textures.batikCloth, false);
  thirdBed.position.set(8.15, DECK_Y, -5.45);
  thirdBed.rotation.y = 0;
  group.add(thirdBed);
  addContactShadow(group, 8.15, DECK_Y + 0.01, -5.45, 1.8, 2.15, contactShadowMat);

  // Vintage treadle sewing machine backed flush against solid North wall (z = -1.565) + stool
  const sewingTable = buildSimpleTable(1.12, 0.62, 0.76, furnitureWoodMat, darkBeamMat);
  sewingTable.position.set(5.35, DECK_Y, -1.89);
  const sewingArm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.12), darkBeamMat);
  sewingArm.position.set(5.22, DECK_Y + 0.898, -1.89);
  const sewingWheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 6, 16), darkBeamMat);
  sewingWheel.position.set(5.35, DECK_Y + 0.34, -1.89);
  const fabricBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.46, 10), puaMat);
  fabricBolt.rotation.z = Math.PI * 0.5;
  fabricBolt.position.set(5.68, DECK_Y + 0.868, -1.92);
  const sewingStool = buildRoundStool(furnitureWoodMat, darkBeamMat);
  sewingStool.position.set(5.22, DECK_Y, -2.44);
  group.add(sewingTable, sewingArm, sewingWheel, fabricBolt, sewingStool);

  // --- G. Dining Hall (`dining_room`, x ∈ [-6.8, 2.2], z ∈ [-11.0, -6.5]) ---
  const diningTable = buildSimpleTable(2.6, 1.16, 0.78, furnitureWoodMat, darkBeamMat);
  diningTable.position.set(-3.2, DECK_Y, -8.75);
  group.add(diningTable);
  addContactShadow(group, -3.2, DECK_Y + 0.01, -8.75, 2.9, 1.5, contactShadowMat);

  // 6 wooden kampung dining chairs ALL facing INWARD toward the table!
  for (const cx of [-4.05, -3.2, -2.35]) {
    for (const [cz, rot] of [
      [-7.92, Math.PI], // North side: faces -Z (South) into table
      [-9.58, 0], // South side: faces +Z (North) into table
    ] as Array<[number, number]>) {
      const ch = buildDiningChair(furnitureWoodMat, darkBeamMat);
      ch.position.set(cx, DECK_Y, cz);
      ch.rotation.y = rot;
      group.add(ch);
    }
  }

  // Woven Tudung Saji resting flush on dining tabletop (tabletop surface = DECK_Y + 0.808, halfH = 0.12)
  const tudungSaji = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.24, 14), nyiruMat);
  tudungSaji.position.set(-3.15, DECK_Y + 0.928, -8.75);
  tudungSaji.userData.interact = { kind: 'prop', id: 'prop_tudung_saji' };
  group.add(tudungSaji);
  movableProps.push({
    mesh: tudungSaji,
    homePos: { x: -3.15, y: DECK_Y + 0.928, z: -8.75 },
    homeRotY: 0,
    id: 'prop_tudung_saji',
  });

  // Dining buffet sideboard backed flush against North wall (z = -6.565)
  const sideboard = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.88, 0.56), furnitureWoodMat);
  sideboard.position.set(-5.2, DECK_Y + 0.44, -6.845);
  group.add(sideboard);

  // --- H. Storage Room (`storage`, x ∈ [2.2, 9.5], z ∈ [-11.0, -6.5]) ---
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.82), crateMat);
  c1.position.set(8.75, DECK_Y + 0.36, -7.05);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.58, 0.66), crateMat);
  c2.position.set(8.78, DECK_Y + 1.01, -7.05);
  c2.rotation.y = 0.28;
  const sack1 = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), sackMat);
  sack1.scale.set(1.1, 0.72, 0.85);
  sack1.position.set(7.95, DECK_Y + 0.26, -7.12);
  const trunk1 = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.62, 0.74), furnitureWoodMat);
  trunk1.position.set(4.2, DECK_Y + 0.31, -10.565);
  const rolledTikar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.66, 10), tikarSurfaceMat);
  rolledTikar.position.set(9.28, DECK_Y + 0.825, -8.45);
  rolledTikar.rotation.z = -0.09;
  group.add(c1, c2, sack1, trunk1, rolledTikar);

  // --- I. Wet Kitchen (`kitchen`, x ∈ [-9.5, 2.2], z ∈ [-15.0, -11.0]) ---
  // Sink & gas counter flush against West wall (x = -9.42)
  const kCounter = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.88, 2.8), plasterMat);
  kCounter.position.set(-8.94, DECK_Y + 0.44, -13.1);
  kCounter.castShadow = true;
  group.add(kCounter);

  // Wooden dish-rack rails holding the upright enamel plates
  for (const rx of [-8.86, -8.72]) {
    const rackRail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.56), furnitureWoodMat);
    rackRail.position.set(rx, DECK_Y + 0.905, -12.4);
    group.add(rackRail);
  }
  const enamelMat = new THREE.MeshStandardMaterial({ color: 0xc2c6bc, roughness: 0.35, metalness: 0.2 });
  for (let p = 0; p < 5; p++) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.018, 12), enamelMat);
    plate.rotation.z = Math.PI * 0.44;
    plate.position.set(-8.79, DECK_Y + 1.0, -12.22 - p * 0.085);
    group.add(plate);
  }

  // Wood-fired clay hearth (`dapur kayu`) flush against Back wall (z = -14.92) + iron burner ring + kuali
  const hearth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.86, 0.9), plasterMat);
  hearth.position.set(-6.6, DECK_Y + 0.43, -14.47);
  const trivetRing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.06, 12), darkBeamMat);
  trivetRing.position.set(-6.45, DECK_Y + 0.89, -14.45);
  const kuali = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45),
    darkBeamMat,
  );
  kuali.material.side = THREE.DoubleSide;
  kuali.position.set(-6.45, DECK_Y + 1.14, -14.45);
  group.add(hearth, trivetRing, kuali);

  const gasCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.56, 12),
    new THREE.MeshStandardMaterial({ color: 0x2c613d, roughness: 0.42, metalness: 0.35 }),
  );
  gasCylinder.position.set(-7.95, DECK_Y + 0.28, -14.68);
  group.add(gasCylinder);

  const kTable = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.06, 14), furnitureWoodMat);
  kTable.position.set(-4.3, DECK_Y + 0.74, -12.85);
  const kLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.74, 8), darkBeamMat);
  kLeg.position.set(-4.3, DECK_Y + 0.37, -12.85);
  group.add(kTable, kLeg);

  for (const [stx, stz] of [
    [-3.48, -12.85],
    [-5.12, -12.85],
    [-4.3, -12.03],
  ]) {
    const st = buildRoundStool(furnitureWoodMat, darkBeamMat);
    st.position.set(stx, DECK_Y, stz);
    group.add(st);
  }

  const kettle = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x6c7d78, metalness: 0.55, roughness: 0.35 }),
  );
  kettle.position.set(-4.3, DECK_Y + 0.88, -12.8);
  kettle.userData.interact = { kind: 'prop', id: 'prop_kettle' };
  group.add(kettle);
  movableProps.push({
    mesh: kettle,
    homePos: { x: -4.3, y: DECK_Y + 0.88, z: -12.8 },
    homeRotY: 0,
    id: 'prop_kettle',
  });

  // --- J. Bathroom (`bathroom`, x ∈ [2.2, 9.5], z ∈ [-15.0, -11.0]) ---
  // Kolam water tank built flush into South-East tiled corner (x = 9.42, z = -14.92)
  const kolamWalls = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.94, 1.52), tileMat);
  kolamWalls.position.set(8.53, DECK_Y + 0.47, -14.16);
  const kolamWater = new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 1.26),
    new THREE.MeshStandardMaterial({ color: 0x162b2c, roughness: 0.08, metalness: 0.75 }),
  );
  kolamWater.rotation.x = -Math.PI * 0.5;
  kolamWater.position.set(8.53, DECK_Y + 0.946, -14.16);
  const gayung = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.09, 0.16, 10),
    new THREE.MeshStandardMaterial({ color: 0x80352e, roughness: 0.45 }),
  );
  gayung.position.set(7.95, DECK_Y + 1.02, -13.47);
  const bathScreen = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.95, 1.65), zincMat);
  bathScreen.position.set(5.8, DECK_Y + 0.98, -11.9);
  group.add(kolamWalls, kolamWater, gayung, bathScreen);

  // Interactive Hiding Wardrobes / Alcoves (6 flush against outer walls, doors facing into rooms)
  const hidingDoorPivots = new Map<string, THREE.Group>();
  for (const spot of HIDING_SPOTS) {
    const { container, doorPivot } = buildHidingWardrobe(spot, furnitureWoodMat, curtainMat);
    container.position.set(spot.pos.x, spot.pos.y, spot.pos.z);
    container.rotation.y = spot.facingYaw + Math.PI;
    group.add(container);
    hidingDoorPivots.set(spot.id, doorPivot);
  }

  // 11) Exterior Outbuildings & Expanded Compound Props
  // --- A. West Orchard Tool Shed (`Bangsal Kebun`, x ∈ [-22.5, -16.5], z ∈ [-11.5, -6.5]) ---
  const shedFloor = new THREE.Mesh(new THREE.BoxGeometry(6.16, 0.12, 5.16), floorMat);
  shedFloor.position.set(-19.5, SHED_BOUNDS.floorY * 0.5, -9.0);
  shedFloor.receiveShadow = true;
  group.add(shedFloor);

  // Symmetric pitched zinc gable roof + gable end triangles meeting all 4 walls cleanly at topY = 3.05
  const shedRise = 0.56;
  const shedRun = 3.0;
  const shedSlope = Math.atan2(shedRise, shedRun);
  const shedHalfSlopeLen = Math.hypot(shedRun, shedRise) + 0.36;
  const shedMidY = SHED_BOUNDS.ceilingY + shedRise - Math.sin(shedSlope) * (shedHalfSlopeLen * 0.5);
  const shedRoofL = new THREE.Mesh(new THREE.BoxGeometry(shedHalfSlopeLen, 0.07, 5.7), zincMat);
  shedRoofL.position.set(-19.5 - Math.cos(shedSlope) * (shedHalfSlopeLen * 0.5), shedMidY, -9.0);
  shedRoofL.rotation.z = shedSlope;
  shedRoofL.castShadow = true;
  const shedRoofR = new THREE.Mesh(new THREE.BoxGeometry(shedHalfSlopeLen, 0.07, 5.7), zincMat);
  shedRoofR.position.set(-19.5 + Math.cos(shedSlope) * (shedHalfSlopeLen * 0.5), shedMidY, -9.0);
  shedRoofR.rotation.z = -shedSlope;
  shedRoofR.castShadow = true;
  const shedRidge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 5.75), zincMat);
  shedRidge.position.set(-19.5, SHED_BOUNDS.ceilingY + shedRise + 0.02, -9.0);

  const shedGableShape = new THREE.Shape();
  shedGableShape.moveTo(-3.04, 0);
  shedGableShape.lineTo(3.04, 0);
  shedGableShape.lineTo(0, shedRise);
  shedGableShape.closePath();
  const shedGableGeo = new THREE.ExtrudeGeometry(shedGableShape, { depth: 0.14, bevelEnabled: false });
  const shedGableN = new THREE.Mesh(shedGableGeo, timberMat);
  shedGableN.position.set(-19.5, SHED_BOUNDS.ceilingY, -6.57);
  const shedGableS = new THREE.Mesh(shedGableGeo, timberMat);
  shedGableS.position.set(-19.5, SHED_BOUNDS.ceilingY, -11.57);

  // Shed workbench flush against South wall (z = -11.43) + jerrycan sitting flush on benchtop
  const shedBench = buildSimpleTable(2.4, 0.78, 0.84, furnitureWoodMat, darkBeamMat);
  shedBench.position.set(-19.5, SHED_BOUNDS.floorY, -11.03);
  const jerrycan = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.36, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x73322b, roughness: 0.55, metalness: 0.3 }),
  );
  jerrycan.position.set(-18.7, SHED_BOUNDS.floorY + 1.048, -10.96);
  jerrycan.userData.interact = { kind: 'prop', id: 'prop_jerrycan' };
  movableProps.push({
    mesh: jerrycan,
    homePos: { x: -18.7, y: SHED_BOUNDS.floorY + 1.048, z: -10.96 },
    homeRotY: 0,
    id: 'prop_jerrycan',
  });
  group.add(shedRoofL, shedRoofR, shedRidge, shedGableN, shedGableS, shedBench, jerrycan);

  // --- B. East Coconut Yard Timber Wakaf Pavilion (`Pondok Rehat`, x ∈ [15.5, 19.5], z ∈ [1.0, 5.0]) ---
  const wakafDeck = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.18, 4.1), floorMat);
  wakafDeck.position.set(17.5, 0.09, 3.0);
  wakafDeck.receiveShadow = true;
  group.add(wakafDeck);

  // 4 corner posts reaching cleanly up to eave ring beams at y = 2.82
  for (const wx of [15.65, 19.35]) {
    for (const wz of [1.15, 4.85]) {
      const wPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.68, 0.16), darkBeamMat);
      wPost.position.set(wx, 0.18 + 1.34, wz);
      wPost.castShadow = true;
      group.add(wPost);
    }
  }
  for (const wx of [15.65, 19.35]) {
    const eaveZ = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 3.9), darkBeamMat);
    eaveZ.position.set(wx, 2.82, 3.0);
    group.add(eaveZ);
  }
  for (const wz of [1.15, 4.85]) {
    const eaveX = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.14, 0.15), darkBeamMat);
    eaveX.position.set(17.5, 2.82, wz);
    group.add(eaveX);
  }
  const wRise = 0.58;
  const wRun = 1.95;
  const wSlope = Math.atan2(wRise, wRun);
  const wHalfLen = Math.hypot(wRun, wRise) + 0.35;
  const wMidY = 2.84 + wRise - Math.sin(wSlope) * (wHalfLen * 0.5);
  const wakafRoofL = new THREE.Mesh(new THREE.BoxGeometry(wHalfLen, 0.08, 4.6), zincMat);
  wakafRoofL.position.set(17.5 - Math.cos(wSlope) * (wHalfLen * 0.5), wMidY, 3.0);
  wakafRoofL.rotation.z = wSlope;
  const wakafRoofR = new THREE.Mesh(new THREE.BoxGeometry(wHalfLen, 0.08, 4.6), zincMat);
  wakafRoofR.position.set(17.5 + Math.cos(wSlope) * (wHalfLen * 0.5), wMidY, 3.0);
  wakafRoofR.rotation.z = -wSlope;
  const wakafRidge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 4.65), zincMat);
  wakafRidge.position.set(17.5, 2.84 + wRise + 0.02, 3.0);

  const wakafTable = buildSimpleTable(1.05, 1.05, 0.42, furnitureWoodMat, darkBeamMat);
  wakafTable.position.set(17.5, WAKAF_BOUNDS.floorY, 3.0);
  const wakafMat = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), tikarSurfaceMat);
  wakafMat.rotation.x = -Math.PI * 0.5;
  wakafMat.position.set(17.5, WAKAF_BOUNDS.floorY + 0.012, 3.0);
  group.add(wakafRoofL, wakafRoofR, wakafRidge, wakafTable, wakafMat);

  // --- C. Backyard Firewood & Generator Shed (`Pondok Belakang`, x ∈ [7.5, 13.5], z ∈ [-26.0, -21.5]) ---
  // Slopes cleanly from front posts (y = 2.75 at z = -21.5) down to rear wall (y = 2.45 at z = -26.0)
  const bsCx = (BACK_SHED_BOUNDS.minX + BACK_SHED_BOUNDS.maxX) * 0.5;
  const bsCz = (BACK_SHED_BOUNDS.minZ + BACK_SHED_BOUNDS.maxZ) * 0.5;
  const bsBackH = 2.45;
  const bsFrontH = 2.75;
  const bsSlopeX = -Math.atan2(bsFrontH - bsBackH, 4.5); // negative rotation.x raises +Z front and lowers -Z back!

  const bsBackWall = new THREE.Mesh(new THREE.BoxGeometry(6.0, bsBackH, 0.14), timberMat);
  bsBackWall.position.set(bsCx, bsBackH * 0.5, BACK_SHED_BOUNDS.minZ);
  const bsWestWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, bsBackH, 4.5), timberMat);
  bsWestWall.position.set(BACK_SHED_BOUNDS.minX, bsBackH * 0.5, bsCz);
  const bsEastWall = bsWestWall.clone();
  bsEastWall.position.x = BACK_SHED_BOUNDS.maxX;

  for (const bx of [BACK_SHED_BOUNDS.minX + 0.08, bsCx, BACK_SHED_BOUNDS.maxX - 0.08]) {
    const postF = new THREE.Mesh(new THREE.BoxGeometry(0.16, bsFrontH, 0.16), darkBeamMat);
    postF.position.set(bx, bsFrontH * 0.5, BACK_SHED_BOUNDS.maxZ);
    group.add(postF);
  }
  const bsFrontBeam = new THREE.Mesh(new THREE.BoxGeometry(6.16, 0.14, 0.16), darkBeamMat);
  bsFrontBeam.position.set(bsCx, bsFrontH - 0.07, BACK_SHED_BOUNDS.maxZ);
  for (const sx of [BACK_SHED_BOUNDS.minX, BACK_SHED_BOUNDS.maxX]) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 4.7), darkBeamMat);
    rafter.position.set(sx, (bsBackH + bsFrontH) * 0.5 - 0.04, bsCz);
    rafter.rotation.x = bsSlopeX;
    group.add(rafter);
  }
  const bsRoof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.08, 5.2), zincMat);
  bsRoof.position.set(bsCx, (bsBackH + bsFrontH) * 0.5 + 0.04, bsCz);
  bsRoof.rotation.x = bsSlopeX;
  bsRoof.castShadow = true;

  const woodPile = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 1.15), crateMat);
  woodPile.position.set(9.2, 0.575, -24.8);
  const genBlock = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.92, 0.95),
    new THREE.MeshStandardMaterial({ color: 0x3b4844, roughness: 0.62, metalness: 0.48 }),
  );
  genBlock.position.set(12.1, 0.46, -24.6);
  group.add(bsBackWall, bsWestWall, bsEastWall, bsFrontBeam, bsRoof, woodPile, genBlock);

  // --- D. Backyard Clothesline (with horizontal wire!) + Old Stone Village Well (`Perigi Lama`) ---
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.075, 2.25, 7);
  const gyPoleL = getGroundHeight(-8.2, -20.5);
  const gyPoleR = getGroundHeight(-4.2, -20.5);
  const poleTopY = Math.max(gyPoleL, gyPoleR) + 2.18;
  const pLeft = new THREE.Mesh(poleGeo, darkBeamMat);
  pLeft.position.set(-8.2, poleTopY - 1.125, -20.5);
  const pRight = new THREE.Mesh(poleGeo, darkBeamMat);
  pRight.position.set(-4.2, poleTopY - 1.125, -20.5);
  const lineWire = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 4.06, 6), steelMat);
  lineWire.rotation.z = Math.PI * 0.5;
  lineWire.position.set(-6.2, poleTopY - 0.08, -20.5);
  const clothesSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 1.32, 4, 4),
    new THREE.MeshStandardMaterial({ color: 0xbec0b4, side: THREE.DoubleSide, roughness: 0.92 }),
  );
  clothesSheet.position.set(-6.2, poleTopY - 0.08 - 0.65, -20.5);
  group.add(pLeft, pRight, lineWire, clothesSheet);

  const wellRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.02, 0.95, 16, 1, true),
    concreteMat,
  );
  wellRim.material.side = THREE.DoubleSide;
  wellRim.position.set(-2.5, 0.47, -23.5);
  const wellWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.86, 14),
    new THREE.MeshBasicMaterial({ color: 0x05090a }),
  );
  wellWater.rotation.x = -Math.PI * 0.5;
  wellWater.position.set(-2.5, 0.3, -23.5);
  for (const wx of [-3.48, -1.52]) {
    const wp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.15, 0.12), darkBeamMat);
    wp.position.set(wx, 1.07, -23.5);
    group.add(wp);
  }
  const wellBar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.12), darkBeamMat);
  wellBar.position.set(-2.5, 2.12, -23.5);
  group.add(wellRim, wellWater, wellBar);

  // 12) Investigation Van / Safe Zone Staging Area (at z ≈ 31.2)
  const { vanGroup, vanMonitorCanvas, vanMonitorTex, vanTerminalMesh } = buildInvestigationVan(
    darkBeamMat,
    concreteMat,
  );
  group.add(vanGroup);

  const markerMat = new THREE.MeshBasicMaterial({ color: 0x64705e, transparent: true, opacity: 0.48 });
  const zLine = new THREE.Mesh(
    new THREE.PlaneGeometry(SAFE_ZONE_BOUNDS.maxX - SAFE_ZONE_BOUNDS.minX, 0.08),
    markerMat,
  );
  zLine.rotation.x = -Math.PI * 0.5;
  zLine.position.set(0, getGroundHeight(0, SAFE_ZONE_BOUNDS.minZ) + 0.025, SAFE_ZONE_BOUNDS.minZ);
  group.add(zLine);

  // 13) Subtle Interior Dust Motes & Tropical Night Fireflies
  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 280;
  const dPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const inside = i < 165;
    dPos[i * 3] = inside ? (Math.random() - 0.5) * 18 : (Math.random() - 0.5) * 56;
    dPos[i * 3 + 1] = inside ? DECK_Y + 0.3 + Math.random() * 2.9 : 0.6 + Math.random() * 4.2;
    dPos[i * 3 + 2] = inside ? -14.5 + Math.random() * 21.2 : -32 + Math.random() * 64;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: 0xc2d0c2,
      map: textures.glowHalo,
      size: 0.052,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  group.add(dustPoints);

  let powerOnState = true;
  let lastFocusPos: Vec3 = { x: 0, y: DECK_Y, z: 3.0 };

  function syncLightVisuals(rt: RoomLightRuntime): void {
    const effectiveOn = rt.isOn && powerOnState;
    const mat = rt.bulbMesh.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = effectiveOn ? (rt.roomId === 'porch' ? 2.6 : 1.9) : 0.04;
    rt.halo.material.opacity = effectiveOn ? 0.45 * rt.flickerFactor : 0;
    const pipMat = rt.switchPip.material as THREE.MeshBasicMaterial;
    pipMat.color.setHex(effectiveOn ? 0x6ea66e : 0x782e2e);
  }

  function assignPooledLights(focus: Vec3): void {
    if (!powerOnState) {
      for (const pl of pooledPointLights) pl.intensity = 0;
      return;
    }
    const activeRooms: Array<{ rt: RoomLightRuntime; distSq: number }> = [];
    for (const rt of roomLights.values()) {
      if (!rt.isOn) continue;
      const dx = rt.lightPos.x - focus.x;
      const dz = rt.lightPos.z - focus.z;
      activeRooms.push({ rt, distSq: dx * dx + dz * dz });
    }
    activeRooms.sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < pooledPointLights.length; i++) {
      const pl = pooledPointLights[i];
      const entry = activeRooms[i];
      if (!entry) {
        pl.intensity = 0;
        continue;
      }
      const { rt } = entry;
      pl.color.setHex(rt.lightColor);
      pl.distance = rt.lightDistance;
      pl.position.set(rt.lightPos.x, rt.lightPos.y - 0.1, rt.lightPos.z);
      pl.intensity = rt.baseIntensity * rt.flickerFactor;
    }
  }

  assignPooledLights(lastFocusPos);

  const dynamicList: THREE.Object3D[] = [
    hangingLantern,
    clothesSheet,
    familyPhotoMesh,
    fuseboxMesh,
    fuseboxLed,
    vanTerminalMesh,
    dustPoints,
    skyMesh,
    moonMesh,
    ridge,
    ...curtainMeshes,
    ...movableProps.map((m) => m.mesh),
    ...[...doors.values()].map((d) => d.pivot),
    ...[...hidingDoorPivots.values()],
    ...[...roomLights.values()].flatMap((rt) => [rt.bulbMesh, rt.switchMesh, rt.switchPip, rt.halo]),
  ];
  if (ceilingFan) dynamicList.push(ceilingFan);
  const batchStats = batchStaticMeshes(group, dynamicList);

  return {
    group,
    doors,
    roomLights,
    hidingDoorPivots,
    ceilingFan,
    hangingLantern,
    clothesSheet,
    curtainMeshes,
    familyPhotoMesh,
    vanMonitorCanvas,
    vanMonitorTex,
    fuseboxLed,
    fuseboxMesh,
    vanTerminalMesh,
    movableProps,
    dustPoints,
    moonLight,
    batchStats,
    setParticleQuality: (preset: QualityPreset) => {
      const r = presetToParticleRatio(preset);
      dustGeo.setDrawRange(0, Math.max(16, Math.round(dustCount * r)));
      (dustPoints.material as THREE.PointsMaterial).opacity =
        preset === 'mobile_perf' || preset === 'low'
          ? 0.12
          : preset === 'medium'
            ? 0.22
            : preset === 'high'
              ? 0.28
              : 0.34;
    },
    setFamilyPhotoAltered: (altered: boolean) => {
      const m = familyPhotoMesh.material as THREE.MeshStandardMaterial;
      m.map = altered ? textures.familyPhotoAltered : textures.familyPhotoNormal;
      m.needsUpdate = true;
    },
    setFusePower: (powerOn: boolean) => {
      powerOnState = powerOn;
      (fuseboxLed.material as THREE.MeshBasicMaterial).color.setHex(powerOn ? 0x5c9b64 : 0xb53434);
      for (const rt of roomLights.values()) {
        syncLightVisuals(rt);
      }
      assignPooledLights(lastFocusPos);
    },
    setDoorTrace: (doorId: string, visible: boolean) => {
      const d = doors.get(doorId);
      if (!d) return;
      d.hasTrace = visible;
      d.traceDecal.visible = visible;
    },
    updateVanMonitor: (opts) => {
      const ctx = vanMonitorCanvas.getContext('2d')!;
      ctx.fillStyle = '#0c130f';
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = '#334438';
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, 496, 240);

      ctx.fillStyle = '#64705e';
      ctx.font = '500 18px monospace';
      ctx.fillText(`CASE ${opts.caseNumber}  |  UNIT 01`, 24, 38);

      ctx.fillStyle = '#d4d5cd';
      ctx.font = '600 22px monospace';
      ctx.fillText(`SANITY: ${Math.round(opts.sanity)}%`, 24, 88);
      ctx.fillStyle = '#202b24';
      ctx.fillRect(24, 100, 210, 16);
      ctx.fillStyle = opts.sanity > 45 ? '#64705e' : '#782e2e';
      ctx.fillRect(24, 100, (opts.sanity / 100) * 210, 16);

      ctx.fillStyle = '#d4d5cd';
      ctx.fillText(`STRESS: ${Math.round(opts.fear)}%`, 268, 88);
      ctx.fillStyle = '#202b24';
      ctx.fillRect(268, 100, 210, 16);
      ctx.fillStyle = opts.fear > 55 ? '#8a3535' : '#64705e';
      ctx.fillRect(268, 100, (opts.fear / 100) * 210, 16);

      ctx.fillStyle = '#9aa396';
      ctx.font = '18px monospace';
      ctx.fillText(`BREAKER: ${opts.powerOn ? 'ONLINE' : 'TRIPPED'}`, 24, 160);
      const mins = Math.floor(Math.max(0, opts.prepRemainingSec) / 60);
      const secs = Math.floor(Math.max(0, opts.prepRemainingSec) % 60);
      ctx.fillText(
        `PREP: ${opts.prepRemainingSec > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : 'EXPIRED'}`,
        268,
        160,
      );

      ctx.fillStyle = '#782e2e';
      ctx.font = 'bold 17px monospace';
      ctx.fillText(opts.ghostStateHint, 24, 214);
      ctx.fillStyle = '#d4d5cd';
      ctx.font = '15px monospace';
      ctx.fillText('[E] SUBMIT REPORT / EXTRACT', 24, 238);
      vanMonitorTex.needsUpdate = true;
    },
    update: (time: number, dt: number, powerOn: boolean, isHunting: boolean, focusPos?: Vec3) => {
      if (focusPos) lastFocusPos = focusPos;

      for (const d of doors.values()) {
        if (Math.abs(d.currentAngle - d.targetAngle) > 0.002) {
          d.currentAngle += (d.targetAngle - d.currentAngle) * Math.min(1, dt * 6.5);
          d.pivot.rotation.y = d.currentAngle;
        }
      }

      if (ceilingFan && powerOn) {
        ceilingFan.rotation.y += dt * 3.1;
      }

      hangingLantern.rotation.z = Math.sin(time * 0.9) * 0.045;
      hangingLantern.rotation.x = Math.cos(time * 0.7) * 0.025;
      clothesSheet.rotation.z = Math.sin(time * 1.1) * 0.06;
      for (let i = 0; i < curtainMeshes.length; i++) {
        curtainMeshes[i].rotation.x = Math.sin(time * 0.85 + i * 1.7) * 0.04;
      }

      for (const rt of roomLights.values()) {
        if (!rt.isOn || !powerOn) {
          rt.flickerFactor = 0;
          continue;
        }
        if (isHunting) {
          rt.flickerTimer -= dt;
          if (rt.flickerTimer <= 0) {
            rt.flickerTimer = 0.07 + Math.random() * 0.16;
            const on = Math.random() > 0.45;
            rt.flickerFactor = on ? 0.2 + Math.random() * 0.9 : 0.04;
          }
        } else if (rt.roomId === 'porch') {
          rt.flickerFactor = Math.sin(time * 23) * Math.sin(time * 7.3) > 0.88 ? 0.35 : 1.0;
        } else {
          rt.flickerFactor = 1.0;
        }
        rt.halo.material.opacity = 0.44 * Math.min(1, rt.flickerFactor);
      }

      assignPooledLights(lastFocusPos);
      dustPoints.rotation.y = Math.sin(time * 0.04) * 0.04;
    },
  };
}

function buildStairsZ(
  parent: THREE.Group,
  cx: number,
  topZ: number,
  botZ: number,
  width: number,
  height: number,
  beamMat: THREE.Material,
  treadMat: THREE.Material,
  withRails: boolean,
): void {
  const steps = 6;
  const dz = (botZ - topZ) / steps;
  const dy = height / steps;
  for (let i = 0; i < steps; i++) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, Math.abs(dz) + 0.06), treadMat);
    tread.position.set(cx, height - dy * (i + 0.5), topZ + dz * (i + 0.5));
    tread.receiveShadow = true;
    tread.castShadow = true;
    parent.add(tread);
  }
  const len = Math.hypot(botZ - topZ, height);
  const pitch = Math.atan2(height, Math.abs(botZ - topZ));
  const dir = botZ > topZ ? 1 : -1;
  for (const side of [-1, 1]) {
    const str = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, len + 0.2), beamMat);
    str.position.set(cx + side * (width * 0.5 + 0.04), height * 0.5 - 0.08, (topZ + botZ) * 0.5);
    str.rotation.x = dir * pitch;
    parent.add(str);

    if (withRails) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len + 0.15), beamMat);
      rail.position.set(cx + side * (width * 0.5 + 0.04), height * 0.5 + 0.85, (topZ + botZ) * 0.5);
      rail.rotation.x = dir * pitch;
      parent.add(rail);
    }
  }
}

function buildStairsX(
  parent: THREE.Group,
  topX: number,
  botX: number,
  cz: number,
  width: number,
  height: number,
  beamMat: THREE.Material,
  treadMat: THREE.Material,
  withRails: boolean,
): void {
  const steps = 6;
  const dx = (botX - topX) / steps;
  const dy = height / steps;
  for (let i = 0; i < steps; i++) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(dx) + 0.06, 0.07, width), treadMat);
    tread.position.set(topX + dx * (i + 0.5), height - dy * (i + 0.5), cz);
    tread.receiveShadow = true;
    tread.castShadow = true;
    parent.add(tread);
  }
  const len = Math.hypot(botX - topX, height);
  const pitch = Math.atan2(height, Math.abs(botX - topX));
  const dir = botX < topX ? 1 : -1;
  for (const side of [-1, 1]) {
    const str = new THREE.Mesh(new THREE.BoxGeometry(len + 0.2, 0.24, 0.1), beamMat);
    str.position.set((topX + botX) * 0.5, height * 0.5 - 0.08, cz + side * (width * 0.5 + 0.04));
    str.rotation.z = dir * pitch;
    parent.add(str);

    if (withRails) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.15, 0.08, 0.08), beamMat);
      rail.position.set((topX + botX) * 0.5, height * 0.5 + 0.85, cz + side * (width * 0.5 + 0.04));
      rail.rotation.z = dir * pitch;
      parent.add(rail);
    }
  }
}

function buildSimpleTable(
  w: number,
  d: number,
  h: number,
  topMat: THREE.Material,
  legMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, d), topMat);
  top.position.y = h;
  top.receiveShadow = true;
  top.castShadow = true;
  g.add(top);
  const ox = w * 0.5 - 0.08;
  const oz = d * 0.5 - 0.08;
  for (const lx of [-ox, ox]) {
    for (const lz of [-oz, oz]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, h - 0.025, 0.065), legMat);
      leg.position.set(lx, (h - 0.025) * 0.5, lz);
      g.add(leg);
    }
  }
  return g;
}

function buildRoundStool(topMat: THREE.Material, legMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.045, 10), topMat);
  seat.position.y = 0.46;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.44, 6), legMat);
  base.position.y = 0.22;
  g.add(seat, base);
  return g;
}

function buildDiningChair(woodMat: THREE.Material, legMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.42), woodMat);
  seat.position.y = 0.45;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.44, 0.04), woodMat);
  back.position.set(0, 0.7, -0.19);
  g.add(seat, back);
  for (const lx of [-0.17, 0.17]) {
    for (const lz of [-0.17, 0.17]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.44, 0.045), legMat);
      leg.position.set(lx, 0.22, lz);
      g.add(leg);
    }
  }
  return g;
}

function buildPorchRailing(
  parent: THREE.Group,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  baseY: number,
  topY: number,
  mat: THREE.Material,
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const ang = Math.atan2(dx, dz);
  const railGroup = new THREE.Group();
  railGroup.position.set((x1 + x2) * 0.5, baseY, (z1 + z2) * 0.5);
  railGroup.rotation.y = ang + Math.PI * 0.5;

  const h = topY - baseY;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, 0.11), mat);
  topBar.position.y = h;
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.09), mat);
  botBar.position.y = 0.16;
  railGroup.add(topBar, botBar);

  const count = Math.max(3, Math.floor(len / 0.24));
  for (let i = 0; i <= count; i++) {
    const px = -len * 0.5 + (i / count) * len;
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, h - 0.16, 0.04), mat);
    slat.position.set(px, 0.16 + (h - 0.16) * 0.5, 0);
    railGroup.add(slat);
  }
  parent.add(railGroup);
}

function scaleWallBoxUv(
  geo: THREE.BoxGeometry,
  w: number,
  h: number,
  d: number,
  tileSize = 2.2,
): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const faceScales: Array<[number, number]> = [
    [d / tileSize, h / tileSize],
    [d / tileSize, h / tileSize],
    [w / tileSize, d / tileSize],
    [w / tileSize, d / tileSize],
    [w / tileSize, h / tileSize],
    [w / tileSize, h / tileSize],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = faceScales[f];
    for (let v = 0; v < 4; v++) {
      const idx = f * 4 + v;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function buildWallSegment(
  parent: THREE.Group,
  seg: (typeof WALL_SEGMENTS)[number],
  wallMat: THREE.Material,
  trimMat: THREE.Material,
  curtainMat: THREE.Material,
  curtainMeshes: THREE.Mesh[],
): void {
  const dx = seg.x2 - seg.x1;
  const dz = seg.z2 - seg.z1;
  const len = Math.hypot(dx, dz);
  const h = seg.topY - seg.baseY;
  const ang = Math.atan2(dz, dx);
  const ux = dx / len;
  const uz = dz / len;
  const mx = (seg.x1 + seg.x2) * 0.5;
  const mz = (seg.z1 + seg.z2) * 0.5;

  // Determine which local Z face points INWARD into the room (so curtains never hang outside in the rain!)
  const isShed = mx < -14.0;
  const isSideVerandaKitchenWall = seg.id === 'wall_z110_veranda_bot';
  const refCx = isShed ? -19.5 : isSideVerandaKitchenWall ? -8.15 : 0.0;
  const refCz = isShed ? -9.0 : isSideVerandaKitchenWall ? -13.0 : -5.4;
  // In wg local frame (rotation.y = -ang), local +Z maps to world (-uz, 0, +ux)
  const inwardDot = (refCx - mx) * -uz + (refCz - mz) * ux;
  const curtainLocalZ = (inwardDot >= 0 ? 1 : -1) * (seg.thickness * 0.5 + 0.03);

  const makeWallGeo = (w: number, bh: number, d: number): THREE.BoxGeometry => {
    const geo = new THREE.BoxGeometry(w, bh, d);
    return seg.material === 'bamboo' ? scaleWallBoxUv(geo, w, bh, d, 2.2) : geo;
  };

  const wg = new THREE.Group();
  wg.position.set(seg.x1, seg.baseY, seg.z1);
  wg.rotation.y = -ang;

  const openings: Array<{
    start: number;
    end: number;
    bottom: number;
    top: number;
    type: 'door' | 'window';
    hasCurtain?: boolean;
  }> = [];
  if (seg.doorOpening) {
    const c = seg.doorOpening.offsetRatio * len;
    openings.push({
      start: c - seg.doorOpening.width * 0.5,
      end: c + seg.doorOpening.width * 0.5,
      bottom: 0,
      top: seg.doorOpening.height,
      type: 'door',
      hasCurtain: seg.doorOpening.hasCurtain,
    });
  }
  if (seg.windowOpening) {
    const c = seg.windowOpening.offsetRatio * len;
    openings.push({
      start: c - seg.windowOpening.width * 0.5,
      end: c + seg.windowOpening.width * 0.5,
      bottom: seg.windowOpening.sillY - seg.baseY,
      top: seg.windowOpening.headY - seg.baseY,
      type: 'window',
    });
  }
  openings.sort((a, b) => a.start - b.start);

  let cursor = 0;
  for (const op of openings) {
    if (op.start > cursor + 0.02) {
      const w = op.start - cursor;
      const solid = new THREE.Mesh(makeWallGeo(w, h, seg.thickness), wallMat);
      solid.position.set(cursor + w * 0.5, h * 0.5, 0);
      solid.receiveShadow = true;
      solid.castShadow = true;
      wg.add(solid);
    }
    const ow = op.end - op.start;
    const oc = op.start + ow * 0.5;
    if (op.bottom > 0.04) {
      const sill = new THREE.Mesh(makeWallGeo(ow, op.bottom, seg.thickness), wallMat);
      sill.position.set(oc, op.bottom * 0.5, 0);
      sill.receiveShadow = true;
      wg.add(sill);
    }
    if (h - op.top > 0.04) {
      const headH = h - op.top;
      const head = new THREE.Mesh(makeWallGeo(ow, headH, seg.thickness), wallMat);
      head.position.set(oc, op.top + headH * 0.5, 0);
      head.receiveShadow = true;
      wg.add(head);
    }

    const fLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, op.top - op.bottom, seg.thickness + 0.05),
      trimMat,
    );
    fLeft.position.set(op.start, (op.bottom + op.top) * 0.5, 0);
    const fRight = fLeft.clone();
    fRight.position.x = op.end;
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(ow + 0.14, 0.08, seg.thickness + 0.06), trimMat);
    fTop.position.set(oc, op.top, 0);
    wg.add(fLeft, fRight, fTop);

    if (op.type === 'window') {
      const slatCount = Math.max(3, Math.floor((op.top - op.bottom) / 0.16));
      for (let s = 1; s < slatCount; s++) {
        const sy = op.bottom + (s / slatCount) * (op.top - op.bottom);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(ow - 0.08, 0.03, 0.14), trimMat);
        slat.position.set(oc, sy, 0);
        slat.rotation.x = 0.42;
        wg.add(slat);
      }
      const curtainL = new THREE.Mesh(
        new THREE.PlaneGeometry(ow * 0.46, op.top - op.bottom + 0.18),
        curtainMat,
      );
      curtainL.position.set(op.start + ow * 0.22, (op.bottom + op.top) * 0.5 - 0.05, curtainLocalZ);
      const curtainR = curtainL.clone();
      curtainR.position.x = op.end - ow * 0.22;
      wg.add(curtainL, curtainR);
      curtainMeshes.push(curtainL, curtainR);
    } else if (op.hasCurtain) {
      const veil = new THREE.Mesh(new THREE.PlaneGeometry(ow * 0.96, op.top - 0.05), curtainMat);
      veil.position.set(oc, op.top * 0.5, 0.02);
      wg.add(veil);
      curtainMeshes.push(veil);
    }
    cursor = op.end;
  }

  if (len - cursor > 0.02) {
    const w = len - cursor;
    const endSolid = new THREE.Mesh(makeWallGeo(w, h, seg.thickness), wallMat);
    endSolid.position.set(cursor + w * 0.5, h * 0.5, 0);
    endSolid.receiveShadow = true;
    endSolid.castShadow = true;
    wg.add(endSolid);
  }

  parent.add(wg);
}

function buildCeilingFan(pos: Vec3): THREE.Group {
  const fan = new THREE.Group();
  fan.position.set(pos.x, pos.y, pos.z);
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xb0ada2, roughness: 0.55, metalness: 0.35 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 8), metalMat);
  rod.position.y = 0.25;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.1, 14), metalMat);
  fan.add(rod, hub);
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, 0.15), metalMat);
    const piv = new THREE.Group();
    piv.rotation.y = (i / 3) * Math.PI * 2;
    blade.position.x = 0.55;
    blade.rotation.x = 0.08;
    piv.add(blade);
    fan.add(piv);
  }
  return fan;
}

function buildRattanSofa(
  woodMat: THREE.Material,
  rattanMat: THREE.Material,
  batikTex: THREE.Texture,
): THREE.Group {
  const g = new THREE.Group();
  const cushionMat = new THREE.MeshStandardMaterial({ map: batikTex, roughness: 0.9 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0x5c362c, roughness: 0.94 });

  for (const lx of [-0.88, 0.88]) {
    for (const lz of [-0.32, 0.32]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), woodMat);
      leg.position.set(lx, 0.18, lz);
      g.add(leg);
    }
  }
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.76), woodMat);
  base.position.y = 0.35;
  g.add(base);

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.07, 0.07), woodMat);
  topRail.position.set(0, 0.94, -0.36);
  const midRail = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 0.06), woodMat);
  midRail.position.set(0, 0.44, -0.32);
  g.add(topRail, midRail);
  for (let i = -4; i <= 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.52, 0.03), rattanMat);
    slat.position.set(i * 0.2, 0.69, -0.34);
    slat.rotation.x = -0.1;
    g.add(slat);
  }

  for (let c = -1; c <= 1; c++) {
    const seatPad = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.62), cushionMat);
    seatPad.position.set(c * 0.58, 0.445, 0.03);
    const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.36, 0.09), cushionMat);
    backPad.position.set(c * 0.58, 0.68, -0.25);
    backPad.rotation.x = -0.14;
    g.add(seatPad, backPad);
  }
  for (const sx of [-0.66, 0.66]) {
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.08), pillowMat);
    pillow.position.set(sx, 0.6, -0.09);
    pillow.rotation.set(-0.22, sx > 0 ? -0.32 : 0.32, sx > 0 ? -0.1 : 0.1);
    g.add(pillow);
  }

  for (const sx of [-0.9, 0.9]) {
    const armTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.78), woodMat);
    armTop.position.set(sx, 0.64, 0.0);
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.32, 0.075), woodMat);
    frontPost.position.set(sx, 0.48, 0.32);
    const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.62, 0.075), woodMat);
    backPost.position.set(sx, 0.64, -0.34);
    g.add(armTop, frontPost, backPost);
  }
  return g;
}

function buildCoffeeTable(woodMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 1.32), woodMat);
  top.position.y = 0.45;
  top.receiveShadow = true;
  top.castShadow = true;
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 1.18), woodMat);
  shelf.position.y = 0.18;
  g.add(top, shelf);
  for (const lx of [-0.36, 0.36]) {
    for (const lz of [-0.58, 0.58]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.06), woodMat);
      leg.position.set(lx, 0.22, lz);
      g.add(leg);
    }
  }
  return g;
}

function buildAlmariCabinet(woodMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const innerMat = new THREE.MeshStandardMaterial({ color: 0x1e1813, roughness: 0.94 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xc2c2b6, roughness: 0.32, metalness: 0.08 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x8e774a, roughness: 0.35, metalness: 0.85 });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.78, 0.54), woodMat);
  lower.position.y = 0.39;
  lower.castShadow = true;
  const upperBack = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.0, 0.1), innerMat);
  upperBack.position.set(0, 1.28, -0.22);
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.5), woodMat);
  sideL.position.set(-0.555, 1.28, 0);
  const sideR = sideL.clone();
  sideR.position.x = 0.555;
  const topCrown = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.09, 0.58), woodMat);
  topCrown.position.set(0, 1.82, 0);
  const shelfMid = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.035, 0.42), woodMat);
  shelfMid.position.set(0, 1.24, -0.02);

  const potBody = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), ceramicMat);
  potBody.scale.set(1.1, 0.82, 1.0);
  potBody.position.set(-0.22, 1.34, -0.02);
  const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.068, 8), ceramicMat);
  cup1.position.set(0.05, 1.3, 0.0);
  const cup2 = cup1.clone();
  cup2.position.set(0.22, 1.3, -0.04);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.09, 10), ceramicMat);
  bowl.position.set(0.02, 0.83, -0.02);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.04, 0.96),
    new THREE.MeshStandardMaterial({
      color: 0x2a3b36,
      roughness: 0.12,
      metalness: 0.55,
      transparent: true,
      opacity: 0.32,
    }),
  );
  glass.position.set(0, 1.28, 0.24);
  const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.98, 0.04), woodMat);
  mullion.position.set(0, 1.28, 0.245);
  const pullL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), brassMat);
  pullL.position.set(-0.08, 0.54, 0.285);
  const pullR = pullL.clone();
  pullR.position.x = 0.08;

  g.add(
    lower,
    upperBack,
    sideL,
    sideR,
    topCrown,
    shelfMid,
    potBody,
    cup1,
    cup2,
    bowl,
    glass,
    mullion,
    pullL,
    pullR,
  );
  return g;
}

function buildKampungBed(
  woodMat: THREE.Material,
  batikTex: THREE.Texture,
  withNet: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.2, 1.95), woodMat);
  frame.position.y = 0.34;
  // Four solid corner bed legs down to floorboards + carved headboard at local -Z!
  for (const lx of [-0.67, 0.67]) {
    for (const lz of [-0.92, 0.92]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.08), woodMat);
      leg.position.set(lx, 0.22, lz);
      g.add(leg);
    }
  }
  const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.66, 0.06), woodMat);
  headboard.position.set(0, 0.72, -0.945);

  const mattress = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.18, 1.84),
    new THREE.MeshStandardMaterial({ map: batikTex, roughness: 0.94 }),
  );
  mattress.position.set(0, 0.53, 0.02);
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.12, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x8f8e82, roughness: 0.95 }),
  );
  pillow.position.set(0, 0.66, -0.66);
  const bolster = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.74, 10),
    new THREE.MeshStandardMaterial({ color: 0x767568, roughness: 0.92 }),
  );
  bolster.rotation.x = Math.PI * 0.5;
  bolster.position.set(-0.28, 0.66, 0.08);
  g.add(frame, headboard, mattress, pillow, bolster);

  if (withNet) {
    // Traditional kampung kelambu (mosquito net) suspended cleanly from ceiling beam
    const ceilingRelY = CEILING_Y - DECK_Y; // 3.40m above raised deck
    const hoopY = 2.62;
    const netBottomY = 0.44;
    const netHeight = hoopY - netBottomY;
    const netCenterZ = -0.04;

    // Suspension cord from ceiling rafter down to the rattan crown hoop (zero floating!)
    const cordLen = Math.max(0.2, ceilingRelY - hoopY);
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, cordLen, 6),
      new THREE.MeshStandardMaterial({ color: 0x3f362a, roughness: 0.95 }),
    );
    cord.position.set(0, hoopY + cordLen * 0.5, netCenterZ);
    g.add(cord);

    // Rattan crown hoop ring
    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.015, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0x6b543a, roughness: 0.88 }),
    );
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.set(0, hoopY, netCenterZ);
    g.add(hoop);

    // Top dome cap covering the crown hoop
    const crownCap = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 20),
      new THREE.MeshStandardMaterial({
        color: 0x8f8c80,
        transparent: true,
        opacity: 0.36,
        roughness: 0.96,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    crownCap.rotation.x = -Math.PI * 0.5;
    crownCap.position.set(0, hoopY + 0.004, netCenterZ);
    g.add(crownCap);

    // Sculpted draped sheer netting with organic pleats & natural gravity bell curve
    // (lit MeshStandardMaterial so it never looks like an unlit glowing spotlight cone!)
    const netGeo = new THREE.CylinderGeometry(0.24, 0.88, netHeight, 28, 12, true);
    const pos = netGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i); // +netHeight/2 at top .. -netHeight/2 at bottom
      const vz = pos.getZ(i);
      const t = 1 - (vy + netHeight * 0.5) / netHeight; // 0 at hoop, 1 at bed edge
      const ang = Math.atan2(vz, vx);
      // Natural curved drape (flares smoothly near top then hangs down around the mattress)
      const targetR = 0.24 + Math.pow(t, 0.58) * 0.64;
      // Soft vertical fabric pleats deepening toward the hem
      const pleat = (Math.sin(ang * 10) * 0.032 + Math.cos(ang * 5 + 0.6) * 0.018) * Math.pow(t, 0.8);
      // Slight elliptical stretch along bed length (Z) vs width (X)
      const rx = (targetR + pleat) * 0.86;
      const rz = (targetR + pleat) * 1.12;
      pos.setX(i, Math.cos(ang) * rx);
      pos.setZ(i, Math.sin(ang) * rz);
    }
    netGeo.computeVertexNormals();

    const netMat = new THREE.MeshStandardMaterial({
      color: 0x9b988b,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const net = new THREE.Mesh(netGeo, netMat);
    net.position.set(0, netBottomY + netHeight * 0.5, netCenterZ);
    g.add(net);
  }
  return g;
}

function buildHidingWardrobe(
  spot: (typeof HIDING_SPOTS)[number],
  woodMat: THREE.Material,
  curtainMat: THREE.Material,
): { container: THREE.Group; doorPivot: THREE.Group } {
  const g = new THREE.Group();
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.15, 0.08), woodMat);
  back.position.set(0, 1.075, -0.44);
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.15, 0.9), woodMat);
  left.position.set(-0.5, 1.075, 0);
  const right = left.clone();
  right.position.x = 0.5;
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.08, 0.92), woodMat);
  top.position.set(0, 2.14, 0);
  g.add(back, left, right, top);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.46, 0, 0.44);
  const frontPanel =
    spot.kind === 'alcove'
      ? new THREE.Mesh(new THREE.PlaneGeometry(0.94, 2.04), curtainMat)
      : new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.04, 0.06), woodMat);
  frontPanel.position.set(0.46, 1.02, 0);
  if (spot.kind !== 'alcove') {
    const wHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.16, 0.032),
      new THREE.MeshStandardMaterial({ color: 0x8b7355, metalness: 0.7, roughness: 0.4 }),
    );
    // Placed on the latch side (+0.36 relative to frontPanel center) facing outward (+Z)
    wHandle.position.set(0.36, 0.0, 0.042);
    frontPanel.add(wHandle);
  }
  frontPanel.userData.interact = { kind: 'hiding_spot', id: spot.id };
  back.userData.interact = { kind: 'hiding_spot', id: spot.id };
  doorPivot.add(frontPanel);
  g.add(doorPivot);
  return { container: g, doorPivot };
}

function buildInvestigationVan(
  darkMat: THREE.Material,
  concreteMat: THREE.Material,
): {
  vanGroup: THREE.Group;
  vanMonitorCanvas: HTMLCanvasElement;
  vanMonitorTex: THREE.CanvasTexture;
  vanTerminalMesh: THREE.Mesh;
} {
  const vanGroup = new THREE.Group();
  vanGroup.name = 'investigation_van';
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xbcc0b7, roughness: 0.48, metalness: 0.25 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x18221b, roughness: 0.65 });
  const vz = 31.2;

  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.25, 5.2), darkMat);
  bed.position.set(0, 0.35, vz);
  vanGroup.add(bed);

  const wL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.95, 5.2), bodyMat);
  wL.position.set(-1.12, 1.45, vz);
  const wR = wL.clone();
  wR.position.x = 1.12;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 5.25), bodyMat);
  roof.position.set(0, 2.45, vz);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.32, 1.95, 1.85), bodyMat);
  cab.position.set(0, 1.45, vz + 1.85);
  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 5.22), stripeMat);
  stripeL.position.set(-1.12, 1.18, vz);
  const stripeR = stripeL.clone();
  stripeR.position.x = 1.12;
  vanGroup.add(wL, wR, roof, cab, stripeL, stripeR);

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14);
  tireGeo.rotateZ(Math.PI * 0.5);
  for (const tx of [-1.18, 1.18]) {
    for (const tz of [vz - 1.5, vz + 1.4]) {
      const tire = new THREE.Mesh(tireGeo, darkMat);
      tire.position.set(tx, 0.36, tz);
      vanGroup.add(tire);
    }
  }

  // Rear van double doors hinged flush on the rear corner posts (±1.12, vz - 2.60) swinging OUTWARD
  const doorPivotL = new THREE.Group();
  doorPivotL.position.set(-1.12, 1.42, vz - 2.6);
  const doorL = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.82, 0.07), bodyMat);
  doorL.position.set(0.53, 0, 0);
  doorPivotL.add(doorL);
  doorPivotL.rotation.y = Math.PI * 0.64; // Swung outward 115° away from van rear opening

  const doorPivotR = new THREE.Group();
  doorPivotR.position.set(1.12, 1.42, vz - 2.6);
  const doorR = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.82, 0.07), bodyMat);
  doorR.position.set(-0.53, 0, 0);
  doorPivotR.add(doorR);
  doorPivotR.rotation.y = -Math.PI * 0.64; // Swung outward 115° symmetrically
  vanGroup.add(doorPivotL, doorPivotR);

  const vanMonitorCanvas = document.createElement('canvas');
  vanMonitorCanvas.width = 512;
  vanMonitorCanvas.height = 256;
  const vanMonitorTex = new THREE.CanvasTexture(vanMonitorCanvas);
  vanMonitorTex.colorSpace = THREE.SRGBColorSpace;

  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.74), concreteMat);
  desk.position.set(0, 0.92, vz - 1.7);
  for (const lx of [-0.82, 0.82]) {
    const dLeg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.62), darkMat);
    dLeg.position.set(lx, 0.68, vz - 1.7);
    vanGroup.add(dLeg);
  }
  const monitorStand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.2), darkMat);
  monitorStand.position.set(VAN_TERMINAL_POS.x, 1.01, VAN_TERMINAL_POS.z + 1.05);

  const vanTerminalMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.55, 0.06),
    new THREE.MeshBasicMaterial({ map: vanMonitorTex }),
  );
  vanTerminalMesh.position.set(VAN_TERMINAL_POS.x, VAN_TERMINAL_POS.y + 0.18, VAN_TERMINAL_POS.z + 1.05);
  vanTerminalMesh.rotation.y = Math.PI;
  vanTerminalMesh.userData.interact = { kind: 'van_terminal', id: 'van_terminal' };
  vanGroup.add(desk, monitorStand, vanTerminalMesh);

  const vanLight = new THREE.PointLight(0xd9e8da, 9.5, 12, 1.6);
  vanLight.position.set(0, 2.15, vz - 1.8);
  vanGroup.add(vanLight);

  const tripodGy = getGroundHeight(4.8, 22.8);
  const tripodLamp = new THREE.PointLight(0xbcd0cc, 9.0, 20, 1.65);
  tripodLamp.position.set(4.8, tripodGy + 2.35, 22.8);
  const tripodPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.3, 6), darkMat);
  tripodPole.position.set(4.8, tripodGy + 1.15, 22.8);
  vanGroup.add(tripodLamp, tripodPole);

  return { vanGroup, vanMonitorCanvas, vanMonitorTex, vanTerminalMesh };
}

function addContactShadow(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  mat: THREE.Material,
): void {
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  s.rotation.x = -Math.PI * 0.5;
  s.position.set(x, y, z);
  parent.add(s);
}
