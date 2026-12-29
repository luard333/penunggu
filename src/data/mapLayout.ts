import type {
  DoorDef,
  HidingSpotDef,
  RoomDef,
  RoomId,
  Vec3,
  WallSegmentDef,
  WaypointDef,
} from '../core/types';

export const DECK_Y = 1.35;
export const CEILING_Y = 4.65;
export const ROOF_PEAK_Y = 6.35;
export const WALL_H = CEILING_Y - DECK_Y; // 3.30m

export const SAFE_ZONE_BOUNDS = {
  minX: -4.2,
  maxX: 4.2,
  minZ: 14.0,
  maxZ: 23.0,
};

export const FUSEBOX_POS: Vec3 = { x: 1.38, y: DECK_Y + 1.45, z: -2.5 };
export const VAN_TERMINAL_POS: Vec3 = { x: 0.0, y: 1.15, z: 16.4 };
export const FAMILY_PHOTO_POS: Vec3 = { x: -5.36, y: DECK_Y + 1.62, z: 0.75 };

/**
 * Single source of truth for exterior jungle terrain elevation.
 * Keeps the house footprint, staircases, front path, and investigation van pad flat (0.0m)
 * while adding gentle organic mounds around yard margins and shallow rainwater depressions.
 */
export function getGroundHeight(x: number, z: number): number {
  const houseDistX = Math.max(0, Math.abs(x) - 6.6);
  const houseDistZ = z > 8.6 ? z - 8.6 : z < -11.6 ? -11.6 - z : 0;
  const houseClear = Math.min(1, Math.hypot(houseDistX, houseDistZ) / 3.4);

  const vanDistX = Math.max(0, Math.abs(x) - 4.2);
  const vanDistZ = z > 23.8 ? z - 23.8 : z < 13.4 ? 13.4 - z : 0;
  const vanClear = Math.min(1, Math.hypot(vanDistX, vanDistZ) / 3.0);

  const pathClear = Math.abs(x) < 2.2 && z >= 6.5 && z <= 14.5 ? Math.min(1, Math.abs(x) / 2.2) : 1;
  const wellClear = Math.min(1, Math.hypot(x, z + 14.8) / 2.6);

  const mask = Math.min(houseClear, vanClear, pathClear, wellClear);
  const gentle =
    Math.sin(x * 0.21 + 0.4) * Math.cos(z * 0.17 - 0.3) * 0.22 +
    Math.sin(x * 0.48 - z * 0.34) * 0.08 +
    Math.min(0.65, Math.max(0, (Math.hypot(x, z - 1.5) - 16.5) * 0.055));

  // Shallow rainwater puddle dips
  const p1 = Math.max(0, 1 - Math.hypot((x + 1.4) / 2.2, (z - 9.8) / 1.35)) * -0.045;
  const p2 = Math.max(0, 1 - Math.hypot((x - 2.1) / 1.6, (z - 11.4) / 1.05)) * -0.04;
  return gentle * mask + (p1 + p2) * (mask > 0.2 ? 0.5 : 0);
}

