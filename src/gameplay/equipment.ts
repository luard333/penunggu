import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import { batchStaticMeshes } from '../graphics/batcher';
import type { EquipmentId, QualityPreset, Vec3 } from '../core/types';
import type { PhysicsWorld } from '../physics/physicsWorld';

export interface DroppedToolEntry {
  id: EquipmentId;
  mesh: THREE.Group;
  isOn: boolean;
}

/**
 * Generates a crisp procedural diamond-knurl bump texture for anodized metal grips.
 */
function createKnurlTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#484848';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ececec';
  ctx.lineWidth = 2.2;
  for (let i = -128; i < 256; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 2.2);
  return tex;
}

/**
 * Soft radial optical glare sprite texture used inside the recessed flashlight reflector lens.
 */
function createLensGlareTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(255,248,224,0.95)');
  g.addColorStop(0.22, 'rgba(255,232,190,0.62)');
  g.addColorStop(0.55, 'rgba(205,220,214,0.22)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a custom GLSL soft-edged volumetric beam shader with smooth Fresnel silhouette
 * fade and axial falloff so NO diagonal polygon edges are ever visible.
 */
function createSoftBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xdbe3d8) },
      uIntensity: { value: 0.14 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // vUv.y = 0 at lens head, 1 at far end
        float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float radialFade = pow(ndotv, 2.75);
        float nearFade = smoothstep(0.0, 0.16, vUv.y);
        float distFade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.9);
        float dust = 0.88 + 0.12 * sin(vUv.y * 18.0 - uTime * 1.1 + vUv.x * 12.56);
        float alpha = radialFade * nearFade * distFade * dust * uIntensity;
        if (alpha < 0.001) discard;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}

/**
 * Builds a contoured matte-dark gloved hand + sleeve cuff gripping a compact handheld tool
 * cleanly without obstructing screens or looking like boxy capsules (batched to 1-2 DC).
 */
function buildGlovedGrip(side: 'left' | 'right', palmWidth = 0.044): THREE.Group {
  const g = new THREE.Group();
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x151816,
    roughness: 0.92,
    metalness: 0.05,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0x1d231f,
    roughness: 0.96,
    metalness: 0.02,
  });
  const dir = side === 'left' ? -1 : 1;

  if (side === 'left') {
    // Sculpted palm cupping lower side of cylindrical flashlight barrel
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), gloveMat);
    palm.scale.set(0.88, 0.72, 1.24);
    palm.position.set(-0.015, -0.016, 0.012);
    g.add(palm);

    // Subtle knuckle ridge along inner curve
    const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.052, 8), gloveMat);
    knuckle.rotation.x = Math.PI * 0.5;
    knuckle.position.set(-0.022, -0.004, 0.005);
    g.add(knuckle);

    // Four anatomically staggered tapered fingers wrapping softly around barrel underside
    const fingerZ = [-0.018, -0.005, 0.008, 0.02];
    const fingerScale = [0.96, 1.04, 0.98, 0.84];
    for (let i = 0; i < 4; i++) {
      const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0074, 0.026 * fingerScale[i], 8), gloveMat);
      fBase.rotation.z = -Math.PI * 0.42;
      fBase.rotation.y = 0.14;
      fBase.position.set(-0.005, -0.014, fingerZ[i]);
      const fTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0062, 0.018 * fingerScale[i], 8), gloveMat);
      fTip.rotation.z = -Math.PI * 0.08;
      fTip.position.set(0.011, -0.008, fingerZ[i]);
      g.add(fBase, fTip);
    }

    // Contoured thumb angled cleanly toward side rubber power switch
    const thumbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0082, 0.024, 8), gloveMat);
    thumbBase.rotation.x = Math.PI * 0.46;
    thumbBase.rotation.z = 0.42;
    thumbBase.position.set(-0.018, 0.01, 0.014);
    const thumbTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0054, 0.0064, 0.018, 8), gloveMat);
    thumbTip.rotation.x = Math.PI * 0.48;
    thumbTip.rotation.z = 0.18;
    thumbTip.position.set(-0.012, 0.015, -0.008);
    g.add(thumbBase, thumbTip);

    // Tapered wrist + subtle ribbed fabric cuff hem exiting bottom-left cleanly
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.026, 0.11, 12), gloveMat);
    wrist.rotation.x = Math.PI * 0.44;
    wrist.rotation.z = -0.18;
    wrist.position.set(-0.026, -0.056, 0.068);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.06, 12), cuffMat);
    cuff.rotation.x = Math.PI * 0.44;
    cuff.rotation.z = -0.18;
    cuff.position.set(-0.038, -0.072, 0.125);
    g.add(wrist, cuff);
  } else {
    // Clean low right-hand grip positioned safely below EMF/Thermo/Radio displays
    const palm = new THREE.Mesh(new THREE.SphereGeometry(palmWidth * 0.56, 10, 8), gloveMat);
    palm.scale.set(1.0, 0.78, 1.05);
    palm.position.set(dir * 0.014, -0.048, 0.008);
    g.add(palm);

    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0074, 0.026, 8), gloveMat);
      f.rotation.z = dir * (Math.PI * 0.46);
      f.position.set(-dir * 0.006, -0.038 + i * 0.011, -0.012 + i * 0.012);
      g.add(f);
    }

    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0076, 0.024, 8), gloveMat);
    thumb.rotation.x = Math.PI * 0.44;
    thumb.rotation.z = -dir * 0.32;
    thumb.position.set(dir * 0.02, -0.028, -0.004);
    g.add(thumb);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.027, 0.12, 10), gloveMat);
    wrist.rotation.x = Math.PI * 0.42;
    wrist.rotation.z = dir * 0.16;
    wrist.position.set(dir * 0.022, -0.095, 0.062);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.033, 0.055, 10), cuffMat);
    cuff.rotation.x = Math.PI * 0.42;
    cuff.rotation.z = dir * 0.16;
    cuff.position.set(dir * 0.03, -0.118, 0.115);
    g.add(wrist, cuff);
  }

  batchStaticMeshes(g, []);
  return g;
}

