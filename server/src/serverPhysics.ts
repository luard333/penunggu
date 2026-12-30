import { DOORS, WALL_SEGMENTS } from '../../src/data/mapLayout.ts';
import type { Vec3 } from '../../src/core/types.ts';

function segIntersects2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): { t: number } | null {
  const denom = (dx - cx) * (az - bz) - (ax - bx) * (dz - cz);
  if (Math.abs(denom) < 1e-6) return null;
  const s = ((dx - cx) * (az - cz) - (ax - cx) * (dz - cz)) / denom;
  const t = ((ax - cx) * (az - bz) - (ax - bx) * (az - cz)) / denom;
  if (s >= 0 && s <= 1 && t >= 0 && t <= 1) {
    return { t };
  }
  return null;
}

/**
 * Pure server-side geometric line-of-sight check against mapLayout WALL_SEGMENTS
 * and currently closed DOORS (zero WASM overhead, matches Rapier world geometry).
 */
export function hasServerLineOfSight(
  from: Vec3,
  to: Vec3,
  doorOpenMap: Map<string, boolean>,
): boolean {
  const minY = Math.min(from.y, to.y);
  const maxY = Math.max(from.y, to.y);

  for (const w of WALL_SEGMENTS) {
    if (!w.blocksLos) continue;
    if (maxY < w.baseY || minY > w.topY) continue;
    const hit = segIntersects2D(from.x, from.z, to.x, to.z, w.x1, w.z1, w.x2, w.z2);
    if (!hit) continue;

    if (w.doorOpening) {
      const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
      const hitDist = hit.t * len;
      const openCenter = w.doorOpening.offsetRatio * len;
      if (Math.abs(hitDist - openCenter) <= w.doorOpening.width * 0.5) {
        // Passed through doorway opening — check if a closed door blocks it!
        if (w.doorOpening.doorId && !doorOpenMap.get(w.doorOpening.doorId)) {
          return false;
        }
        continue;
      }
    }
    return false;
  }

  // Also check closed doors directly in case of oblique angles
  for (const d of DOORS) {
    if (doorOpenMap.get(d.id)) continue;
    if (maxY < d.hingePos.y || minY > d.hingePos.y + d.height) continue;
    const endX = d.hingePos.x + d.width * Math.cos(d.closedAngle);
    const endZ = d.hingePos.z - d.width * Math.sin(d.closedAngle);
    if (segIntersects2D(from.x, from.z, to.x, to.z, d.hingePos.x, d.hingePos.z, endX, endZ)) {
      return false;
    }
  }

  return true;
}

export interface StepValidationResult {
  accepted: boolean;
  pos: Vec3;
  reason?: 'bounds' | 'speed' | 'collision';
}

const WORLD_MIN_X = -31.2;
const WORLD_MAX_X = 31.2;
const WORLD_MIN_Z = -38.2;
const WORLD_MAX_Z = 42.2;
const WORLD_MIN_Y = -0.5;
const WORLD_MAX_Y = 4.6;

/**
 * Authoritative server-side movement validation:
 * - Enforces playable compound bounds
 * - Enforces stance-aware speed limits (crouch / walk / sprint + network jitter tolerance)
 * - Blocks wall-clipping and phasing through closed doors using WALL_SEGMENTS & DOORS
 */
export function validatePlayerStep(
  prevPos: Vec3,
  rawNext: Vec3,
  dtSec: number,
  isSprinting: boolean,
  isCrouching: boolean,
  doorOpenMap: Map<string, boolean>,
): StepValidationResult {
  const x = Number.isFinite(rawNext.x) ? rawNext.x : prevPos.x;
  const y = Number.isFinite(rawNext.y) ? rawNext.y : prevPos.y;
  const z = Number.isFinite(rawNext.z) ? rawNext.z : prevPos.z;

  // 1. Compound bounds check
  if (
    x < WORLD_MIN_X ||
    x > WORLD_MAX_X ||
    z < WORLD_MIN_Z ||
    z > WORLD_MAX_Z ||
    y < WORLD_MIN_Y ||
    y > WORLD_MAX_Y
  ) {
    return {
      accepted: false,
      pos: {
        x: Math.max(WORLD_MIN_X, Math.min(WORLD_MAX_X, prevPos.x)),
        y: Math.max(WORLD_MIN_Y, Math.min(WORLD_MAX_Y, prevPos.y)),
        z: Math.max(WORLD_MIN_Z, Math.min(WORLD_MAX_Z, prevPos.z)),
      },
      reason: 'bounds',
    };
  }

  // 2. Speed limit & vertical step check (with modest jitter buffer for 15 Hz client packets)
  const clampedDt = Math.max(0.04, Math.min(0.5, dtSec));
  const maxSpeed = isCrouching ? 2.4 : isSprinting ? 6.4 : 4.0;
  const horizDist = Math.hypot(x - prevPos.x, z - prevPos.z);
  const maxAllowedHoriz = maxSpeed * clampedDt + 0.65;
  const vertDist = Math.abs(y - prevPos.y);
  const maxAllowedVert = 2.6 * clampedDt + 0.65;

  if (horizDist > maxAllowedHoriz || vertDist > maxAllowedVert) {
    return { accepted: false, pos: { ...prevPos }, reason: 'speed' };
  }

  // 3. Wall & closed-door collision check at waist height (prevents phasing through walls/doors)
  if (horizDist > 0.04) {
    const fromWaist: Vec3 = { x: prevPos.x, y: prevPos.y + 0.85, z: prevPos.z };
    const toWaist: Vec3 = { x, y: y + 0.85, z };
    if (!hasServerLineOfSight(fromWaist, toWaist, doorOpenMap)) {
      return { accepted: false, pos: { ...prevPos }, reason: 'collision' };
    }
  }

  return { accepted: true, pos: { x, y, z } };
}
