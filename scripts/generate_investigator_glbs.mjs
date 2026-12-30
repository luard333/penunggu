/**
 * Generates 4 original, optimized, semi-realistic skinned glTF 2.0 (.glb)
 * Malaysian paranormal investigator avatars with 20-bone humanoid skeletons
 * and 8 embedded AnimationClips (Idle, Walk, Run, Crouch, HoldEquip,
 * AimFlashlight, Interact, Death).
 *
 * Run: node scripts/generate_investigator_glbs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('public/models');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 20-bone humanoid hierarchy (rest T-pose/A-pose in meters, Y-up, facing +Z)
const BONES = [
  { name: 'Root', parent: -1, pos: [0, 0, 0] }, // 0
  { name: 'Hips', parent: 0, pos: [0, 0.94, 0] }, // 1
  { name: 'Spine', parent: 1, pos: [0, 0.16, 0] }, // 2 (world y=1.10)
  { name: 'Chest', parent: 2, pos: [0, 0.24, 0] }, // 3 (world y=1.34)
  { name: 'Neck', parent: 3, pos: [0, 0.16, 0] }, // 4 (world y=1.50)
  { name: 'Head', parent: 4, pos: [0, 0.1, 0.01] }, // 5 (world y=1.60)
  { name: 'ShoulderL', parent: 3, pos: [0.09, 0.11, 0] }, // 6 (world x=0.09, y=1.45)
  { name: 'UpperArmL', parent: 6, pos: [0.11, -0.02, 0] }, // 7 (world x=0.20, y=1.43)
  { name: 'ForearmL', parent: 7, pos: [0.03, -0.28, 0] }, // 8 (world x=0.23, y=1.15)
  { name: 'HandL', parent: 8, pos: [0.02, -0.26, 0] }, // 9 (world x=0.25, y=0.89)
  { name: 'ShoulderR', parent: 3, pos: [-0.09, 0.11, 0] }, // 10
  { name: 'UpperArmR', parent: 10, pos: [-0.11, -0.02, 0] }, // 11
  { name: 'ForearmR', parent: 11, pos: [-0.03, -0.28, 0] }, // 12
  { name: 'HandR', parent: 12, pos: [-0.02, -0.26, 0] }, // 13
  { name: 'ThighL', parent: 1, pos: [0.1, -0.04, 0] }, // 14 (world x=0.10, y=0.90)
  { name: 'ShinL', parent: 14, pos: [0, -0.43, 0] }, // 15 (world y=0.47)
  { name: 'FootL', parent: 15, pos: [0, -0.4, 0.04] }, // 16 (world y=0.07)
  { name: 'ThighR', parent: 1, pos: [-0.1, -0.04, 0] }, // 17
  { name: 'ShinR', parent: 17, pos: [0, -0.43, 0] }, // 18
  { name: 'FootR', parent: 18, pos: [0, -0.4, 0.04] }, // 19
];

const WORLD_POS = [];
for (let i = 0; i < BONES.length; i++) {
  const b = BONES[i];
  if (b.parent < 0) {
    WORLD_POS.push([...b.pos]);
  } else {
    const p = WORLD_POS[b.parent];
    WORLD_POS.push([p[0] + b.pos[0], p[1] + b.pos[1], p[2] + b.pos[2]]);
  }
}

const CHARACTERS = [
  {
    id: 'amir',
    heightScale: 1.02,
    shoulderScale: 1.05,
    skin: [0.64, 0.46, 0.34],
    hair: [0.09, 0.08, 0.07],
    jacket: [0.22, 0.27, 0.21], // olive tactical field jacket
    shirt: [0.17, 0.18, 0.19],
    pants: [0.16, 0.17, 0.15], // dark cargo pants
    boots: [0.14, 0.11, 0.09],
    gear: [0.25, 0.23, 0.19],
    hasHijab: false,
    hasBun: false,
    hasHeadband: false,
    hasSatchel: false,
  },
  {
    id: 'farah',
    heightScale: 0.94,
    shoulderScale: 0.9,
    skin: [0.67, 0.49, 0.37],
    hair: [0.13, 0.16, 0.18], // charcoal-slate tudung/hijab
    jacket: [0.15, 0.24, 0.28], // navy-teal field windbreaker
    shirt: [0.14, 0.17, 0.19],
    pants: [0.13, 0.15, 0.16],
    boots: [0.13, 0.11, 0.1],
    gear: [0.28, 0.25, 0.21],
    hasHijab: true,
    hasBun: false,
    hasHeadband: false,
    hasSatchel: false,
  },
  {
    id: 'daniel',
    heightScale: 1.0,
    shoulderScale: 1.02,
    skin: [0.69, 0.52, 0.39],
    hair: [0.1, 0.09, 0.08],
    jacket: [0.24, 0.25, 0.26], // slate utility vest/parka
    shirt: [0.14, 0.15, 0.16],
    pants: [0.25, 0.24, 0.19], // khaki-olive cargo
    boots: [0.12, 0.11, 0.1],
    gear: [0.19, 0.21, 0.22],
    hasHijab: false,
    hasBun: false,
    hasHeadband: true,
    hasSatchel: false,
  },
  {
    id: 'maya',
    heightScale: 0.96,
    shoulderScale: 0.92,
    skin: [0.73, 0.56, 0.44],
    hair: [0.11, 0.09, 0.08],
    jacket: [0.29, 0.26, 0.2], // earth-moss field overshirt
    shirt: [0.21, 0.2, 0.18],
    pants: [0.14, 0.16, 0.19], // dark field denim
    boots: [0.17, 0.12, 0.09],
    gear: [0.33, 0.24, 0.17], // leather archival satchel
    hasHijab: false,
    hasBun: true,
    hasHeadband: false,
    hasSatchel: true,
  },
];

function createMeshBuilder() {
  const positions = [];
  const normals = [];
  const colors = [];
  const joints = [];
  const weights = [];
  const indices = [];

  function addVert(x, y, z, nx, ny, nz, rgb, j4, w4) {
    const idx = positions.length / 3;
    const nl = Math.hypot(nx, ny, nz) || 1;
    positions.push(x, y, z);
    normals.push(nx / nl, ny / nl, nz / nl);
    colors.push(rgb[0], rgb[1], rgb[2]);
    joints.push(j4[0], j4[1], j4[2], j4[3]);
    const ws = w4[0] + w4[1] + w4[2] + w4[3] || 1;
    weights.push(w4[0] / ws, w4[1] / ws, w4[2] / ws, w4[3] / ws);
    return idx;
  }

  /**
   * Builds a smooth lofted organic tube from an array of cross-section rings:
   * ring = { cx, cy, cz, rx, rz, color, j4, w4, bulgeZ?: number }
   */
  function addLoft(rings, segs = 14, capBottom = false, capTop = false) {
    const startIdx = positions.length / 3;
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const prev = rings[Math.max(0, r - 1)];
      const next = rings[Math.min(rings.length - 1, r + 1)];
      const dy = next.cy - prev.cy;
      const dr = (next.rx - prev.rx + (next.rz - prev.rz)) * 0.5;
      const nyTilt = Math.abs(dy) > 1e-4 ? -dr / Math.abs(dy) : 0;

      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const frontBulge = sa > 0 ? (ring.bulgeZ ?? 0) * sa : 0;
        const x = ring.cx + ca * ring.rx;
        const z = ring.cz + sa * ring.rz + frontBulge;
        const y = ring.cy;
        addVert(x, y, z, ca, nyTilt * 0.35, sa, ring.color, ring.j4, ring.w4);
      }
    }

    for (let r = 0; r < rings.length - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const sNext = (s + 1) % segs;
        const a = startIdx + r * segs + s;
        const b = startIdx + r * segs + sNext;
        const c = startIdx + (r + 1) * segs + sNext;
        const d = startIdx + (r + 1) * segs + s;
        indices.push(a, c, b, a, d, c);
      }
    }

    if (capBottom && rings.length > 0) {
      const r0 = rings[0];
      const cIdx = addVert(r0.cx, r0.cy, r0.cz, 0, -1, 0, r0.color, r0.j4, r0.w4);
      for (let s = 0; s < segs; s++) {
        const sNext = (s + 1) % segs;
        indices.push(cIdx, startIdx + s, startIdx + sNext);
      }
    }
    if (capTop && rings.length > 0) {
      const rn = rings[rings.length - 1];
      const base = startIdx + (rings.length - 1) * segs;
      const cIdx = addVert(rn.cx, rn.cy, rn.cz, 0, 1, 0, rn.color, rn.j4, rn.w4);
      for (let s = 0; s < segs; s++) {
        const sNext = (s + 1) % segs;
        indices.push(cIdx, base + sNext, base + s);
      }
    }
  }

  function addBox(cx, cy, cz, hx, hy, hz, color, j4, w4) {
    const faces = [
      { n: [1, 0, 0], v: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
      { n: [-1, 0, 0], v: [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]] },
      { n: [0, 1, 0], v: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
      { n: [0, -1, 0], v: [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]] },
      { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
      { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
    ];
    for (const f of faces) {
      const b = positions.length / 3;
      for (const p of f.v) {
        addVert(cx + p[0] * hx, cy + p[1] * hy, cz + p[2] * hz, f.n[0], f.n[1], f.n[2], color, j4, w4);
      }
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }

  return { positions, normals, colors, joints, weights, indices, addLoft, addBox };
}

function buildCharacterGeometry(cfg) {
  const m = createMeshBuilder();
  const hs = cfg.heightScale;
  const ss = cfg.shoulderScale;

  // 1) Continuous Anatomically Sculpted Torso (Pelvis -> Waist -> Chest -> Shoulders -> Neck)
  m.addLoft(
    [
      { cx: 0, cy: 0.86 * hs, cz: 0, rx: 0.165 * ss, rz: 0.115, color: cfg.pants, j4: [1, 0, 0, 0], w4: [1, 0, 0, 0] },
      { cx: 0, cy: 0.96 * hs, cz: 0, rx: 0.172 * ss, rz: 0.122, color: cfg.gear, j4: [1, 2, 0, 0], w4: [0.85, 0.15, 0, 0] }, // utility belt
      { cx: 0, cy: 1.02 * hs, cz: 0, rx: 0.168 * ss, rz: 0.118, color: cfg.jacket, j4: [1, 2, 0, 0], w4: [0.45, 0.55, 0, 0] },
      { cx: 0, cy: 1.14 * hs, cz: 0.005, rx: 0.162 * ss, rz: 0.116, color: cfg.jacket, j4: [2, 3, 0, 0], w4: [0.7, 0.3, 0, 0], bulgeZ: 0.015 },
      { cx: 0, cy: 1.29 * hs, cz: 0.01, rx: 0.195 * ss, rz: 0.128, color: cfg.jacket, j4: [2, 3, 0, 0], w4: [0.25, 0.75, 0, 0], bulgeZ: 0.025 },
      { cx: 0, cy: 1.43 * hs, cz: 0.005, rx: 0.218 * ss, rz: 0.118, color: cfg.jacket, j4: [3, 4, 0, 0], w4: [0.88, 0.12, 0, 0] },
      { cx: 0, cy: 1.48 * hs, cz: 0.0, rx: 0.115 * ss, rz: 0.088, color: cfg.hasHijab ? cfg.hair : cfg.shirt, j4: [3, 4, 0, 0], w4: [0.35, 0.65, 0, 0] },
      { cx: 0, cy: 1.54 * hs, cz: 0.005, rx: 0.062, rz: 0.062, color: cfg.hasHijab ? cfg.hair : cfg.skin, j4: [4, 5, 0, 0], w4: [0.6, 0.4, 0, 0] },
    ],
    16,
    true,
    false,
  );

  // 2) Sculpted Anatomical Head (Jaw -> Cheeks/Nose -> Brow -> Cranium)
  m.addLoft(
    [
      { cx: 0, cy: 1.54 * hs, cz: 0.01, rx: 0.056, rz: 0.064, color: cfg.hasHijab ? cfg.hair : cfg.skin, j4: [4, 5, 0, 0], w4: [0.35, 0.65, 0, 0] },
      { cx: 0, cy: 1.59 * hs, cz: 0.015, rx: 0.076, rz: 0.088, color: cfg.skin, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0], bulgeZ: 0.012 },
      { cx: 0, cy: 1.65 * hs, cz: 0.015, rx: 0.088, rz: 0.098, color: cfg.skin, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0], bulgeZ: 0.018 }, // cheekbones/nose
      { cx: 0, cy: 1.71 * hs, cz: 0.01, rx: 0.09, rz: 0.1, color: cfg.hasHijab ? cfg.hair : cfg.skin, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
      { cx: 0, cy: 1.76 * hs, cz: 0.005, rx: 0.084, rz: 0.094, color: cfg.hair, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
      { cx: 0, cy: 1.8 * hs, cz: 0.0, rx: 0.052, rz: 0.058, color: cfg.hair, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
    ],
    16,
    true,
    true,
  );

  // Subtle dark eyes & brow ridge for semi-realistic readability
  for (const ex of [-0.032, 0.032]) {
    m.addBox(ex, 1.675 * hs, 0.106, 0.012, 0.007, 0.008, [0.1, 0.09, 0.08], [5, 0, 0, 0], [1, 0, 0, 0]);
  }

  // Cultural / role headwear & hair silhouettes
  if (cfg.hasHijab) {
    // Draped tudung / hijab framing head smoothly down onto shoulders
    m.addLoft(
      [
        { cx: 0, cy: 1.43 * hs, cz: -0.005, rx: 0.195 * ss, rz: 0.135, color: cfg.hair, j4: [3, 4, 0, 0], w4: [0.7, 0.3, 0, 0] },
        { cx: 0, cy: 1.52 * hs, cz: -0.01, rx: 0.115, rz: 0.105, color: cfg.hair, j4: [4, 5, 0, 0], w4: [0.55, 0.45, 0, 0] },
        { cx: 0, cy: 1.66 * hs, cz: -0.012, rx: 0.098, rz: 0.106, color: cfg.hair, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
        { cx: 0, cy: 1.78 * hs, cz: -0.005, rx: 0.086, rz: 0.096, color: cfg.hair, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
      ],
      14,
      false,
      true,
    );
  } else if (cfg.hasBun) {
    m.addLoft(
      [
        { cx: 0, cy: 1.61 * hs, cz: -0.108, rx: 0.036, rz: 0.034, color: cfg.hair, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
        { cx: 0, cy: 1.65 * hs, cz: -0.125, rx: 0.048, rz: 0.044, color: cfg.hair, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
        { cx: 0, cy: 1.69 * hs, cz: -0.108, rx: 0.032, rz: 0.03, color: cfg.hair, j4: [5, 0, 0, 0], w4: [1, 0, 0, 0] },
      ],
      10,
      true,
      true,
    );
  }
  if (cfg.hasHeadband) {
    m.addBox(0, 1.715 * hs, 0.098, 0.032, 0.018, 0.018, [0.35, 0.38, 0.4], [5, 0, 0, 0], [1, 0, 0, 0]);
  }

  // Chest radio harness / utility pouches / archival satchel
  m.addBox(0.085 * ss, 1.32 * hs, 0.135, 0.035, 0.055, 0.025, cfg.gear, [3, 0, 0, 0], [1, 0, 0, 0]);
  m.addBox(-0.15 * ss, 0.96 * hs, 0.04, 0.032, 0.058, 0.048, cfg.gear, [1, 0, 0, 0], [1, 0, 0, 0]);
  if (cfg.hasSatchel) {
    m.addBox(0.18 * ss, 0.93 * hs, -0.02, 0.045, 0.095, 0.085, cfg.gear, [1, 0, 0, 0], [1, 0, 0, 0]);
  }

  // 3) Left & Right Tapered Anatomical Arms (Shoulder -> Bicep -> Elbow -> Forearm -> Wrist -> Hand)
  for (const side of [1, -1]) {
    const sh = side > 0 ? 6 : 10;
    const ua = side > 0 ? 7 : 11;
    const fa = side > 0 ? 8 : 12;
    const ha = side > 0 ? 9 : 13;
    const x0 = side * 0.2 * ss;
    const x1 = side * 0.23 * ss;
    const x2 = side * 0.25 * ss;
    m.addLoft(
      [
        { cx: x0, cy: 1.44 * hs, cz: 0, rx: 0.062, rz: 0.062, color: cfg.jacket, j4: [sh, ua, 3, 0], w4: [0.4, 0.45, 0.15, 0] },
        { cx: x0 + side * 0.015, cy: 1.29 * hs, cz: 0, rx: 0.054, rz: 0.054, color: cfg.jacket, j4: [ua, fa, 0, 0], w4: [0.85, 0.15, 0, 0] },
        { cx: x1, cy: 1.15 * hs, cz: -0.005, rx: 0.046, rz: 0.046, color: cfg.jacket, j4: [ua, fa, 0, 0], w4: [0.45, 0.55, 0, 0] },
        { cx: x1 + side * 0.01, cy: 1.01 * hs, cz: 0, rx: 0.04, rz: 0.04, color: cfg.jacket, j4: [fa, ha, 0, 0], w4: [0.88, 0.12, 0, 0] },
        { cx: x2, cy: 0.9 * hs, cz: 0.005, rx: 0.032, rz: 0.028, color: cfg.skin, j4: [fa, ha, 0, 0], w4: [0.25, 0.75, 0, 0] },
        { cx: x2, cy: 0.81 * hs, cz: 0.01, rx: 0.036, rz: 0.024, color: cfg.skin, j4: [ha, 0, 0, 0], w4: [1, 0, 0, 0] },
      ],
      12,
      true,
      true,
    );
  }

  // 4) Left & Right Tapered Anatomical Legs & Contoured Field Boots
  for (const side of [1, -1]) {
    const th = side > 0 ? 14 : 17;
    const sn = side > 0 ? 15 : 18;
    const ft = side > 0 ? 16 : 19;
    const lx = side * 0.102 * ss;
    m.addLoft(
      [
        { cx: lx, cy: 0.9 * hs, cz: 0, rx: 0.082 * ss, rz: 0.086, color: cfg.pants, j4: [1, th, 0, 0], w4: [0.35, 0.65, 0, 0] },
        { cx: lx, cy: 0.68 * hs, cz: 0.005, rx: 0.072, rz: 0.074, color: cfg.pants, j4: [th, sn, 0, 0], w4: [0.88, 0.12, 0, 0] },
        { cx: lx, cy: 0.47 * hs, cz: 0.008, rx: 0.06, rz: 0.062, color: cfg.pants, j4: [th, sn, 0, 0], w4: [0.45, 0.55, 0, 0] },
        { cx: lx, cy: 0.25 * hs, cz: -0.004, rx: 0.056, rz: 0.06, color: cfg.pants, j4: [sn, ft, 0, 0], w4: [0.9, 0.1, 0, 0] },
        { cx: lx, cy: 0.11 * hs, cz: 0.0, rx: 0.048, rz: 0.052, color: cfg.boots, j4: [sn, ft, 0, 0], w4: [0.3, 0.7, 0, 0] },
        { cx: lx, cy: 0.02, cz: 0.045, rx: 0.055, rz: 0.115, color: cfg.boots, j4: [ft, 0, 0, 0], w4: [1, 0, 0, 0] },
      ],
      12,
      true,
      true,
    );
  }

  return m;
}

function quatFromEulerXYZ(rx, ry, rz) {
  const cx = Math.cos(rx * 0.5);
  const sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5);
  const sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5);
  const sz = Math.sin(rz * 0.5);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

function buildAnimationClips() {
  const clips = [];

  function makeClip(name, times, tracks) {
    clips.push({ name, times, tracks });
  }

  // 1) Idle (2.4s subtle breathing)
  makeClip('Idle', [0, 1.2, 2.4], [
    { bone: 2, path: 'rotation', values: [quatFromEulerXYZ(0.02, 0, 0), quatFromEulerXYZ(-0.02, 0, 0), quatFromEulerXYZ(0.02, 0, 0)] },
    { bone: 7, path: 'rotation', values: [quatFromEulerXYZ(0.08, 0, 0.08), quatFromEulerXYZ(0.11, 0, 0.1), quatFromEulerXYZ(0.08, 0, 0.08)] },
    { bone: 11, path: 'rotation', values: [quatFromEulerXYZ(0.08, 0, -0.08), quatFromEulerXYZ(0.11, 0, -0.1), quatFromEulerXYZ(0.08, 0, -0.08)] },
  ]);

  // 2) Walk (0.9s bipedal stride)
  makeClip('Walk', [0, 0.225, 0.45, 0.675, 0.9], [
    { bone: 1, path: 'translation', values: [[0, 0.94, 0], [0, 0.97, 0], [0, 0.94, 0], [0, 0.97, 0], [0, 0.94, 0]] },
    { bone: 14, path: 'rotation', values: [quatFromEulerXYZ(-0.42, 0, 0), quatFromEulerXYZ(0, 0, 0), quatFromEulerXYZ(0.38, 0, 0), quatFromEulerXYZ(0, 0, 0), quatFromEulerXYZ(-0.42, 0, 0)] },
    { bone: 15, path: 'rotation', values: [quatFromEulerXYZ(0.18, 0, 0), quatFromEulerXYZ(0.05, 0, 0), quatFromEulerXYZ(0.42, 0, 0), quatFromEulerXYZ(0.55, 0, 0), quatFromEulerXYZ(0.18, 0, 0)] },
    { bone: 17, path: 'rotation', values: [quatFromEulerXYZ(0.38, 0, 0), quatFromEulerXYZ(0, 0, 0), quatFromEulerXYZ(-0.42, 0, 0), quatFromEulerXYZ(0, 0, 0), quatFromEulerXYZ(0.38, 0, 0)] },
    { bone: 18, path: 'rotation', values: [quatFromEulerXYZ(0.42, 0, 0), quatFromEulerXYZ(0.55, 0, 0), quatFromEulerXYZ(0.18, 0, 0), quatFromEulerXYZ(0.05, 0, 0), quatFromEulerXYZ(0.42, 0, 0)] },
    { bone: 7, path: 'rotation', values: [quatFromEulerXYZ(0.28, 0, 0.06), quatFromEulerXYZ(0, 0, 0.06), quatFromEulerXYZ(-0.28, 0, 0.06), quatFromEulerXYZ(0, 0, 0.06), quatFromEulerXYZ(0.28, 0, 0.06)] },
    { bone: 11, path: 'rotation', values: [quatFromEulerXYZ(-0.28, 0, -0.06), quatFromEulerXYZ(0, 0, -0.06), quatFromEulerXYZ(0.28, 0, -0.06), quatFromEulerXYZ(0, 0, -0.06), quatFromEulerXYZ(-0.28, 0, -0.06)] },
  ]);

  // 3) Run (0.58s fast sprint cycle)
  makeClip('Run', [0, 0.145, 0.29, 0.435, 0.58], [
    { bone: 1, path: 'translation', values: [[0, 0.9, 0], [0, 0.98, 0], [0, 0.9, 0], [0, 0.98, 0], [0, 0.9, 0]] },
    { bone: 2, path: 'rotation', values: [quatFromEulerXYZ(0.2, 0, 0), quatFromEulerXYZ(0.22, 0, 0), quatFromEulerXYZ(0.2, 0, 0), quatFromEulerXYZ(0.22, 0, 0), quatFromEulerXYZ(0.2, 0, 0)] },
    { bone: 14, path: 'rotation', values: [quatFromEulerXYZ(-0.78, 0, 0), quatFromEulerXYZ(0.05, 0, 0), quatFromEulerXYZ(0.68, 0, 0), quatFromEulerXYZ(-0.05, 0, 0), quatFromEulerXYZ(-0.78, 0, 0)] },
    { bone: 15, path: 'rotation', values: [quatFromEulerXYZ(0.32, 0, 0), quatFromEulerXYZ(0.15, 0, 0), quatFromEulerXYZ(0.95, 0, 0), quatFromEulerXYZ(1.05, 0, 0), quatFromEulerXYZ(0.32, 0, 0)] },
    { bone: 17, path: 'rotation', values: [quatFromEulerXYZ(0.68, 0, 0), quatFromEulerXYZ(-0.05, 0, 0), quatFromEulerXYZ(-0.78, 0, 0), quatFromEulerXYZ(0.05, 0, 0), quatFromEulerXYZ(0.68, 0, 0)] },
    { bone: 18, path: 'rotation', values: [quatFromEulerXYZ(0.95, 0, 0), quatFromEulerXYZ(1.05, 0, 0), quatFromEulerXYZ(0.32, 0, 0), quatFromEulerXYZ(0.15, 0, 0), quatFromEulerXYZ(0.95, 0, 0)] },
    { bone: 7, path: 'rotation', values: [quatFromEulerXYZ(0.55, 0, 0.08), quatFromEulerXYZ(0, 0, 0.08), quatFromEulerXYZ(-0.55, 0, 0.08), quatFromEulerXYZ(0, 0, 0.08), quatFromEulerXYZ(0.55, 0, 0.08)] },
    { bone: 8, path: 'rotation', values: [quatFromEulerXYZ(-0.9, 0, 0), quatFromEulerXYZ(-0.95, 0, 0), quatFromEulerXYZ(-0.9, 0, 0), quatFromEulerXYZ(-0.95, 0, 0), quatFromEulerXYZ(-0.9, 0, 0)] },
    { bone: 11, path: 'rotation', values: [quatFromEulerXYZ(-0.55, 0, -0.08), quatFromEulerXYZ(0, 0, -0.08), quatFromEulerXYZ(0.55, 0, -0.08), quatFromEulerXYZ(0, 0, -0.08), quatFromEulerXYZ(-0.55, 0, -0.08)] },
    { bone: 12, path: 'rotation', values: [quatFromEulerXYZ(-0.9, 0, 0), quatFromEulerXYZ(-0.95, 0, 0), quatFromEulerXYZ(-0.9, 0, 0), quatFromEulerXYZ(-0.95, 0, 0), quatFromEulerXYZ(-0.9, 0, 0)] },
  ]);

  // 4) Crouch (1.6s stealth crouch)
  makeClip('Crouch', [0, 0.8, 1.6], [
    { bone: 1, path: 'translation', values: [[0, 0.62, 0], [0, 0.64, 0], [0, 0.62, 0]] },
    { bone: 2, path: 'rotation', values: [quatFromEulerXYZ(0.28, 0, 0), quatFromEulerXYZ(0.25, 0, 0), quatFromEulerXYZ(0.28, 0, 0)] },
    { bone: 14, path: 'rotation', values: [quatFromEulerXYZ(-0.95, 0, 0), quatFromEulerXYZ(-0.92, 0, 0), quatFromEulerXYZ(-0.95, 0, 0)] },
    { bone: 15, path: 'rotation', values: [quatFromEulerXYZ(1.35, 0, 0), quatFromEulerXYZ(1.32, 0, 0), quatFromEulerXYZ(1.35, 0, 0)] },
    { bone: 17, path: 'rotation', values: [quatFromEulerXYZ(-0.95, 0, 0), quatFromEulerXYZ(-0.92, 0, 0), quatFromEulerXYZ(-0.95, 0, 0)] },
    { bone: 18, path: 'rotation', values: [quatFromEulerXYZ(1.35, 0, 0), quatFromEulerXYZ(1.32, 0, 0), quatFromEulerXYZ(1.35, 0, 0)] },
  ]);

  // 5) HoldEquip (right arm holding EMF / Thermometer / Spirit Radio)
  makeClip('HoldEquip', [0, 1.0], [
    { bone: 11, path: 'rotation', values: [quatFromEulerXYZ(-0.48, 0.14, -0.06), quatFromEulerXYZ(-0.5, 0.14, -0.06)] },
    { bone: 12, path: 'rotation', values: [quatFromEulerXYZ(-0.85, 0, 0), quatFromEulerXYZ(-0.82, 0, 0)] },
  ]);

  // 6) AimFlashlight (left arm raised aiming tactical flashlight forward)
  makeClip('AimFlashlight', [0, 1.0], [
    { bone: 7, path: 'rotation', values: [quatFromEulerXYZ(-0.78, -0.1, 0.05), quatFromEulerXYZ(-0.76, -0.1, 0.05)] },
    { bone: 8, path: 'rotation', values: [quatFromEulerXYZ(-0.55, 0, 0), quatFromEulerXYZ(-0.58, 0, 0)] },
  ]);

  // 7) Interact (0.55s forward reach)
  makeClip('Interact', [0, 0.25, 0.55], [
    { bone: 11, path: 'rotation', values: [quatFromEulerXYZ(-0.3, 0, -0.05), quatFromEulerXYZ(-1.15, 0.08, -0.04), quatFromEulerXYZ(-0.3, 0, -0.05)] },
    { bone: 12, path: 'rotation', values: [quatFromEulerXYZ(-0.5, 0, 0), quatFromEulerXYZ(-0.25, 0, 0), quatFromEulerXYZ(-0.5, 0, 0)] },
  ]);

  // 8) Death (0.85s collapse to ground)
  makeClip('Death', [0, 0.4, 0.85], [
    { bone: 1, path: 'translation', values: [[0, 0.94, 0], [0, 0.52, -0.25], [0, 0.18, -0.65]] },
    { bone: 1, path: 'rotation', values: [quatFromEulerXYZ(0, 0, 0), quatFromEulerXYZ(-0.75, 0.12, 0.15), quatFromEulerXYZ(-1.52, 0.22, 0.2)] },
    { bone: 7, path: 'rotation', values: [quatFromEulerXYZ(0, 0, 0.1), quatFromEulerXYZ(-0.3, 0, 0.65), quatFromEulerXYZ(-0.15, 0, 1.1)] },
    { bone: 11, path: 'rotation', values: [quatFromEulerXYZ(0, 0, -0.1), quatFromEulerXYZ(-0.25, 0, -0.55), quatFromEulerXYZ(-0.1, 0, -0.95)] },
  ]);

  return clips;
}

function packGlb(cfg) {
  const mesh = buildCharacterGeometry(cfg);
  const clips = buildAnimationClips();

  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  function appendBuffer(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const bvIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    chunks.push(raw);
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    byteOffset += raw.length + pad;
    return bvIdx;
  }

  function addAccessor(typedArray, componentType, type, count, target, withMinMax = false) {
    const bv = appendBuffer(typedArray, target);
    const acc = { bufferView: bv, componentType, count, type };
    if (withMinMax) {
      const stride = type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : 4;
      const min = new Array(stride).fill(Infinity);
      const max = new Array(stride).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < stride; k++) {
          const v = typedArray[i * stride + k];
          if (v < min[k]) min[k] = v;
          if (v > max[k]) max[k] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  }

  const vCount = mesh.positions.length / 3;
  const posAcc = addAccessor(new Float32Array(mesh.positions), 5126, 'VEC3', vCount, 34962, true);
  const nrmAcc = addAccessor(new Float32Array(mesh.normals), 5126, 'VEC3', vCount, 34962);
  const colAcc = addAccessor(new Float32Array(mesh.colors), 5126, 'VEC3', vCount, 34962);
  const jntAcc = addAccessor(new Uint8Array(mesh.joints), 5121, 'VEC4', vCount, 34962);
  const wgtAcc = addAccessor(new Float32Array(mesh.weights), 5126, 'VEC4', vCount, 34962);
  const idxAcc = addAccessor(new Uint16Array(mesh.indices), 5123, 'SCALAR', mesh.indices.length, 34963);

  // Inverse Bind Matrices (column-major 4x4 translation inverse of each joint's world rest position)
  const ibmData = new Float32Array(BONES.length * 16);
  for (let i = 0; i < BONES.length; i++) {
    const wp = WORLD_POS[i];
    const o = i * 16;
    ibmData[o + 0] = 1;
    ibmData[o + 5] = 1;
    ibmData[o + 10] = 1;
    ibmData[o + 15] = 1;
    ibmData[o + 12] = -wp[0];
    ibmData[o + 13] = -wp[1];
    ibmData[o + 14] = -wp[2];
  }
  const ibmAcc = addAccessor(ibmData, 5126, 'MAT4', BONES.length);

  // Build glTF nodes: 0..19 = Skeleton Joints, 20 = SkinnedMesh node, 21 = CharacterRoot
  const childrenByBone = Array.from({ length: BONES.length }, () => []);
  for (let i = 0; i < BONES.length; i++) {
    if (BONES[i].parent >= 0) childrenByBone[BONES[i].parent].push(i);
  }
  const nodes = BONES.map((b, i) => ({
    name: b.name,
    translation: b.pos,
    ...(childrenByBone[i].length > 0 ? { children: childrenByBone[i] } : {}),
  }));
  const meshNodeIdx = nodes.length;
  nodes.push({ name: `Investigator_${cfg.id}_Mesh`, mesh: 0, skin: 0 });
  const rootNodeIdx = nodes.length;
  nodes.push({ name: `Investigator_${cfg.id}`, children: [0, meshNodeIdx] });

  // Build embedded glTF animations
  const animations = clips.map((clip) => {
    const timeAcc = addAccessor(new Float32Array(clip.times), 5126, 'SCALAR', clip.times.length, undefined, true);
    const samplers = [];
    const channels = [];
    for (const tr of clip.tracks) {
      const flat = tr.values.flat();
      const valType = tr.path === 'rotation' ? 'VEC4' : 'VEC3';
      const valAcc = addAccessor(new Float32Array(flat), 5126, valType, tr.values.length);
      const sIdx = samplers.length;
      samplers.push({ input: timeAcc, interpolation: 'LINEAR', output: valAcc });
      channels.push({ sampler: sIdx, target: { node: tr.bone, path: tr.path } });
    }
    return { name: clip.name, samplers, channels };
  });

  const gltf = {
    asset: { version: '2.0', generator: 'PENUNGGU Investigator GLB Builder v2.0' },
    scene: 0,
    scenes: [{ name: cfg.id, nodes: [rootNodeIdx] }],
    nodes,
    materials: [
      {
        name: `Mat_${cfg.id}`,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.04,
          roughnessFactor: 0.84,
        },
      },
    ],
    meshes: [
      {
        name: `Mesh_${cfg.id}`,
        primitives: [
          {
            attributes: {
              POSITION: posAcc,
              NORMAL: nrmAcc,
              COLOR_0: colAcc,
              JOINTS_0: jntAcc,
              WEIGHTS_0: wgtAcc,
            },
            indices: idxAcc,
            material: 0,
          },
        ],
      },
    ],
    skins: [
      {
        name: `Armature_${cfg.id}`,
        inverseBindMatrices: ibmAcc,
        skeleton: 0,
        joints: BONES.map((_, i) => i),
      },
    ],
    animations,
    buffers: [{ byteLength: byteOffset }],
    bufferViews,
    accessors,
  };

  const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const binChunk = Buffer.concat(chunks);

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.write('JSON', 4, 'ascii');

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.write('BIN\0', 4, 'ascii');

  return {
    buffer: Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]),
    verts: vCount,
    tris: mesh.indices.length / 3,
    clips: clips.length,
  };
}

for (const cfg of CHARACTERS) {
  const { buffer, verts, tris, clips } = packGlb(cfg);
  const outPath = path.join(OUT_DIR, `investigator_${cfg.id}.glb`);
  fs.writeFileSync(outPath, buffer);
  console.log(
    `Generated ${path.basename(outPath)} (${(buffer.length / 1024).toFixed(1)} KB | ${verts} verts | ${tris} tris | 20 bones | ${clips} clips)`,
  );
}