/**
 * Refined compact real-world tactical LED flashlight (~15.8 cm total length, 2.8 cm barrel, 3.6 cm head).
 * Features diamond-knurled anodized barrel, heat-sink cooling fins, crenelated bezel wear edge,
 * bright concave chrome reflector, glowing LED die, anti-reflective glass lens, side switch, and lanyard loop.
 */
export function buildCompactFlashlightMesh(
  knurlTex: THREE.Texture,
  lensGlareTex: THREE.Texture,
): {
  group: THREE.Group;
  ledEmitter: THREE.Mesh;
  lensGlow: THREE.Mesh;
  powerBtn: THREE.Mesh;
} {
  const g = new THREE.Group();
  g.name = 'compact_tactical_flashlight';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f1e,
    roughness: 0.44,
    metalness: 0.78,
    bumpMap: knurlTex,
    bumpScale: 0.0022,
  });
  const smoothMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262c2a,
    roughness: 0.28,
    metalness: 0.88,
  });
  const wearEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x5c635f,
    roughness: 0.32,
    metalness: 0.92,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x0e100f,
    roughness: 0.95,
    metalness: 0.05,
  });

  // Main knurled barrel (8.8 cm long, 2.8 cm diameter)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.0138, 0.088, 20), bodyMat);
  barrel.rotation.x = Math.PI * 0.5;
  barrel.position.z = 0.012;
  g.add(barrel);

  // Subtle grip collar bands for tactile silhouette
  for (const bz of [0.044, -0.016]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.0142, 0.0009, 6, 20), smoothMetalMat);
    band.position.z = bz;
    g.add(band);
  }

  // Tailcap end + rubber boot + small lanyard eyelet
  const tailcap = new THREE.Mesh(new THREE.CylinderGeometry(0.0148, 0.0142, 0.022, 20), smoothMetalMat);
  tailcap.rotation.x = Math.PI * 0.5;
  tailcap.position.z = 0.066;
  const tailRing = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0012, 6, 20), wearEdgeMat);
  tailRing.position.z = 0.076;
  const tailBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.0076, 0.006, 12), rubberMat);
  tailBoot.rotation.x = Math.PI * 0.5;
  tailBoot.position.z = 0.078;
  const lanyardLoop = new THREE.Mesh(new THREE.TorusGeometry(0.0042, 0.001, 6, 12), wearEdgeMat);
  lanyardLoop.position.set(0.0135, -0.004, 0.077);
  lanyardLoop.rotation.y = Math.PI * 0.5;
  g.add(tailcap, tailRing, tailBoot, lanyardLoop);

  // Heat-sink neck collar (3 thin machined cooling fins transitioning 2.8 cm -> 3.6 cm)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.0166, 0.0145, 0.02, 20), smoothMetalMat);
  neck.rotation.x = Math.PI * 0.5;
  neck.position.z = -0.042;
  g.add(neck);
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(new THREE.TorusGeometry(0.0169, 0.0014, 6, 22), wearEdgeMat);
    fin.position.z = -0.034 - i * 0.0062;
    g.add(fin);
  }

  // Head assembly (3.6 cm diameter, 2.8 cm long, open front cavity so optics are visible!)
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0182, 0.0166, 0.028, 22, 1, true), smoothMetalMat);
  head.rotation.x = Math.PI * 0.5;
  head.position.z = -0.065;
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.0182, 0.0016, 8, 22), wearEdgeMat);
  bezel.position.z = -0.0785;
  g.add(head, bezel);

  // Concave metallic chrome reflector cone (inner face catches light brightly even in shadow!)
  const reflector = new THREE.Mesh(
    new THREE.ConeGeometry(0.0164, 0.019, 22, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xe6ece8,
      emissive: 0x3b352a,
      emissiveIntensity: 0.72,
      metalness: 0.96,
      roughness: 0.08,
      side: THREE.BackSide,
    }),
  );
  reflector.rotation.x = Math.PI * 0.5;
  reflector.position.z = -0.068;

  // Bright LED emitter die & phosphor dome inside reflector apex
  const ledDieBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0065, 0.007, 0.002, 12),
    new THREE.MeshStandardMaterial({ color: 0xdbd8cc, metalness: 0.5, roughness: 0.25 }),
  );
  ledDieBack.rotation.x = Math.PI * 0.5;
  ledDieBack.position.z = -0.059;

  const ledEmitter = new THREE.Mesh(
    new THREE.BoxGeometry(0.0056, 0.0056, 0.0022),
    new THREE.MeshBasicMaterial({ color: 0xfff7e2 }),
  );
  ledEmitter.position.z = -0.06;

  // Subtle additive lens reflection glow disc right behind glass lens
  const lensGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.0156, 20),
    new THREE.MeshBasicMaterial({
      map: lensGlareTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  lensGlow.position.z = -0.0762;
  lensGlow.rotation.y = Math.PI;

  // Anti-reflective front glass lens disc
  const lensGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.0168, 22),
    new THREE.MeshStandardMaterial({
      color: 0xdceef0,
      transparent: true,
      opacity: 0.22,
      roughness: 0.04,
      metalness: 0.28,
      depthWrite: false,
    }),
  );
  lensGlass.position.z = -0.0772;
  lensGlass.rotation.y = Math.PI;
  g.add(reflector, ledDieBack, ledEmitter, lensGlow, lensGlass);

  // Tactile side rubber power button + metal collar
  const btnHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.0054, 0.006, 0.004, 12), smoothMetalMat);
  btnHousing.position.set(0, 0.0166, -0.033);
  const powerBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.004, 0.0044, 12), rubberMat);
  powerBtn.position.set(0, 0.0185, -0.033);
  g.add(btnHousing, powerBtn);

  // Batch static metallic body parts while preserving animated/transparent optical pieces
  batchStaticMeshes(g, [ledEmitter, ledDieBack, lensGlow, powerBtn, reflector, lensGlass]);

  // Total length from lanyard/tailBoot (z = +0.081) to bezel (z = -0.079) = 0.160m (~16 cm!)
  return { group: g, ledEmitter, lensGlow, powerBtn };
}

