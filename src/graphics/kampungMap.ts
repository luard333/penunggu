import * as THREE from 'three';
import {
  CEILING_Y,
  DECK_Y,
  DOORS,
  FAMILY_PHOTO_POS,
  FUSEBOX_POS,
  getGroundHeight,
  HIDING_SPOTS,
  LIGHT_SWITCH_POSITIONS,
  ROOMS,
  ROOF_PEAK_Y,
  SAFE_ZONE_BOUNDS,
  VAN_TERMINAL_POS,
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
  bulbMesh: THREE.Mesh;
  halo: THREE.Sprite;
  light: THREE.PointLight | null;
  switchMesh: THREE.Mesh;
  switchPip: THREE.Mesh;
  isOn: boolean;
  baseIntensity: number;
  flickerTimer: number;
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
  update: (time: number, dt: number, powerOn: boolean, isHunting: boolean) => void;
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

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.7,
  });

  // 1) Sky Dome, Overcast Moon & Distant Sabah Mountain Silhouette
  const skyGeo = new THREE.SphereGeometry(68, 24, 16);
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
  // Subtle night cloud wisps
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

  // Glowing full moon positioned behind roofline framing misty trees (ref 01)
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.15, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xe6eee9, fog: false }),
  );
  moonMesh.position.set(-7.6, 11.6, -28);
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
  moonHalo.scale.set(18, 18, 1);
  group.add(moonHalo);

  // Distant Borneo misty ridge silhouette
  const ridgeShape = new THREE.CylinderGeometry(42, 46, 12, 28, 1, true);
  const rp = ridgeShape.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    if (rp.getY(i) > 0) {
      const ang = Math.atan2(rp.getZ(i), rp.getX(i));
      const hump =
        Math.sin(ang * 3) * 2.6 + Math.cos(ang * 7 + 1.2) * 1.4 + Math.sin(ang * 11) * 0.7;
      rp.setY(i, 4.4 + hump);
    } else {
      rp.setY(i, -1);
    }
  }
  ridgeShape.computeVertexNormals();
  const ridge = new THREE.Mesh(
    ridgeShape,
    new THREE.MeshBasicMaterial({ color: 0x0f1817, side: THREE.BackSide }),
  );
  group.add(ridge);

  // Directional Moonlight (shadow-casting hero light)
  const moonLight = new THREE.DirectionalLight(0x96b8c4, 1.85);
  moonLight.position.set(-12, 18, -18);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 55;
  const sc = 18;
  moonLight.shadow.camera.left = -sc;
  moonLight.shadow.camera.right = sc;
  moonLight.shadow.camera.top = sc;
  moonLight.shadow.camera.bottom = -sc;
  moonLight.shadow.bias = -0.0008;
  group.add(moonLight);

  // Ambient cool jungle hemisphere bounce (readable atmospheric darkness)
  const hemi = new THREE.HemisphereLight(0x47646c, 0x182117, 0.92);
  group.add(hemi);

  // Subtle front-yard moonlight rim fill so porch, pua kumbu & timber facets read cleanly
  const frontMoonFill = new THREE.DirectionalLight(0x5b7c86, 0.85);
  frontMoonFill.position.set(10, 12, 22);
  group.add(frontMoonFill);

  // 2) Organic Uneven Damp Muddy Jungle Ground & Puddles (synced to PhysicsWorld getGroundHeight!)
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.groundMud.map,
    bumpMap: textures.groundMud.bumpMap,
    bumpScale: 0.085,
    roughnessMap: textures.groundMud.roughnessMap,
    roughness: 0.85,
    metalness: 0.14,
  });
  const groundGeo = new THREE.PlaneGeometry(78, 78, 36, 36);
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

  // Weathered stepping stones leading from van clearing to front wooden staircase
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x383a35, roughness: 0.95 });
  for (let i = 0; i < 6; i++) {
    const sz = 8.4 + i * 0.95;
    const sx = Math.sin(i * 1.4) * 0.18;
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.06, 9), concreteMat);
    stone.position.set(sx, getGroundHeight(sx, sz) + 0.015, sz);
    stone.rotation.y = i * 0.6;
    stone.scale.set(1.25, 1, 0.85);
    stone.receiveShadow = true;
    group.add(stone);
  }

  // Distinct reflective rainwater puddle planes in shallow terrain dips
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x0c1415,
    roughness: 0.08,
    metalness: 0.62,
    transparent: true,
    opacity: 0.78,
  });
  for (const [px, pz, rx, rz, rot] of [
    [-1.4, 9.8, 2.0, 1.25, 0.2],
    [2.1, 11.4, 1.5, 0.98, -0.35],
    [-2.5, 13.5, 1.75, 1.0, 0.45],
    [1.6, -12.6, 1.65, 1.1, -0.2],
  ]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(1, 18), puddleMat);
    p.rotation.x = -Math.PI * 0.5;
    p.rotation.z = rot;
    p.scale.set(rx, rz, 1);
    p.position.set(px, getGroundHeight(px, pz) + 0.025, pz);
    group.add(p);
  }

  // 3) Raised Timber House Deck & Stilts
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.24, 13.9), floorMat);
  mainDeck.position.set(0, DECK_Y - 0.12, -1.55);
  mainDeck.receiveShadow = true;
  mainDeck.castShadow = true;
  group.add(mainDeck);

  // Bathroom wet tiled floor overlay
  const bathFloor = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 3.0), tileMat);
  bathFloor.rotation.x = -Math.PI * 0.5;
  bathFloor.position.set(3.5, DECK_Y + 0.01, -7.0);
  bathFloor.receiveShadow = true;
  group.add(bathFloor);

  // Belian Timber Stilts + concrete footings + damp moss base grime collars
  const stiltGeo = new THREE.BoxGeometry(0.24, DECK_Y, 0.24);
  const footGeo = new THREE.BoxGeometry(0.38, 0.16, 0.38);
  const grimeMat = new THREE.MeshStandardMaterial({ color: 0x162015, roughness: 0.98 });
  const grimeGeo = new THREE.BoxGeometry(0.27, 0.28, 0.27);
  const stiltXs = [-5.25, -2.5, 0, 2.5, 5.25];
  const stiltZs = [5.15, 2.95, -2.0, -5.5, -8.25];
  const stiltInst = new THREE.InstancedMesh(stiltGeo, darkBeamMat, stiltXs.length * stiltZs.length);
  const footInst = new THREE.InstancedMesh(footGeo, concreteMat, stiltXs.length * stiltZs.length);
  const grimeInst = new THREE.InstancedMesh(grimeGeo, grimeMat, stiltXs.length * stiltZs.length);
  const stDummy = new THREE.Object3D();
  let si = 0;
  for (const sx of stiltXs) {
    for (const sz of stiltZs) {
      stDummy.position.set(sx, DECK_Y * 0.5, sz);
      stDummy.updateMatrix();
      stiltInst.setMatrixAt(si, stDummy.matrix);
      stDummy.position.set(sx, 0.08, sz);
      stDummy.updateMatrix();
      footInst.setMatrixAt(si, stDummy.matrix);
      stDummy.position.set(sx, 0.26, sz);
      stDummy.updateMatrix();
      grimeInst.setMatrixAt(si, stDummy.matrix);
      si++;
    }
  }
  stiltInst.castShadow = true;
  stiltInst.receiveShadow = true;
  group.add(stiltInst, footInst, grimeInst);

  // Under-porch shadow slats & stored woven basket
  for (let i = -4; i <= 4; i++) {
    if (Math.abs(i) < 1) continue;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 13.8), darkBeamMat);
    beam.position.set(i * 1.15, DECK_Y - 0.28, -1.55);
    group.add(beam);
  }
  const underBasket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.72, 10), rattanMat);
  underBasket.position.set(2.4, 0.36, 4.4);
  group.add(underBasket);

  // Front wooden staircase (6 treads + stringers + railings)
  buildStairs(group, 0, 5.4, 7.8, 2.2, DECK_Y, darkBeamMat, floorMat, true);
  // Rear kitchen staircase
  buildStairs(group, 0, -8.5, -10.9, 1.7, DECK_Y, darkBeamMat, floorMat, false);

  // 4) Porch Columns, Pua Kumbu Draped Textile, Gutter/Downspout, Tempayan Jar & Selipar Jepun
  for (const cx of [-5.35, -1.15, 1.15, 5.35]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, CEILING_Y - DECK_Y - 0.3, 0.18), darkBeamMat);
    col.position.set(cx, DECK_Y + (CEILING_Y - DECK_Y - 0.3) * 0.5, 5.3);
    col.castShadow = true;
    group.add(col);
  }

  // Front zinc eave gutter & corner rainwater downspout pipe
  const gutter = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.1, 0.12), zincMat);
  gutter.position.set(0, CEILING_Y - 0.34, 5.62);
  const downspout = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, CEILING_Y - 0.3, 8), zincMat);
  downspout.position.set(-5.65, (CEILING_Y - 0.3) * 0.5, 5.55);
  group.add(gutter, downspout);

  // Glazed ceramic Tempayan water jar resting near front porch steps
  const jarMat = new THREE.MeshStandardMaterial({ color: 0x3a261c, roughness: 0.36, metalness: 0.16 });
  const tempayan = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.44, 12), jarMat);
  tempayan.position.set(1.62, 0.36, 5.75);
  const tempayanBelly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), jarMat);
  tempayanBelly.scale.set(1, 0.92, 1);
  tempayanBelly.position.set(1.62, 0.34, 5.75);
  const tempayanRim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.03, 6, 14), jarMat);
  tempayanRim.rotation.x = Math.PI * 0.5;
  tempayanRim.position.set(1.62, 0.58, 5.75);
  group.add(tempayan, tempayanBelly, tempayanRim);

  // Two pairs of worn rubber Selipar Jepun left haphazardly by the front threshold
  const seliparBlue = new THREE.MeshStandardMaterial({ color: 0x2f4d5e, roughness: 0.88 });
  const seliparWhite = new THREE.MeshStandardMaterial({ color: 0xa2a59c, roughness: 0.9 });
  for (const [sx, sz, rot, mat] of [
    [-0.68, 3.45, 0.22, seliparBlue],
    [-0.52, 3.5, -0.18, seliparBlue],
    [0.64, 3.52, 0.45, seliparWhite],
    [0.8, 3.44, 0.12, seliparWhite],
  ] as Array<[number, number, number, THREE.Material]>) {
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.018, 0.24), mat);
    sole.position.set(sx, DECK_Y + 0.012, sz);
    sole.rotation.y = rot;
    group.add(sole);
  }

  // Draped Borneo Pua Kumbu textile on front porch railing!
  const puaMat = new THREE.MeshStandardMaterial({
    map: textures.puaKumbu,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const porchCloth = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.88, 0.14), puaMat);
  porchCloth.position.set(-3.1, DECK_Y + 0.56, 5.4);
  group.add(porchCloth);

  // Hanging rattan basket porch lantern
  const porchBasket = new THREE.Group();
  porchBasket.position.set(-1.35, DECK_Y + 2.48, 4.75);
  const pbCord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), darkBeamMat);
  pbCord.position.y = 0.3;
  const pbShade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 9, 1, true), rattanMat);
  pbShade.material.side = THREE.DoubleSide;
  porchBasket.add(pbCord, pbShade);
  group.add(porchBasket);

  // 5) Walls, Slatted Louver Windows & Tattered Sheer Lace Curtains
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

  // 6) Exposed Timber Rafters & Pitched Corrugated Zinc Gable Roof
  const roofGroup = new THREE.Group();
  const rise = ROOF_PEAK_Y - CEILING_Y; // 1.70
  const run = 5.5;
  const slopeAngle = Math.atan2(rise, run);
  const overhang = 0.85;
  const halfLenX = Math.hypot(run, rise) + overhang;
  const midSlopeX = (run + overhang * Math.cos(slopeAngle)) * 0.5 - overhang * 0.5 * Math.cos(slopeAngle);
  const midSlopeY = ROOF_PEAK_Y - Math.sin(slopeAngle) * (halfLenX * 0.5);

  const leftRoof = new THREE.Mesh(new THREE.BoxGeometry(halfLenX, 0.08, 16.5), zincMat);
  leftRoof.position.set(-Math.cos(slopeAngle) * (halfLenX * 0.5), midSlopeY, -1.55);
  leftRoof.rotation.z = slopeAngle;
  leftRoof.castShadow = true;
  leftRoof.receiveShadow = true;

  const rightRoof = new THREE.Mesh(new THREE.BoxGeometry(halfLenX, 0.08, 16.5), zincMat);
  rightRoof.position.set(Math.cos(slopeAngle) * (halfLenX * 0.5), midSlopeY, -1.55);
  rightRoof.rotation.z = -slopeAngle;
  rightRoof.castShadow = true;
  rightRoof.receiveShadow = true;
  roofGroup.add(leftRoof, rightRoof);
  void midSlopeX;

  // Solid ridge cap seal eliminating any daylight/gap along roof apex
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 16.65), zincMat);
  ridgeCap.position.set(0, ROOF_PEAK_Y + 0.02, -1.55);
  roofGroup.add(ridgeCap);

  // Gable triangle timber walls (front at wall, front porch overhang, & rear)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-5.55, 0);
  gableShape.lineTo(5.55, 0);
  gableShape.lineTo(0, rise);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.18, bevelEnabled: false });
  const frontGable = new THREE.Mesh(gableGeo, timberMat);
  frontGable.position.set(0, CEILING_Y, 2.92);
  const backGable = new THREE.Mesh(gableGeo, timberMat);
  backGable.position.set(0, CEILING_Y, -8.58);
  roofGroup.add(frontGable, backGable);

  // Exposed horizontal rafters inside attic view & porch fascia
  for (let rz = -7.8; rz <= 5.2; rz += 1.9) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.16, 0.14), darkBeamMat);
    tie.position.set(0, CEILING_Y - 0.08, rz);
    roofGroup.add(tie);
  }
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 16.4), darkBeamMat);
  ridgeBeam.position.set(0, ROOF_PEAK_Y - 0.14, -1.55);
  roofGroup.add(ridgeBeam);

  // Front porch eave tie + warm glowing amber window sheen backing behind living room louver window
  const porchFascia = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.2, 0.14), darkBeamMat);
  porchFascia.position.set(0, CEILING_Y - 0.22, 5.45);
  roofGroup.add(porchFascia);
  const warmWindowGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.58, 1.34),
    new THREE.MeshBasicMaterial({ color: 0xdf9e4f, transparent: true, opacity: 0.28, side: THREE.FrontSide }),
  );
  warmWindowGlow.position.set(-3.3, DECK_Y + 1.65, 2.86);
  group.add(warmWindowGlow);
  group.add(roofGroup);

  // 7) Interactive Hinged Doors + DOOR_TRACE Handprint Decals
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
      d.isExterior ? timberMat : furnitureWoodMat,
    );
    doorPanel.position.set(d.width * 0.5, d.height * 0.5, 0);
    doorPanel.castShadow = true;
    doorPanel.receiveShadow = true;
    doorPanel.userData.interact = { kind: 'door', id: d.id };

    // Paneled wood molding inset & brass/rusted handle
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x8b7355, metalness: 0.7, roughness: 0.4 });
    const hFront = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 8), handleMat);
    hFront.rotation.x = Math.PI * 0.5;
    hFront.position.set(d.width - 0.16, 1.0, d.thickness * 0.65);
    const hBack = hFront.clone();
    hBack.position.z = -d.thickness * 0.65;
    doorPanel.add(hFront, hBack);

    const traceDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.36), traceMatBase.clone());
    traceDecal.position.set(d.width * 0.68, 1.38, d.thickness * 0.52);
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

  // 8) Room Light Fixtures, Switches & Ceiling Fan
  const roomLights = new Map<RoomId, RoomLightRuntime>();
  let ceilingFan: THREE.Group | null = null;
  const activePointLightRooms = new Set<RoomId>(['porch', 'living_room', 'hallway', 'kitchen']);

  for (const room of ROOMS) {
    if (!room.hasLightSwitch || !room.lightPos) continue;
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xd9d4c4,
      emissive: new THREE.Color(room.lightColor ?? 0xffd093),
      emissiveIntensity: room.id === 'porch' ? 2.6 : room.id === 'living_room' ? 1.8 : 0.05,
      roughness: 0.25,
    });
    const bulbHolder = new THREE.Group();
    bulbHolder.position.set(room.lightPos.x, room.lightPos.y, room.lightPos.z);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.45, 6), darkBeamMat);
    cord.position.y = 0.25;
    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), bulbMat);
    bulbHolder.add(cord, bulbMesh);
    group.add(bulbHolder);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowHalo,
        color: room.lightColor ?? 0xffd093,
        transparent: true,
        opacity: room.id === 'porch' || room.id === 'living_room' ? 0.48 : 0,
        depthWrite: false,
      }),
    );
    halo.position.set(room.lightPos.x, room.lightPos.y, room.lightPos.z);
    halo.scale.set(room.id === 'porch' ? 1.4 : 1.05, room.id === 'porch' ? 1.4 : 1.05, 1);
    group.add(halo);

    // Budgeted dynamic PointLights (4 active interior/porch bulbs max keeps GTX 1650 Super flying!)
    const startOn = room.id === 'porch' || room.id === 'living_room';
    let light: THREE.PointLight | null = null;
    if (activePointLightRooms.has(room.id)) {
      light = new THREE.PointLight(room.lightColor ?? 0xffd093, startOn ? (room.id === 'porch' ? 7.5 : 8.5) : 0, room.id === 'porch' ? 14 : 11, 1.8);
      light.position.set(room.lightPos.x, room.lightPos.y - 0.1, room.lightPos.z);
      light.castShadow = false;
      group.add(light);
    }

    const swPos = LIGHT_SWITCH_POSITIONS[room.id] ?? { x: room.lightPos.x, y: DECK_Y + 1.32, z: room.lightPos.z };
    const switchMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.18, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x8f8e82, roughness: 0.65 }),
    );
    switchMesh.position.set(swPos.x, swPos.y, swPos.z);
    switchMesh.userData.interact = { kind: 'light_switch', id: room.id };
    const switchPip = new THREE.Mesh(
      new THREE.SphereGeometry(0.015, 6, 6),
      new THREE.MeshBasicMaterial({ color: startOn ? 0x6ea66e : 0x782e2e }),
    );
    switchPip.position.set(0, 0.04, 0.032);
    switchMesh.add(switchPip);
    group.add(switchMesh);

    roomLights.set(room.id, {
      roomId: room.id,
      bulbMesh,
      halo,
      light,
      switchMesh,
      switchPip,
      isOn: startOn,
      baseIntensity: room.id === 'porch' ? 7.5 : 8.5,
      flickerTimer: 0,
    });

    if (room.hasCeilingFan && room.fanPos) {
      ceilingFan = buildCeilingFan(room.fanPos);
      group.add(ceilingFan);
    }
  }

  // 9) Fuse Box (`Kotak Fius`) in Hallway corner
  const fuseboxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.44, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x353b37, roughness: 0.55, metalness: 0.55 }),
  );
  fuseboxMesh.position.set(FUSEBOX_POS.x, FUSEBOX_POS.y, FUSEBOX_POS.z);
  fuseboxMesh.userData.interact = { kind: 'fusebox', id: 'fusebox_main' };
  const fuseboxLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.025, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x5c9b64 }),
  );
  fuseboxLed.position.set(-0.08, 0.14, 0.09);
  fuseboxMesh.add(fuseboxLed);
  group.add(fuseboxMesh);

  // 10) Authentic Interior Props & Malaysian Furniture
  const movableProps: KampungMapRuntime['movableProps'] = [];

  // Tikar Mengkuang woven floor mat in living room
  const tikar = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.3),
    new THREE.MeshStandardMaterial({ map: textures.tikarMat, roughness: 0.92 }),
  );
  tikar.rotation.x = -Math.PI * 0.5;
  tikar.position.set(-2.35, DECK_Y + 0.012, 0.65);
  tikar.receiveShadow = true;
  group.add(tikar);

  // Runner mat in hallway
  const runner = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 2.9),
    new THREE.MeshStandardMaterial({ map: textures.puaKumbu, roughness: 0.95 }),
  );
  runner.rotation.x = -Math.PI * 0.5;
  runner.position.set(0.0, DECK_Y + 0.014, -3.75);
  group.add(runner);

  // Living room & hallway timber skirting boards + dado chair-rail molding (kept strictly off doorway arch!)
  for (const [tx, ty, tz, tw, td] of [
    [-3.52, DECK_Y + 0.08, -1.94, 3.92, 0.08],
    [-5.42, DECK_Y + 0.08, 0.5, 0.08, 4.9],
    [-3.52, DECK_Y + 1.02, -1.94, 3.92, 0.06],
    [-5.42, DECK_Y + 1.02, 0.5, 0.06, 4.9],
    [-1.44, DECK_Y + 0.08, -3.75, 0.08, 3.4],
    [1.44, DECK_Y + 0.08, -3.75, 0.08, 3.4],
  ] as Array<[number, number, number, number, number]>) {
    const molding = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.14, td), darkBeamMat);
    molding.position.set(tx, ty, tz);
    group.add(molding);
  }

  // Rattan Sofa (Kerusi Rotan)
  const sofa = buildRattanSofa(furnitureWoodMat, rattanMat, textures.batikCloth);
  sofa.position.set(-3.9, DECK_Y, 0.7);
  sofa.rotation.y = Math.PI * 0.5;
  group.add(sofa);
  addContactShadow(group, -3.9, DECK_Y + 0.01, 0.7, 1.3, 2.5, contactShadowMat);

  // Coffee Table + Crochet Runner + Multi-Tier Mangkuk Tingkat + Heritage Tin Biskut
  const cTable = buildCoffeeTable(furnitureWoodMat);
  cTable.position.set(-2.35, DECK_Y, 0.65);
  group.add(cTable);
  const runnerMat = new THREE.MeshStandardMaterial({ map: textures.curtainLace, roughness: 0.9, transparent: true, opacity: 0.85 });
  const cRunner = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.08), runnerMat);
  cRunner.rotation.x = -Math.PI * 0.5;
  cRunner.position.set(-2.35, DECK_Y + 0.484, 0.65);
  group.add(cRunner);

  // Authentic 3-tier stainless steel Mangkuk Tingkat (tiffin carrier with latch frame & arch handle)
  const tiffinGroup = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb8bcb2, roughness: 0.28, metalness: 0.82 });
  for (let tier = 0; tier < 3; tier++) {
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.086, 0.072, 14), steelMat);
    pan.position.y = tier * 0.078 + 0.036;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.089, 0.005, 6, 16), steelMat);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = tier * 0.078 + 0.072;
    tiffinGroup.add(pan, rim);
  }
  const lidDome = new THREE.Mesh(new THREE.SphereGeometry(0.084, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), steelMat);
  lidDome.position.y = 0.228;
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.26, 0.018), steelMat);
  strapL.position.set(-0.092, 0.13, 0);
  const strapR = strapL.clone();
  strapR.position.x = 0.092;
  const archHandle = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.007, 6, 12, Math.PI), steelMat);
  archHandle.position.set(0, 0.26, 0);
  tiffinGroup.add(lidDome, strapL, strapR, archHandle);
  tiffinGroup.position.set(-2.22, DECK_Y + 0.482, 0.48);
  tiffinGroup.userData.interact = { kind: 'prop', id: 'prop_tiffin' };
  group.add(tiffinGroup);
  movableProps.push({ mesh: tiffinGroup, homePos: { x: -2.22, y: DECK_Y + 0.482, z: 0.48 }, homeRotY: 0, id: 'prop_tiffin' });

  // Heritage Malaysian Tin Biskut with vintage label wrap & embossed lid rim
  const tinGroup = new THREE.Group();
  const tinLabelMat = new THREE.MeshStandardMaterial({ map: textures.biscuitTinLabel, roughness: 0.42, metalness: 0.45 });
  const tinBody = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.155, 16, 1, true), tinLabelMat);
  tinBody.position.y = 0.078;
  const tinLid = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.022, 16), steelMat);
  tinLid.position.y = 0.156;
  const tinBase = new THREE.Mesh(new THREE.CircleGeometry(0.095, 16), steelMat);
  tinBase.rotation.x = Math.PI * 0.5;
  tinGroup.add(tinBody, tinLid, tinBase);
  tinGroup.position.set(-2.48, DECK_Y + 0.482, 0.82);
  tinGroup.userData.interact = { kind: 'prop', id: 'prop_tin' };
  group.add(tinGroup);
  movableProps.push({ mesh: tinGroup, homePos: { x: -2.48, y: DECK_Y + 0.482, z: 0.82 }, homeRotY: 0, id: 'prop_tin' });

  // Vintage Wall Clock & Torn Kampung Paper Calendar in Living Room
  const clockGroup = new THREE.Group();
  clockGroup.position.set(-3.95, DECK_Y + 2.28, -1.9);
  const cRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 8, 20), darkBeamMat);
  const cFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.18, 20),
    new THREE.MeshStandardMaterial({ color: 0xbcbab0, roughness: 0.82 }),
  );
  cFace.position.z = 0.005;
  const handH = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.1, 0.008), darkBeamMat);
  handH.position.set(-0.02, 0.03, 0.012);
  handH.rotation.z = 0.85;
  const handM = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.14, 0.008), darkBeamMat);
  handM.position.set(0.03, 0.04, 0.014);
  handM.rotation.z = -0.62;
  clockGroup.add(cRim, cFace, handH, handM);
  group.add(clockGroup);

  const calHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.12, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x6e2f2a, roughness: 0.88 }),
  );
  calHeader.position.set(1.4, DECK_Y + 1.98, 2.02);
  calHeader.rotation.y = -Math.PI * 0.5;
  const calPages = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.24, 0.014),
    new THREE.MeshStandardMaterial({ color: 0xb9b8ac, roughness: 0.94 }),
  );
  calPages.position.set(1.4, DECK_Y + 1.81, 2.02);
  calPages.rotation.y = -Math.PI * 0.5;
  group.add(calHeader, calPages);

  // Display Cabinet (Almari) with visible ceramic teapots & cups behind glass panes
  const almari = buildAlmariCabinet(furnitureWoodMat);
  almari.position.set(-4.85, DECK_Y, -1.15);
  almari.rotation.y = Math.PI * 0.5;
  group.add(almari);
  addContactShadow(group, -4.85, DECK_Y + 0.01, -1.15, 0.9, 1.5, contactShadowMat);

  // Wall-mounted Nyiru (woven winnowing tray) in Living Room & Hallway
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
  nyiru1.position.set(-1.35, DECK_Y + 2.02, -1.88);
  group.add(nyiru1);
  const nyiru2 = nyiru1.clone();
  nyiru2.rotation.set(0, 0, Math.PI * 0.5);
  nyiru2.position.set(1.4, DECK_Y + 1.95, -4.95);
  group.add(nyiru2);

  // Old Framed Sabah Family Photograph (swaps to altered version during paranormal event!)
  const photoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.52), darkBeamMat);
  photoFrame.position.set(FAMILY_PHOTO_POS.x, FAMILY_PHOTO_POS.y, FAMILY_PHOTO_POS.z);
  const photoMat = new THREE.MeshStandardMaterial({ map: textures.familyPhotoNormal, roughness: 0.62 });
  const familyPhotoMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), photoMat);
  familyPhotoMesh.position.x = 0.036;
  familyPhotoMesh.rotation.y = Math.PI * 0.5;
  familyPhotoMesh.userData.interact = { kind: 'family_photo', id: 'family_photo' };
  photoFrame.add(familyPhotoMesh);
  group.add(photoFrame);

  // Hanging Hurricane Oil Lantern in Central Hallway
  const hangingLantern = new THREE.Group();
  hangingLantern.position.set(0.0, CEILING_Y - 0.15, -3.7);
  const lWire = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.35, 6), darkBeamMat);
  lWire.position.y = -0.68;
  const lBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.11, 0.34, 10),
    new THREE.MeshStandardMaterial({ color: 0x3b3832, metalness: 0.6, roughness: 0.5 }),
  );
  lBody.position.y = -1.45;
  const lGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.18, 10),
    new THREE.MeshStandardMaterial({ color: 0xd0d4b8, emissive: 0x775428, emissiveIntensity: 0.6, transparent: true, opacity: 0.72 }),
  );
  lGlass.position.y = -1.45;
  hangingLantern.add(lWire, lBody, lGlass);
  group.add(hangingLantern);

  // Main Bedroom bed + bolster + sheer mosquito net drape + vintage bedside box radio
  const mainBed = buildKampungBed(furnitureWoodMat, textures.batikCloth, true);
  mainBed.position.set(-3.9, DECK_Y, -4.45);
  group.add(mainBed);
  addContactShadow(group, -3.9, DECK_Y + 0.01, -4.45, 2.2, 1.8, contactShadowMat);

  const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.42), furnitureWoodMat);
  nightstand.position.set(-2.65, DECK_Y + 0.26, -5.05);
  const oldRadio = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.14), darkBeamMat);
  oldRadio.position.set(-2.65, DECK_Y + 0.6, -5.05);
  const oldRadioDial = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, 0.045),
    new THREE.MeshBasicMaterial({ color: 0x7b8570 }),
  );
  oldRadioDial.position.set(-2.65, DECK_Y + 0.62, -4.978);
  group.add(nightstand, oldRadio, oldRadioDial);

  // Secondary Bedroom bed + study table
  const secBed = buildKampungBed(furnitureWoodMat, textures.batikCloth, false);
  secBed.position.set(3.75, DECK_Y, 1.85);
  group.add(secBed);
  addContactShadow(group, 3.75, DECK_Y + 0.01, 1.85, 2.0, 1.6, contactShadowMat);

  // Interactive Hiding Wardrobes / Alcoves
  const hidingDoorPivots = new Map<string, THREE.Group>();
  for (const spot of HIDING_SPOTS) {
    const { container, doorPivot } = buildHidingWardrobe(spot, furnitureWoodMat, curtainMat);
    container.position.set(spot.pos.x, spot.pos.y, spot.pos.z);
    container.rotation.y = spot.facingYaw;
    group.add(container);
    hidingDoorPivots.set(spot.id, doorPivot);
  }

  // Kitchen Counter + Sink + Gas Stove + Green Malaysian LPG Cylinder (tong gas) + Round Table + Stools + Dish Rack
  const kCounter = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.88, 2.2), plasterMat);
  kCounter.position.set(-4.85, DECK_Y + 0.44, -7.25);
  kCounter.castShadow = true;
  group.add(kCounter);
  const enamelMat = new THREE.MeshStandardMaterial({ color: 0xc2c6bc, roughness: 0.35, metalness: 0.2 });
  for (let p = 0; p < 4; p++) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.018, 12), enamelMat);
    plate.rotation.z = Math.PI * 0.42;
    plate.position.set(-4.72, DECK_Y + 0.99, -6.58 - p * 0.07);
    group.add(plate);
  }

  const gasCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.56, 12),
    new THREE.MeshStandardMaterial({ color: 0x2c613d, roughness: 0.42, metalness: 0.35 }),
  );
  gasCylinder.position.set(-4.1, DECK_Y + 0.28, -7.95);
  group.add(gasCylinder);
  const kTable = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 14), furnitureWoodMat);
  kTable.position.set(-2.45, DECK_Y + 0.72, -7.2);
  const kLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.72, 8), darkBeamMat);
  kLeg.position.set(-2.45, DECK_Y + 0.36, -7.2);
  group.add(kTable, kLeg);

  // Two classic kampung wooden stools around kitchen table
  for (const [stx, stz] of [[-1.65, -7.15], [-3.22, -7.05]]) {
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.045, 10), furnitureWoodMat);
    seat.position.set(stx, DECK_Y + 0.46, stz);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.44, 6), darkBeamMat);
    base.position.set(stx, DECK_Y + 0.22, stz);
    group.add(seat, base);
  }

  const kettle = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x6c7d78, metalness: 0.55, roughness: 0.35 }),
  );
  kettle.position.set(-2.45, DECK_Y + 0.86, -7.12);
  kettle.userData.interact = { kind: 'prop', id: 'prop_kettle' };
  group.add(kettle);
  movableProps.push({ mesh: kettle, homePos: { x: -2.45, y: DECK_Y + 0.86, z: -7.12 }, homeRotY: 0, id: 'prop_kettle' });

  // Bathroom Kolam water basin + plastic dipper (gayung)
  const kolamWalls = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.88, 1.32), tileMat);
  kolamWalls.position.set(4.35, DECK_Y + 0.44, -7.55);
  const kolamWater = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 1.08),
    new THREE.MeshStandardMaterial({ color: 0x162b2c, roughness: 0.08, metalness: 0.75 }),
  );
  kolamWater.rotation.x = -Math.PI * 0.5;
  kolamWater.position.set(4.35, DECK_Y + 0.89, -7.55);
  const gayung = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.09, 0.16, 10),
    new THREE.MeshStandardMaterial({ color: 0x80352e, roughness: 0.45 }),
  );
  gayung.position.set(4.2, DECK_Y + 0.94, -7.35);
  group.add(kolamWalls, kolamWater, gayung);

  // Storage crates & rolled tikar
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x453928, roughness: 0.92 });
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.65, 0.74), crateMat);
  c1.position.set(4.2, DECK_Y + 0.325, -2.65);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.58), crateMat);
  c2.position.set(4.25, DECK_Y + 0.91, -2.65);
  c2.rotation.y = 0.32;
  group.add(c1, c2);

  // 11) Backyard Props (Clothesline + Old Village Well Perigi)
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.075, 2.25, 7);
  const pLeft = new THREE.Mesh(poleGeo, darkBeamMat);
  pLeft.position.set(-4.5, 1.12, -13.0);
  const pRight = new THREE.Mesh(poleGeo, darkBeamMat);
  pRight.position.set(-1.5, 1.12, -13.0);
  const clothesSheet = new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 1.25, 4, 4),
    new THREE.MeshStandardMaterial({ color: 0xbec0b4, side: THREE.DoubleSide, roughness: 0.92 }),
  );
  clothesSheet.position.set(-3.0, 1.52, -13.0);
  group.add(pLeft, pRight, clothesSheet);

  const wellRim = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.92, 0.92, 16, 1, true), concreteMat);
  wellRim.material.side = THREE.DoubleSide;
  wellRim.position.set(0, 0.46, -14.8);
  const wellWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.76, 14),
    new THREE.MeshBasicMaterial({ color: 0x05090a }),
  );
  wellWater.rotation.x = -Math.PI * 0.5;
  wellWater.position.set(0, 0.3, -14.8);
  group.add(wellRim, wellWater);

  // 12) Investigation Van / Safe Zone Staging Area
  const { vanGroup, vanMonitorCanvas, vanMonitorTex, vanTerminalMesh } = buildInvestigationVan(darkBeamMat, concreteMat);
  group.add(vanGroup);

  // Safe zone boundary chalk markers on muddy ground
  const markerMat = new THREE.MeshBasicMaterial({ color: 0x64705e, transparent: true, opacity: 0.48 });
  const zLine = new THREE.Mesh(new THREE.PlaneGeometry(SAFE_ZONE_BOUNDS.maxX - SAFE_ZONE_BOUNDS.minX, 0.08), markerMat);
  zLine.rotation.x = -Math.PI * 0.5;
  zLine.position.set(0, 0.025, SAFE_ZONE_BOUNDS.minZ);
  group.add(zLine);

  // 13) Subtle Interior Dust Motes / Fireflies
  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 220;
  const dPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const inside = i < 140;
    dPos[i * 3] = inside ? (Math.random() - 0.5) * 10 : (Math.random() - 0.5) * 28;
    dPos[i * 3 + 1] = inside ? DECK_Y + 0.3 + Math.random() * 2.8 : 0.6 + Math.random() * 3.8;
    dPos[i * 3 + 2] = inside ? -8.0 + Math.random() * 12.8 : -16 + Math.random() * 36;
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

  function syncLightVisuals(rt: RoomLightRuntime): void {
    const effectiveOn = rt.isOn && powerOnState;
    const mat = rt.bulbMesh.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = effectiveOn ? (rt.roomId === 'porch' ? 2.6 : 1.9) : 0.04;
    rt.halo.material.opacity = effectiveOn ? 0.45 : 0;
    if (rt.light) {
      rt.light.intensity = effectiveOn ? rt.baseIntensity : 0;
    }
    const pipMat = rt.switchPip.material as THREE.MeshBasicMaterial;
    pipMat.color.setHex(effectiveOn ? 0x6ea66e : 0x782e2e);
  }

  // Batch all static architecture, slats, beams, rafters, stairs, and props into minimal draw calls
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
    update: (time: number, dt: number, powerOn: boolean, isHunting: boolean) => {
      // Smoothly swing doors toward targetAngle
      for (const d of doors.values()) {
        if (Math.abs(d.currentAngle - d.targetAngle) > 0.002) {
          d.currentAngle += (d.targetAngle - d.currentAngle) * Math.min(1, dt * 6.5);
          d.pivot.rotation.y = d.currentAngle;
        }
      }

      // Rotating vintage ceiling fan
      if (ceilingFan && powerOn) {
        ceilingFan.rotation.y += dt * 3.1;
      }

      // Gently swaying hallway lantern, curtains, and backyard sheet
      hangingLantern.rotation.z = Math.sin(time * 0.9) * 0.045;
      hangingLantern.rotation.x = Math.cos(time * 0.7) * 0.025;
      clothesSheet.rotation.z = Math.sin(time * 1.1) * 0.06;
      for (let i = 0; i < curtainMeshes.length; i++) {
        curtainMeshes[i].rotation.x = Math.sin(time * 0.85 + i * 1.7) * 0.04;
      }

      // Flicker porch bulb subtly + stronger electrical flicker during hunts
      for (const rt of roomLights.values()) {
        if (!rt.isOn || !powerOn) continue;
        if (isHunting) {
          rt.flickerTimer -= dt;
          if (rt.flickerTimer <= 0) {
            rt.flickerTimer = 0.07 + Math.random() * 0.16;
            const on = Math.random() > 0.45;
            if (rt.light) rt.light.intensity = on ? rt.baseIntensity * (0.2 + Math.random() * 0.9) : 0.1;
            rt.halo.material.opacity = on ? 0.42 : 0.04;
          }
        } else if (rt.roomId === 'porch') {
          const fl = Math.sin(time * 23) * Math.sin(time * 7.3) > 0.88 ? 0.35 : 1.0;
          if (rt.light) rt.light.intensity = rt.baseIntensity * fl;
          rt.halo.material.opacity = 0.44 * fl;
        } else {
          if (rt.light) rt.light.intensity = rt.baseIntensity;
          rt.halo.material.opacity = 0.42;
        }
      }

      // Gentle upward drift on ambient dust motes
      dustPoints.rotation.y = Math.sin(time * 0.04) * 0.04;
    },
  };
}

