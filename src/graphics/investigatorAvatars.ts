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
} from '../net/protocol';

interface RemoteAvatarInstance {
  playerId: string;
  avatarId: AvatarId;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  currentAnim: string;
  headBone: THREE.Object3D | null;
  handLBone: THREE.Object3D | null;
  handRBone: THREE.Object3D | null;
  flashlightBeam: THREE.Mesh;
  flashlightFill: THREE.PointLight | null;
  toolMeshes: Record<EquipmentId, THREE.Object3D>;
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
}

const LOBBY_SLOTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -1.45, z: 25.8, yaw: 0.25 },
  { x: -0.48, z: 26.25, yaw: 0.1 },
  { x: 0.55, z: 26.2, yaw: -0.12 },
  { x: 1.52, z: 25.75, yaw: -0.28 },
];

export class InvestigatorAvatarManager {
  readonly group = new THREE.Group();
  private loader = new GLTFLoader();
  private cache = new Map<AvatarId, GLTF>();
  private loadingPromises = new Map<AvatarId, Promise<GLTF>>();
  private instances = new Map<string, RemoteAvatarInstance>();
  private quality: QualityPreset = 'medium';

  constructor(scene: THREE.Scene) {
    this.group.name = 'investigator_avatars';
    scene.add(this.group);
  }

  preloadAll(): void {
    for (const id of AVATAR_IDS) {
      void this.loadAvatar(id);
    }
  }

  setQuality(preset: QualityPreset): void {
    this.quality = preset;
    const allowFill = preset === 'high' || preset === 'ultra';
    for (const inst of this.instances.values()) {
      if (inst.flashlightFill) {
        inst.flashlightFill.visible = allowFill && inst.flashlightOn && inst.alive;
      }
    }
  }

  private loadAvatar(id: AvatarId): Promise<GLTF> {
    const cached = this.cache.get(id);
    if (cached) return Promise.resolve(cached);
    const pending = this.loadingPromises.get(id);
    if (pending) return pending;

    const p = this.loader
      .loadAsync(AVATAR_META[id].modelPath)
      .then((gltf) => {
        this.cache.set(id, gltf);
        return gltf;
      })
      .finally(() => {
        this.loadingPromises.delete(id);
      });
    this.loadingPromises.set(id, p);
    return p;
  }