export class EquipmentManager {
  readonly viewModelRoot = new THREE.Group();
  readonly flashlightSpot: THREE.SpotLight;
  readonly flashlightSpill: THREE.SpotLight;
  readonly flashlightTarget = new THREE.Object3D();
  readonly flashlightCone: THREE.Mesh;
  private beamMat: THREE.ShaderMaterial;

  flashlightOn = true;
  activeSlot: EquipmentId | null = 'emf_reader';
  ownedSlots: EquipmentId[] = ['emf_reader', 'thermometer', 'spirit_radio'];
  droppedTools = new Map<EquipmentId, DroppedToolEntry>();

  radioOn = false;
  radioSweepRatio = 0.2;
  private emfBeepCooldown = 0;

  private knurlTex: THREE.CanvasTexture;
  private lensGlareTex: THREE.CanvasTexture;
  private flashlightPivot: THREE.Group;
  private flashlightLed: THREE.Mesh;
  private flashlightLensGlow: THREE.Mesh;
  private flashlightBtn: THREE.Mesh;
  private flashlightClickAnim = 0;

  private emfMesh: THREE.Group;
  private emfLeds: THREE.Mesh[] = [];
  private emfCanvas: HTMLCanvasElement;
  private emfTex: THREE.CanvasTexture;

  private thermoMesh: THREE.Group;
  private thermoCanvas: HTMLCanvasElement;
  private thermoTex: THREE.CanvasTexture;

  private radioMesh: THREE.Group;
  private radioCanvas: HTMLCanvasElement;
  private radioTex: THREE.CanvasTexture;
  private radioLed: THREE.Mesh;
  private radioKnob: THREE.Mesh;

  private swayX = 0;
  private swayY = 0;
  private lookRoll = 0;
  private equipAnim = 1;
  private currentPullback = 0;
  private lcdTimer = 0;
  private lastEmfKey = '';
  private lastThermoKey = '';
  private lastRadioKey = '';
  private scene: THREE.Scene;
  private qualityPreset: QualityPreset = 'medium';

  // Studio inspection prop (used strictly in QA close-up screenshot)
  private closeupStage: THREE.Group | null = null;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    camera.add(this.viewModelRoot);

    this.knurlTex = createKnurlTexture();
    this.lensGlareTex = createLensGlareTexture();

    // Primary LED flashlight spotlight placed ahead of bezel so gloved hand stays natural and dark
    this.flashlightSpot = new THREE.SpotLight(0xfff4df, 28, 25, Math.PI * 0.2, 0.72, 1.35);
    this.flashlightSpot.position.set(-0.2, -0.15, -0.44);
    this.flashlightSpot.castShadow = false;
    this.flashlightSpot.shadow.mapSize.set(1024, 1024);
    this.flashlightSpot.shadow.bias = -0.0006;

    // Optional wide outer spill light (active on HIGH/ULTRA only to halve fragment load on Low/Medium/Mobile!)
    this.flashlightSpill = new THREE.SpotLight(0xdce6e0, 8.0, 13.5, Math.PI * 0.36, 0.94, 1.65);
    this.flashlightSpill.position.set(-0.2, -0.15, -0.44);
    this.flashlightSpill.castShadow = false;
    this.flashlightSpill.visible = false;