function buildStairs(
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
  // BoxGeometry face vertex order: +X (0..3), -X (4..7), +Y (8..11), -Y (12..15), +Z (16..19), -Z (20..23)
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
  const makeWallGeo = (w: number, bh: number, d: number): THREE.BoxGeometry => {
    const geo = new THREE.BoxGeometry(w, bh, d);
    return seg.material === 'bamboo' ? scaleWallBoxUv(geo, w, bh, d, 2.2) : geo;
  };

  const wg = new THREE.Group();
  wg.position.set(seg.x1, seg.baseY, seg.z1);
  wg.rotation.y = -ang;

  const openings: Array<{ start: number; end: number; bottom: number; top: number; type: 'door' | 'window'; hasCurtain?: boolean }> = [];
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

    // Timber frame jambs
    const fLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, op.top - op.bottom, seg.thickness + 0.05), trimMat);
    fLeft.position.set(op.start, (op.bottom + op.top) * 0.5, 0);
    const fRight = fLeft.clone();
    fRight.position.x = op.end;
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(ow + 0.14, 0.08, seg.thickness + 0.06), trimMat);
    fTop.position.set(oc, op.top, 0);
    wg.add(fLeft, fRight, fTop);

    if (op.type === 'window') {
      // Authentic Malaysian louvered timber bars + sheer lace curtains
      const slatCount = Math.max(3, Math.floor((op.top - op.bottom) / 0.16));
      for (let s = 1; s < slatCount; s++) {
        const sy = op.bottom + (s / slatCount) * (op.top - op.bottom);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(ow - 0.08, 0.03, 0.14), trimMat);
        slat.position.set(oc, sy, 0);
        slat.rotation.x = 0.42;
        wg.add(slat);
      }
      const curtainL = new THREE.Mesh(new THREE.PlaneGeometry(ow * 0.46, op.top - op.bottom + 0.18), curtainMat);
      curtainL.position.set(op.start + ow * 0.22, (op.bottom + op.top) * 0.5 - 0.05, 0.11);
      const curtainR = curtainL.clone();
      curtainR.position.x = op.end - ow * 0.22;
      wg.add(curtainL, curtainR);
      curtainMeshes.push(curtainL, curtainR);
    } else if (op.hasCurtain) {
      // Iconic tattered translucent kitchen doorway veil!
      const veil = new THREE.Mesh(new THREE.PlaneGeometry(ow * 0.96, op.top - 0.05), curtainMat);
      veil.position.set(oc, op.top * 0.5, 0.03);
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

function buildRattanSofa(woodMat: THREE.Material, rattanMat: THREE.Material, batikTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const cushionMat = new THREE.MeshStandardMaterial({ map: batikTex, roughness: 0.9 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0x5c362c, roughness: 0.94 });

  // Four corner legs + raised apron base frame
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

  // Slatted timber/rattan backrest frame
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

  // Three segmented batik seat cushions + angled backrest pads + 2 throw pillows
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

  // Open timber armrests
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

  // Lower solid cabinet base + recessed upper display alcove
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

  // Vintage ceramic teapot & 2 teacups silhouetted inside upper display shelves
  const potBody = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), ceramicMat);
  potBody.scale.set(1.1, 0.82, 1.0);
  potBody.position.set(-0.22, 1.34, -0.02);
  const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.068, 8), ceramicMat);
  cup1.position.set(0.05, 1.3, 0.0);
  const cup2 = cup1.clone();
  cup2.position.set(0.22, 1.3, -0.04);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.09, 10), ceramicMat);
  bowl.position.set(0.02, 0.83, -0.02);

  // Subtle glass pane + timber center mullion + brass lower door pulls
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.04, 0.96),
    new THREE.MeshStandardMaterial({ color: 0x2a3b36, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.32 }),
  );
  glass.position.set(0, 1.28, 0.24);
  const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.98, 0.04), woodMat);
  mullion.position.set(0, 1.28, 0.245);
  const pullL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), brassMat);
  pullL.position.set(-0.08, 0.54, 0.285);
  const pullR = pullL.clone();
  pullR.position.x = 0.08;

  g.add(lower, upperBack, sideL, sideR, topCrown, shelfMid, potBody, cup1, cup2, bowl, glass, mullion, pullL, pullR);
  return g;
}