  private createInstanceFromGltf(
    playerId: string,
    avatarId: AvatarId,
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
        obj.frustumCulled = false;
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

    const idleAct = actions.get('Idle');
    idleAct?.play();

    const headBone = cloned.getObjectByName('Head') ?? null;
    const handLBone = cloned.getObjectByName('HandL') ?? null;
    const handRBone = cloned.getObjectByName('HandR') ?? null;

    // Left hand: compact 16cm tactical flashlight + soft non-shadow volumetric cone
    const flGroup = new THREE.Group();
    const flBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.016, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0x1b1e1d, roughness: 0.4, metalness: 0.65 }),
    );
    flBody.rotation.x = Math.PI * 0.5;
    flGroup.add(flBody);

    const beamGeo = new THREE.ConeGeometry(0.62, 5.2, 12, 1, true);
    beamGeo.translate(0, -2.6, 0);
    beamGeo.rotateX(-Math.PI * 0.5);
    const flashlightBeam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe6f0e4,
        transparent: true,
        opacity: 0.095,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    flashlightBeam.position.z = 0.09;
    flGroup.add(flashlightBeam);

    // Lightweight non-shadowed fill light ONLY on High/Ultra (never 4 shadow passes on mobile!)
    const flashlightFill = new THREE.PointLight(0xeef5ea, 3.2, 8.5, 2.0);
    flashlightFill.castShadow = false;
    flashlightFill.position.set(0, 0, 1.4);
    flashlightFill.visible = this.quality === 'high' || this.quality === 'ultra';
    flGroup.add(flashlightFill);

    flGroup.position.set(0, -0.05, 0.05);
    if (handLBone) {
      handLBone.add(flGroup);
    } else {
      flGroup.position.set(0.24, 1.12, 0.25);
      root.add(flGroup);
    }

    // Right hand: synchronized compact 3D equipment models
    const toolMeshes: Record<EquipmentId, THREE.Object3D> = {
      emf_reader: buildMiniToolMesh(0x2d3531, 0x5da866),
      thermometer: buildMiniToolMesh(0x3a3d3c, 0x7cb6c4),
      spirit_radio: buildMiniToolMesh(0x2b2926, 0xd48e48),
    };
    const toolSocket = new THREE.Group();
    toolSocket.position.set(0, -0.05, 0.05);
    for (const mesh of Object.values(toolMeshes)) {
      mesh.visible = false;
      toolSocket.add(mesh);
    }
    if (handRBone) {
      handRBone.add(toolSocket);
    } else {
      toolSocket.position.set(-0.24, 1.12, 0.25);
      root.add(toolSocket);
    }

    // Floating crisp nameplate sprite
    const nameSprite = createNameplateSprite(displayName, AVATAR_META[avatarId].accentHex);
    nameSprite.position.set(0, 2.05, 0);
    root.add(nameSprite);

    this.group.add(root);

    return {
      playerId,
      avatarId,
      root,
      mixer,
      actions,
      currentAnim: 'Idle',
      headBone,
      handLBone,
      handRBone,
      flashlightBeam,
      flashlightFill,
      toolMeshes,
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
    };
  }

  private ensureInstance(playerId: string, avatarId: AvatarId, displayName: string): RemoteAvatarInstance | null {
    const existing = this.instances.get(playerId);
    if (existing && existing.avatarId === avatarId) {
      if (existing.displayName !== displayName) {
        existing.displayName = displayName;
        updateNameplateSprite(existing.nameSprite, displayName, AVATAR_META[avatarId].accentHex);
      }
      return existing;
    }
    if (existing) {
      this.removeInstance(playerId);
    }
    const gltf = this.cache.get(avatarId);
    if (!gltf) {
      void this.loadAvatar(avatarId);
      return null;
    }
    const created = this.createInstanceFromGltf(playerId, avatarId, displayName, gltf);
    this.instances.set(playerId, created);
    return created;
  }

  private removeInstance(playerId: string): void {
    const inst = this.instances.get(playerId);
    if (!inst) return;
    inst.mixer.stopAllAction();
    this.group.remove(inst.root);
    this.instances.delete(playerId);
  }

  clearAll(): void {
    for (const id of [...this.instances.keys()]) {
      this.removeInstance(id);
    }
  }

  /**
   * Displays physical 3D investigator characters standing in the Investigation Van
   * preparation area during the Multiplayer Lobby.
   */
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
      // Player models face +Z in local space; rotate to face toward lobby camera (+Z)
      inst.targetYaw = slot.yaw;
      inst.currentYaw = slot.yaw;
      inst.root.rotation.y = slot.yaw;
      inst.targetPitch = 0;
      inst.alive = true;
      inst.flashlightOn = p.ready || p.isHost;
      inst.activeSlot = p.loadout[0] ?? 'emf_reader';
      this.applyClip(inst, 'Idle');
      this.syncAttachments(inst);
    });
  }

  /**
   * Synchronizes remote teammates during active gameplay (excluding localPlayerId
   * so first-person players only see their own hands/equipment, while seeing full
   * investigator bodies for every teammate).
   */
  syncRemoteSnapshots(players: RemotePlayerSnapshot[], localPlayerId: string | null, spectatedPlayerId: string | null): void {
    const keepIds = new Set<string>();
    for (const p of players) {
      // Hide local player's own 3D body while alive, and hide whichever teammate a dead spectator is currently viewing in first-person
      if (p.playerId === localPlayerId && p.alive) continue;
      if (p.playerId === spectatedPlayerId) continue;
      keepIds.add(p.playerId);

      const inst = this.ensureInstance(p.playerId, p.avatarId, p.displayName);
      if (!inst) continue;

      inst.targetPos.set(p.pos.x, p.pos.y, p.pos.z);
      // Convert first-person camera yaw (0 = -Z) to avatar forward (+Z): yaw + Math.PI
      inst.targetYaw = p.yaw + Math.PI;
      inst.targetPitch = p.pitch;
      inst.flashlightOn = p.flashlightOn && p.alive;
      inst.activeSlot = p.alive ? p.activeSlot : null;
      inst.alive = p.alive;

      const clipName = mapAnimStateToClip(p.alive ? p.anim : 'dead');
      this.applyClip(inst, clipName);
      this.syncAttachments(inst);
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
    next.reset().fadeIn(0.18).play();
    prev?.fadeOut(0.18);
    inst.currentAnim = clipName;
  }

  private syncAttachments(inst: RemoteAvatarInstance): void {
    inst.flashlightBeam.visible = inst.flashlightOn && inst.alive;
    if (inst.flashlightFill) {
      inst.flashlightFill.visible =
        inst.flashlightOn && inst.alive && (this.quality === 'high' || this.quality === 'ultra');
    }
    for (const [id, mesh] of Object.entries(inst.toolMeshes) as Array<[EquipmentId, THREE.Object3D]>) {
      mesh.visible = inst.alive && inst.activeSlot === id;
    }
    inst.nameSprite.visible = inst.alive;
  }

  update(dt: number): void {
    const posAlpha = 1 - Math.exp(-12 * dt);
    const rotAlpha = 1 - Math.exp(-14 * dt);

    for (const inst of this.instances.values()) {
      inst.mixer.update(dt);
      inst.root.position.lerp(inst.targetPos, posAlpha);

      // Shortest-arc yaw interpolation
      let diff = inst.targetYaw - inst.currentYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      inst.currentYaw += diff * rotAlpha;
      inst.root.rotation.y = inst.currentYaw;

      inst.currentPitch += (inst.targetPitch - inst.currentPitch) * rotAlpha;
      if (inst.headBone && inst.alive) {
        inst.headBone.rotation.x = THREE.MathUtils.clamp(-inst.currentPitch * 0.65, -0.55, 0.55);
      }
    }
  }
}