    this.flashlightTarget.position.set(-0.04, -0.04, -5.5);
    camera.add(this.flashlightSpot, this.flashlightSpill, this.flashlightTarget);
    this.flashlightSpot.target = this.flashlightTarget;
    this.flashlightSpill.target = this.flashlightTarget;

    // Soft GLSL volumetric beam shader aligned precisely to bezel (zero geometric diagonal edges!)
    const beamGeo = new THREE.CylinderGeometry(0.62, 0.022, 4.4, 28, 10, true);
    beamGeo.rotateX(-Math.PI * 0.5);
    beamGeo.translate(0, 0, -2.2);
    this.beamMat = createSoftBeamMaterial();
    this.flashlightCone = new THREE.Mesh(beamGeo, this.beamMat);
    this.flashlightCone.position.set(-0.215, -0.172, -0.39);
    this.flashlightCone.rotation.set(0.05, -0.14, 0);
    this.viewModelRoot.add(this.flashlightCone);

    // Build Compact Tactical Flashlight + Anatomically Refined Gloved Left Hand
    this.flashlightPivot = new THREE.Group();
    const flBuilt = buildCompactFlashlightMesh(this.knurlTex, this.lensGlareTex);
    this.flashlightLed = flBuilt.ledEmitter;
    this.flashlightLensGlow = flBuilt.lensGlow;
    this.flashlightBtn = flBuilt.powerBtn;
    const leftHand = buildGlovedGrip('left', 0.042);
    this.flashlightPivot.add(flBuilt.group, leftHand);
    this.flashlightPivot.position.set(-0.215, -0.175, -0.31);
    this.flashlightPivot.rotation.set(0.06, -0.18, 0.08);
    this.viewModelRoot.add(this.flashlightPivot);

    // Build Compact Right-Hand EMF Reader (~13.5 cm tall)
    const emfBuilt = this.buildEmfModel();
    this.emfMesh = emfBuilt.group;
    this.emfLeds = emfBuilt.leds;
    this.emfCanvas = emfBuilt.canvas;
    this.emfTex = emfBuilt.tex;
    this.emfMesh.add(buildGlovedGrip('right', 0.046));
    this.emfMesh.position.set(0.225, -0.165, -0.33);
    this.emfMesh.rotation.set(0.14, -0.32, -0.05);
    this.viewModelRoot.add(this.emfMesh);

    // Build Compact Right-Hand Digital IR Thermometer (~12 cm tall)
    const thermoBuilt = this.buildThermoModel();
    this.thermoMesh = thermoBuilt.group;
    this.thermoCanvas = thermoBuilt.canvas;
    this.thermoTex = thermoBuilt.tex;
    const tHand = buildGlovedGrip('right', 0.042);
    tHand.position.set(0, -0.032, 0.015);
    this.thermoMesh.add(tHand);
    this.thermoMesh.position.set(0.22, -0.16, -0.32);
    this.thermoMesh.rotation.set(0.1, -0.28, -0.04);
    this.viewModelRoot.add(this.thermoMesh);

    // Build Compact Right-Hand Spirit Radio (~12.8 cm tall)
    const radioBuilt = this.buildRadioModel();
    this.radioMesh = radioBuilt.group;
    this.radioCanvas = radioBuilt.canvas;
    this.radioTex = radioBuilt.tex;
    this.radioLed = radioBuilt.led;
    this.radioKnob = radioBuilt.knob;
    this.radioMesh.add(buildGlovedGrip('right', 0.048));
    this.radioMesh.position.set(0.225, -0.165, -0.33);
    this.radioMesh.rotation.set(0.12, -0.28, -0.04);
    this.viewModelRoot.add(this.radioMesh);

