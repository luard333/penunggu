import RAPIER from '@dimforge/rapier3d-compat';
import { DECK_Y, DOORS, getGroundHeight, WALL_SEGMENTS } from '../data/mapLayout';
import type { DoorDef, Vec3 } from '../core/types';

export interface DoorColliderEntry {
  doorId: string;
  body: RAPIER.RigidBody;
  def: DoorDef;
}

export class PhysicsWorld {
  private world: RAPIER.World;
  private playerBody: RAPIER.RigidBody;
  private playerCollider: RAPIER.Collider;
  private doorColliders = new Map<string, DoorColliderEntry>();
  private toolBodies = new Map<string, RAPIER.RigidBody>();
  private floorColliderHandles = new Set<number>();
  private ready = false;

  private constructor(world: RAPIER.World, playerBody: RAPIER.RigidBody, playerCollider: RAPIER.Collider) {
    this.world = world;
    this.playerBody = playerBody;
    this.playerCollider = playerCollider;
    this.ready = true;
  }

  static async create(spawnPos: Vec3): Promise<PhysicsWorld> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -16.0, z: 0 });

    const playerDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawnPos.x,
      spawnPos.y + 0.9,
      spawnPos.z,
    );
    const playerBody = world.createRigidBody(playerDesc);
    const playerCollider = world.createCollider(
      RAPIER.ColliderDesc.capsule(0.55, 0.3),
      playerBody,
    );

    const pw = new PhysicsWorld(world, playerBody, playerCollider);
    pw.buildStaticWorld();
    return pw;
  }

  private buildStaticWorld(): void {
    // Exterior ground plane slab
    this.addStaticBox(0, -0.25, 0, 32, 0.25, 32, true);

    // Raised house deck slab (porch + interior footprint)
    this.addStaticBox(0, DECK_Y - 0.14, -1.55, 5.55, 0.14, 7.0, true);

    // Front wooden stairs ramp (smooth climb from z=7.8, y=0 up to z=5.4, y=DECK_Y)
    this.addRamp(0, 0.0, 7.8, 0, DECK_Y, 5.4, 2.35);

    // Rear kitchen wooden stairs ramp (from z=-10.9, y=0 up to z=-8.5, y=DECK_Y)
    this.addRamp(0, 0.0, -10.9, 0, DECK_Y, -8.5, 1.9);

    // Exterior perimeter invisible boundary fences so player stays in playable clearing
    this.addStaticBox(-16.5, 2.5, 2, 0.5, 3.5, 24);
    this.addStaticBox(16.5, 2.5, 2, 0.5, 3.5, 24);
    this.addStaticBox(0, 2.5, -20.5, 18, 3.5, 0.5);
    this.addStaticBox(0, 2.5, 24.5, 18, 3.5, 0.5);

    // Investigation van hull colliders (front cab & left/right walls leaving rear open!)
    this.addStaticBox(0, 1.2, 20.6, 1.15, 1.2, 1.65);
    this.addStaticBox(-1.12, 1.2, 17.6, 0.1, 1.2, 1.45);
    this.addStaticBox(1.12, 1.2, 17.6, 0.1, 1.2, 1.45);

    // Wall segments derived directly from single-source-of-truth mapLayout
    for (const seg of WALL_SEGMENTS) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz);
      const isX = Math.abs(dx) >= Math.abs(dz);
      const ux = dx / len;
      const uz = dz / len;
      const h = seg.topY - seg.baseY;
      const midY = seg.baseY + h * 0.5;
      const halfT = seg.thickness * 0.5;

      // Only carve passable door openings; windows stay solid waist-to-ceiling
      if (seg.doorOpening) {
        const centerDist = seg.doorOpening.offsetRatio * len;
        const halfDoor = seg.doorOpening.width * 0.5;
        const leftLen = centerDist - halfDoor;
        const rightStart = centerDist + halfDoor;
        const rightLen = len - rightStart;

        if (leftLen > 0.05) {
          const cx = seg.x1 + ux * (leftLen * 0.5);
          const cz = seg.z1 + uz * (leftLen * 0.5);
          this.addStaticBox(cx, midY, cz, isX ? leftLen * 0.5 : halfT, h * 0.5, isX ? halfT : leftLen * 0.5);
        }
        if (rightLen > 0.05) {
          const cx = seg.x1 + ux * (rightStart + rightLen * 0.5);
          const cz = seg.z1 + uz * (rightStart + rightLen * 0.5);
          this.addStaticBox(cx, midY, cz, isX ? rightLen * 0.5 : halfT, h * 0.5, isX ? halfT : rightLen * 0.5);
        }
        // Header lintel above door
        const headH = Math.max(0.15, seg.topY - (seg.baseY + seg.doorOpening.height));
        const hx = seg.x1 + ux * centerDist;
        const hz = seg.z1 + uz * centerDist;
        this.addStaticBox(
          hx,
          seg.baseY + seg.doorOpening.height + headH * 0.5,
          hz,
          isX ? halfDoor : halfT,
          headH * 0.5,
          isX ? halfT : halfDoor,
        );
      } else {
        const cx = (seg.x1 + seg.x2) * 0.5;
        const cz = (seg.z1 + seg.z2) * 0.5;
        this.addStaticBox(cx, midY, cz, isX ? len * 0.5 : halfT, h * 0.5, isX ? halfT : len * 0.5);
      }
    }

    // Major solid furniture collision boxes for authentic movement
    this.addStaticBox(-3.9, DECK_Y + 0.45, 0.7, 0.48, 0.45, 1.05); // rattan sofa
    this.addStaticBox(-2.35, DECK_Y + 0.25, 0.65, 0.5, 0.25, 0.78); // coffee table
    this.addStaticBox(-4.85, DECK_Y + 0.9, -1.15, 0.35, 0.9, 0.65); // almari cabinet
    this.addStaticBox(-3.9, DECK_Y + 0.38, -4.45, 0.9, 0.38, 0.7); // main bed
    this.addStaticBox(3.75, DECK_Y + 0.38, 1.85, 0.85, 0.38, 0.68); // secondary bed
    this.addStaticBox(-4.75, DECK_Y + 0.45, -7.25, 0.5, 0.45, 1.1); // kitchen counter
    this.addStaticBox(-2.45, DECK_Y + 0.38, -7.2, 0.6, 0.38, 0.6); // kitchen table
    this.addStaticBox(4.35, DECK_Y + 0.45, -7.55, 0.75, 0.45, 0.68); // bathroom kolam
    this.addStaticBox(4.2, DECK_Y + 0.55, -2.65, 0.55, 0.55, 0.5); // storage crates
    this.addStaticBox(0, 0.55, -14.8, 0.85, 0.55, 0.85); // backyard well

    // Door kinematic colliders (rotate in lockstep with visual hinges)
    for (const d of DOORS) {
      const desc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        d.hingePos.x,
        d.hingePos.y + d.height * 0.5,
        d.hingePos.z,
      );
      const body = this.world.createRigidBody(desc);
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(d.width * 0.5, d.height * 0.5, d.thickness * 0.5).setTranslation(
          d.width * 0.5,
          0,
          0,
        ),
        body,
      );
      this.doorColliders.set(d.id, { doorId: d.id, body, def: d });
    }
  }

  private addStaticBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    isFloor = false,
  ): void {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
    if (isFloor) this.floorColliderHandles.add(col.handle);
  }

  private addRamp(
    x1: number,
    y1: number,
    z1: number,
    _x2: number,
    y2: number,
    z2: number,
    width: number,
  ): void {
    const dz = z2 - z1;
    const dy = y2 - y1;
    const run = Math.hypot(dz, dy);
    const pitch = Math.atan2(dy, Math.abs(dz));
    const angle = dz < 0 ? pitch : -pitch;
    const cy = (y1 + y2) * 0.5 - 0.08;
    const cz = (z1 + z2) * 0.5;
    const qx = Math.sin(angle * 0.5);
    const qw = Math.cos(angle * 0.5);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(x1, cy, cz)
        .setRotation({ x: qx, y: 0, z: 0, w: qw }),
    );
    const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(width * 0.5, 0.08, run * 0.52), body);
    this.floorColliderHandles.add(col.handle);
  }

  updateDoorTransform(doorId: string, angleY: number): void {
    const entry = this.doorColliders.get(doorId);
    if (!entry) return;
    const half = angleY * 0.5;
    entry.body.setNextKinematicRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
  }

  getFloorHeightAt(x: number, z: number, currentFootY: number): number {
    // Front wooden stairs smooth height interpolation
    if (Math.abs(x) <= 1.25 && z >= 5.35 && z <= 7.85) {
      const t = Math.max(0, Math.min(1, (7.8 - z) / (7.8 - 5.4)));
      return t * DECK_Y;
    }
    // Rear kitchen wooden stairs smooth height interpolation
    if (Math.abs(x) <= 1.0 && z >= -10.95 && z <= -8.45) {
      const t = Math.max(0, Math.min(1, (z - -10.9) / (-8.5 - -10.9)));
      return t * DECK_Y;
    }
    // House deck platform
    if (x >= -5.5 && x <= 5.5 && z >= -8.5 && z <= 5.4 && currentFootY >= DECK_Y - 0.65) {
      return DECK_Y;
    }
    return getGroundHeight(x, z);
  }

  /**
   * Resolves horizontal player movement against walls, furniture, and closed doors
   * using Rapier shape-cast sweep (or iterative axis slide) so movement feels crisp.
   */
  movePlayer(pos: Vec3, dx: number, dz: number, isCrouching: boolean): Vec3 {
    if (!this.ready) return { x: pos.x + dx, y: pos.y, z: pos.z + dz };

    const halfH = isCrouching ? 0.32 : 0.55;
    const radius = 0.28;
    const footY = this.getFloorHeightAt(pos.x, pos.z, pos.y);
    const centerY = footY + radius + halfH + 0.04;

    // Try full XZ move, then slide along X or Z if blocked
    let nextX = pos.x + dx;
    let nextZ = pos.z + dz;
    const shape = new RAPIER.Capsule(halfH, radius);

    const checkFree = (tx: number, tz: number): boolean => {
      const ty = this.getFloorHeightAt(tx, tz, footY) + radius + halfH + 0.08;
      // Check against static deck edge drop-off from elevated house/porch except at stair openings
      if (footY > 0.7 && this.getFloorHeightAt(tx, tz, footY) < 0.2) {
        return false;
      }
      let blocked = false;
      this.world.intersectionsWithShape(
        { x: tx, y: ty, z: tz },
        { x: 0, y: 0, z: 0, w: 1 },
        shape,
        (col) => {
          if (col.handle !== this.playerCollider.handle && !this.floorColliderHandles.has(col.handle)) {
            const bb = col.translation();
            if (bb.y < ty - halfH - 0.15) return true;
            blocked = true;
            return false;
          }
          return true;
        },
        undefined,
        undefined,
        this.playerCollider,
      );
      return !blocked;
    };

    if (!checkFree(nextX, nextZ)) {
      if (checkFree(nextX, pos.z)) {
        nextZ = pos.z;
      } else if (checkFree(pos.x, nextZ)) {
        nextX = pos.x;
      } else {
        nextX = pos.x;
        nextZ = pos.z;
      }
    }

    const finalFloorY = this.getFloorHeightAt(nextX, nextZ, footY);
    this.playerBody.setNextKinematicTranslation({ x: nextX, y: centerY, z: nextZ });
    return { x: nextX, y: finalFloorY, z: nextZ };
  }

  hasLineOfSight(from: Vec3, to: Vec3): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.15) return true;

    const ray = new RAPIER.Ray(from, { x: dx / dist, y: dy / dist, z: dz / dist });
    const hit = this.world.castRay(ray, dist - 0.15, true, undefined, undefined, this.playerCollider);
    return hit === null;
  }

  spawnDroppedToolBody(id: string, pos: Vec3, velocity: Vec3): void {
    this.removeDroppedToolBody(id);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinvel(velocity.x, velocity.y, velocity.z)
        .setLinearDamping(1.8)
        .setAngularDamping(2.4),
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.08, 0.05, 0.12).setRestitution(0.15), body);
    this.toolBodies.set(id, body);
  }

  getDroppedToolPose(id: string): { pos: Vec3; rot: { x: number; y: number; z: number; w: number } } | null {
    const b = this.toolBodies.get(id);
    if (!b) return null;
    const t = b.translation();
    const r = b.rotation();
    return { pos: { x: t.x, y: t.y, z: t.z }, rot: { x: r.x, y: r.y, z: r.z, w: r.w } };
  }

  removeDroppedToolBody(id: string): void {
    const b = this.toolBodies.get(id);
    if (b) {
      this.world.removeRigidBody(b);
      this.toolBodies.delete(id);
    }
  }

  step(dt: number): void {
    this.world.timestep = Math.min(dt, 0.05);
    this.world.step();
  }
}