export const ROOMS: RoomDef[] = [
  {
    id: 'van_safe_zone',
    nameEn: 'Investigation Van',
    nameMs: 'Van Siasatan',
    minX: -4.2,
    maxX: 4.2,
    minZ: 14.0,
    maxZ: 23.0,
    floorY: 0,
    ceilingY: 3.0,
    surface: 'mud',
    isInterior: false,
    reverbType: 'exterior',
    baseTempC: 25.4,
    hasLightSwitch: false,
  },
  {
    id: 'porch',
    nameEn: 'Front Porch',
    nameMs: 'Serambi',
    minX: -5.5,
    maxX: 5.5,
    minZ: 3.0,
    maxZ: 5.4,
    floorY: DECK_Y,
    ceilingY: CEILING_Y - 0.35,
    surface: 'wood',
    isInterior: false,
    reverbType: 'exterior',
    baseTempC: 26.2,
    hasLightSwitch: true,
    lightPos: { x: 0.0, y: DECK_Y + 2.55, z: 4.35 },
    lightColor: 0xb8d4d2,
  },
  {
    id: 'living_room',
    nameEn: 'Living Room',
    nameMs: 'Ruang Tamu',
    minX: -5.5,
    maxX: 1.5,
    minZ: -2.0,
    maxZ: 3.0,
    floorY: DECK_Y,
    ceilingY: CEILING_Y,
    surface: 'wood',
    isInterior: true,
    reverbType: 'wood',
    baseTempC: 27.4,
    hasLightSwitch: true,
    lightPos: { x: -2.1, y: CEILING_Y - 0.32, z: 0.6 },
    lightColor: 0xffd093,
    hasCeilingFan: true,
    fanPos: { x: -2.1, y: CEILING_Y - 0.45, z: 0.6 },
  },
  {
    id: 'secondary_bedroom',
    nameEn: 'Secondary Bedroom',
    nameMs: 'Bilik Kedua',
    minX: 1.5,
    maxX: 5.5,
    minZ: -2.0,
    maxZ: 3.0,
    floorY: DECK_Y,
    ceilingY: CEILING_Y,
    surface: 'wood',
    isInterior: true,
    reverbType: 'wood',
    baseTempC: 27.8,
    hasLightSwitch: true,
    lightPos: { x: 3.5, y: CEILING_Y - 0.32, z: 0.5 },
    lightColor: 0xf7c98e,
    hasCeilingFan: false,
  },
  {
    id: 'hallway',
    nameEn: 'Central Hallway',
    nameMs: 'Lorong Tengah',
    minX: -1.5,
    maxX: 1.5,
    minZ: -5.5,
    maxZ: -2.0,
    floorY: DECK_Y,
    ceilingY: CEILING_Y,
    surface: 'wood',
    isInterior: true,
    reverbType: 'wood',
    baseTempC: 27.1,
    hasLightSwitch: true,
    lightPos: { x: 0.0, y: CEILING_Y - 0.45, z: -3.7 },
    lightColor: 0xffba73,
  },
  {
    id: 'main_bedroom',
    nameEn: 'Main Bedroom',
    nameMs: 'Bilik Utama',
    minX: -5.5,
    maxX: -1.5,
    minZ: -5.5,
    maxZ: -2.0,
    floorY: DECK_Y,
    ceilingY: CEILING_Y,
    surface: 'wood',
    isInterior: true,
    reverbType: 'wood',
    baseTempC: 27.5,
    hasLightSwitch: true,
    lightPos: { x: -3.5, y: CEILING_Y - 0.35, z: -3.75 },
    lightColor: 0xffca8a,
  },
  {
    id: 'storage',
    nameEn: 'Storage Room',
    nameMs: 'Bilik Stor',
    minX: 1.5,
    maxX: 5.5,
    minZ: -5.5,
    maxZ: -2.0,
    floorY: DECK_Y,
    ceilingY: CEILING_Y,
    surface: 'wood',
    isInterior: true,
    reverbType: 'wood',
    baseTempC: 28.1,
    hasLightSwitch: true,
    lightPos: { x: 3.5, y: CEILING_Y - 0.35, z: -3.75 },
    lightColor: 0xeeb977,
  },
  {
    id: 'kitchen',
    nameEn: 'Kitchen',
    nameMs: 'Dapur',
    minX: -5.5,
    maxX: 1.5,
    minZ: -8.5,
    maxZ: -5.5,
    floorY: DECK_Y,
    ceilingY: CEILING_Y,
    surface: 'wood',
    isInterior: true,
    reverbType: 'wood',
    baseTempC: 27.9,
    hasLightSwitch: true,
    lightPos: { x: -1.8, y: CEILING_Y - 0.35, z: -7.0 },
    lightColor: 0xe8d9be,
  },
  {
    id: 'bathroom',
    nameEn: 'Bathroom',
    nameMs: 'Bilik Air',
    minX: 1.5,
    maxX: 5.5,
    minZ: -8.5,
    maxZ: -5.5,
    floorY: DECK_Y,
    ceilingY: CEILING_Y,
    surface: 'tile',
    isInterior: true,
    reverbType: 'tile',
    baseTempC: 25.8,
    hasLightSwitch: true,
    lightPos: { x: 3.5, y: CEILING_Y - 0.35, z: -7.0 },
    lightColor: 0xd0e2dc,
  },
  {
    id: 'backyard',
    nameEn: 'Backyard',
    nameMs: 'Halaman Belakang',
    minX: -15.0,
    maxX: 15.0,
    minZ: -20.0,
    maxZ: -8.5,
    floorY: 0,
    ceilingY: 12.0,
    surface: 'mud',
    isInterior: false,
    reverbType: 'exterior',
    baseTempC: 24.9,
    hasLightSwitch: false,
  },
  {
    id: 'exterior_front',
    nameEn: 'Front Yard',
    nameMs: 'Halaman Hadapan',
    minX: -15.0,
    maxX: 15.0,
    minZ: 5.4,
    maxZ: 24.0,
    floorY: 0,
    ceilingY: 12.0,
    surface: 'mud',
    isInterior: false,
    reverbType: 'exterior',
    baseTempC: 25.2,
    hasLightSwitch: false,
  },
];

