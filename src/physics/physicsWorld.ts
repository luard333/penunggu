import RAPIER from '@dimforge/rapier3d-compat';
import {
  BACK_SHED_BOUNDS,
  DECK_Y,
  DOORS,
  getGroundHeight,
  HIDING_SPOTS,
  HOUSE_BOUNDS,
  SHED_BOUNDS,
  WAKAF_BOUNDS,
  WALL_SEGMENTS,
} from '../data/mapLayout';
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
    // Expanded exterior ground plane slab (covers 104m x 112m)
    this.addStaticBox(0, -0.25, 2.0, 52, 0.25, 56, true);

    // Raised house deck slab (19.0m x 22.4m across x ∈ [-9.5, 9.5], z ∈ [-15.0, 7.4])
    this.addStaticBox(0, DECK_Y - 0.14, -3.8, 9.55, 0.14, 11.25, true);

    // Orchard shed & East wakaf low floor slabs
    this.addStaticBox(-19.5, 0.03, -9.0, 3.05, 0.03, 2.55, true);
    this.addStaticBox(17.5, 0.09, 3.0, 2.05, 0.09, 2.05, true);

    // 1) Front grand wooden stairs ramp (z=10.0, y=0 up to z=7.4, y=DECK_Y)
    this.addRampZ(0, 0.0, 10.0, DECK_Y, 7.4, 2.7);

    // 2) Rear kitchen wooden stairs ramp (x=-1.5, z=-17.6, y=0 up to z=-15.0, y=DECK_Y)
    this.addRampZ(-1.5, 0.0, -17.6, DECK_Y, -15.0, 2.1);

    // 3) West side veranda stairs ramp (z=-8.75, x=-12.1, y=0 up to x=-9.5, y=DECK_Y)
    this.addRampX(-12.1, 0.0, -9.5, DECK_Y, -8.75, 2.1);

    // Expanded exterior perimeter invisible boundary fences (62m x 80m playable estate)
    this.addStaticBox(-31.5, 2.5, 2.0, 0.5, 3.5, 41.0);
    this.addStaticBox(31.5, 2.5, 2.0, 0.5, 3.5, 41.0);
    this.addStaticBox(0, 2.5, -38.5, 32.0, 3.5, 0.5);
    this.addStaticBox(0, 2.5, 42.5, 32.0, 3.5, 0.5);

    // Investigation van hull & rear workstation desk collider (stops player cleanly in front of monitor!)
    this.addStaticBox(0, 1.2, 32.6, 1.15, 1.2, 1.65);
    this.addStaticBox(-1.12, 1.2, 29.9, 0.12, 1.2, 1.45);
    this.addStaticBox(1.12, 1.2, 29.9, 0.12, 1.2, 1.45);
    this.addStaticBox(0, 0.9, 29.35, 1.05, 0.9, 0.45);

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

    // Hiding wardrobes / alcoves solid colliders (prevents walking through closed cabinets)
    for (const spot of HIDING_SPOTS) {
      this.addStaticBox(spot.pos.x, spot.pos.y + 1.08, spot.pos.z, 0.45, 1.08, 0.53);
    }

    // Front Veranda benches & exterior Tempayan jars
    this.addStaticBox(-7.3, DECK_Y + 0.23, 6.96, 0.92, 0.23, 0.26);
    this.addStaticBox(7.3, DECK_Y + 0.23, 6.96, 0.92, 0.23, 0.26);
    this.addStaticBox(1.95, 0.35, 7.9, 0.28, 0.35, 0.28);
    this.addStaticBox(-9.95, 0.35, -7.05, 0.28, 0.35, 0.28);

    // Living Room (`living_room`) — synced 1:1 with wall-flush sofa, rotated coffee table & almari
    this.addStaticBox(-2.48, DECK_Y + 0.45, -1.03, 0.95, 0.45, 0.39); // rattan sofa
    this.addStaticBox(-2.48, DECK_Y + 0.25, 0.05, 0.66, 0.25, 0.42); // rotated coffee table
    this.addStaticBox(2.55, DECK_Y + 0.9, -1.12, 0.62, 0.9, 0.29); // display almari cabinet

    // Guest Parlour (`anjung`)
    this.addStaticBox(-6.8, DECK_Y + 0.2, 1.95, 0.44, 0.2, 0.44); // low parlour tea table
    this.addStaticBox(-5.05, DECK_Y + 0.4, -1.06, 0.75, 0.4, 0.36); // writing desk
    this.addStaticBox(-5.05, DECK_Y + 0.35, -0.44, 0.22, 0.35, 0.22); // desk chair

    // Second Bedroom (`secondary_bedroom`)
    this.addStaticBox(6.2, DECK_Y + 0.38, -0.44, 0.73, 0.38, 0.98); // secondary bed
    this.addStaticBox(4.95, DECK_Y + 0.38, 3.76, 0.69, 0.38, 0.34); // study desk
    this.addStaticBox(4.95, DECK_Y + 0.35, 3.16, 0.22, 0.35, 0.22); // study chair

    // Central Gallery (`hallway`) — clear of door_main_bed!
    this.addStaticBox(-1.87, DECK_Y + 0.4, -2.45, 0.25, 0.4, 0.58); // side console table

    // Master Bedroom (`main_bedroom`)
    this.addStaticBox(-7.2, DECK_Y + 0.38, -5.45, 0.73, 0.38, 0.98); // master bed
    this.addStaticBox(-5.95, DECK_Y + 0.32, -6.2, 0.24, 0.32, 0.22); // nightstand
    this.addStaticBox(-4.25, DECK_Y + 0.38, -6.1, 0.66, 0.38, 0.32); // vanity dressing table
    this.addStaticBox(-4.25, DECK_Y + 0.24, -5.52, 0.2, 0.24, 0.2); // vanity stool

    // Third Bedroom / Sewing Room (`third_bedroom`)
    this.addStaticBox(8.15, DECK_Y + 0.38, -5.45, 0.73, 0.38, 0.98); // third bed
    this.addStaticBox(5.35, DECK_Y + 0.42, -1.89, 0.56, 0.42, 0.31); // sewing machine table
    this.addStaticBox(5.22, DECK_Y + 0.24, -2.44, 0.2, 0.24, 0.2); // sewing stool

    // Dining Hall (`dining_room`) — loopable family dining table + tucked chairs & flush sideboard
    this.addStaticBox(-3.2, DECK_Y + 0.42, -8.75, 1.32, 0.42, 0.96); // dining table + 6 chairs
    this.addStaticBox(-5.2, DECK_Y + 0.45, -6.845, 0.73, 0.45, 0.28); // buffet sideboard

    // Storage Room (`storage`)
    this.addStaticBox(8.45, DECK_Y + 0.58, -7.08, 0.88, 0.58, 0.48); // stacked crates & sack
    this.addStaticBox(4.2, DECK_Y + 0.32, -10.565, 0.61, 0.32, 0.37); // camphor trunk

    // Wet Kitchen (`kitchen`)
    this.addStaticBox(-8.94, DECK_Y + 0.45, -13.1, 0.48, 0.45, 1.4); // west sink & stove counter
    this.addStaticBox(-6.6, DECK_Y + 0.45, -14.47, 1.1, 0.45, 0.45); // wood-fired dapur kayu hearth
    this.addStaticBox(-7.95, DECK_Y + 0.3, -14.68, 0.19, 0.3, 0.19); // tong gas
    this.addStaticBox(-4.3, DECK_Y + 0.38, -12.85, 0.88, 0.38, 0.88); // round prep table + stools

    // Bathroom (`bathroom`)
    this.addStaticBox(8.53, DECK_Y + 0.48, -14.16, 0.89, 0.48, 0.76); // corner bathroom kolam
    this.addStaticBox(5.8, DECK_Y + 1.0, -11.9, 0.08, 1.0, 0.83); // modesty screen partition

    // Orchard Shed (`Bangsal Kebun`)
    this.addStaticBox(-19.5, 0.5, -11.03, 1.2, 0.5, 0.39); // shed workbench

    // Backyard Firewood & Generator Shed (`Pondok Belakang`) walls, front posts, woodpile & generator
    this.addStaticBox(
      (BACK_SHED_BOUNDS.minX + BACK_SHED_BOUNDS.maxX) * 0.5,
      1.22,
      BACK_SHED_BOUNDS.minZ,
      (BACK_SHED_BOUNDS.maxX - BACK_SHED_BOUNDS.minX) * 0.5,
      1.22,
      0.1,
    );
    this.addStaticBox(BACK_SHED_BOUNDS.minX, 1.22, -23.75, 0.1, 1.22, 2.25);
    this.addStaticBox(BACK_SHED_BOUNDS.maxX, 1.22, -23.75, 0.1, 1.22, 2.25);
    for (const bx of [BACK_SHED_BOUNDS.minX + 0.08, 10.5, BACK_SHED_BOUNDS.maxX - 0.08]) {
      this.addStaticBox(bx, 1.35, BACK_SHED_BOUNDS.maxZ, 0.1, 1.35, 0.1);
    }
    this.addStaticBox(9.2, 0.65, -24.8, 1.06, 0.65, 0.6); // stacked firewood pile
    this.addStaticBox(12.1, 0.55, -24.6, 0.62, 0.55, 0.5); // old diesel generator

    // Backyard Old Village Well (`Perigi Lama`) & Clothesline Poles
    this.addStaticBox(-2.5, 0.55, -23.5, 0.98, 0.55, 0.98);
    this.addStaticBox(-8.2, 1.1, -20.5, 0.1, 1.1, 0.1);
    this.addStaticBox(-4.2, 1.1, -20.5, 0.1, 1.1, 0.1);

    // East Wakaf central low table & 4 corner posts
    this.addStaticBox(17.5, 0.45, 3.0, 0.54, 0.28, 0.54);
    for (const wx of [15.65, 19.35]) {
      for (const wz of [1.15, 4.85]) {
        this.addStaticBox(wx, 1.4, wz, 0.1, 1.4, 0.1);
      }
    }

    // Driveway boundary fence posts & rails
    for (const side of [-1, 1]) {
      this.addStaticBox(side * 7.35, 0.6, 22.0, 3.85, 0.6, 0.12);
    }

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

  private addRampZ(
    cx: number,
    y1: number,
    z1: number,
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
        .setTranslation(cx, cy, cz)
        .setRotation({ x: qx, y: 0, z: 0, w: qw }),
    );
    const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(width * 0.5, 0.08, run * 0.52), body);
    this.floorColliderHandles.add(col.handle);
  }

  private addRampX(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    cz: number,
    width: number,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const run = Math.hypot(dx, dy);
    const pitch = Math.atan2(dy, Math.abs(dx));
    const angle = dx > 0 ? pitch : -pitch;
    const cx = (x1 + x2) * 0.5;
    const cy = (y1 + y2) * 0.5 - 0.08;
    const qz = Math.sin(angle * 0.5);
    const qw = Math.cos(angle * 0.5);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(cx, cy, cz)
        .setRotation({ x: 0, y: 0, z: qz, w: qw }),
    );
    const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(run * 0.52, 0.08, width * 0.5), body);
    this.floorColliderHandles.add(col.handle);
  }

  updateDoorTransform(doorId: string, angleY: number): void {
    const entry = this.doorColliders.get(doorId);
    if (!entry) return;
    const half = angleY * 0.5;
    entry.body.setNextKinematicRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
  }

  getFloorHeightAt(x: number, z: number, currentFootY: number): number {
    if (Math.abs(x) <= 1.45 && z >= 7.35 && z <= 10.05) {
      const t = Math.max(0, Math.min(1, (10.0 - z) / (10.0 - 7.4)));
      return t * DECK_Y;
    }
    if (x >= -2.6 && x <= -0.4 && z >= -17.65 && z <= -14.95) {
      const t = Math.max(0, Math.min(1, (z - -17.6) / (-15.0 - -17.6)));
      return t * DECK_Y;
    }
    if (z >= -9.9 && z <= -7.6 && x >= -12.15 && x <= -9.45) {
      const t = Math.max(0, Math.min(1, (x - -12.1) / (-9.5 - -12.1)));
      return t * DECK_Y;
    }
    if (
      x >= HOUSE_BOUNDS.minX &&
      x <= HOUSE_BOUNDS.maxX &&
      z >= HOUSE_BOUNDS.minZ &&
      z <= HOUSE_BOUNDS.maxZ &&
      currentFootY >= DECK_Y - 0.65
    ) {
      return DECK_Y;
    }
    if (
      x >= SHED_BOUNDS.minX &&
      x <= SHED_BOUNDS.maxX &&
      z >= SHED_BOUNDS.minZ &&
      z <= SHED_BOUNDS.maxZ
    ) {
      return SHED_BOUNDS.floorY;
    }
    if (
      x >= WAKAF_BOUNDS.minX &&
      x <= WAKAF_BOUNDS.maxX &&
      z >= WAKAF_BOUNDS.minZ &&
      z <= WAKAF_BOUNDS.maxZ
    ) {
      return WAKAF_BOUNDS.floorY;
    }
    return getGroundHeight(x, z);
  }

  movePlayer(pos: Vec3, dx: number, dz: number, isCrouching: boolean): Vec3 {
    if (!this.ready) return { x: pos.x + dx, y: pos.y, z: pos.z + dz };

    const halfH = isCrouching ? 0.32 : 0.55;
    const radius = 0.28;
    const footY = this.getFloorHeightAt(pos.x, pos.z, pos.y);
    const centerY = footY + radius + halfH + 0.04;

    let nextX = pos.x + dx;
    let nextZ = pos.z + dz;
    const shape = new RAPIER.Capsule(halfH, radius);

    const checkFree = (tx: number, tz: number): boolean => {
      const ty = this.getFloorHeightAt(tx, tz, footY) + radius + halfH + 0.08;
      if (footY > 0.7 && this.getFloorHeightAt(tx, tz, footY) < 0.25) {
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
