import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { EquipmentId, QualityPreset } from '../core/types';
import {
  AVATAR_IDS,
  AVATAR_META,
  type AvatarId,
  type LobbyPlayerInfo,
  type PlayerAnimState,
  type RemotePlayerSnapshot,
  type VoiceChannel,
} from '../net/protocol';

type AvatarLod = 'high' | 'low';

interface RemoteAvatarInstance {
  playerId: string;
  avatarId: AvatarId;
  lod: AvatarLod;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  currentAnim: string;
  headBone: THREE.Object3D | null;
  jawBone: THREE.Object3D | null;
  upperArmLBone: THREE.Object3D | null;
  flashlightBeam: THREE.Mesh;
  flashlightBeamMat: THREE.ShaderMaterial;
  flashlightFill: THREE.PointLight | null;
  toolMeshes: Record<EquipmentId, THREE.Object3D>;
  radioProp: THREE.Object3D;
  nameSprite: THREE.Sprite;
  displayName: string;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  currentYaw: number;
  currentPitch: number;
  flashlightOn: boolean;
  activeSlot: EquipmentId | null;
  alive: boolean;
  voiceChannel: VoiceChannel;
  voiceLevel: number;
  lastBadgeKey: string;
}

const LOBBY_SLOTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -1.45, z: 25.8, yaw: 0.25 },
  { x: -0.48, z: 26.25, yaw: 0.1 },
  { x: 0.55, z: 26.2, yaw: -0.12 },
  { x: 1.52, z: 25.75, yaw: -0.28 },
];

