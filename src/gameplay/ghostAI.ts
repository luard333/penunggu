import * as THREE from 'three';
import { clamp, distXZ, SeededRng } from '../core/math';
import {
  getRoomAtPosition,
  INTERIOR_ROOMS,
  isInsideHouse,
  ROOM_BY_ID,
  WAYPOINT_BY_ID,
  WAYPOINTS,
} from '../data/mapLayout';
import type { AudioEngine } from '../audio/audioEngine';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { KampungMapRuntime } from '../graphics/kampungMap';
import type { EvidenceSystem } from './evidence';
import type {
  DifficultyDef,
  GhostProfile,
  GhostState,
  PersonalityDef,
  RoomId,
  Vec3,
  WaypointDef,
} from '../core/types';

export interface GhostMemory {
  lastKnownPlayerPos: Vec3 | null;
  playerRoomVisits: Partial<Record<RoomId, number>>;
  lightToggleCount: number;
  radioCallsHeard: number;
  totalPlayerExposureSec: number;
}

export class GhostAI {
  readonly mesh: THREE.Group;
  readonly profile: GhostProfile;
  readonly personality: PersonalityDef;
  homeRoom: RoomId;

  pos: Vec3;
  yaw = 0;
  state: GhostState = 'dormant';
  isManifested = false;
  manifestTimer = 0;
  huntGraceActive = false;

  private difficulty: DifficultyDef;
  private rng: SeededRng;
  private path: WaypointDef[] = [];
  private stateTimer = 4.0;
  private huntCooldown = 28.0;
  private huntDurationLeft = 0;
  private huntGraceLeft = 0;
  private footstepTimer = 0;
  private doubleStrideFlip = false;
  private isMenuSilhouette = false;
  private lastSawPlayerLeft = 0;
  private compromisedHiding = false;
  private wasPlayerHiding = false;
  private roomRelocateTimer = 95.0;

  memory: GhostMemory = {
    lastKnownPlayerPos: null,
    playerRoomVisits: {},
    lightToggleCount: 0,
    radioCallsHeard: 0,
    totalPlayerExposureSec: 0,
  };

  private torsoParts: THREE.Mesh[] = [];
  private veilParts: THREE.Mesh[] = [];
  private onHuntStart: () => void;
  private onHuntEnd: () => void;
  private onPlayerCaught: () => void;
  private onDoorInteract: (doorId: string, slam: boolean) => void;
  private onFuseTrip: () => void;

  constructor(opts: {
    scene: THREE.Scene;
    profile: GhostProfile;
    personality: PersonalityDef;
    difficulty: DifficultyDef;
    rng: SeededRng;
    onHuntStart: () => void;
    onHuntEnd: () => void;
    onPlayerCaught: () => void;
    onDoorInteract: (doorId: string, slam: boolean) => void;
    onFuseTrip: () => void;
  }) {
    this.profile = opts.profile;
    this.personality = opts.personality;
    this.difficulty = opts.difficulty;
    this.rng = opts.rng;
    this.onHuntStart = opts.onHuntStart;
    this.onHuntEnd = opts.onHuntEnd;
    this.onPlayerCaught = opts.onPlayerCaught;
    this.onDoorInteract = opts.onDoorInteract;
    this.onFuseTrip = opts.onFuseTrip;

    // Pick favorite home room weighted toward species affinity
    this.homeRoom = rngPickRoom(this.profile.roomAffinity, this.rng);
    const homeWp = WAYPOINTS.find((w) => w.roomId === this.homeRoom) ?? WAYPOINTS[4];
    this.pos = { ...homeWp.pos };
    this.huntCooldown = this.difficulty.huntCooldownSec * this.personality.huntCooldownMult * 0.55;

    this.mesh = this.buildNeutralApparition();
    this.mesh.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.mesh.visible = false;
    opts.scene.add(this.mesh);
  }