    this.drawEmfLcd(0, 0);
    this.drawThermoLcd(26.5, false);
    this.drawRadioLcd(false, false);
    this.syncVisibility();
  }

  reset(): void {
    this.flashlightOn = true;
    this.radioOn = false;
    this.activeSlot = 'emf_reader';
    this.ownedSlots = ['emf_reader', 'thermometer', 'spirit_radio'];
    this.lastEmfKey = '';
    this.lastThermoKey = '';
    this.lastRadioKey = '';
    for (const d of this.droppedTools.values()) {
      this.scene.remove(d.mesh);
    }
    this.droppedTools.clear();
    this.syncVisibility();
  }

  setOwnedSlots(slots: EquipmentId[]): void {
    this.ownedSlots = [...slots];
    if (!this.activeSlot || !this.ownedSlots.includes(this.activeSlot)) {
      this.activeSlot = this.ownedSlots[0] ?? null;
    }
    if (!this.ownedSlots.includes('spirit_radio')) {
      this.radioOn = false;
    }
    this.syncVisibility();
  }

  applyGraphicsSettings(quality: QualityPreset, shadowQuality: QualityPreset): void {
    this.qualityPreset = quality;
    const highTier = quality === 'high' || quality === 'ultra';
    const highShadow = shadowQuality === 'high' || shadowQuality === 'ultra';
    this.flashlightSpot.castShadow = highShadow;
    this.flashlightSpot.angle = highTier ? Math.PI * 0.17 : Math.PI * 0.22;
    this.flashlightSpot.penumbra = highTier ? 0.56 : 0.82;
    this.flashlightSpill.visible = this.flashlightOn && highTier && this.viewModelRoot.visible;
    this.flashlightCone.visible = this.flashlightOn && quality !== 'mobile_perf' && quality !== 'low' && this.viewModelRoot.visible;
  }

  setHidden(hidden: boolean): void {
    const highTier = this.qualityPreset === 'high' || this.qualityPreset === 'ultra';
    this.viewModelRoot.visible = !hidden;
    this.flashlightSpot.visible = !hidden && this.flashlightOn;
    this.flashlightSpill.visible = !hidden && this.flashlightOn && highTier;
    this.flashlightCone.visible = !hidden && this.flashlightOn && this.qualityPreset !== 'mobile_perf' && this.qualityPreset !== 'low';
  }

  toggleFlashlight(): void {
    this.flashlightOn = !this.flashlightOn;
    this.flashlightClickAnim = 1.0;
    const ledMat = this.flashlightLed.material as THREE.MeshBasicMaterial;
    ledMat.color.setHex(this.flashlightOn ? 0xfff7e2 : 0x3b3e38);
    (this.flashlightLensGlow.material as THREE.MeshBasicMaterial).opacity = this.flashlightOn ? 0.58 : 0.0;
  }

  selectSlot(slotIndex: 0 | 1 | 2): boolean {
    const order: EquipmentId[] = ['emf_reader', 'thermometer', 'spirit_radio'];
    const id = order[slotIndex];
    if (!this.ownedSlots.includes(id)) return false;
    if (this.activeSlot !== id) {
      this.activeSlot = id;
      this.equipAnim = 0;
      this.lastEmfKey = '';
      this.lastThermoKey = '';
      this.lastRadioKey = '';
      this.syncVisibility();
    }
    return true;
  }

  useActiveTool(): 'radio_toggled' | 'none' {
    if (this.activeSlot === 'spirit_radio') {
      this.radioOn = !this.radioOn;
      this.lastRadioKey = '';
      return 'radio_toggled';
    }
    return 'none';
  }

  dropActiveTool(playerPos: Vec3, forward: THREE.Vector3, physics: PhysicsWorld): EquipmentId | null {
    const id = this.activeSlot;
    if (!id) return null;
    this.ownedSlots = this.ownedSlots.filter((s) => s !== id);
    this.activeSlot = this.ownedSlots[0] ?? null;
    this.syncVisibility();

    const dropPos: Vec3 = {
      x: playerPos.x + forward.x * 0.62,
      y: playerPos.y + 1.25,
      z: playerPos.z + forward.z * 0.62,
    };
    const worldMesh =
      id === 'emf_reader'
        ? this.buildEmfModel().group
        : id === 'thermometer'
          ? this.buildThermoModel().group
          : this.buildRadioModel().group;
    worldMesh.traverse((obj) => {
      obj.userData.interact = { kind: 'dropped_tool', id };
    });
    worldMesh.position.set(dropPos.x, dropPos.y, dropPos.z);
    this.scene.add(worldMesh);
    physics.spawnDroppedToolBody(id, dropPos, { x: forward.x * 1.4, y: 0.35, z: forward.z * 1.4 });
    this.droppedTools.set(id, { id, mesh: worldMesh, isOn: id === 'spirit_radio' ? this.radioOn : true });
    return id;
  }

  pickupTool(id: EquipmentId, physics: PhysicsWorld): void {
    const entry = this.droppedTools.get(id);
    if (!entry) return;
    this.scene.remove(entry.mesh);
    physics.removeDroppedToolBody(id);
    this.droppedTools.delete(id);
    if (!this.ownedSlots.includes(id)) {
      this.ownedSlots.push(id);
    }
    this.activeSlot = id;
    this.equipAnim = 0;
    this.syncVisibility();
  }

  addLookSway(dx: number, dy: number): void {
    this.swayX = clamp(this.swayX - dx * 0.00038, -0.032, 0.032);
    this.swayY = clamp(this.swayY + dy * 0.0003, -0.024, 0.024);
    this.lookRoll = clamp(this.lookRoll - dx * 0.0009, -0.06, 0.06);
  }

  private syncVisibility(): void {
    this.emfMesh.visible = this.activeSlot === 'emf_reader';
    this.thermoMesh.visible = this.activeSlot === 'thermometer';
    this.radioMesh.visible = this.activeSlot === 'spirit_radio';
  }

  /**
   * Studio inspection stage oriented so lens glass, chrome reflector, glowing LED die,
   * cooling fins, knurled barrel, side switch, and lanyard loop read crisply.
   */
  showFlashlightCloseup(show: boolean, cameraPos: THREE.Vector3, forward: THREE.Vector3): void {
    if (!show) {
      if (this.closeupStage) {
        this.scene.remove(this.closeupStage);
        this.closeupStage = null;
      }
      return;
    }
    if (this.closeupStage) this.scene.remove(this.closeupStage);
    const stage = new THREE.Group();
    const fl = buildCompactFlashlightMesh(this.knurlTex, this.lensGlareTex);
    fl.group.scale.setScalar(2.65);
    // Rotate lens (-Z) toward camera (+Z in stage local frame) at flattering 3/4 optical showcase angle
    fl.group.rotation.set(0.22, Math.PI - 0.56, -0.1);
    stage.add(fl.group);

    // Full-frame matte studio backdrop tucked tightly behind flashlight (zero leaking walls)
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(5.0, 3.5),
      new THREE.MeshBasicMaterial({ color: 0x090c0b }),
    );
    backdrop.position.set(0, 0, -0.34);
    stage.add(backdrop);

    // Three-point studio lighting emphasizing anodized barrel, knurling & chrome reflector
    const key = new THREE.DirectionalLight(0xf6faf5, 4.0);
    key.position.set(1.2, 1.3, 1.8);
    const rim = new THREE.DirectionalLight(0x94c2c8, 3.2);
    rim.position.set(-1.6, 0.9, -0.4);
    const lensFill = new THREE.PointLight(0xffe6bd, 5.2, 4);
    lensFill.position.set(0.35, 0.2, 0.8);
    const underFill = new THREE.PointLight(0x889a96, 2.2, 3);
    underFill.position.set(-0.4, -0.5, 0.8);
    stage.add(key, rim, lensFill, underFill);

    stage.position.copy(cameraPos).addScaledVector(forward, 0.65);
    stage.lookAt(cameraPos);
    this.scene.add(stage);
    this.closeupStage = stage;
  }

  /** Pure simulation update (fixed-timestep safe): radio sweep & EMF beep cadence. */
  stepLogic(
    dt: number,
    readings: { emfLevel: number; playEmfBeep: (level: number) => void },
    inMenu: boolean,
  ): void {
    if (this.radioOn) {
      this.radioSweepRatio = (this.radioSweepRatio + dt * 0.85) % 1;
    }
    if (this.activeSlot === 'emf_reader' && readings.emfLevel >= 2 && !inMenu) {
      this.emfBeepCooldown -= dt;
      if (this.emfBeepCooldown <= 0) {
        this.emfBeepCooldown = clamp(0.9 - readings.emfLevel * 0.14, 0.16, 0.8);
        readings.playEmfBeep(readings.emfLevel);
      }
    }
  }

  /** Visual animation & throttled active-only LCD texture upload (called ONCE per rendered frame). */
  updateVisuals(
    dt: number,
    time: number,
    physics: PhysicsWorld,
    readings: {
      emfLevel: number;
      tempC: number;
      radioResponseActive: boolean;
      isHunting: boolean;
      isCrouching: boolean;
      isSprinting: boolean;
      isMoving: boolean;
      wallPullback: number;
    },
    inMenu: boolean,
  ): void {
    this.setHidden(inMenu);
    if (inMenu) return;

    this.beamMat.uniforms.uTime.value = time;
    if (this.flashlightOn) {
      if (readings.isHunting) {
        const fl = Math.sin(time * 38) * Math.cos(time * 17) > 0.35 ? 1 : 0.14;
        this.flashlightSpot.intensity = 28 * fl;
        this.flashlightSpill.intensity = 8.0 * fl;
        this.beamMat.uniforms.uIntensity.value = 0.14 * fl;
        (this.flashlightLensGlow.material as THREE.MeshBasicMaterial).opacity = 0.58 * fl;
      } else {
        this.flashlightSpot.intensity = 28;
        this.flashlightSpill.intensity = 8.0;
        this.beamMat.uniforms.uIntensity.value = 0.14;
        (this.flashlightLensGlow.material as THREE.MeshBasicMaterial).opacity = 0.58;
      }
    }

    this.swayX = damp(this.swayX, 0, 8.5, dt);
    this.swayY = damp(this.swayY, 0, 8.5, dt);
    this.lookRoll = damp(this.lookRoll, 0, 7.5, dt);
    this.equipAnim = damp(this.equipAnim, 1, 8.2, dt);
    this.flashlightClickAnim = Math.max(0, this.flashlightClickAnim - dt * 5.2);
    this.currentPullback = damp(this.currentPullback, readings.wallPullback, 12, dt);

    // Organic figure-8 breathing sway + walk/sprint stride dip & roll
    const breathX = Math.sin(time * 0.95) * 0.0022;
    const breathY = Math.sin(time * 1.9) * 0.0026;
    const strideFreq = readings.isSprinting ? 11.0 : readings.isCrouching ? 4.8 : 7.2;
    const strideAmp = readings.isMoving ? (readings.isSprinting ? 0.011 : readings.isCrouching ? 0.003 : 0.0055) : 0;
    const walkX = Math.cos(time * strideFreq * 0.5) * strideAmp;
    const walkY = Math.abs(Math.sin(time * strideFreq * 0.5)) * -strideAmp * 0.9;
    const sprintTilt = readings.isSprinting ? 0.16 : 0;
    const crouchDrop = readings.isCrouching ? -0.014 : 0;

    // Smooth holster arc when changing slots 1-3
    const easeOut = 1 - Math.pow(1 - this.equipAnim, 2.5);
    const raiseOffset = (1 - easeOut) * -0.15;
    const raisePitch = (1 - easeOut) * -0.35;

    this.viewModelRoot.position.set(
      this.swayX + breathX + walkX,
      this.swayY + breathY + walkY + crouchDrop,
      this.currentPullback,
    );
    this.viewModelRoot.rotation.z = this.lookRoll * 0.55 + walkX * 1.2;

    // Flashlight switch press dip & natural off-state dip
    const pressDip = Math.sin(this.flashlightClickAnim * Math.PI) * 0.008;
    this.flashlightBtn.position.y = 0.0185 - pressDip * 0.32;
    this.flashlightPivot.rotation.set(
      0.06 - pressDip * 4.2 + sprintTilt + breathY * 2.2,
      -0.18 + breathX * 1.6,
      0.08 - this.lookRoll * 0.35,
    );
    this.flashlightPivot.position.y = -0.175 + (this.flashlightOn ? 0 : -0.012);

    // Subtle EMF Lv.4-5 micro-vibration & smooth right-hand stance arcs
    const emfJit =
      this.activeSlot === 'emf_reader' && readings.emfLevel >= 4
        ? Math.sin(time * 48) * 0.0014 * (readings.emfLevel - 3)
        : 0;
    this.emfMesh.position.set(0.225 + emfJit, -0.165 + raiseOffset, -0.33);
    this.emfMesh.rotation.set(0.14 + sprintTilt * 0.65 + raisePitch, -0.32, -0.05 + this.lookRoll * 0.25);

    this.thermoMesh.position.set(0.22, -0.16 + raiseOffset, -0.32);
    this.thermoMesh.rotation.set(0.1 + sprintTilt * 0.65 + raisePitch, -0.28, -0.04 + this.lookRoll * 0.25);

    this.radioMesh.position.set(0.225, -0.165 + raiseOffset, -0.33);
    this.radioMesh.rotation.set(0.12 + sprintTilt * 0.65 + raisePitch, -0.28, -0.04 + this.lookRoll * 0.25);
    if (this.radioOn) {
      this.radioKnob.rotation.y = this.radioSweepRatio * Math.PI * 2;
    }

    // Update EMF physical LEDs on every visual frame (cheap emissive color write, 0 GPU uploads)
    if (this.activeSlot === 'emf_reader') {
      const ledColors = [0x4cc764, 0xd8c84e, 0xd89638, 0xc95e28, 0xaa2e2e];
      for (let i = 0; i < 5; i++) {
        const lit = i < readings.emfLevel;
        const mat = this.emfLeds[i].material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(lit ? ledColors[i] : 0x050505);
        mat.emissiveIntensity = lit ? 2.4 : 0;
      }
    } else if (this.activeSlot === 'spirit_radio') {
      const rLedMat = this.radioLed.material as THREE.MeshStandardMaterial;
      rLedMat.emissive.setHex(
        readings.radioResponseActive ? 0xd94545 : this.radioOn ? 0x62b068 : 0x101010,
      );
      rLedMat.emissiveIntensity = this.radioOn || readings.radioResponseActive ? 2.2 : 0;
    }

    // Throttle LCD CanvasTexture uploads (~10 Hz MAX, ACTIVE TOOL ONLY, dirty-checked!)
    this.lcdTimer += dt;
    if (this.lcdTimer >= 0.1) {
      this.lcdTimer = 0;
      if (this.activeSlot === 'emf_reader') {
        const key = `${readings.emfLevel}|${readings.emfLevel >= 4 ? Math.floor(time * 8) : 0}`;
        if (key !== this.lastEmfKey) {
          this.lastEmfKey = key;
          this.drawEmfLcd(readings.emfLevel, time);
        }
      } else if (this.activeSlot === 'thermometer') {
        const key = `${readings.isHunting ? 'ERR' : readings.tempC.toFixed(1)}`;
        if (key !== this.lastThermoKey) {
          this.lastThermoKey = key;
          this.drawThermoLcd(readings.tempC, readings.isHunting);
        }
      } else if (this.activeSlot === 'spirit_radio') {
        const mhz = (88.0 + this.radioSweepRatio * 20.0).toFixed(1);
        const key = `${this.radioOn}|${readings.radioResponseActive}|${readings.isHunting}|${mhz}`;
        if (key !== this.lastRadioKey) {
          this.lastRadioKey = key;
          this.drawRadioLcd(readings.radioResponseActive, readings.isHunting);
        }
      }
    }

    for (const [id, entry] of this.droppedTools.entries()) {
      const pose = physics.getDroppedToolPose(id);
      if (pose) {
        entry.mesh.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
        entry.mesh.quaternion.set(pose.rot.x, pose.rot.y, pose.rot.z, pose.rot.w);
      }
    }
  }

  private drawEmfLcd(level: number, time: number): void {
    const ctx = this.emfCanvas.getContext('2d')!;
    ctx.fillStyle = '#3c4a3d';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#141d16';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`EMF LV.${level}`, 8, 17);
    for (let i = 0; i < 5; i++) {
      const bh = 8 + i * 7;
      ctx.fillStyle = i < level ? '#0e1610' : 'rgba(20,30,22,0.22)';
      ctx.fillRect(14 + i * 20, 56 - bh, 14, bh);
    }
    if (level >= 4) {
      ctx.strokeStyle = 'rgba(16,24,18,0.65)';
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.lineTo(120, 24 + Math.sin(time * 32) * 3);
      ctx.stroke();
    }
    this.emfTex.needsUpdate = true;
  }

  private drawThermoLcd(tempC: number, isHunting: boolean): void {
    const ctx = this.thermoCanvas.getContext('2d')!;
    ctx.fillStyle = tempC < 1 ? '#41555c' : '#3a493c';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#0e1510';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(tempC < 1 ? 'FREEZE ALERT' : 'AMBIENT TEMP', 8, 16);
    ctx.font = 'bold 28px monospace';
    const val = isHunting ? '--.-' : tempC.toFixed(1);
    ctx.fillText(`${val}°C`, 8, 50);
    this.thermoTex.needsUpdate = true;
  }

  private drawRadioLcd(response: boolean, isHunting: boolean): void {
    const ctx = this.radioCanvas.getContext('2d')!;
    ctx.fillStyle = response ? '#54352f' : '#2f3d33';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#d4d5cd';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(this.radioOn ? (response ? 'RX SIGNAL' : 'SCANNING') : 'STANDBY', 8, 16);
    ctx.font = 'bold 21px monospace';
    const mhz = (88.0 + this.radioSweepRatio * 20.0).toFixed(1);
    ctx.fillText(isHunting ? 'ERR!' : `${mhz}MHz`, 8, 46);
    this.radioTex.needsUpdate = true;
  }

  private buildEmfModel(): {
    group: THREE.Group;
    leds: THREE.Mesh[];
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
  } {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1c201e,
      roughness: 0.64,
      metalness: 0.25,
      bumpMap: this.knurlTex,
      bumpScale: 0.0006,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.135, 0.028), bodyMat);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.006, 0.052, 8), bodyMat);
    ant.position.set(0.019, 0.09, -0.002);
    g.add(body, ant);

    const leds: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const led = new THREE.Mesh(
        new THREE.SphereGeometry(0.0048, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x222624, emissive: 0x050505, roughness: 0.25 }),
      );
      led.position.set(-0.022 + i * 0.011, 0.052, 0.0145);
      g.add(led);
      leds.push(led);
    }

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.05, 0.026),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    screen.position.set(0, 0.022, 0.0145);
    g.add(screen);

    for (let i = 0; i < 4; i++) {
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.003, 0.003),
        new THREE.MeshBasicMaterial({ color: 0x0a0c0b }),
      );
      slot.position.set(0, -0.018 - i * 0.009, 0.0145);
      g.add(slot);
    }
    return { group: g, leds, canvas, tex };
  }

  private buildThermoModel(): {
    group: THREE.Group;
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
  } {
    const g = new THREE.Group();
    const casing = new THREE.MeshStandardMaterial({ color: 0x2c3430, roughness: 0.56, metalness: 0.24 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.064), casing);
    head.position.set(0, 0.022, -0.004);
    const sensorRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.013, 0.01, 12),
      new THREE.MeshStandardMaterial({ color: 0x111514, roughness: 0.2 }),
    );
    sensorRing.rotation.x = Math.PI * 0.5;
    sensorRing.position.set(0, 0.032, -0.038);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.072, 0.038), casing);
    grip.position.set(0, -0.038, 0.014);
    grip.rotation.x = 0.2;
    g.add(head, sensorRing, grip);

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.046, 0.024),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    screen.position.set(0, 0.024, 0.029);
    g.add(screen);
    return { group: g, canvas, tex };
  }

  private buildRadioModel(): {
    group: THREE.Group;
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
    led: THREE.Mesh;
    knob: THREE.Mesh;
  } {
    const g = new THREE.Group();
    const casing = new THREE.MeshStandardMaterial({
      color: 0x222624,
      roughness: 0.62,
      metalness: 0.35,
      bumpMap: this.knurlTex,
      bumpScale: 0.0005,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.128, 0.032), casing);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0046, 0.11, 8), casing);
    ant.position.set(-0.022, 0.114, 0);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 10), casing);
    knob.position.set(0.018, 0.072, 0);
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.0048, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x222624, emissive: 0x101010 }),
    );
    led.position.set(0.022, 0.046, 0.0165);
    g.add(box, ant, knob, led);

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.052, 0.026),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    screen.position.set(0, 0.018, 0.0165);
    g.add(screen);

    for (let i = 0; i < 4; i++) {
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(0.046, 0.003, 0.003),
        new THREE.MeshBasicMaterial({ color: 0x0a0c0b }),
      );
      slot.position.set(0, -0.022 - i * 0.009, 0.0165);
      g.add(slot);
    }

    return { group: g, canvas, tex, led, knob };
  }
}