export const ROOM_BY_ID: Record<RoomId, RoomDef> = Object.fromEntries(
  ROOMS.map((r) => [r.id, r]),
) as Record<RoomId, RoomDef>;

export const INTERIOR_ROOMS: RoomId[] = [
  'living_room',
  'secondary_bedroom',
  'hallway',
  'main_bedroom',
  'storage',
  'kitchen',
  'bathroom',
];

export const LIGHT_SWITCH_POSITIONS: Partial<Record<RoomId, Vec3>> = {
  porch: { x: 0.92, y: DECK_Y + 1.32, z: 3.16 },
  living_room: { x: -0.92, y: DECK_Y + 1.32, z: 2.84 },
  secondary_bedroom: { x: 1.66, y: DECK_Y + 1.32, z: 1.35 },
  hallway: { x: -1.34, y: DECK_Y + 1.32, z: -2.25 },
  main_bedroom: { x: -1.66, y: DECK_Y + 1.32, z: -2.92 },
  storage: { x: 1.66, y: DECK_Y + 1.32, z: -2.92 },
  kitchen: { x: -0.92, y: DECK_Y + 1.32, z: -5.66 },
  bathroom: { x: 1.66, y: DECK_Y + 1.32, z: -6.18 },
};

export const DOORS: DoorDef[] = [
  {
    id: 'door_front',
    roomA: 'porch',
    roomB: 'living_room',
    hingePos: { x: -0.625, y: DECK_Y, z: 3.0 },
    width: 1.25,
    height: 2.3,
    thickness: 0.08,
    closedAngle: 0,
    openAngle: -Math.PI * 0.56,
    isExterior: true,
    startsOpen: false,
  },
  {
    id: 'door_sec_bed',
    roomA: 'living_room',
    roomB: 'secondary_bedroom',
    hingePos: { x: 1.5, y: DECK_Y, z: -0.075 },
    width: 1.15,
    height: 2.25,
    thickness: 0.07,
    closedAngle: Math.PI * 0.5,
    openAngle: Math.PI * 0.5 + Math.PI * 0.54,
    isExterior: false,
  },
  {
    id: 'door_main_bed',
    roomA: 'hallway',
    roomB: 'main_bedroom',
    hingePos: { x: -1.5, y: DECK_Y, z: -4.325 },
    width: 1.15,
    height: 2.25,
    thickness: 0.07,
    closedAngle: Math.PI * 0.5,
    openAngle: Math.PI * 0.5 - Math.PI * 0.54,
    isExterior: false,
  },
  {
    id: 'door_storage',
    roomA: 'hallway',
    roomB: 'storage',
    hingePos: { x: 1.5, y: DECK_Y, z: -4.325 },
    width: 1.15,
    height: 2.25,
    thickness: 0.07,
    closedAngle: Math.PI * 0.5,
    openAngle: Math.PI * 0.5 + Math.PI * 0.54,
    isExterior: false,
  },
  {
    id: 'door_bathroom',
    roomA: 'kitchen',
    roomB: 'bathroom',
    hingePos: { x: 1.5, y: DECK_Y, z: -7.55 },
    width: 1.1,
    height: 2.2,
    thickness: 0.07,
    closedAngle: Math.PI * 0.5,
    openAngle: Math.PI * 0.5 + Math.PI * 0.52,
    isExterior: false,
  },
  {
    id: 'door_back',
    roomA: 'kitchen',
    roomB: 'backyard',
    hingePos: { x: -0.6, y: DECK_Y, z: -8.5 },
    width: 1.2,
    height: 2.25,
    thickness: 0.08,
    closedAngle: 0,
    openAngle: Math.PI * 0.55,
    isExterior: true,
    startsOpen: false,
  },
];