const VOLUMETRIC_BEAM_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec2 vUv;
  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    // Soft Fresnel edge falloff — eliminates solid cone edges completely
    float ndotv = abs(dot(N, V));
    float edgeSoft = pow(clamp(ndotv, 0.0, 1.0), 2.35);
    // vUv.y = 1.0 near flashlight lens, 0.0 at far end of cone
    float distAlong = 1.0 - vUv.y;
    float nearFade = smoothstep(0.0, 0.08, distAlong);
    float farFade = pow(clamp(1.0 - distAlong, 0.0, 1.0), 2.15);
    // Subtle atmospheric dust shimmer
    float dust = 0.90 + 0.10 * sin(vUv.x * 24.0 + uTime * 1.4 + distAlong * 9.0);
    float alpha = edgeSoft * nearFade * farFade * dust * uIntensity;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function createVolumetricBeamMaterial(intensity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VOLUMETRIC_BEAM_VERT,
    fragmentShader: VOLUMETRIC_BEAM_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(0xdde9dc) },
      uIntensity: { value: intensity },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export class InvestigatorAvatarManager {
  readonly group = new THREE.Group();
  private loader = new GLTFLoader();
  private cache = new Map<string, GLTF>();
  private loadingPromises = new Map<string, Promise<GLTF>>();
  private instances = new Map<string, RemoteAvatarInstance>();
  private quality: QualityPreset = 'medium';
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = 'investigator_avatars';
    scene.add(this.group);
  }

  private getTargetLod(): AvatarLod {
    return this.quality === 'mobile_perf' || this.quality === 'low' ? 'low' : 'high';
  }

  preloadAll(): void {
    const lod = this.getTargetLod();
    for (const id of AVATAR_IDS) {
      void this.loadAvatar(id, lod);
    }
  }

  setQuality(preset: QualityPreset): void {
    const prevLod = this.getTargetLod();
    this.quality = preset;
    const nextLod = this.getTargetLod();
    const allowFill = preset === 'high' || preset === 'ultra';
    const beamIntensity = preset === 'mobile_perf' ? 0.075 : preset === 'low' ? 0.09 : 0.115;

    if (prevLod !== nextLod) {
      this.preloadAll();
    }

    for (const inst of this.instances.values()) {
      inst.flashlightBeamMat.uniforms.uIntensity.value = beamIntensity;
      if (inst.flashlightFill) {
        inst.flashlightFill.visible = allowFill && inst.flashlightOn && inst.alive;
      }
    }
  }

  private loadAvatar(id: AvatarId, lod: AvatarLod): Promise<GLTF> {
    const key = `${id}_${lod}`;
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    const pending = this.loadingPromises.get(key);
    if (pending) return pending;

    const url = lod === 'low' ? AVATAR_META[id].modelPathLow : AVATAR_META[id].modelPath;
    const p = this.loader
      .loadAsync(url)
      .then((gltf) => {
        this.cache.set(key, gltf);
        return gltf;
      })
      .finally(() => {
        this.loadingPromises.delete(key);
      });
    this.loadingPromises.set(key, p);
    return p;
  }

  private createInstanceFromGltf(
    playerId: string,
    avatarId: AvatarId,
    lod: AvatarLod,
    displayName: string,
    gltf: GLTF,
  ): RemoteAvatarInstance {
    const root = new THREE.Group();
    root.name = `avatar_${playerId}`;
    const cloned = SkeletonUtils.clone(gltf.scene);
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = this.quality === 'high' || this.quality === 'ultra';
        obj.receiveShadow = true;
        obj.frustumCulled = true;
        // Expand bounding sphere slightly so skinned animation poses never prematurely frustum-cull
        if (obj.geometry && !obj.geometry.boundingSphere) {
          obj.geometry.computeBoundingSphere();
        }
        if (obj.geometry?.boundingSphere) {
          obj.geometry.boundingSphere.radius = Math.max(obj.geometry.boundingSphere.radius, 1.45);
        }
      }
    });
    root.add(cloned);

    const mixer = new THREE.AnimationMixer(cloned);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of gltf.animations) {
      const act = mixer.clipAction(clip);
      if (clip.name === 'Death') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      actions.set(clip.name, act);
    }

    actions.get('Idle')?.play();

    const headBone = cloned.getObjectByName('Head') ?? null;
    const jawBone = cloned.getObjectByName('Jaw') ?? null;
    const upperArmLBone = cloned.getObjectByName('UpperArmL') ?? null;
    const socketFlashlight = cloned.getObjectByName('SocketFlashlight') ?? cloned.getObjectByName('HandL') ?? null;
    const socketEquip = cloned.getObjectByName('SocketEquip') ?? cloned.getObjectByName('HandR') ?? null;

    // Left hand: compact 16cm tactical LED flashlight + soft Fresnel atmospheric beam
    const flGroup = new THREE.Group();
    const flBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.014, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: 0x191d1c, roughness: 0.38, metalness: 0.72 }),
    );
    flBarrel.rotation.x = Math.PI * 0.5;
    const flBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.020, 0.016, 0.032, 10),
      new THREE.MeshStandardMaterial({ color: 0x242928, roughness: 0.3, metalness: 0.8 }),
    );
    flBezel.rotation.x = Math.PI * 0.5;
    flBezel.position.z = 0.075;
    const flLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.017, 10),
      new THREE.MeshBasicMaterial({ color: 0xf4fff2 }),
    );
    flLens.position.z = 0.092;
    flGroup.add(flBarrel, flBezel, flLens);

    const beamGeo = new THREE.ConeGeometry(0.74, 5.4, 20, 1, true);
    beamGeo.translate(0, -2.7, 0);
    beamGeo.rotateX(-Math.PI * 0.5);
    const beamIntensity = this.quality === 'mobile_perf' ? 0.075 : this.quality === 'low' ? 0.09 : 0.115;
    const flashlightBeamMat = createVolumetricBeamMaterial(beamIntensity);
    const flashlightBeam = new THREE.Mesh(beamGeo, flashlightBeamMat);
    flashlightBeam.position.z = 0.095;
    flGroup.add(flashlightBeam);

    // Lightweight non-shadowed fill light ONLY on High/Ultra (never 4 shadow passes on mobile!)
    const flashlightFill = new THREE.PointLight(0xeef5ea, 2.8, 7.5, 2.0);
    flashlightFill.castShadow = false;
    flashlightFill.position.set(0, 0, 1.35);
    flashlightFill.visible = this.quality === 'high' || this.quality === 'ultra';
    flGroup.add(flashlightFill);

    // Exact grip orientation inside HandL palm pointing forward (+Z along character gaze)
    flGroup.position.set(0.0, -0.02, 0.022);
    flGroup.rotation.set(0.74, 0, 0);
    if (socketFlashlight) {
      socketFlashlight.add(flGroup);
    } else {
      flGroup.position.set(0.24, 1.12, 0.25);
      root.add(flGroup);
    }

    // Right hand: detailed compact equipment models + handheld walkie-talkie
    const toolMeshes: Record<EquipmentId, THREE.Object3D> = {
      emf_reader: buildMiniToolMesh(0x27302c, 0x58b86a, true),
      thermometer: buildMiniToolMesh(0x353b3d, 0x7bc2d1, false),
      spirit_radio: buildMiniToolMesh(0x2b2723, 0xd88d42, true),
    };
    const radioProp = buildMiniWalkieTalkie();
    radioProp.visible = false;

    const toolSocket = new THREE.Group();
    toolSocket.position.set(0.0, -0.018, 0.022);
    toolSocket.rotation.set(0.62, 0, 0);
    for (const mesh of Object.values(toolMeshes)) {
      mesh.visible = false;
      toolSocket.add(mesh);
    }
    toolSocket.add(radioProp);
    if (socketEquip) {
      socketEquip.add(toolSocket);
    } else {
      toolSocket.position.set(-0.24, 1.12, 0.25);
      root.add(toolSocket);
    }

    // Floating crisp nameplate sprite with live voice/radio badge
    const nameSprite = createNameplateSprite(displayName, AVATAR_META[avatarId].accentHex, 'none');
    nameSprite.position.set(0, 2.02, 0);
    root.add(nameSprite);

    this.group.add(root);

    return {
      playerId,
      avatarId,
      lod,
      root,
      mixer,
      actions,
      currentAnim: 'Idle',
      headBone,
      jawBone,
      upperArmLBone,
      flashlightBeam,
      flashlightBeamMat,
      flashlightFill,
      toolMeshes,
      radioProp,
      nameSprite,
      displayName,
      targetPos: new THREE.Vector3(),
      targetYaw: 0,
      targetPitch: 0,
      currentYaw: 0,
      currentPitch: 0,
      flashlightOn: true,
      activeSlot: 'emf_reader',
      alive: true,
      voiceChannel: 'none',
      voiceLevel: 0,
      lastBadgeKey: `${displayName}|none`,
    };
  }

  private ensureInstance(playerId: string, avatarId: AvatarId, displayName: string): RemoteAvatarInstance | null {
    const desiredLod = this.getTargetLod();
    const existing = this.instances.get(playerId);
    if (existing && existing.avatarId === avatarId && existing.lod === desiredLod) {
      if (existing.displayName !== displayName) {
        existing.displayName = displayName;
        this.refreshBadge(existing);
      }
      return existing;
    }
    const gltf = this.cache.get(`${avatarId}_${desiredLod}`);
    if (!gltf) {
      void this.loadAvatar(avatarId, desiredLod);
      // Keep existing LOD visible while new LOD streams in
      return existing && existing.avatarId === avatarId ? existing : null;
    }
    if (existing) {
      this.removeInstance(playerId);
    }
    const created = this.createInstanceFromGltf(playerId, avatarId, desiredLod, displayName, gltf);
    this.instances.set(playerId, created);
    return created;
  }

  private refreshBadge(inst: RemoteAvatarInstance): void {
    const key = `${inst.displayName}|${inst.voiceChannel}`;
    if (key === inst.lastBadgeKey) return;
    inst.lastBadgeKey = key;
    updateNameplateSprite(inst.nameSprite, inst.displayName, AVATAR_META[inst.avatarId].accentHex, inst.voiceChannel);
  }

  private removeInstance(playerId: string): void {
    const inst = this.instances.get(playerId);
    if (!inst) return;
    inst.mixer.stopAllAction();
    inst.flashlightBeamMat.dispose();
    this.group.remove(inst.root);
    this.instances.delete(playerId);
  }

  clearAll(): void {
    for (const id of [...this.instances.keys()]) {
      this.removeInstance(id);
    }
  }

  syncLobbyPlayers(players: LobbyPlayerInfo[]): void {
    const activeIds = new Set(players.map((p) => p.playerId));
    for (const id of [...this.instances.keys()]) {
      if (!activeIds.has(id)) this.removeInstance(id);
    }

    players.forEach((p, idx) => {
      const inst = this.ensureInstance(p.playerId, p.avatarId, p.displayName);
      if (!inst) return;
      const slot = LOBBY_SLOTS[idx % LOBBY_SLOTS.length];
      inst.targetPos.set(slot.x, 0, slot.z);
      inst.root.position.set(slot.x, 0, slot.z);
      inst.targetYaw = slot.yaw;
      inst.currentYaw = slot.yaw;
      inst.root.rotation.y = slot.yaw;
      inst.targetPitch = 0;
      inst.alive = true;
      inst.voiceChannel = 'none';
      inst.voiceLevel = 0;
      inst.flashlightOn = p.ready || p.isHost;
      inst.activeSlot = p.loadout[0] ?? 'emf_reader';
      this.applyClip(inst, p.ready ? 'HoldEquip' : 'Idle');
      this.syncAttachments(inst);
      this.refreshBadge(inst);
    });
  }

  syncRemoteSnapshots(
    players: RemotePlayerSnapshot[],
    localPlayerId: string | null,
    spectatedPlayerId: string | null,
  ): void {
    const keepIds = new Set<string>();
    for (const p of players) {
      if (p.playerId === localPlayerId && p.alive) continue;
      if (p.playerId === spectatedPlayerId) continue;
      keepIds.add(p.playerId);

      const inst = this.ensureInstance(p.playerId, p.avatarId, p.displayName);
      if (!inst) continue;

      inst.targetPos.set(p.pos.x, p.pos.y, p.pos.z);
      if (inst.root.position.distanceToSquared(inst.targetPos) > 16) {
        inst.root.position.copy(inst.targetPos);
        inst.currentYaw = p.yaw + Math.PI;
        inst.root.rotation.y = inst.currentYaw;
      }
      inst.targetYaw = p.yaw + Math.PI;
      inst.targetPitch = p.pitch;
      inst.flashlightOn = p.flashlightOn && p.alive;
      inst.activeSlot = p.alive ? p.activeSlot : null;
      inst.alive = p.alive;
      inst.voiceChannel = p.alive ? (p.voiceChannel ?? 'none') : 'none';
      inst.voiceLevel = p.alive ? (p.voiceLevel ?? 0) : 0;

      const clipName = resolveClipName(p);
      this.applyClip(inst, clipName);
      this.syncAttachments(inst);
      this.refreshBadge(inst);
    }

    for (const id of [...this.instances.keys()]) {
      if (!keepIds.has(id)) this.removeInstance(id);
    }
  }

  private applyClip(inst: RemoteAvatarInstance, clipName: string): void {
    if (inst.currentAnim === clipName) return;
    const prev = inst.actions.get(inst.currentAnim);
    const next = inst.actions.get(clipName) ?? inst.actions.get('Idle');
    if (!next) return;
    next.reset().fadeIn(0.2).play();
    prev?.fadeOut(0.2);
    inst.currentAnim = clipName;
  }

  private syncAttachments(inst: RemoteAvatarInstance): void {
    inst.flashlightBeam.visible = inst.flashlightOn && inst.alive;
    if (inst.flashlightFill) {
      inst.flashlightFill.visible =
        inst.flashlightOn && inst.alive && (this.quality === 'high' || this.quality === 'ultra');
    }
    const usingRadio = inst.alive && inst.voiceChannel === 'radio';
    inst.radioProp.visible = usingRadio;
    for (const [id, mesh] of Object.entries(inst.toolMeshes) as Array<[EquipmentId, THREE.Object3D]>) {
      mesh.visible = inst.alive && !usingRadio && inst.activeSlot === id;
    }
    inst.nameSprite.visible = inst.alive;
  }

  update(dt: number): void {
    this.elapsed += dt;
    const posAlpha = 1 - Math.exp(-12 * dt);
    const rotAlpha = 1 - Math.exp(-14 * dt);

    for (const inst of this.instances.values()) {
      inst.mixer.update(dt);
      inst.flashlightBeamMat.uniforms.uTime.value = this.elapsed;
      inst.root.position.lerp(inst.targetPos, posAlpha);

      let diff = inst.targetYaw - inst.currentYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      inst.currentYaw += diff * rotAlpha;
      inst.root.rotation.y = inst.currentYaw;

      inst.currentPitch += (inst.targetPitch - inst.currentPitch) * rotAlpha;
      if (inst.alive) {
        // Head tracking from camera pitch
        if (inst.headBone) {
          inst.headBone.rotation.x = THREE.MathUtils.clamp(-inst.currentPitch * 0.72, -0.58, 0.58);
        }
        // Subtle speaking jaw motion driven by live voice level
        if (inst.jawBone) {
          const speakAmt =
            inst.voiceChannel !== 'none'
              ? (0.04 + inst.voiceLevel * 0.14) * (0.5 + 0.5 * Math.sin(this.elapsed * 22))
              : 0;
          inst.jawBone.rotation.x = speakAmt;
        }
        // Aim flashlight arm slightly with camera pitch
        if (inst.upperArmLBone && inst.flashlightOn) {
          inst.upperArmLBone.rotation.x += THREE.MathUtils.clamp(-inst.currentPitch * 0.45, -0.42, 0.42);
        }
      }
    }
  }
}