function mapAnimStateToClip(anim: PlayerAnimState): string {
  switch (anim) {
    case 'walk':
      return 'Walk';
    case 'run':
      return 'Run';
    case 'crouch':
      return 'Crouch';
    case 'interact':
      return 'Interact';
    case 'dead':
      return 'Death';
    case 'idle':
    default:
      return 'Idle';
  }
}

function buildMiniToolMesh(bodyHex: number, screenHex: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.14, 0.032),
    new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.65, metalness: 0.2 }),
  );
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.048, 0.055),
    new THREE.MeshBasicMaterial({ color: screenHex }),
  );
  screen.position.set(0, 0.025, 0.017);
  g.add(body, screen);
  g.rotation.x = -0.35;
  return g;
}

function createNameplateSprite(name: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  drawNameplate(canvas, name, accentHex);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, opacity: 0.85 });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.95, 0.24, 1);
  sprite.userData.canvas = canvas;
  sprite.userData.tex = tex;
  return sprite;
}

function updateNameplateSprite(sprite: THREE.Sprite, name: string, accentHex: string): void {
  const canvas = sprite.userData.canvas as HTMLCanvasElement | undefined;
  const tex = sprite.userData.tex as THREE.CanvasTexture | undefined;
  if (!canvas || !tex) return;
  drawNameplate(canvas, name, accentHex);
  tex.needsUpdate = true;
}

function drawNameplate(canvas: HTMLCanvasElement, name: string, accentHex: string): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(10, 14, 11, 0.72)';
  ctx.fillRect(18, 14, 220, 36);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 14, 220, 36);
  ctx.fillStyle = '#e6e8df';
  ctx.font = '600 20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 128, 32);
}
