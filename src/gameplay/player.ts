import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import { getRoomAtPosition, PLAYER_SPAWN_POS, ROOM_BY_ID } from '../data/mapLayout';
import type { AudioEngine } from '../audio/audioEngine';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { HidingSpotDef, RoomId, Vec3 } from '../core/types';

export interface PlayerInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  crouch: boolean;
}

export class PlayerController {
  pos: Vec3 = { ...PLAYER_SPAWN_POS };
  yaw = 0; // 0 looks down -Z toward the house
  pitch = 0.02;

  stamina = 100;
  fear = 8;
  sanity = 100;

  isCrouching = false;
  isSprinting = false;
  isAlive = true;
  hidingSpot: HidingSpotDef | null = null;
  currentRoom: RoomId = 'van_safe_zone';
  noiseLevel = 0; // 0..1 heard by Ghost AI

  private velX = 0;
  private velZ = 0;
  private bobPhase = 0;
  private currentEyeHeight = 1.66;
  private stepTimer = 0;
  private mouseSensitivity = 1.0;

  private input: PlayerInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    crouch: false,
  };

  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchSprint = false;
  private touchCrouch = false;

  private breathParticles: THREE.Points;
  private breathTimer = 0;

  constructor(scene: THREE.Scene) {
    // Subtle cold-breath puff points in front of camera when temp < 3°C
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(18 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.breathParticles = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xd0d8d8,
        size: 0.14,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      }),
    );
    scene.add(this.breathParticles);
  }

  reset(spawn: Vec3): void {
    this.pos = { ...spawn };
    this.yaw = 0;
    this.pitch = 0.03;
    this.velX = 0;
    this.velZ = 0;
    this.stamina = 100;
    this.fear = 6;
    this.sanity = 100;
    this.isCrouching = false;
    this.isSprinting = false;
    this.isAlive = true;
    this.hidingSpot = null;
    this.currentRoom = getRoomAtPosition(spawn.x, spawn.y, spawn.z);
    this.noiseLevel = 0;
    this.currentEyeHeight = 1.66;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchSprint = false;
    this.touchCrouch = false;
  }

  setSensitivity(val: number): void {
    this.mouseSensitivity = val;
  }

  setTouchMove(x: number, z: number): void {
    this.touchMoveX = clamp(x, -1, 1);
    this.touchMoveZ = clamp(z, -1, 1);
  }

  setTouchSprint(down: boolean): void {
    this.touchSprint = down;
  }

  toggleTouchCrouch(): void {
    this.touchCrouch = !this.touchCrouch;
  }

  setKey(code: string, down: boolean): void {
    if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = down;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.backward = down;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = down;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = down;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = down;
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyC') {
      this.input.crouch = down;
    }
  }

  clearKeys(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.sprint = false;
    this.input.crouch = false;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchSprint = false;
  }

  applyLookDelta(dx: number, dy: number): void {
    if (!this.isAlive) return;
    const sens = 0.0021 * this.mouseSensitivity;
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, -1.32, 1.32);
  }

  enterHiding(spot: HidingSpotDef): void {
    this.hidingSpot = spot;
    this.pos = { ...spot.pos };
    // Face outward through the wardrobe slat seam toward the room
    this.yaw = spot.facingYaw;
    this.pitch = -0.02;
    this.velX = 0;
    this.velZ = 0;
  }

  exitHiding(): void {
    if (!this.hidingSpot) return;
    this.pos = { ...this.hidingSpot.exitPos };
    this.hidingSpot = null;
  }

  getEyePosition(): Vec3 {
    return {
      x: this.pos.x,
      y: this.pos.y + this.currentEyeHeight,
      z: this.pos.z,
    };
  }

  getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    return out.normalize();
  }

  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    physics: PhysicsWorld,
    audio: AudioEngine,
    opts: {
      controlsLocked: boolean;
      inDarkRoom: boolean;
      sanityDrainMult: number;
      isHunting: boolean;
      ambientTempC: number;
    },
  ): void {
    if (!this.isAlive) return;

    this.currentRoom = getRoomAtPosition(this.pos.x, this.pos.y, this.pos.z);
    const roomDef = ROOM_BY_ID[this.currentRoom];
    audio.setReverbEnvironment(roomDef.reverbType);

    if (this.hidingSpot) {
      this.isCrouching = true;
      this.isSprinting = false;
      this.noiseLevel = 0.02;
      this.currentEyeHeight = damp(this.currentEyeHeight, 1.38, 10, dt);
      this.stamina = Math.min(100, this.stamina + dt * 20);
    } else if (opts.controlsLocked) {
      this.isCrouching = this.input.crouch || this.touchCrouch;
      const keyZ = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0);
      const keyX = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      const moveZ = clamp(keyZ + this.touchMoveZ, -1, 1);
      const moveX = clamp(keyX + this.touchMoveX, -1, 1);
      const inputMag = Math.min(1, Math.hypot(moveX, moveZ));
      const moving = inputMag > 0.05;

      this.isSprinting =
        (this.input.sprint || this.touchSprint) && moving && !this.isCrouching && this.stamina > 8;
      if (this.isSprinting) {
        this.stamina = Math.max(0, this.stamina - dt * 22);
      } else {
        this.stamina = Math.min(100, this.stamina + dt * (moving ? 8.5 : 15));
      }

      const speed = (this.isCrouching ? 1.45 : this.isSprinting ? 4.25 : 2.55) * (moving ? inputMag : 0);
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      let wishX = fwdX * moveZ + rightX * moveX;
      let wishZ = fwdZ * moveZ + rightZ * moveX;
      const wishLen = Math.hypot(wishX, wishZ);
      if (wishLen > 0.001) {
        wishX = (wishX / wishLen) * speed;
        wishZ = (wishZ / wishLen) * speed;
      }

      this.velX = damp(this.velX, wishX, 11, dt);
      this.velZ = damp(this.velZ, wishZ, 11, dt);

      if (Math.hypot(this.velX, this.velZ) > 0.01) {
        this.pos = physics.movePlayer(this.pos, this.velX * dt, this.velZ * dt, this.isCrouching);
      }

      const horizSpeed = Math.hypot(this.velX, this.velZ);
      this.noiseLevel = horizSpeed < 0.15 ? 0 : this.isCrouching ? 0.18 : this.isSprinting ? 1.0 : 0.48;

      if (horizSpeed > 0.35) {
        this.bobPhase += dt * (this.isSprinting ? 11.5 : this.isCrouching ? 5.2 : 7.8);
        this.stepTimer -= dt;
        if (this.stepTimer <= 0) {
          this.stepTimer = this.isSprinting ? 0.34 : this.isCrouching ? 0.68 : 0.5;
          audio.playFootstep(roomDef.surface, this.isCrouching ? 0.4 : this.isSprinting ? 1.15 : 0.72);
        }
      } else {
        this.stepTimer = 0.08;
      }

      const targetEye = this.isCrouching ? 1.12 : 1.66;
      this.currentEyeHeight = damp(this.currentEyeHeight, targetEye, 10, dt);
    } else {
      this.velX = damp(this.velX, 0, 12, dt);
      this.velZ = damp(this.velZ, 0, 12, dt);
      this.noiseLevel = 0;
    }

    // Subtle Sanity & Fear updates (never exposed as HUD bars — felt via sensory feedback & van monitor)
    if (this.currentRoom === 'van_safe_zone') {
      this.fear = Math.max(0, this.fear - dt * 14);
      this.sanity = Math.min(100, this.sanity + dt * 1.1);
    } else {
      const darkFactor = opts.inDarkRoom ? 1.0 : 0.38;
      const interiorMult = roomDef.isInterior ? 1.0 : 0.45;
      this.sanity = clamp(
        this.sanity - dt * 1.05 * darkFactor * interiorMult * opts.sanityDrainMult,
        0,
        100,
      );
      if (opts.isHunting) {
        this.fear = Math.min(100, this.fear + dt * 22);
      } else {
        const baselineFear = opts.inDarkRoom && roomDef.isInterior ? 30 + (100 - this.sanity) * 0.38 : 12;
        this.fear = damp(this.fear, baselineFear, 0.4, dt);
      }
    }

    // Apply camera transform with very gentle head bob & fear micro-tremor (motion-sickness safe!)
    const bobAmp = this.hidingSpot ? 0 : Math.min(1, Math.hypot(this.velX, this.velZ) / 3.0) * (this.isSprinting ? 0.055 : 0.028);
    const bobY = Math.sin(this.bobPhase) * bobAmp;
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp * 0.4;
    const tremor = this.fear > 65 ? ((Math.sin(performance.now() * 0.027) * 0.004) * ((this.fear - 65) / 35)) : 0;

    camera.position.set(this.pos.x + bobX, this.pos.y + this.currentEyeHeight + bobY, this.pos.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = this.yaw + tremor;
    camera.rotation.x = this.pitch + tremor * 0.6;
    camera.rotation.z = tremor * 0.4;

    const fwd = this.getForwardVector();
    audio.updateListener(this.getEyePosition(), { x: fwd.x, y: fwd.y, z: fwd.z });

    // Cold breath vapor in freezing rooms (< 3.5°C)
    const bpMat = this.breathParticles.material as THREE.PointsMaterial;
    if (opts.ambientTempC < 3.5 && roomDef.isInterior && !this.hidingSpot) {
      this.breathTimer += dt;
      const cycle = (this.breathTimer % 3.2) / 3.2;
      bpMat.opacity = cycle < 0.38 ? Math.sin((cycle / 0.38) * Math.PI) * 0.24 : 0;
      const attr = this.breathParticles.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 18; i++) {
        const s = 0.55 + cycle * 0.45 + (i % 3) * 0.06;
        attr.setXYZ(
          i,
          camera.position.x + fwd.x * s + Math.sin(i * 1.7 + cycle * 3) * 0.08,
          camera.position.y - 0.14 + fwd.y * s + cycle * 0.12 + Math.cos(i) * 0.04,
          camera.position.z + fwd.z * s + Math.cos(i * 2.1) * 0.08,
        );
      }
      attr.needsUpdate = true;
    } else {
      bpMat.opacity = 0;
    }
  }
}