function resolveClipName(p: RemotePlayerSnapshot): string {
  if (!p.alive) return 'Death';
  if (p.voiceChannel === 'radio' && p.anim === 'idle') return 'Radio';
  if (p.fear >= 65 && p.anim === 'idle') return 'Frightened';
  switch (p.anim as PlayerAnimState) {
    case 'walk':
      return 'Walk';
    case 'run':
      return 'Run';
    case 'crouch':
      return 'Crouch';
    case 'interact':
      return 'Interact';
    case 'radio':
      return 'Radio';
    case 'frightened':
      return 'Frightened';
    case 'dead':
      return 'Death';
    case 'idle':
    default:
      if (p.voiceChannel === 'proximity' && p.voiceLevel > 0.08) return 'Speak';
      if (p.flashlightOn && !p.activeSlot) return 'AimFlashlight';
      if (p.activeSlot) return 'HoldEquip';
      return 'Idle';
  }
}

function buildMiniToolMesh(bodyHex: number, screenHex: number, hasAntenna: boolean): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.135, 0.030),
    new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.58, metalness: 0.25 }),
  );
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.048, 0.052),
    new THREE.MeshBasicMaterial({ color: screenHex }),
  );
  screen.position.set(0, 0.024, 0.016);
  g.add(body, screen);
  if (hasAntenna) {
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0028, 0.0035, 0.085, 6),
      new THREE.MeshStandardMaterial({ color: 0x161818, roughness: 0.4, metalness: 0.7 }),
    );
    ant.position.set(0.02, 0.105, 0);
    g.add(ant);
  }
  g.rotation.x = -0.35;
  return g;
}