  /**
   * Neutral indistinct apparition shared by ALL ghost species during gameplay.
   * Layered dark shadow core + tattered translucent shroud (no species giveaways!).
   */
  private buildNeutralApparition(): THREE.Group {
    const g = new THREE.Group();
    g.name = 'penunggu_apparition';

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x050706,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const veilMat = new THREE.MeshBasicMaterial({
      color: 0x161c19,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Elongated shadowy torso & limbs
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.55, 9), coreMat);
    torso.position.y = 1.05;
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), coreMat);
    shoulders.scale.set(1.25, 0.55, 0.72);
    shoulders.position.y = 1.7;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 9, 8), coreMat);
    head.scale.set(0.88, 1.15, 0.9);
    head.position.y = 1.98;
    const veilOuter = new THREE.Mesh(new THREE.ConeGeometry(0.46, 2.08, 10, 1, true), veilMat);
    veilOuter.position.y = 1.06;

    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.95, 6), coreMat);
    armL.position.set(-0.26, 1.25, 0.05);
    armL.rotation.z = 0.09;
    const armR = armL.clone();
    armR.position.x = 0.26;
    armR.rotation.z = -0.09;

    g.add(torso, shoulders, head, veilOuter, armL, armR);
    this.torsoParts.push(torso, head, armL, armR);
    this.veilParts.push(veilOuter);
    return g;
  }

  setMenuSilhouetteMode(active: boolean, pos?: Vec3, visible = false): void {
    this.isMenuSilhouette = active;
    if (pos) {
      this.pos = { ...pos };
      this.mesh.position.set(pos.x, pos.y, pos.z);
    }
    this.mesh.visible = visible;
    this.isManifested = visible;
  }

  forceManifest(durationSec: number, pos?: Vec3): void {
    if (pos) {
      this.pos = { ...pos };
      this.mesh.position.set(pos.x, pos.y, pos.z);
    }
    this.isManifested = true;
    this.manifestTimer = durationSec;
    this.mesh.visible = true;
  }

  forceStartHunt(playerPos: Vec3): void {
    if (this.state === 'hunting') return;
    this.state = 'hunting';
    this.huntDurationLeft = this.difficulty.huntDurationSec;
    this.huntGraceLeft = this.difficulty.huntGraceSec;
    this.huntGraceActive = true;
    this.lastSawPlayerLeft = 0;
    this.compromisedHiding = false;
    this.isManifested = true;
    this.mesh.visible = true;
    this.memory.lastKnownPlayerPos = { ...playerPos };
    this.planPathToPosition(playerPos);
    this.onHuntStart();
  }

  notifyPlayerRadioCall(playerPos: Vec3): void {
    this.memory.radioCallsHeard++;
    if (this.state !== 'hunting' && this.state !== 'recovering') {
      this.memory.lastKnownPlayerPos = { ...playerPos };
      this.state = 'investigating';
      this.stateTimer = 8;
      this.planPathToPosition(playerPos);
    }
  }

  notifyLightToggled(roomId: RoomId): void {
    this.memory.lightToggleCount++;
    if (roomId === this.homeRoom && this.profile.lightAggressionWeight > 1.2 && this.huntCooldown > 6) {
      this.huntCooldown -= 5.0;
    }
  }

  private nearestWaypoint(p: Vec3): WaypointDef {
    let best = WAYPOINTS[0];
    let bestD = Infinity;
    for (const wp of WAYPOINTS) {
      const d = Math.hypot(wp.pos.x - p.x, wp.pos.z - p.z) + Math.abs(wp.pos.y - p.y) * 1.4;
      if (d < bestD) {
        bestD = d;
        best = wp;
      }
    }
    return best;
  }

  private planPathToPosition(target: Vec3): void {
    const start = this.nearestWaypoint(this.pos);
    const goal = this.nearestWaypoint(target);
    if (start.id === goal.id) {
      this.path = [goal];
      return;
    }

    const queue: string[] = [start.id];
    const cameFrom = new Map<string, string | null>([[start.id, null]]);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === goal.id) break;
      const wp = WAYPOINT_BY_ID[curr];
      if (!wp) continue;
      for (const nId of wp.neighbors) {
        if (!cameFrom.has(nId)) {
          cameFrom.set(nId, curr);
          queue.push(nId);
        }
      }
    }

    const out: WaypointDef[] = [];
    let cur: string | null = goal.id;
    while (cur && cameFrom.has(cur)) {
      const w = WAYPOINT_BY_ID[cur];
      if (w) out.unshift(w);
      cur = cameFrom.get(cur) ?? null;
    }
    this.path = out.length > 1 ? out.slice(1) : out;
  }

  private moveAlongPath(dt: number, speed: number): void {
    if (this.path.length === 0) return;
    const next = this.path[0];
    const dx = next.pos.x - this.pos.x;
    const dz = next.pos.z - this.pos.z;
    const dy = next.pos.y - this.pos.y;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.25) {
      this.pos.x = next.pos.x;
      this.pos.y = next.pos.y;
      this.pos.z = next.pos.z;
      this.path.shift();
      return;
    }
    const step = Math.min(dist, speed * dt);
    this.pos.x += (dx / dist) * step;
    this.pos.z += (dz / dist) * step;
    this.pos.y += Math.sign(dy) * Math.min(Math.abs(dy), step * 0.85);
    this.yaw = Math.atan2(dx, dz);
  }

  update(
    dt: number,
    time: number,
    ctx: {
      playerPos: Vec3;
      playerRoom: RoomId;
      playerSanity: number;
      playerNoise: number;
      playerHiding: boolean;
      flashlightOn: boolean;
      prepRemainingSec: number;
      powerOn: boolean;
      map: KampungMapRuntime;
      physics: PhysicsWorld;
      audio: AudioEngine;
      evidence: EvidenceSystem;
    },
  ): void {
    if (this.isMenuSilhouette) {
      this.animateMesh(time);
      return;
    }

    // Track player memory
    this.memory.playerRoomVisits[ctx.playerRoom] =
      (this.memory.playerRoomVisits[ctx.playerRoom] ?? 0) + dt;
    if (ctx.playerRoom !== 'van_safe_zone') {
      this.memory.totalPlayerExposureSec += dt;
    }

    const playerInSafeZone = ctx.playerRoom === 'van_safe_zone';
    const distToPlayer = distXZ(this.pos.x, this.pos.z, ctx.playerPos.x, ctx.playerPos.z);

    // Sensory check: LOS & noise detection (flashlight draws entity from further away!)
    const eyeGhost: Vec3 = { x: this.pos.x, y: this.pos.y + 1.55, z: this.pos.z };
    const eyePlayer: Vec3 = { x: ctx.playerPos.x, y: ctx.playerPos.y + 1.35, z: ctx.playerPos.z };
    const hasLos =
      !playerInSafeZone &&
      !ctx.playerHiding &&
      distToPlayer < (ctx.flashlightOn ? 18.0 : 8.5) &&
      ctx.physics.hasLineOfSight(eyeGhost, eyePlayer);

    const hearsPlayer =
      !playerInSafeZone &&
      !ctx.playerHiding &&
      ctx.playerNoise > 0.3 &&
      distToPlayer < ctx.playerNoise * 16.0;

    if (this.lastSawPlayerLeft > 0) this.lastSawPlayerLeft = Math.max(0, this.lastSawPlayerLeft - dt);
    if (hasLos) this.lastSawPlayerLeft = 1.8;

    // Entering a wardrobe in direct line of sight, or keeping flashlight ON near ghost while hiding, blows your cover!
    if (this.state === 'hunting' && !this.huntGraceActive && ctx.playerHiding) {
      if (!this.wasPlayerHiding && this.lastSawPlayerLeft > 0) {
        this.compromisedHiding = true;
      }
      if (ctx.flashlightOn && distToPlayer < 7.5) {
        this.compromisedHiding = true;
      }
    } else if (!ctx.playerHiding) {
      this.compromisedHiding = false;
    }
    this.wasPlayerHiding = ctx.playerHiding;

    if (hasLos || hearsPlayer || this.compromisedHiding) {
      this.memory.lastKnownPlayerPos = { ...ctx.playerPos };
    }

    // Handle active manifestation timer
    if (this.manifestTimer > 0 && this.state !== 'hunting') {
      this.manifestTimer -= dt;
      if (this.manifestTimer <= 0) {
        this.isManifested = false;
        this.mesh.visible = false;
      }
    }

    // Occasional room relocation on Professional+ so investigators must re-track the entity
    if (this.state !== 'hunting' && this.difficulty.id !== 'amateur') {
      this.roomRelocateTimer -= dt;
      if (this.roomRelocateTimer <= 0) {
        this.roomRelocateTimer = this.rng.range(75, 115);
        if (this.rng.next() < 0.45) {
          const nextRoom = rngPickRoom(
            this.profile.roomAffinity.filter((r) => r !== this.homeRoom),
            this.rng,
          );
          if (nextRoom !== this.homeRoom) {
            this.homeRoom = nextRoom;
            ctx.evidence.notifyRoomRelocated();
          }
        }
      }
    }

    // Hunt trigger eligibility (strictly post-prep, non-safe-zone, species threshold + personality modifier)
    if (this.state !== 'hunting' && this.state !== 'recovering') {
      this.huntCooldown -= dt;
      const effThreshold =
        this.profile.huntSanityThreshold + (this.personality.aggressionMult - 1.0) * 14;
      const canHunt =
        ctx.prepRemainingSec <= 0 &&
        !playerInSafeZone &&
        isInsideHouse(ctx.playerRoom) &&
        this.huntCooldown <= 0 &&
        ctx.playerSanity <= effThreshold;

      if (canHunt) {
        this.forceStartHunt(ctx.playerPos);
      }
    }

    // Finite State Machine update
    this.stateTimer -= dt;

    switch (this.state) {
      case 'hunting': {
        this.huntDurationLeft -= dt;
        if (this.huntGraceLeft > 0) {
          this.huntGraceLeft -= dt;
          this.huntGraceActive = this.huntGraceLeft > 0;
          this.animateMesh(time);
          // Flicker silhouette visibly during grace period warning
          this.mesh.visible = Math.sin(time * 22) > -0.25;
          break;
        }
        this.huntGraceActive = false;
        this.mesh.visible = Math.sin(time * 16) > -0.55;

        const targetPos =
          hasLos || hearsPlayer || this.compromisedHiding
            ? ctx.playerPos
            : this.memory.lastKnownPlayerPos ?? WAYPOINTS[4].pos;

        if (this.path.length === 0 || hasLos || this.compromisedHiding) {
          this.planPathToPosition(targetPos);
        }

        const speed = hasLos || this.compromisedHiding ? this.profile.losBoostSpeed : this.profile.baseHuntSpeed;
        this.moveAlongPath(dt, speed);

        // Distinct species footstep cadence & surface-accurate audio (wood/tile/mud)
        this.footstepTimer -= dt;
        if (this.footstepTimer <= 0) {
          const stepSurface = ROOM_BY_ID[this.getRoomId()]?.surface ?? 'wood';
          if (this.profile.cadenceStyle === 'heavy_double') {
            this.doubleStrideFlip = !this.doubleStrideFlip;
            this.footstepTimer = this.doubleStrideFlip ? 0.16 : this.profile.footstepIntervalSec;
            ctx.audio.playFootstep(stepSurface, this.doubleStrideFlip ? 0.95 : 1.25, this.pos);
          } else if (this.profile.cadenceStyle === 'hop_thud') {
            this.footstepTimer = this.profile.footstepIntervalSec;
            ctx.audio.playFootstep(stepSurface, 1.3, this.pos);
          } else {
            this.footstepTimer = this.profile.footstepIntervalSec;
            ctx.audio.playFootstep(stepSurface, 0.65, this.pos);
          }
          ctx.audio.playHuntDrone(this.pos, Math.random() < 0.35);
        }

        // Capture check (safe while hidden ONLY if cover wasn't blown by LOS or flashlight!)
        if (
          !playerInSafeZone &&
          (!ctx.playerHiding || this.compromisedHiding) &&
          distToPlayer < 1.28 &&
          Math.abs(this.pos.y - ctx.playerPos.y) < 1.5
        ) {
          this.onPlayerCaught();
          this.state = 'recovering';
          this.stateTimer = 6;
          break;
        }

        if (this.huntDurationLeft <= 0 || playerInSafeZone) {
          this.state = 'recovering';
          this.stateTimer = 6;
          this.compromisedHiding = false;
          this.huntCooldown = this.difficulty.huntCooldownSec * this.personality.huntCooldownMult;
          this.isManifested = false;
          this.mesh.visible = false;
          this.onHuntEnd();
        }
        break;
      }

      case 'recovering': {
        if (this.stateTimer <= 0) {
          this.state = 'dormant';
          this.stateTimer = 5;
          const homeWp = WAYPOINTS.find((w) => w.roomId === this.homeRoom) ?? WAYPOINTS[4];
          this.planPathToPosition(homeWp.pos);
        }
        this.moveAlongPath(dt, 1.35);
        break;
      }

      case 'interacting': {
        this.performWorldInteraction(ctx);
        this.state = 'observing';
        this.stateTimer = clamp(4.5 * this.personality.eventIntervalMult, 2.5, 9);
        break;
      }

      case 'investigating': {
        if (this.path.length === 0 || this.stateTimer <= 0) {
          this.state = 'interacting';
          this.stateTimer = 1.0;
        } else {
          this.moveAlongPath(dt, 1.5);
        }
        break;
      }

      case 'manifesting': {
        this.moveAlongPath(dt, 1.0);
        if (this.stateTimer <= 0) {
          this.isManifested = false;
          this.mesh.visible = false;
          this.state = 'observing';
          this.stateTimer = 5.5;
        }
        break;
      }

      case 'stalking': {
        if (this.memory.lastKnownPlayerPos) {
          if (this.path.length === 0) this.planPathToPosition(this.memory.lastKnownPlayerPos);
          this.moveAlongPath(dt, 1.4);
        }
        if (this.stateTimer <= 0) {
          this.state = 'interacting';
        }
        break;
      }

      case 'deceiving': {
        if (this.stateTimer <= 0) {
          // Fake footsteps in adjacent hallway
          const rx = this.pos.x + this.rng.range(-2.2, 2.2);
          const rz = this.pos.z + this.rng.range(-2.2, 2.2);
          ctx.audio.playFootstep('wood', 0.9, { x: rx, y: this.pos.y, z: rz });
          this.state = 'wandering';
          this.stateTimer = 5.0;
        }
        break;
      }

      case 'observing':
      case 'wandering':
      case 'dormant':
      default: {
        this.moveAlongPath(dt, 1.15);
        if (this.stateTimer <= 0) {
          const roll = this.rng.next();
          if (roll < 0.34 * this.personality.activityMult) {
            this.state = 'interacting';
            this.stateTimer = 0.8;
          } else if (roll < 0.56) {
            const stayHome = this.rng.next() < this.profile.anchorBias;
            const targetWp = stayHome
              ? WAYPOINTS.find((w) => w.roomId === this.homeRoom) ?? WAYPOINTS[4]
              : this.rng.pick(WAYPOINTS.filter((w) => w.roomId !== 'exterior_front'));
            this.planPathToPosition(targetWp.pos);
            this.state = 'wandering';
            this.stateTimer = this.rng.range(4.5, 9.0);
          } else if (roll < 0.72 && this.memory.lastKnownPlayerPos && !playerInSafeZone) {
            this.state = 'stalking';
            this.stateTimer = this.rng.range(4.0, 7.0);
          } else if (roll < 0.72 + this.personality.deceptionChance * 0.28) {
            this.state = 'deceiving';
            this.stateTimer = 3.2;
          } else {
            this.state = 'observing';
            this.stateTimer = this.rng.range(3.5, 6.5);
          }
        }
        break;
      }
    }

    this.mesh.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.mesh.rotation.y = this.yaw;
    this.animateMesh(time);
  }

  private performWorldInteraction(ctx: {
    map: KampungMapRuntime;
    audio: AudioEngine;
    evidence: EvidenceSystem;
    powerOn: boolean;
  }): void {
    const roll = this.rng.next();

    // Door interaction + DOOR_TRACE evidence when entity carries it
    if (roll < 0.52 * this.profile.doorSlamWeight) {
      const candidates = [...ctx.map.doors.values()];
      const closest = candidates.sort(
        (a, b) =>
          distXZ(this.pos.x, this.pos.z, a.def.hingePos.x, a.def.hingePos.z) -
          distXZ(this.pos.x, this.pos.z, b.def.hingePos.x, b.def.hingePos.z),
      )[0];
      if (closest) {
        const slam = this.rng.next() < 0.3 * this.profile.doorSlamWeight;
        this.onDoorInteract(closest.def.id, slam);
        ctx.evidence.emitInteractionEmf(closest.def.hingePos, slam);
        if (ctx.evidence.hasReliableEvidence('door_trace')) {
          ctx.map.setDoorTrace(closest.def.id, true);
          ctx.evidence.observedDoorTrace = true;
        }
      }
      return;
    }

    // Fusebox / Electrical surge (stronger bias for Hantu Raya!)
    if (roll < 0.52 + 0.14 * this.profile.electricalSurgeWeight && ctx.powerOn) {
      this.onFuseTrip();
      ctx.evidence.emitInteractionEmf(this.pos, true);
      return;
    }

    // Movable household prop knock (prefer props near the entity's current wing/room)
    if (ctx.map.movableProps.length > 0) {
      const nearbyProps = ctx.map.movableProps.filter(
        (p) => distXZ(this.pos.x, this.pos.z, p.homePos.x, p.homePos.z) < 9.5,
      );
      const pool =
        nearbyProps.length > 0
          ? nearbyProps
          : [...ctx.map.movableProps]
              .sort(
                (a, b) =>
                  distXZ(this.pos.x, this.pos.z, a.homePos.x, a.homePos.z) -
                  distXZ(this.pos.x, this.pos.z, b.homePos.x, b.homePos.z),
              )
              .slice(0, 2);
      const prop = this.rng.pick(pool);
      prop.mesh.position.x = prop.homePos.x + this.rng.range(-0.18, 0.18);
      prop.mesh.position.z = prop.homePos.z + this.rng.range(-0.18, 0.18);
      prop.mesh.rotation.y += this.rng.range(-0.7, 0.7);
      ctx.audio.playParanormalKnock(prop.homePos, 2);
      ctx.evidence.emitInteractionEmf(prop.homePos, false);
    }
  }

  private animateMesh(time: number): void {
    const bob = Math.sin(time * 2.1) * 0.04;
    this.mesh.position.y = this.pos.y + bob;
    for (const v of this.veilParts) {
      v.rotation.z = Math.sin(time * 1.8) * 0.04;
    }
    if (this.torsoParts[1]) {
      this.torsoParts[1].rotation.z = Math.sin(time * 1.3) * 0.16; // unsettling head tilt
    }
  }

  getRoomId(): RoomId {
    return getRoomAtPosition(this.pos.x, this.pos.y, this.pos.z);
  }
}

function rngPickRoom(affinity: RoomId[], rng: SeededRng): RoomId {
  const usable = affinity.filter((r) => ROOM_BY_ID[r]?.isInterior);
  return rng.pick(usable.length > 0 ? usable : INTERIOR_ROOMS);
}