export const WALL_SEGMENTS: WallSegmentDef[] = [
  // Outer Front House Wall (z = 3.0)
  {
    id: 'wall_front_main',
    x1: -5.5,
    z1: 3.0,
    x2: 1.5,
    z2: 3.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    doorOpening: {
      offsetRatio: 5.5 / 7.0,
      width: 1.25,
      height: 2.3,
      doorId: 'door_front',
    },
    windowOpening: {
      offsetRatio: 2.2 / 7.0,
      width: 1.65,
      sillY: DECK_Y + 0.95,
      headY: DECK_Y + 2.35,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_front_sec',
    x1: 1.5,
    z1: 3.0,
    x2: 5.5,
    z2: 3.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    windowOpening: {
      offsetRatio: 0.55,
      width: 1.55,
      sillY: DECK_Y + 0.95,
      headY: DECK_Y + 2.35,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  // Outer West Wall (x = -5.5)
  {
    id: 'wall_west_living',
    x1: -5.5,
    z1: -2.0,
    x2: -5.5,
    z2: 3.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    windowOpening: {
      offsetRatio: 0.52,
      width: 1.9,
      sillY: DECK_Y + 0.92,
      headY: DECK_Y + 2.35,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_west_mainbed',
    x1: -5.5,
    z1: -5.5,
    x2: -5.5,
    z2: -2.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    windowOpening: {
      offsetRatio: 0.5,
      width: 1.4,
      sillY: DECK_Y + 0.95,
      headY: DECK_Y + 2.3,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_west_kitchen',
    x1: -5.5,
    z1: -8.5,
    x2: -5.5,
    z2: -5.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    windowOpening: {
      offsetRatio: 0.5,
      width: 1.35,
      sillY: DECK_Y + 1.05,
      headY: DECK_Y + 2.2,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  // Outer East Wall (x = 5.5)
  {
    id: 'wall_east_secbed',
    x1: 5.5,
    z1: -2.0,
    x2: 5.5,
    z2: 3.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    windowOpening: {
      offsetRatio: 0.5,
      width: 1.65,
      sillY: DECK_Y + 0.95,
      headY: DECK_Y + 2.35,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_east_storage',
    x1: 5.5,
    z1: -5.5,
    x2: 5.5,
    z2: -2.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_east_bath',
    x1: 5.5,
    z1: -8.5,
    x2: 5.5,
    z2: -5.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'tile',
    windowOpening: {
      offsetRatio: 0.5,
      width: 1.0,
      sillY: DECK_Y + 1.85,
      headY: DECK_Y + 2.48,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  // Outer Back Wall (z = -8.5)
  {
    id: 'wall_back_kitchen',
    x1: -5.5,
    z1: -8.5,
    x2: 1.5,
    z2: -8.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'timber',
    doorOpening: {
      offsetRatio: 5.5 / 7.0,
      width: 1.2,
      height: 2.25,
      doorId: 'door_back',
    },
    windowOpening: {
      offsetRatio: 2.3 / 7.0,
      width: 1.35,
      sillY: DECK_Y + 1.05,
      headY: DECK_Y + 2.2,
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_back_bath',
    x1: 1.5,
    z1: -8.5,
    x2: 5.5,
    z2: -8.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.16,
    material: 'tile',
    occludesAudio: true,
    blocksLos: true,
  },
  // Interior Divider Walls
  {
    id: 'wall_living_secbed',
    x1: 1.5,
    z1: -2.0,
    x2: 1.5,
    z2: 3.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'bamboo',
    doorOpening: {
      offsetRatio: 0.5,
      width: 1.15,
      height: 2.25,
      doorId: 'door_sec_bed',
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_z_neg2_west',
    x1: -5.5,
    z1: -2.0,
    x2: -1.5,
    z2: -2.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'bamboo',
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_z_neg2_arch',
    x1: -1.5,
    z1: -2.0,
    x2: 1.5,
    z2: -2.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.14,
    material: 'bamboo',
    doorOpening: {
      offsetRatio: 0.5,
      width: 1.65,
      height: 2.48,
    },
    occludesAudio: false,
    blocksLos: true,
  },
  {
    id: 'wall_z_neg2_east',
    x1: 1.5,
    z1: -2.0,
    x2: 5.5,
    z2: -2.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'bamboo',
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_hall_mainbed',
    x1: -1.5,
    z1: -5.5,
    x2: -1.5,
    z2: -2.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'bamboo',
    doorOpening: {
      offsetRatio: 0.5,
      width: 1.15,
      height: 2.25,
      doorId: 'door_main_bed',
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_hall_storage',
    x1: 1.5,
    z1: -5.5,
    x2: 1.5,
    z2: -2.0,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'bamboo',
    doorOpening: {
      offsetRatio: 0.5,
      width: 1.15,
      height: 2.25,
      doorId: 'door_storage',
    },
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_z_neg55_west',
    x1: -5.5,
    z1: -5.5,
    x2: -1.5,
    z2: -5.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'bamboo',
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_z_neg55_curtain',
    x1: -1.5,
    z1: -5.5,
    x2: 1.5,
    z2: -5.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.14,
    material: 'plaster_wood',
    doorOpening: {
      offsetRatio: 0.5,
      width: 1.35,
      height: 2.32,
      hasCurtain: true,
    },
    occludesAudio: false,
    blocksLos: true,
  },
  {
    id: 'wall_z_neg55_east',
    x1: 1.5,
    z1: -5.5,
    x2: 5.5,
    z2: -5.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'tile',
    occludesAudio: true,
    blocksLos: true,
  },
  {
    id: 'wall_kitchen_bath',
    x1: 1.5,
    z1: -8.5,
    x2: 1.5,
    z2: -5.5,
    baseY: DECK_Y,
    topY: CEILING_Y,
    thickness: 0.13,
    material: 'tile',
    doorOpening: {
      offsetRatio: 0.5,
      width: 1.1,
      height: 2.2,
      doorId: 'door_bathroom',
    },
    occludesAudio: true,
    blocksLos: true,
  },
  // Porch Railings (waist height, low occlusion)
  {
    id: 'rail_porch_left',
    x1: -5.5,
    z1: 5.4,
    x2: -1.1,
    z2: 5.4,
    baseY: DECK_Y,
    topY: DECK_Y + 0.96,
    thickness: 0.1,
    material: 'railing',
    occludesAudio: false,
    blocksLos: false,
  },
  {
    id: 'rail_porch_right',
    x1: 1.1,
    z1: 5.4,
    x2: 5.5,
    z2: 5.4,
    baseY: DECK_Y,
    topY: DECK_Y + 0.96,
    thickness: 0.1,
    material: 'railing',
    occludesAudio: false,
    blocksLos: false,
  },
  {
    id: 'rail_porch_west',
    x1: -5.5,
    z1: 3.0,
    x2: -5.5,
    z2: 5.4,
    baseY: DECK_Y,
    topY: DECK_Y + 0.96,
    thickness: 0.1,
    material: 'railing',
    occludesAudio: false,
    blocksLos: false,
  },
  {
    id: 'rail_porch_east',
    x1: 5.5,
    z1: 3.0,
    x2: 5.5,
    z2: 5.4,
    baseY: DECK_Y,
    topY: DECK_Y + 0.96,
    thickness: 0.1,
    material: 'railing',
    occludesAudio: false,
    blocksLos: false,
  },
];

export const HIDING_SPOTS: HidingSpotDef[] = [
  {
    id: 'hide_main_wardrobe',
    roomId: 'main_bedroom',
    pos: { x: -4.82, y: DECK_Y, z: -2.75 },
    facingYaw: -Math.PI * 0.5,
    exitPos: { x: -3.75, y: DECK_Y, z: -2.75 },
    labelEn: 'Teak Wardrobe',
    labelMs: 'Almari Jati',
    kind: 'wardrobe',
  },
  {
    id: 'hide_sec_wardrobe',
    roomId: 'secondary_bedroom',
    pos: { x: 4.82, y: DECK_Y, z: -1.15 },
    facingYaw: Math.PI * 0.5,
    exitPos: { x: 3.75, y: DECK_Y, z: -1.15 },
    labelEn: 'Wooden Cabinet',
    labelMs: 'Almari Kayu',
    kind: 'almari',
  },
  {
    id: 'hide_storage_alcove',
    roomId: 'storage',
    pos: { x: 4.78, y: DECK_Y, z: -4.75 },
    facingYaw: Math.PI * 0.5,
    exitPos: { x: 3.65, y: DECK_Y, z: -4.65 },
    labelEn: 'Curtained Alcove',
    labelMs: 'Sudut Bertirai',
    kind: 'alcove',
  },
];

// Connected navigation graph for Ghost AI pathfinding (never clips through walls!)
export const WAYPOINTS: WaypointDef[] = [
  { id: 'wp_front_yard', roomId: 'exterior_front', pos: { x: 0.0, y: 0.0, z: 9.2 }, neighbors: ['wp_porch_mid'] },
  { id: 'wp_porch_mid', roomId: 'porch', pos: { x: 0.0, y: DECK_Y, z: 4.15 }, neighbors: ['wp_front_yard', 'wp_porch_west', 'wp_porch_east', 'wp_living_entry'] },
  { id: 'wp_porch_west', roomId: 'porch', pos: { x: -3.6, y: DECK_Y, z: 4.15 }, neighbors: ['wp_porch_mid'] },
  { id: 'wp_porch_east', roomId: 'porch', pos: { x: 3.6, y: DECK_Y, z: 4.15 }, neighbors: ['wp_porch_mid'] },

  { id: 'wp_living_entry', roomId: 'living_room', pos: { x: 0.0, y: DECK_Y, z: 1.9 }, neighbors: ['wp_porch_mid', 'wp_living_mid', 'wp_living_sec_door', 'wp_living_hall_door'] },
  { id: 'wp_living_mid', roomId: 'living_room', pos: { x: -2.4, y: DECK_Y, z: 0.6 }, neighbors: ['wp_living_entry', 'wp_living_corner'] },
  { id: 'wp_living_corner', roomId: 'living_room', pos: { x: -4.1, y: DECK_Y, z: -0.9 }, neighbors: ['wp_living_mid', 'wp_living_hall_door'] },
  { id: 'wp_living_sec_door', roomId: 'living_room', pos: { x: 0.7, y: DECK_Y, z: 0.5 }, neighbors: ['wp_living_entry', 'wp_sec_mid'] },
  { id: 'wp_living_hall_door', roomId: 'living_room', pos: { x: 0.0, y: DECK_Y, z: -1.1 }, neighbors: ['wp_living_entry', 'wp_living_corner', 'wp_hall_mid'] },

  { id: 'wp_sec_mid', roomId: 'secondary_bedroom', pos: { x: 3.1, y: DECK_Y, z: 0.5 }, neighbors: ['wp_living_sec_door', 'wp_sec_back'] },
  { id: 'wp_sec_back', roomId: 'secondary_bedroom', pos: { x: 3.2, y: DECK_Y, z: -1.0 }, neighbors: ['wp_sec_mid'] },

  { id: 'wp_hall_mid', roomId: 'hallway', pos: { x: 0.0, y: DECK_Y, z: -3.75 }, neighbors: ['wp_living_hall_door', 'wp_main_mid', 'wp_storage_mid', 'wp_kitchen_entry'] },

  { id: 'wp_main_mid', roomId: 'main_bedroom', pos: { x: -3.1, y: DECK_Y, z: -3.75 }, neighbors: ['wp_hall_mid', 'wp_main_corner'] },
  { id: 'wp_main_corner', roomId: 'main_bedroom', pos: { x: -3.8, y: DECK_Y, z: -2.85 }, neighbors: ['wp_main_mid'] },

  { id: 'wp_storage_mid', roomId: 'storage', pos: { x: 3.1, y: DECK_Y, z: -3.75 }, neighbors: ['wp_hall_mid', 'wp_storage_back'] },
  { id: 'wp_storage_back', roomId: 'storage', pos: { x: 3.6, y: DECK_Y, z: -4.7 }, neighbors: ['wp_storage_mid'] },

  { id: 'wp_kitchen_entry', roomId: 'kitchen', pos: { x: 0.0, y: DECK_Y, z: -6.9 }, neighbors: ['wp_hall_mid', 'wp_kitchen_west', 'wp_bath_mid', 'wp_backyard_mid'] },
  { id: 'wp_kitchen_west', roomId: 'kitchen', pos: { x: -3.2, y: DECK_Y, z: -7.0 }, neighbors: ['wp_kitchen_entry'] },

  { id: 'wp_bath_mid', roomId: 'bathroom', pos: { x: 3.1, y: DECK_Y, z: -7.0 }, neighbors: ['wp_kitchen_entry'] },

  { id: 'wp_backyard_mid', roomId: 'backyard', pos: { x: 0.0, y: 0.0, z: -12.0 }, neighbors: ['wp_kitchen_entry', 'wp_backyard_west'] },
  { id: 'wp_backyard_west', roomId: 'backyard', pos: { x: -4.5, y: 0.0, z: -13.5 }, neighbors: ['wp_backyard_mid'] },
];

export const WAYPOINT_BY_ID: Record<string, WaypointDef> = Object.fromEntries(
  WAYPOINTS.map((w) => [w.id, w]),
);

export function getRoomAtPosition(x: number, y: number, z: number): RoomId {
  if (
    x >= SAFE_ZONE_BOUNDS.minX &&
    x <= SAFE_ZONE_BOUNDS.maxX &&
    z >= SAFE_ZONE_BOUNDS.minZ &&
    z <= SAFE_ZONE_BOUNDS.maxZ
  ) {
    return 'van_safe_zone';
  }
  if (y >= DECK_Y - 0.55) {
    for (const room of ROOMS) {
      if (
        room.floorY > 0.5 &&
        x >= room.minX &&
        x <= room.maxX &&
        z >= room.minZ &&
        z <= room.maxZ
      ) {
        return room.id;
      }
    }
  }
  if (z < -8.5) return 'backyard';
  return 'exterior_front';
}

export function isInsideHouse(roomId: RoomId): boolean {
  return ROOM_BY_ID[roomId].isInterior;
}
