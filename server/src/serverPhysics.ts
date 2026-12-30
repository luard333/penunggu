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