function buildKampungBed(woodMat: THREE.Material, batikTex: THREE.Texture, withNet: boolean): THREE.Group {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 1.95), woodMat);
  frame.position.y = 0.36;
  const mattress = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.18, 1.86),
    new THREE.MeshStandardMaterial({ map: batikTex, roughness: 0.94 }),
  );
  mattress.position.y = 0.56;
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.12, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x8f8e82, roughness: 0.95 }),
  );
  pillow.position.set(0, 0.68, -0.68);
  const bolster = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.72, 10),
    new THREE.MeshStandardMaterial({ color: 0x767568, roughness: 0.92 }),
  );
  bolster.rotation.x = Math.PI * 0.5;
  bolster.position.set(-0.28, 0.68, 0.05);
  g.add(frame, mattress, pillow, bolster);

  if (withNet) {
    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.92, 2.2, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xc2c5ba, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    );
    net.position.set(0, 1.85, -0.15);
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
  frontPanel.userData.interact = { kind: 'hiding_spot', id: spot.id };
  back.userData.interact = { kind: 'hiding_spot', id: spot.id };
  doorPivot.add(frontPanel);
  g.add(doorPivot);
  return { container: g, doorPivot };
}

function buildInvestigationVan(darkMat: THREE.Material, concreteMat: THREE.Material): {
  vanGroup: THREE.Group;
  vanMonitorCanvas: HTMLCanvasElement;
  vanMonitorTex: THREE.CanvasTexture;
  vanTerminalMesh: THREE.Mesh;
} {
  const vanGroup = new THREE.Group();
  vanGroup.name = 'investigation_van';
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xbcc0b7, roughness: 0.48, metalness: 0.25 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x18221b, roughness: 0.65 });

  // Lower floor bed
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.25, 5.2), darkMat);
  bed.position.set(0, 0.35, 19.2);
  vanGroup.add(bed);

  // Side walls (rear facing house at z=16.6 is OPEN so player walks right in!)
  const wL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.95, 5.2), bodyMat);
  wL.position.set(-1.12, 1.45, 19.2);
  const wR = wL.clone();
  wR.position.x = 1.12;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 5.25), bodyMat);
  roof.position.set(0, 2.45, 19.2);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.32, 1.95, 1.85), bodyMat);
  cab.position.set(0, 1.45, 21.05);
  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 5.22), stripeMat);
  stripeL.position.set(-1.12, 1.18, 19.2);
  const stripeR = stripeL.clone();
  stripeR.position.x = 1.12;
  vanGroup.add(wL, wR, roof, cab, stripeL, stripeR);

  // Tires
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14);
  tireGeo.rotateZ(Math.PI * 0.5);
  for (const tx of [-1.18, 1.18]) {
    for (const tz of [17.7, 20.6]) {
      const tire = new THREE.Mesh(tireGeo, darkMat);
      tire.position.set(tx, 0.36, tz);
      vanGroup.add(tire);
    }
  }

  // Open rear doors
  const doorL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.8, 0.08), bodyMat);
  doorL.position.set(-1.35, 1.42, 16.25);
  doorL.rotation.y = Math.PI * 0.38;
  const doorR = doorL.clone();
  doorR.position.x = 1.35;
  doorR.rotation.y = -Math.PI * 0.38;
  vanGroup.add(doorL, doorR);

  // Diegetic Safe-Zone Terminal Monitor inside rear tailgate
  const vanMonitorCanvas = document.createElement('canvas');
  vanMonitorCanvas.width = 512;
  vanMonitorCanvas.height = 256;
  const vanMonitorTex = new THREE.CanvasTexture(vanMonitorCanvas);
  vanMonitorTex.colorSpace = THREE.SRGBColorSpace;
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.72), concreteMat);
  desk.position.set(0, 0.92, 17.5);
  const vanTerminalMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.55, 0.06),
    new THREE.MeshBasicMaterial({ map: vanMonitorTex }),
  );
  vanTerminalMesh.position.set(VAN_TERMINAL_POS.x, VAN_TERMINAL_POS.y + 0.16, VAN_TERMINAL_POS.z + 1.05);
  vanTerminalMesh.rotation.y = Math.PI;
  vanTerminalMesh.userData.interact = { kind: 'van_terminal', id: 'van_terminal' };
  vanGroup.add(desk, vanTerminalMesh);

  // Warm work light inside van + exterior floodlight illuminating yard path
  const vanLight = new THREE.PointLight(0xd9e8da, 9.5, 11, 1.6);
  vanLight.position.set(0, 2.15, 17.4);
  vanGroup.add(vanLight);

  const tripodLamp = new THREE.PointLight(0xbcd0cc, 8.5, 16, 1.7);
  tripodLamp.position.set(4.6, 2.3, 12.8);
  const tripodPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.2, 6), darkMat);
  tripodPole.position.set(4.6, 1.1, 12.8);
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