function buildMiniWalkieTalkie(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.13, 0.034),
    new THREE.MeshStandardMaterial({ color: 0x1c1f21, roughness: 0.55, metalness: 0.35 }),
  );
  const grille = new THREE.Mesh(
    new THREE.PlaneGeometry(0.042, 0.046),
    new THREE.MeshStandardMaterial({ color: 0x111314, roughness: 0.85 }),
  );
  grille.position.set(0, 0.022, 0.018);
  const led = new THREE.Mesh(
    new THREE.SphereGeometry(0.005, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xe68838 }),
  );
  led.position.set(-0.018, 0.055, 0.018);
  const ant = new THREE.Mesh(
    new THREE.CylinderGeometry(0.003, 0.0045, 0.12, 6),
    new THREE.MeshStandardMaterial({ color: 0x151718, roughness: 0.45 }),
  );
  ant.position.set(0.018, 0.12, 0);
  g.add(body, grille, led, ant);
  g.rotation.x = -0.25;
  return g;
}

function createNameplateSprite(name: string, accentHex: string, voice: VoiceChannel): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  drawNameplate(canvas, name, accentHex, voice);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, opacity: 0.86 });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.95, 0.24, 1);
  sprite.userData.canvas = canvas;
  sprite.userData.tex = tex;
  return sprite;
}

function updateNameplateSprite(sprite: THREE.Sprite, name: string, accentHex: string, voice: VoiceChannel): void {
  const canvas = sprite.userData.canvas as HTMLCanvasElement | undefined;
  const tex = sprite.userData.tex as THREE.CanvasTexture | undefined;
  if (!canvas || !tex) return;
  drawNameplate(canvas, name, accentHex, voice);
  tex.needsUpdate = true;
}

function drawNameplate(canvas: HTMLCanvasElement, name: string, accentHex: string, voice: VoiceChannel): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(10, 14, 11, 0.74)';
  ctx.fillRect(14, 14, 228, 36);
  ctx.strokeStyle = voice === 'radio' ? '#e59240' : voice === 'proximity' ? '#70c482' : accentHex;
  ctx.lineWidth = voice !== 'none' ? 2.5 : 1.8;
  ctx.strokeRect(14, 14, 228, 36);
  ctx.fillStyle = '#e6e8df';
  ctx.font = '600 19px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const prefix = voice === 'radio' ? '[TX] ' : voice === 'proximity' ? '[MIC] ' : '';
  ctx.fillText(`${prefix}${name.slice(0, 14)}`, 128, 32);
}
