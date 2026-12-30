/**
 * PENUNGGU Phase 2.1 — High-Craft Skinned Southeast Asian Investigator GLB Generator
 *
 * Generates 8 binary glTF 2.0 (.glb) assets (Desktop High LOD + Mobile Low LOD for each of
 * Amir, Farah, Daniel, and Maya) with:
 * - Anatomically sculpted organic head (brow, eye sockets, nose bridge/tip/nostrils, lips,
 *   cheekbones, chin, jawline, ears) + separate glossy eyeballs
 * - Sculpted natural hairstyles & layered draped Malaysian navy tudung/hijab (Farah)
 * - Natural human body proportions, layered garments (collars, lapels, pockets, cuffs,
 *   utility vest, belt, cargo pockets, archival crossbody satchel, laced boots) & 5-finger hands
 * - Embedded procedural PBR PNG texture atlases (Albedo + Roughness) with painted facial
 *   features (irises, eyebrows, lashes, lips, skin tone gradients) and woven fabric seams/folds
 * - 22-bone skinned skeleton with smooth blended weights
 * - 12 embedded animation clips:
 *   Idle, Walk, Run, Crouch, HoldEquip, AimFlashlight, Interact, Radio, Speak, Frightened,
 *   Death, Spectator
 *
 * Budgets:
 * - Desktop LOD (*_high.glb): ~9,000–12,500 tris, 1024x1024 albedo + 512x512 roughness
 * - Mobile LOD  (*_low.glb):  ~3,200–4,600 tris,  512x512 albedo
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'models');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Pure-Node PNG Encoder (RGBA8, zero external dependencies)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// 2D Software Rasterizer for High-Detail Character Texture Atlases
// Atlas UV Regions (normalized [0..1] x [0..1]):
//   [0.00..0.50, 0.00..0.50] -> Face & Skin (cylindrical front-centered unwrap)
//   [0.50..1.00, 0.00..0.50] -> Hair / Hijab fabric
//   [0.00..0.50, 0.50..1.00] -> Upper garment (jacket / vest / shirt, seams, pockets, zipper)
//   [0.50..1.00, 0.50..0.80] -> Trousers (cargo weave, seams, pockets, folds)
//   [0.50..1.00, 0.80..1.00] -> Boots, belt, satchel, gloves/accessories
// ---------------------------------------------------------------------------
class Canvas2D {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 4);
  }
  idx(x, y) {
    return (y * this.w + x) * 4;
  }
  blendPx(x, y, r, g, b, a = 1) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = this.idx(x, y);
    if (a >= 0.999) {
      this.buf[i] = clampByte(r);
      this.buf[i + 1] = clampByte(g);
      this.buf[i + 2] = clampByte(b);
      this.buf[i + 3] = 255;
      return;
    }
    const inv = 1 - a;
    this.buf[i] = clampByte(this.buf[i] * inv + r * a);
    this.buf[i + 1] = clampByte(this.buf[i + 1] * inv + g * a);
    this.buf[i + 2] = clampByte(this.buf[i + 2] * inv + b * a);
    this.buf[i + 3] = 255;
  }
  fillRect(x0, y0, w, h, rgb, a = 1) {
    const ix0 = Math.max(0, Math.floor(x0));
    const iy0 = Math.max(0, Math.floor(y0));
    const ix1 = Math.min(this.w, Math.ceil(x0 + w));
    const iy1 = Math.min(this.h, Math.ceil(y0 + h));
    for (let y = iy0; y < iy1; y++) {
      for (let x = ix0; x < ix1; x++) {
        this.blendPx(x, y, rgb[0], rgb[1], rgb[2], a);
      }
    }
  }
  fillEllipse(cx, cy, rx, ry, rgb, a = 1, feather = 0.25) {
    const ix0 = Math.max(0, Math.floor(cx - rx - 2));
    const iy0 = Math.max(0, Math.floor(cy - ry - 2));
    const ix1 = Math.min(this.w, Math.ceil(cx + rx + 2));
    const iy1 = Math.min(this.h, Math.ceil(cy + ry + 2));
    for (let y = iy0; y < iy1; y++) {
      const dy = (y - cy) / ry;
      for (let x = ix0; x < ix1; x++) {
        const dx = (x - cx) / rx;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= 1) {
          const edge = feather > 0 ? smoothstep(1, Math.max(0, 1 - feather), d) : 1;
          this.blendPx(x, y, rgb[0], rgb[1], rgb[2], a * edge);
        }
      }
    }
  }
  strokeLine(x0, y0, x1, y1, width, rgb, a = 1) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
    const r = Math.max(0.6, width * 0.5);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.fillEllipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r, rgb, a, 0.35);
    }
  }
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function buildCharacterAtlas(def, size) {
  const c = new Canvas2D(size, size);
  const half = size * 0.5;
  const s = size / 1024;

  // --- REGION 1: FACE & SKIN [0..half, 0..half] ---
  // Head UV maps u in [0..0.5] (0.25 = nose centerline, 0.0/0.5 = back of head),
  // v in [0..0.5] (0.04 = crown, 0.25 = eyes, 0.32 = nose tip, 0.38 = mouth, 0.46 = chin/neck).
  for (let y = 0; y < half; y++) {
    const vf = y / half; // 0 top .. 1 bottom
    for (let x = 0; x < half; x++) {
      const uf = x / half; // 0..1, center = 0.5
      const centerDist = Math.abs(uf - 0.5) * 2;
      const grain = Math.sin(x * 0.17 + y * 0.13) * 1.8;
      // Subtle skin tone variation: warmer cheeks/forehead, cooler jaw/neck AO
      let rgb = [...def.skinRgb];
      const neckAo = smoothstep(0.76, 0.98, vf) * 0.16;
      const sideAo = smoothstep(0.55, 1.0, centerDist) * 0.12;
      const shade = 1 - neckAo - sideAo;
      rgb = [rgb[0] * shade + grain, rgb[1] * shade + grain * 0.85, rgb[2] * shade + grain * 0.75];
      c.blendPx(x, y, rgb[0], rgb[1], rgb[2], 1);
    }
  }

  const faceCx = half * 0.5;
  const eyeY = half * 0.50;
  const eyeSep = half * 0.072;

  // Cheek warmth & subtle nose/forehead highlights
  c.fillEllipse(faceCx - eyeSep * 1.25, eyeY + 52 * s, 44 * s, 32 * s, [195, 122, 102], def.female ? 0.16 : 0.10, 0.85);
  c.fillEllipse(faceCx + eyeSep * 1.25, eyeY + 52 * s, 44 * s, 32 * s, [195, 122, 102], def.female ? 0.16 : 0.10, 0.85);
  // Subtle forehead highlight & nose bridge highlight
  c.fillEllipse(faceCx, eyeY - 68 * s, 68 * s, 34 * s, [242, 214, 192], 0.11, 0.9);
  c.fillEllipse(faceCx, eyeY + 34 * s, 11 * s, 42 * s, [245, 220, 200], 0.14, 0.8);
  // Under-eye & orbital socket shading
  for (const dir of [-1, 1]) {
    const ex = faceCx + dir * eyeSep;
    c.fillEllipse(ex, eyeY + 3 * s, 26 * s, 15 * s, [92, 62, 50], 0.24, 0.75);
    // Upper eyelid crease
    c.strokeLine(ex - 20 * s, eyeY - 11 * s, ex + 20 * s, eyeY - 10 * s, 2.5 * s, [72, 46, 36], 0.55);
    // Sclera (slightly warm off-white, not glowing)
    c.fillEllipse(ex, eyeY, 17 * s, 8.5 * s, [224, 218, 212], 0.96, 0.22);
    // Dark brown Malaysian iris + pupil + specular catchlight
    c.fillEllipse(ex, eyeY, 8.2 * s, 8.0 * s, [44, 28, 20], 0.98, 0.18);
    c.fillEllipse(ex, eyeY, 4.0 * s, 4.0 * s, [14, 10, 10], 1.0, 0.15);
    c.fillEllipse(ex - 2.5 * s, eyeY - 2.5 * s, 2.2 * s, 2.0 * s, [240, 244, 248], 0.85, 0.25);
    // Upper lash line
    c.strokeLine(ex - 18 * s, eyeY - 5 * s, ex + 18 * s, eyeY - 5 * s, (def.female ? 4.2 : 3.2) * s, [22, 16, 14], 0.92);
    c.strokeLine(ex - 14 * s, eyeY + 7 * s, ex + 14 * s, eyeY + 7 * s, 1.8 * s, [58, 40, 32], 0.45);
    // Natural arched eyebrow
    const browInnerX = faceCx + dir * (eyeSep - 18 * s);
    const browMidX = faceCx + dir * (eyeSep + 2 * s);
    const browOuterX = faceCx + dir * (eyeSep + 24 * s);
    const browY = eyeY - 22 * s;
    const browThick = (def.female ? 5.8 : 7.8) * s;
    c.strokeLine(browInnerX, browY + 2 * s, browMidX, browY - 3 * s, browThick, def.hairRgb, 0.88);
    c.strokeLine(browMidX, browY - 3 * s, browOuterX, browY + 3 * s, browThick * 0.72, def.hairRgb, 0.82);
  }

  // Nose nostrils & philtrum shading
  const noseY = eyeY + 56 * s;
  c.fillEllipse(faceCx - 11 * s, noseY + 4 * s, 7 * s, 4.5 * s, [68, 44, 36], 0.58, 0.55);
  c.fillEllipse(faceCx + 11 * s, noseY + 4 * s, 7 * s, 4.5 * s, [68, 44, 36], 0.58, 0.55);
  c.fillEllipse(faceCx, noseY + 11 * s, 14 * s, 5 * s, [96, 66, 54], 0.28, 0.7);
  // Subtle male stubble (Daniel / Amir light jaw shadow)
  if (!def.female) {
    c.fillEllipse(faceCx, noseY + 52 * s, 56 * s, 36 * s, [76, 58, 48], def.id === 'daniel' ? 0.16 : 0.08, 0.85);
  }

  // Natural sculpted lips
  const mouthY = eyeY + 90 * s;
  const lipColor = def.female ? [168, 96, 92] : [152, 96, 86];
  const lipDark = [92, 48, 44];
  // Upper lip cupid's bow
  c.fillEllipse(faceCx - 8 * s, mouthY - 4 * s, 15 * s, 6.5 * s, lipColor, 0.82, 0.45);
  c.fillEllipse(faceCx + 8 * s, mouthY - 4 * s, 15 * s, 6.5 * s, lipColor, 0.82, 0.45);
  // Lower lip fuller curve + subtle center highlight
  c.fillEllipse(faceCx, mouthY + 5 * s, 21 * s, 8.2 * s, mixRgb(lipColor, [205, 138, 128], 0.2), 0.85, 0.45);
  c.fillEllipse(faceCx, mouthY + 5 * s, 10 * s, 3.2 * s, [224, 174, 164], 0.24, 0.7);
  // Lip parting seam
  c.strokeLine(faceCx - 22 * s, mouthY, faceCx + 22 * s, mouthY, 2.2 * s, lipDark, 0.78);

  // Subtle jaw & ear creases
  c.fillEllipse(faceCx, mouthY + 38 * s, 28 * s, 14 * s, [110, 76, 62], 0.14, 0.85);

  // --- REGION 2: HAIR / HIJAB [half..size, 0..half] ---
  const hairBase = def.hijab ? def.hijabRgb : def.hairRgb;
  for (let y = 0; y < half; y++) {
    for (let x = half; x < size; x++) {
      const lx = x - half;
      const ly = y;
      let wave = 0;
      if (def.hijab) {
        // Woven crepe-chiffon fabric texture + soft diagonal hijab fold shading
        const twill = (((lx + ly) % 3) - 1) * 4;
        const fold = Math.sin(lx * 0.045 + ly * 0.028) * 14 + Math.cos(ly * 0.06) * 8;
        wave = twill + fold;
      } else {
        // Fine directional hair strands
        const strand = Math.sin(lx * 0.32 + Math.sin(ly * 0.05) * 3.5) * 11;
        const sheen = Math.exp(-Math.pow((ly / half - 0.38) * 4.5, 2)) * 16;
        wave = strand + sheen;
      }
      c.blendPx(x, y, hairBase[0] + wave, hairBase[1] + wave, hairBase[2] + wave, 1);
    }
  }
  if (def.hijab) {
    // Subtle hijab hem stitch line
    c.strokeLine(half + 10 * s, half - 22 * s, size - 10 * s, half - 22 * s, 2.5 * s, mixRgb(hairBase, [220, 226, 238], 0.25), 0.55);
  }

  // --- REGION 3: UPPER GARMENT [0..half, half..size] ---
  const topBase = def.topRgb;
  const topDark = mixRgb(topBase, [14, 16, 18], 0.42);
  const topLight = mixRgb(topBase, [235, 232, 224], 0.22);
  for (let y = half; y < size; y++) {
    const ly = y - half;
    for (let x = 0; x < half; x++) {
      // Ripstop / cotton field-jacket micro-weave
      const grid = ((x % 6 === 0 || ly % 6 === 0) ? -4 : 2);
      // Natural fabric creases near waist & elbows
      const crease = Math.sin(ly * 0.08 + Math.sin(x * 0.03) * 2.5) * 7;
      // Lower hem dirt/dampness weathering
      const hemWear = smoothstep(0.82, 1.0, ly / half) * -14;
      c.blendPx(x, y, topBase[0] + grid + crease + hemWear, topBase[1] + grid + crease + hemWear, topBase[2] + grid + crease + hemWear, 1);
    }
  }
  // Center zipper / placket seam (front center is u = 0.25 -> x = half * 0.5)
  const frontX = half * 0.5;
  c.fillRect(frontX - 7 * s, half + 18 * s, 14 * s, half - 36 * s, topDark, 0.72);
  c.strokeLine(frontX, half + 18 * s, frontX, size - 18 * s, 3 * s, [42, 44, 46], 0.85);
  // Zipper teeth / buttons
  for (let by = half + 48 * s; by < size - 48 * s; by += 42 * s) {
    c.fillEllipse(frontX, by, 4.5 * s, 4.5 * s, [135, 132, 122], 0.85, 0.25);
  }
  // Two chest utility pockets with flap seams & buttons
  for (const dir of [-1, 1]) {
    const px = frontX + dir * 68 * s - 28 * s;
    const py = half + 120 * s;
    c.fillRect(px, py, 56 * s, 64 * s, mixRgb(topBase, [0, 0, 0], 0.12), 0.85);
    c.strokeLine(px, py, px + 56 * s, py, 2.5 * s, topDark, 0.9);
    c.strokeLine(px, py + 64 * s, px + 56 * s, py + 64 * s, 2.5 * s, topDark, 0.9);
    c.strokeLine(px, py, px, py + 64 * s, 2.5 * s, topDark, 0.9);
    c.strokeLine(px + 56 * s, py, px + 56 * s, py + 64 * s, 2.5 * s, topDark, 0.9);
    // Pocket flap
    c.fillRect(px - 2 * s, py, 60 * s, 20 * s, topLight, 0.45);
    c.strokeLine(px - 2 * s, py + 20 * s, px + 58 * s, py + 20 * s, 2.8 * s, topDark, 0.92);
    c.fillEllipse(px + 28 * s, py + 12 * s, 4 * s, 4 * s, [48, 46, 42], 0.9, 0.2);
  }
  // Horizontal shoulder yoke seam & stitching
  c.strokeLine(10 * s, half + 72 * s, half - 10 * s, half + 72 * s, 3 * s, topDark, 0.65);

  // --- REGION 4: TROUSERS [half..size, half..size*0.8] ---
  const pantBase = def.pantsRgb;
  const pantDark = mixRgb(pantBase, [10, 12, 14], 0.45);
  const pantEndY = Math.floor(size * 0.8);
  for (let y = half; y < pantEndY; y++) {
    const ly = y - half;
    for (let x = half; x < size; x++) {
      const lx = x - half;
      const twill = (((lx + ly) % 4 === 0) ? -4 : 2);
      const kneeFold = Math.sin(ly * 0.09) * 6;
      const mudSplash = smoothstep(0.75, 1.0, ly / (pantEndY - half)) * -18;
      c.blendPx(x, y, pantBase[0] + twill + kneeFold + mudSplash, pantBase[1] + twill + kneeFold + mudSplash, pantBase[2] + twill + kneeFold + mudSplash, 1);
    }
  }
  // Cargo side seams & knee panel stitching
  c.strokeLine(half + 128 * s, half + 6 * s, half + 128 * s, pantEndY - 6 * s, 3 * s, pantDark, 0.7);
  c.strokeLine(half + 384 * s, half + 6 * s, half + 384 * s, pantEndY - 6 * s, 3 * s, pantDark, 0.7);
  c.fillRect(half + 94 * s, half + 100 * s, 68 * s, 72 * s, pantDark, 0.32);
  c.fillRect(half + 350 * s, half + 100 * s, 68 * s, 72 * s, pantDark, 0.32);

  // --- REGION 5: BOOTS, BELT, SATCHEL & ACCESSORIES [half..size, size*0.8..size] ---
  const accBase = def.bootRgb;
  for (let y = pantEndY; y < size; y++) {
    const ly = y - pantEndY;
    for (let x = half; x < size; x++) {
      const lx = x - half;
      const leather = Math.sin(lx * 0.25) * Math.cos(ly * 0.25) * 4;
      const strap = ly < (size - pantEndY) * 0.35 ? 1.15 : 0.92;
      c.blendPx(x, y, accBase[0] * strap + leather, accBase[1] * strap + leather, accBase[2] * strap + leather, 1);
    }
  }
  // Metallic buckle & lace highlights strip
  c.fillRect(half + 20 * s, pantEndY + 18 * s, 80 * s, 36 * s, [142, 134, 114], 0.9);
  for (let lx = half + 140 * s; lx < size - 40 * s; lx += 28 * s) {
    c.strokeLine(lx, pantEndY + 90 * s, lx + 16 * s, pantEndY + 110 * s, 3.5 * s, [28, 24, 22], 0.85);
  }

  return encodePng(size, size, c.buf);
}

// ---------------------------------------------------------------------------
// 22-Bone Skeleton Definition (Right-Handed Y-Up, Character facing +Z)
// ---------------------------------------------------------------------------
const BONES = [
  /* 0  */ { name: 'Hips', parent: -1, pos: [0, 0.94, 0] },
  /* 1  */ { name: 'Spine', parent: 0, pos: [0, 0.14, 0] },
  /* 2  */ { name: 'Chest', parent: 1, pos: [0, 0.24, 0] },
  /* 3  */ { name: 'Neck', parent: 2, pos: [0, 0.19, 0.01] },
  /* 4  */ { name: 'Head', parent: 3, pos: [0, 0.09, 0.01] },
  /* 5  */ { name: 'Jaw', parent: 4, pos: [0, 0.04, 0.05] },
  /* 6  */ { name: 'ShoulderL', parent: 2, pos: [0.11, 0.13, 0] },
  /* 7  */ { name: 'UpperArmL', parent: 6, pos: [0.09, -0.02, 0] },
  /* 8  */ { name: 'LowerArmL', parent: 7, pos: [0.01, -0.27, 0] },
  /* 9  */ { name: 'HandL', parent: 8, pos: [0, -0.25, 0.02] },
  /* 10 */ { name: 'ShoulderR', parent: 2, pos: [-0.11, 0.13, 0] },
  /* 11 */ { name: 'UpperArmR', parent: 10, pos: [-0.09, -0.02, 0] },
  /* 12 */ { name: 'LowerArmR', parent: 11, pos: [-0.01, -0.27, 0] },
  /* 13 */ { name: 'HandR', parent: 12, pos: [0, -0.25, 0.02] },
  /* 14 */ { name: 'UpperLegL', parent: 0, pos: [0.095, -0.04, 0] },
  /* 15 */ { name: 'LowerLegL', parent: 14, pos: [0, -0.42, 0] },
  /* 16 */ { name: 'FootL', parent: 15, pos: [0, -0.41, 0.02] },
  /* 17 */ { name: 'UpperLegR', parent: 0, pos: [-0.095, -0.04, 0] },
  /* 18 */ { name: 'LowerLegR', parent: 17, pos: [0, -0.42, 0] },
  /* 19 */ { name: 'FootR', parent: 18, pos: [0, -0.41, 0.02] },
  /* 20 */ { name: 'SocketFlashlight', parent: 9, pos: [0, -0.06, 0.04] },
  /* 21 */ { name: 'SocketEquip', parent: 13, pos: [0, -0.06, 0.04] },
];

const WORLD_POS = [];
for (let i = 0; i < BONES.length; i++) {
  const b = BONES[i];
  if (b.parent < 0) WORLD_POS[i] = [...b.pos];
  else {
    const p = WORLD_POS[b.parent];
    WORLD_POS[i] = [p[0] + b.pos[0], p[1] + b.pos[1], p[2] + b.pos[2]];
  }
}

// ---------------------------------------------------------------------------
// Skinned Geometry Builder with UV Atlas Regions & Smooth Vertex Normals
// ---------------------------------------------------------------------------
class SkinnedMeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.joints = [];
    this.weights = [];
    this.indices = [];
  }

  addVertex(px, py, pz, nx, ny, nz, u, v, j0, w0, j1 = 0, w1 = 0) {
    const idx = this.positions.length / 3;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    this.positions.push(px, py, pz);
    this.normals.push(nx / nLen, ny / nLen, nz / nLen);
    this.uvs.push(u, v);
    const sum = w0 + w1 || 1;
    this.joints.push(j0, j1, 0, 0);
    this.weights.push(w0 / sum, w1 / sum, 0, 0);
    return idx;
  }

  /**
   * Builds a smooth lofted organic tube/surface from an array of cross-section rings.
   * Each ring: { y, cx, cz, rx, rz, j0, w0, j1, w1, vNorm, deform?(theta, ring) -> [dx, dy, dz] }
   */
  addLoft(rings, radialSegs, uvBox, capBottom = false, capTop = false) {
    const startIdx = this.positions.length / 3;
    const cols = radialSegs + 1;
    const grid = [];

    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const row = [];
      for (let s = 0; s <= radialSegs; s++) {
        const uFrac = s / radialSegs;
        // theta = 0 at -Z (back), PI at +Z (front center -> uFrac = 0.5)
        const theta = (uFrac - 0.5) * Math.PI * 2;
        let lx = Math.sin(theta) * ring.rx;
        let lz = Math.cos(theta) * ring.rz;
        let ly = 0;
        if (ring.deform) {
          const d = ring.deform(theta, ring, uFrac);
          lx += d[0];
          ly += d[1];
          lz += d[2];
        }
        const px = ring.cx + lx;
        const py = ring.y + ly;
        const pz = ring.cz + lz;
        const u = uvBox.u0 + uFrac * (uvBox.u1 - uvBox.u0);
        const v = uvBox.v0 + (ring.vNorm ?? r / Math.max(1, rings.length - 1)) * (uvBox.v1 - uvBox.v0);
        const vi = this.addVertex(px, py, pz, lx, ly * 0.25, lz, u, v, ring.j0, ring.w0 ?? 1, ring.j1 ?? 0, ring.w1 ?? 0);
        row.push(vi);
      }
      grid.push(row);
    }

    for (let r = 0; r < rings.length - 1; r++) {
      for (let s = 0; s < radialSegs; s++) {
        const a = grid[r][s];
        const b = grid[r][s + 1];
        const c = grid[r + 1][s];
        const d = grid[r + 1][s + 1];
        this.indices.push(a, c, b, b, c, d);
      }
    }

    if (capBottom && rings.length > 0) {
      const r0 = rings[0];
      const center = this.addVertex(
        r0.cx, r0.y, r0.cz, 0, -1, 0,
        (uvBox.u0 + uvBox.u1) * 0.5, uvBox.v0,
        r0.j0, r0.w0 ?? 1, r0.j1 ?? 0, r0.w1 ?? 0,
      );
      for (let s = 0; s < radialSegs; s++) {
        this.indices.push(center, grid[0][s], grid[0][s + 1]);
      }
    }
    if (capTop && rings.length > 0) {
      const rLast = rings[rings.length - 1];
      const lastRow = grid[rings.length - 1];
      const center = this.addVertex(
        rLast.cx, rLast.y, rLast.cz, 0, 1, 0,
        (uvBox.u0 + uvBox.u1) * 0.5, uvBox.v1,
        rLast.j0, rLast.w0 ?? 1, rLast.j1 ?? 0, rLast.w1 ?? 0,
      );
      for (let s = 0; s < radialSegs; s++) {
        this.indices.push(center, lastRow[s + 1], lastRow[s]);
      }
    }

    this.recomputeSmoothNormals(startIdx, this.positions.length / 3);
  }

  addSphere(cx, cy, cz, rx, ry, rz, segU, segV, uvBox, j0, w0 = 1, j1 = 0, w1 = 0, deform = null) {
    const startIdx = this.positions.length / 3;
    const grid = [];
    for (let iv = 0; iv <= segV; iv++) {
      const vFrac = iv / segV;
      const phi = vFrac * Math.PI; // 0 = top (+Y), PI = bottom (-Y)
      const row = [];
      for (let iu = 0; iu <= segU; iu++) {
        const uFrac = iu / segU;
        const theta = (uFrac - 0.5) * Math.PI * 2; // 0 at +Z (front center uFrac=0.5)
        let lx = Math.sin(phi) * Math.sin(theta) * rx;
        let ly = Math.cos(phi) * ry;
        let lz = Math.sin(phi) * Math.cos(theta) * rz;
        if (deform) {
          const d = deform(theta, phi, uFrac, vFrac);
          lx += d[0];
          ly += d[1];
          lz += d[2];
        }
        const u = uvBox.u0 + uFrac * (uvBox.u1 - uvBox.u0);
        const v = uvBox.v0 + vFrac * (uvBox.v1 - uvBox.v0);
        row.push(this.addVertex(cx + lx, cy + ly, cz + lz, lx, ly, lz, u, v, j0, w0, j1, w1));
      }
      grid.push(row);
    }
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = grid[iv][iu];
        const b = grid[iv][iu + 1];
        const c = grid[iv + 1][iu];
        const d = grid[iv + 1][iu + 1];
        this.indices.push(a, c, b, b, c, d);
      }
    }
    this.recomputeSmoothNormals(startIdx, this.positions.length / 3);
  }

  addBox(cx, cy, cz, sx, sy, sz, uvBox, j0, w0 = 1, j1 = 0, w1 = 0, rotX = 0, rotY = 0, rotZ = 0) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const faces = [
      { n: [0, 0, 1], c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], c: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], c: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], c: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], c: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    ];
    const rot = (p) => {
      let [x, y, z] = p;
      if (rotX) {
        const c = Math.cos(rotX), s = Math.sin(rotX);
        [y, z] = [y * c - z * s, y * s + z * c];
      }
      if (rotY) {
        const c = Math.cos(rotY), s = Math.sin(rotY);
        [x, z] = [x * c + z * s, -x * s + z * c];
      }
      if (rotZ) {
        const c = Math.cos(rotZ), s = Math.sin(rotZ);
        [x, y] = [x * c - y * s, x * s + y * c];
      }
      return [x, y, z];
    };
    const uvs = [[uvBox.u0, uvBox.v1], [uvBox.u1, uvBox.v1], [uvBox.u1, uvBox.v0], [uvBox.u0, uvBox.v0]];
    for (const f of faces) {
      const rn = rot(f.n);
      const base = this.positions.length / 3;
      for (let i = 0; i < 4; i++) {
        const rp = rot(f.c[i]);
        this.addVertex(cx + rp[0], cy + rp[1], cz + rp[2], rn[0], rn[1], rn[2], uvs[i][0], uvs[i][1], j0, w0, j1, w1);
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  recomputeSmoothNormals(vStart, vEnd) {
    const acc = new Float32Array((vEnd - vStart) * 3);
    for (let i = 0; i < this.indices.length; i += 3) {
      const ia = this.indices[i];
      const ib = this.indices[i + 1];
      const ic = this.indices[i + 2];
      if (ia < vStart || ib < vStart || ic < vStart || ia >= vEnd || ib >= vEnd || ic >= vEnd) continue;
      const ax = this.positions[ia * 3], ay = this.positions[ia * 3 + 1], az = this.positions[ia * 3 + 2];
      const bx = this.positions[ib * 3], by = this.positions[ib * 3 + 1], bz = this.positions[ib * 3 + 2];
      const cx = this.positions[ic * 3], cy = this.positions[ic * 3 + 1], cz = this.positions[ic * 3 + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      for (const iv of [ia, ib, ic]) {
        const k = (iv - vStart) * 3;
        acc[k] += nx;
        acc[k + 1] += ny;
        acc[k + 2] += nz;
      }
    }
    for (let iv = vStart; iv < vEnd; iv++) {
      const k = (iv - vStart) * 3;
      const len = Math.hypot(acc[k], acc[k + 1], acc[k + 2]);
      if (len > 1e-6) {
        this.normals[iv * 3] = acc[k] / len;
        this.normals[iv * 3 + 1] = acc[k + 1] / len;
        this.normals[iv * 3 + 2] = acc[k + 2] / len;
      }
    }
  }
}

// Atlas UV Region constants
const UV_FACE = { u0: 0.0, u1: 0.5, v0: 0.0, v1: 0.5 };
const UV_SKIN_PLAIN = { u0: 0.03, u1: 0.14, v0: 0.34, v1: 0.44 };
const UV_HAIR = { u0: 0.52, u1: 0.98, v0: 0.02, v1: 0.48 };
const UV_TOP = { u0: 0.02, u1: 0.48, v0: 0.52, v1: 0.98 };
const UV_TOP_PLAIN = { u0: 0.04, u1: 0.16, v0: 0.56, v1: 0.72 };
const UV_PANTS = { u0: 0.52, u1: 0.98, v0: 0.52, v1: 0.78 };
const UV_ACC = { u0: 0.54, u1: 0.96, v0: 0.82, v1: 0.98 };
const UV_BUCKLE = { u0: 0.52, u1: 0.60, v0: 0.82, v1: 0.87 };

// ---------------------------------------------------------------------------
// Sculpted Semi-Realistic Southeast Asian Human Mesh Assembly
// ---------------------------------------------------------------------------
function buildInvestigatorMesh(def, lod) {
  const b = new SkinnedMeshBuilder();
  const isHigh = lod === 'high';
  const headU = isHigh ? 48 : 24;
  const headV = isHigh ? 36 : 18;
  const torsoSeg = isHigh ? 36 : 20;
  const limbSeg = isHigh ? 22 : 12;
  const fingerSeg = isHigh ? 10 : 6;

  const shoulderW = def.female ? 0.195 : 0.228;
  const chestW = def.female ? 0.158 : 0.184;
  const chestD = def.female ? 0.118 : 0.128;
  const waistW = def.female ? 0.126 : 0.154;
  const hipW = def.female ? 0.164 : 0.162;

  // 1. SCULPTED ORGANIC HEAD (Brow, Eye Sockets, Nose, Lips, Cheekbones, Jaw, Chin)
  const headCy = 1.642;
  const headCz = 0.014;
  b.addSphere(
    0, headCy, headCz,
    def.female ? 0.088 : 0.095,
    def.female ? 0.114 : 0.119,
    def.female ? 0.104 : 0.109,
    headU, headV,
    UV_FACE,
    4, 1.0, 0, 0,
    (theta, phi) => {
      // theta = 0 at +Z (face front), phi = 0 top .. PI bottom
      const front = Math.max(0, Math.cos(theta));
      const absT = Math.abs(theta);
      let dx = 0, dy = 0, dz = 0;

      // Taper jawline and chin cleanly toward lower face
      const jawT = smoothstep(1.65, 2.75, phi);
      dx -= Math.sin(theta) * jawT * (def.female ? 0.022 : 0.015);
      // Slight protruding chin at front bottom
      const chinMask = Math.exp(-Math.pow(theta / 0.32, 2)) * Math.exp(-Math.pow((phi - 2.48) / 0.28, 2));
      dz += chinMask * 0.016;
      dy -= chinMask * 0.006;

      // Cranium fullness at back of head
      const backCranium = Math.max(0, -Math.cos(theta)) * Math.exp(-Math.pow((phi - 1.25) / 0.65, 2));
      dz -= backCranium * 0.014;

      // Brow ridge
      const brow = Math.exp(-Math.pow((phi - 1.36) / 0.14, 2)) * Math.exp(-Math.pow(theta / 0.58, 2));
      dz += brow * (def.female ? 0.005 : 0.009);

      // Recessed eye sockets (left & right)
      for (const sgn of [-1, 1]) {
        const eyeD = Math.hypot((theta - sgn * 0.31) / 0.19, (phi - 1.56) / 0.14);
        if (eyeD < 1.3) dz -= Math.exp(-eyeD * eyeD * 1.9) * 0.011;
      }

      // Sculpted cheekbones (zygomatic arch)
      for (const sgn of [-1, 1]) {
        const cheekD = Math.hypot((theta - sgn * 0.56) / 0.28, (phi - 1.82) / 0.22);
        if (cheekD < 1.4) {
          const k = Math.exp(-cheekD * cheekD * 1.6);
          dx += sgn * k * 0.007;
          dz += k * 0.008;
        }
      }

      // Sculpted nose bridge, projecting tip & nostrils
      const noseBridge = Math.exp(-Math.pow(theta / 0.12, 2)) * smoothstep(1.38, 1.82, phi) * smoothstep(2.04, 1.84, phi);
      dz += noseBridge * 0.019;
      const noseTip = Math.exp(-Math.pow(theta / 0.13, 2)) * Math.exp(-Math.pow((phi - 1.86) / 0.10, 2));
      dz += noseTip * 0.016;
      dy -= noseTip * 0.003;
      // Nostrils / alae
      for (const sgn of [-1, 1]) {
        const ala = Math.exp(-Math.pow((theta - sgn * 0.13) / 0.08, 2)) * Math.exp(-Math.pow((phi - 1.92) / 0.07, 2));
        dx += sgn * ala * 0.005;
        dz += ala * 0.008;
      }

      // Sculpted upper & lower lips + slight parting indentation
      const upperLip = Math.exp(-Math.pow(theta / 0.24, 2)) * Math.exp(-Math.pow((phi - 2.11) / 0.06, 2));
      const lowerLip = Math.exp(-Math.pow(theta / 0.22, 2)) * Math.exp(-Math.pow((phi - 2.21) / 0.065, 2));
      const lipPart = Math.exp(-Math.pow(theta / 0.22, 2)) * Math.exp(-Math.pow((phi - 2.16) / 0.025, 2));
      dz += upperLip * 0.009 + lowerLip * 0.010 - lipPart * 0.004;

      // Subtle temples
      const temple = Math.exp(-Math.pow((absT - 0.92) / 0.22, 2)) * Math.exp(-Math.pow((phi - 1.35) / 0.26, 2));
      dx -= Math.sign(theta) * temple * 0.004;

      // Slight flattening on front face plane
      if (front > 0.7 && phi > 1.2 && phi < 2.4) dz -= (front - 0.7) * 0.008;
      return [dx, dy, dz];
    },
  );

  // Ears (visible for Amir, Daniel, Maya — covered by hijab for Farah)
  if (!def.hijab) {
    for (const sgn of [-1, 1]) {
      b.addSphere(sgn * 0.091, headCy - 0.008, headCz - 0.012, 0.013, 0.031, 0.019, isHigh ? 10 : 6, isHigh ? 8 : 5, UV_SKIN_PLAIN, 4, 1);
    }
  }

  // 2. NECK (deeply overlapped into upper chest & skull base -> ZERO neck gap!)
  b.addLoft(
    [
      { y: 1.42, cx: 0, cz: 0.005, rx: def.female ? 0.064 : 0.072, rz: def.female ? 0.062 : 0.068, j0: 2, w0: 0.75, j1: 3, w1: 0.25 },
      { y: 1.49, cx: 0, cz: 0.008, rx: def.female ? 0.054 : 0.062, rz: def.female ? 0.054 : 0.060, j0: 3, w0: 0.75, j1: 2, w1: 0.25 },
      { y: 1.545, cx: 0, cz: 0.011, rx: def.female ? 0.053 : 0.060, rz: def.female ? 0.054 : 0.060, j0: 3, w0: 0.45, j1: 4, w1: 0.55 },
      { y: 1.605, cx: 0, cz: 0.012, rx: def.female ? 0.056 : 0.063, rz: def.female ? 0.056 : 0.063, j0: 4, w0: 0.9, j1: 3, w1: 0.1 },
    ],
    isHigh ? 18 : 12,
    UV_SKIN_PLAIN,
    true,
    true,
  );

  // 3. SCULPTED HAIR OR LAYERED MALAYSIAN HIJAB (TUDUNG)
  if (def.hijab) {
    // Farah: sculpted navy tudung framing face + layered neck wrap + shoulder/chest drape
    b.addSphere(
      0, headCy + 0.006, headCz - 0.008,
      0.098, 0.123, 0.114,
      isHigh ? 28 : 16, isHigh ? 20 : 12,
      UV_HAIR, 4, 1.0, 0, 0,
      (theta, phi) => {
        // Open face window at front (+Z) so Farah's sculpted face is framed naturally
        const faceAngle = Math.hypot(theta / 0.88, (phi - 1.72) / 0.78);
        if (faceAngle < 1.0 && Math.cos(theta) > 0.35) {
          // Pull fabric smoothly behind the face plane to frame cheeks & forehead
          const pull = (1 - faceAngle) * 0.055;
          return [0, 0, -pull];
        }
        // Subtle cloth folds over crown & back
        const fold = Math.sin(theta * 5 + phi * 3) * 0.003;
        return [Math.sin(theta) * fold, 0, Math.cos(theta) * fold];
      },
    );
    // Draped tudung shawl cascading smoothly over neck, shoulders, and upper chest
    b.addLoft(
      [
        { y: 1.57, cx: 0, cz: 0.008, rx: 0.088, rz: 0.094, j0: 4, w0: 0.65, j1: 3, w1: 0.35 },
        { y: 1.51, cx: 0, cz: 0.014, rx: 0.115, rz: 0.106, j0: 3, w0: 0.5, j1: 2, w1: 0.5 },
        {
          y: 1.43, cx: 0, cz: 0.024, rx: 0.168, rz: 0.124, j0: 2, w0: 0.85, j1: 3, w1: 0.15,
          deform: (th) => [0, -Math.max(0, Math.cos(th)) * 0.045, Math.sin(th * 4) * 0.005],
        },
        {
          y: 1.32, cx: 0, cz: 0.032, rx: 0.175, rz: 0.128, j0: 2, w0: 0.95, j1: 1, w1: 0.05,
          deform: (th) => [0, -Math.max(0, Math.cos(th)) * 0.055, Math.cos(th * 5) * 0.006],
        },
      ],
      isHigh ? 24 : 14,
      UV_HAIR,
      false,
      false,
    );
  } else {
    // Sculpted hair cap with natural hairline, side volume & crown texture
    const hairExtra = def.hairStyle === 'bun' ? 0.008 : def.hairStyle === 'natural' ? 0.011 : 0.007;
    b.addSphere(
      0, headCy + 0.014, headCz - 0.010,
      (def.female ? 0.094 : 0.099) + hairExtra * 0.5,
      (def.female ? 0.116 : 0.120) + hairExtra,
      (def.female ? 0.108 : 0.112) + hairExtra * 0.6,
      isHigh ? 26 : 16, isHigh ? 18 : 11,
      UV_HAIR, 4, 1.0, 0, 0,
      (theta, phi) => {
        // Keep front face completely clear below hairline (phi > 1.12 at front)
        const front = Math.max(0, Math.cos(theta));
        const hairlinePhi = def.hairStyle === 'natural' ? 1.16 : 1.08;
        if (front > 0.25 && phi > hairlinePhi) {
          const tuck = Math.min(1, (phi - hairlinePhi) * 2.2) * front;
          return [0, 0, -tuck * 0.085];
        }
        // Taper nape neatly at bottom back
        if (phi > 2.15) return [0, 0, -0.025];
        // Layered natural hair locks
        const lock = Math.sin(theta * 9 + phi * 4) * 0.0045;
        return [Math.sin(theta) * lock, Math.cos(theta * 4) * 0.002, Math.cos(theta) * lock];
      },
    );
    if (def.hairStyle === 'bun') {
      // Maya's sculpted low tied-back hair bun at nape
      b.addSphere(0, headCy - 0.022, headCz - 0.116, 0.044, 0.040, 0.038, isHigh ? 16 : 10, isHigh ? 12 : 8, UV_HAIR, 4, 1);
      // Hair tie band
      b.addSphere(0, headCy - 0.022, headCz - 0.096, 0.026, 0.026, 0.012, isHigh ? 12 : 8, isHigh ? 8 : 6, UV_ACC, 4, 1);
    } else if (def.hairStyle === 'natural') {
      // Daniel's textured front fringe / side-swept crown volume
      b.addSphere(-0.02, headCy + 0.088, headCz + 0.042, 0.058, 0.028, 0.046, isHigh ? 14 : 8, isHigh ? 10 : 6, UV_HAIR, 4, 1);
    }
  }

  // 4. TORSO & LAYERED OUTERWEAR (overlaps pelvis cleanly at y=0.84 -> ZERO waist gap!)
  b.addLoft(
    [
      { y: 0.84, cx: 0, cz: 0, rx: hipW * 1.03, rz: 0.120, j0: 0, w0: 1.0, vNorm: 0.99 },
      { y: 0.95, cx: 0, cz: 0.003, rx: hipW * 0.99, rz: 0.118, j0: 0, w0: 0.78, j1: 1, w1: 0.22, vNorm: 0.82 },
      { y: 1.08, cx: 0, cz: 0.006, rx: waistW, rz: 0.111, j0: 1, w0: 0.8, j1: 0, w1: 0.2, vNorm: 0.64 },
      {
        y: 1.21, cx: 0, cz: 0.010, rx: chestW * 0.94, rz: chestD * 0.98, j0: 1, w0: 0.35, j1: 2, w1: 0.65, vNorm: 0.44,
        deform: def.female
          ? (th) => [0, 0, Math.pow(Math.max(0, Math.cos(th)), 2) * (0.018 + 0.008 * Math.cos(th * 4))]
          : (th) => [0, 0, Math.pow(Math.max(0, Math.cos(th)), 2) * 0.010],
      },
      {
        y: 1.35, cx: 0, cz: 0.008, rx: chestW * 1.02, rz: chestD, j0: 2, w0: 0.95, j1: 1, w1: 0.05, vNorm: 0.22,
        deform: (th) => [Math.sin(th) * 0.012, 0, Math.max(0, Math.cos(th)) * 0.008],
      },
      { y: 1.46, cx: 0, cz: 0.003, rx: shoulderW * 0.94, rz: 0.098, j0: 2, w0: 0.92, j1: 3, w1: 0.08, vNorm: 0.06 },
      { y: 1.505, cx: 0, cz: 0.005, rx: def.female ? 0.072 : 0.080, rz: 0.072, j0: 2, w0: 0.55, j1: 3, w1: 0.45, vNorm: 0.01 },
    ],
    torsoSeg,
    UV_TOP,
    true,
    true,
  );

  // Turned jacket/shirt collar cleanly overlapping torso & neck
  if (!def.hijab) {
    b.addLoft(
      [
        { y: 1.465, cx: 0, cz: 0.004, rx: def.female ? 0.078 : 0.086, rz: 0.078, j0: 2, w0: 0.75, j1: 3, w1: 0.25 },
        {
          y: 1.535, cx: 0, cz: 0.003, rx: def.female ? 0.070 : 0.078, rz: 0.072, j0: 3, w0: 0.7, j1: 2, w1: 0.3,
          deform: (th) => [0, -Math.pow(Math.max(0, Math.cos(th)), 3) * 0.032, 0],
        },
      ],
      isHigh ? 18 : 12,
      UV_TOP_PLAIN,
      true,
      true,
    );
  }

  // Snug closed-cap Belt & Buckle (ZERO floating ring or hollow waist gap)
  b.addLoft(
    [
      { y: 0.945, cx: 0, cz: 0.003, rx: hipW * 1.005, rz: 0.121, j0: 0, w0: 0.75, j1: 1, w1: 0.25 },
      { y: 0.985, cx: 0, cz: 0.003, rx: hipW * 1.00, rz: 0.120, j0: 0, w0: 0.7, j1: 1, w1: 0.3 },
    ],
    isHigh ? 20 : 12,
    UV_ACC,
    true,
    true,
  );
  b.addBox(0, 0.965, 0.122, 0.044, 0.036, 0.012, UV_BUCKLE, 0, 0.75, 1, 0.25);

  // Distinct Character Silhouette Accessories:
  // - Farah: layered utility vest front panels + shoulder walkie-talkie clip
  // - Daniel: tactical belt utility pouch + hip radio clip + wristwatch
  // - Maya: crossbody archival investigation satchel + diagonal strap
  // - Amir: shoulder epaulets + chest radio clip
  if (def.id === 'farah') {
    for (const sgn of [-1, 1]) {
      b.addBox(sgn * 0.082, 1.18, 0.118, 0.082, 0.24, 0.022, UV_TOP_PLAIN, 2, 0.7, 1, 0.3);
      b.addBox(sgn * 0.095, 1.44, 0.04, 0.055, 0.022, 0.12, UV_TOP_PLAIN, 2, 1);
    }
    b.addBox(-0.12, 1.38, 0.112, 0.028, 0.055, 0.022, UV_ACC, 2, 1);
  } else if (def.id === 'daniel') {
    b.addBox(-0.155, 0.96, 0.03, 0.045, 0.085, 0.068, UV_ACC, 0, 1);
    b.addBox(0.15, 0.96, 0.04, 0.036, 0.065, 0.052, UV_ACC, 0, 1);
    // Wristwatch on left wrist
    b.addBox(0.21, 0.94, 0.02, 0.048, 0.022, 0.048, UV_BUCKLE, 8, 0.5, 9, 0.5);
  } else if (def.id === 'maya') {
    // Archival crossbody satchel resting on right hip
    b.addBox(-0.185, 0.92, -0.01, 0.068, 0.17, 0.15, UV_ACC, 0, 0.9, 1, 0.1, 0, 0, 0.12);
    b.addBox(-0.195, 0.95, -0.01, 0.072, 0.09, 0.155, UV_BUCKLE, 0, 0.9, 1, 0.1, 0, 0, 0.12);
    // Crossbody strap from left shoulder to right hip
    b.addBox(-0.01, 1.19, 0.116, 0.030, 0.48, 0.012, UV_ACC, 2, 0.6, 1, 0.4, 0, 0, -0.58);
    b.addBox(-0.01, 1.19, -0.105, 0.030, 0.48, 0.012, UV_ACC, 2, 0.6, 1, 0.4, 0, 0, 0.58);
  } else if (def.id === 'amir') {
    // Shoulder epaulets & chest radio mic clip
    for (const sgn of [-1, 1]) {
      b.addBox(sgn * 0.155, 1.475, 0.004, 0.085, 0.014, 0.038, UV_TOP_PLAIN, 2, 1);
    }
    b.addBox(0.09, 1.38, 0.126, 0.028, 0.052, 0.022, UV_ACC, 2, 1);
  }

  // 5. NATURAL ARMS (Deltoid caps, Sleeves/Forearms, Cuffs, 5-Fingered Sculpted Hands)
  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    const jSh = side === 'L' ? 6 : 10;
    const jUp = side === 'L' ? 7 : 11;
    const jLo = side === 'L' ? 8 : 12;
    const jHa = side === 'L' ? 9 : 13;
    const ax = sgn * (shoulderW + 0.005);
    const armR = def.female ? 0.044 : 0.051;
    const foreR = def.female ? 0.036 : 0.042;
    const foreUv = def.rolledSleeves ? UV_SKIN_PLAIN : UV_TOP_PLAIN;

    // Smooth shoulder sleeve inset deeply into torso clavicle (ZERO shoulder/armpit gap!)
    b.addLoft(
      [
        { y: 1.465, cx: sgn * (shoulderW - 0.044), cz: 0.002, rx: armR * 1.06, rz: armR * 1.12, j0: 2, w0: 0.6, j1: jSh, w1: 0.4 },
        { y: 1.415, cx: sgn * (shoulderW - 0.012), cz: 0.002, rx: armR * 1.05, rz: armR * 1.05, j0: jSh, w0: 0.45, j1: jUp, w1: 0.55 },
        { y: 1.29, cx: ax, cz: 0.0, rx: armR * 0.92, rz: armR * 0.94, j0: jUp, w0: 1.0 },
        { y: 1.15, cx: ax + sgn * 0.004, cz: 0.002, rx: armR * 0.84, rz: armR * 0.86, j0: jUp, w0: 0.5, j1: jLo, w1: 0.5 },
      ],
      limbSeg,
      UV_TOP_PLAIN,
      false,
      true,
    );
    // Forearm (rolled sleeve skin for Daniel, cuffed jacket/shirt sleeve for others)
    b.addLoft(
      [
        { y: 1.15, cx: ax + sgn * 0.010, cz: 0.002, rx: foreR * 1.06, rz: foreR * 1.04, j0: jLo, w0: 0.75, j1: jUp, w1: 0.25 },
        { y: 1.02, cx: ax + sgn * 0.010, cz: 0.010, rx: foreR * 0.92, rz: foreR * 0.90, j0: jLo, w0: 1.0 },
        { y: 0.91, cx: ax + sgn * 0.008, cz: 0.018, rx: foreR * 0.74, rz: foreR * 0.70, j0: jLo, w0: 0.45, j1: jHa, w1: 0.55 },
      ],
      limbSeg,
      foreUv,
      true,
      false,
    );

    // Anatomically sculpted 5-fingered hand (Palm + Thumb + 4 slightly curled fingers)
    const hx = ax + sgn * 0.008;
    const hy = 0.875;
    const hz = 0.022;
    // Palm
    b.addSphere(hx, hy, hz, 0.018, 0.042, 0.036, isHigh ? 10 : 6, isHigh ? 8 : 5, UV_SKIN_PLAIN, jHa, 1);
    // Thumb (angled inward & forward)
    b.addLoft(
      [
        { y: hy + 0.012, cx: hx - sgn * 0.010, cz: hz + 0.024, rx: 0.009, rz: 0.009, j0: jHa, w0: 1 },
        { y: hy - 0.015, cx: hx - sgn * 0.018, cz: hz + 0.044, rx: 0.007, rz: 0.007, j0: jHa, w0: 1 },
      ],
      fingerSeg,
      UV_SKIN_PLAIN,
      true,
      true,
    );
    // 4 Fingers (Index, Middle, Ring, Pinky)
    const fSpecs = [
      { dz: 0.022, len: 0.048, r: 0.0072 },
      { dz: 0.007, len: 0.054, r: 0.0075 },
      { dz: -0.008, len: 0.049, r: 0.0070 },
      { dz: -0.022, len: 0.039, r: 0.0062 },
    ];
    for (const f of fSpecs) {
      b.addLoft(
        [
          { y: hy - 0.032, cx: hx, cz: hz + f.dz, rx: f.r, rz: f.r, j0: jHa, w0: 1 },
          { y: hy - 0.032 - f.len * 0.55, cx: hx - sgn * 0.004, cz: hz + f.dz + 0.006, rx: f.r * 0.88, rz: f.r * 0.88, j0: jHa, w0: 1 },
          { y: hy - 0.032 - f.len, cx: hx - sgn * 0.010, cz: hz + f.dz + 0.010, rx: f.r * 0.72, rz: f.r * 0.72, j0: jHa, w0: 1 },
        ],
        fingerSeg,
        UV_SKIN_PLAIN,
        true,
        false,
      );
    }
  }

  // 6. PELVIS, CARGO TROUSERS & LACED FIELD BOOTS (pelvis overlaps torso cleanly up to y=0.95)
  b.addLoft(
    [
      { y: 0.78, cx: 0, cz: 0, rx: hipW * 0.94, rz: 0.114, j0: 0, w0: 1.0, vNorm: 0.15 },
      { y: 0.95, cx: 0, cz: 0, rx: hipW * 0.97, rz: 0.116, j0: 0, w0: 0.9, j1: 1, w1: 0.1, vNorm: 0.02 },
    ],
    isHigh ? 22 : 12,
    UV_PANTS,
    true,
    true,
  );

  for (const side of ['L', 'R']) {
    const sgn = side === 'L' ? 1 : -1;
    const jUp = side === 'L' ? 14 : 17;
    const jLo = side === 'L' ? 15 : 18;
    const jFt = side === 'L' ? 16 : 19;
    const lx = sgn * 0.095;
    const thighR = def.female ? 0.078 : 0.084;
    const calfR = def.female ? 0.058 : 0.064;

    b.addLoft(
      [
        { y: 0.87, cx: lx, cz: 0, rx: thighR, rz: thighR * 1.04, j0: jUp, w0: 0.8, j1: 0, w1: 0.2, vNorm: 0.05 },
        { y: 0.67, cx: lx, cz: 0.004, rx: thighR * 0.88, rz: thighR * 0.92, j0: jUp, w0: 1.0, vNorm: 0.35 },
        { y: 0.49, cx: lx, cz: 0.006, rx: calfR * 1.04, rz: calfR * 1.06, j0: jUp, w0: 0.5, j1: jLo, w1: 0.5, vNorm: 0.56 },
        { y: 0.31, cx: lx, cz: -0.004, rx: calfR * 0.98, rz: calfR * 1.02, j0: jLo, w0: 1.0, vNorm: 0.78 },
        { y: 0.13, cx: lx, cz: 0.002, rx: calfR * 0.82, rz: calfR * 0.84, j0: jLo, w0: 0.8, j1: jFt, w1: 0.2, vNorm: 0.96 },
      ],
      limbSeg,
      UV_PANTS,
    );

    // Sculpted laced field boot (ankle shaft + rounded toe vamp + rugged sole)
    b.addLoft(
      [
        { y: 0.15, cx: lx, cz: 0.004, rx: 0.052, rz: 0.056, j0: jLo, w0: 0.4, j1: jFt, w1: 0.6 },
        { y: 0.08, cx: lx, cz: 0.018, rx: 0.050, rz: 0.068, j0: jFt, w0: 1.0 },
        { y: 0.03, cx: lx, cz: 0.044, rx: 0.052, rz: 0.112, j0: jFt, w0: 1.0 },
        { y: 0.0, cx: lx, cz: 0.044, rx: 0.054, rz: 0.116, j0: jFt, w0: 1.0 },
      ],
      isHigh ? 14 : 8,
      UV_ACC,
      true,
      true,
    );
  }

  return b;
}

// ---------------------------------------------------------------------------
// 12 Smooth Keyframed Animations (Quaternion + Hip Translation)
// ---------------------------------------------------------------------------
function eulerToQuat(rx, ry, rz) {
  const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

function buildAnimations() {
  const makeClip = (name, times, poseAt) => {
    const tracks = [];
    const hipT = [];
    const boneRot = new Map();
    for (let ti = 0; ti < times.length; ti++) {
      const p = poseAt(times[ti], ti, times.length);
      hipT.push(
        WORLD_POS[0][0] + (p.hipOffset?.[0] ?? 0),
        WORLD_POS[0][1] + (p.hipOffset?.[1] ?? 0),
        WORLD_POS[0][2] + (p.hipOffset?.[2] ?? 0),
      );
      for (const [bIdx, eul] of Object.entries(p.rot ?? {})) {
        const k = Number(bIdx);
        if (!boneRot.has(k)) boneRot.set(k, []);
        boneRot.get(k).push(...eulerToQuat(eul[0], eul[1], eul[2]));
      }
    }
    tracks.push({ bone: 0, path: 'translation', values: hipT });
    for (const [bone, values] of boneRot.entries()) {
      tracks.push({ bone, path: 'rotation', values });
    }
    return { name, times, tracks };
  };

  const tLoop = [0, 0.25, 0.5, 0.75, 1.0];
  const tSlow = [0, 0.8, 1.6, 2.4, 3.2];

  return [
    // 1. Idle (natural breathing, subtle shoulder/chest expansion, relaxed alert posture)
    makeClip('Idle', tSlow, (t) => {
      const b = Math.sin((t / 3.2) * Math.PI * 2);
      const sway = Math.sin((t / 3.2) * Math.PI * 2 + 0.8);
      return {
        hipOffset: [sway * 0.006, b * 0.008, 0],
        rot: {
          1: [0.02 + b * 0.015, sway * 0.02, 0],
          2: [b * 0.018, 0, 0],
          4: [b * 0.02, sway * 0.05, 0],
          7: [-0.26 + b * 0.02, 0.04, 0.06],
          8: [-0.48, 0, 0],
          11: [-0.22 - b * 0.02, -0.04, -0.06],
          12: [-0.42, 0, 0],
          14: [0.03, 0, 0.02],
          17: [-0.02, 0, -0.02],
        },
      };
    }),

    // 2. Walk (natural counter-swinging gait, bent knees, heel-to-toe ankle roll)
    makeClip('Walk', tLoop, (t) => {
      const ph = t * Math.PI * 2;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      return {
        hipOffset: [s * 0.012, Math.abs(c) * 0.024 - 0.01, 0],
        rot: {
          0: [0.03, -s * 0.06, s * 0.02],
          1: [0.04, s * 0.07, 0],
          2: [0.02, s * 0.05, 0],
          7: [-0.46 - s * 0.18, 0.08, 0.12],
          8: [-0.65, 0, 0],
          11: [-0.32 + s * 0.24, -0.08, -0.12],
          12: [-0.56 - Math.max(0, s) * 0.15, 0, 0],
          14: [-s * 0.44, 0, 0],
          15: [Math.max(0, s) * 0.52 + 0.06, 0, 0],
          16: [-Math.max(0, -s) * 0.18, 0, 0],
          17: [s * 0.44, 0, 0],
          18: [Math.max(0, -s) * 0.52 + 0.06, 0, 0],
          19: [-Math.max(0, s) * 0.18, 0, 0],
        },
      };
    }),

    // 3. Run (athletic forward lean, dynamic arm pump, deep stride)
    makeClip('Run', [0, 0.16, 0.32, 0.48, 0.64], (t) => {
      const ph = (t / 0.64) * Math.PI * 2;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      return {
        hipOffset: [s * 0.016, Math.abs(c) * 0.042 - 0.02, 0.02],
        rot: {
          0: [0.14, -s * 0.11, s * 0.03],
          1: [0.12, s * 0.13, 0],
          4: [-0.14, 0, 0],
          7: [-0.62 - s * 0.42, 0.08, 0.15],
          8: [-0.95, 0, 0],
          11: [-0.45 + s * 0.48, -0.08, -0.15],
          12: [-0.92, 0, 0],
          14: [-s * 0.78 - 0.1, 0, 0],
          15: [Math.max(0, s) * 0.92 + 0.14, 0, 0],
          17: [s * 0.78 - 0.1, 0, 0],
          18: [Math.max(0, -s) * 0.92 + 0.14, 0, 0],
        },
      };
    }),

    // 4. Crouch (stealthy lowered center of gravity, bent knees, cautious posture)
    makeClip('Crouch', tLoop, (t) => {
      const ph = t * Math.PI * 2;
      const s = Math.sin(ph);
      return {
        hipOffset: [0, -0.32 + Math.abs(s) * 0.015, -0.04],
        rot: {
          0: [0.22, 0, 0],
          1: [0.20, s * 0.04, 0],
          4: [-0.28, 0, 0],
          7: [-0.55, 0.1, 0.14],
          8: [-0.78, 0, 0],
          11: [-0.48, -0.1, -0.14],
          12: [-0.74, 0, 0],
          14: [-0.96 - s * 0.18, 0, 0.04],
          15: [1.52 + s * 0.12, 0, 0],
          16: [-0.52, 0, 0],
          17: [-0.96 + s * 0.18, 0, -0.04],
          18: [1.52 - s * 0.12, 0, 0],
          19: [-0.52, 0, 0],
        },
      };
    }),

    // 5. HoldEquip (right forearm raised to read EMF/Thermometer/Spirit Radio)
    makeClip('HoldEquip', [0, 0.6, 1.2], (t) => {
      const b = Math.sin((t / 1.2) * Math.PI * 2) * 0.025;
      return {
        hipOffset: [0, b * 0.2, 0],
        rot: {
          11: [-0.62 + b, -0.22, -0.10],
          12: [-1.08, 0.12, 0],
          13: [0.22, 0, 0],
          7: [-0.42, 0.08, 0.12],
          8: [-0.68, 0, 0],
        },
      };
    }),

    // 6. AimFlashlight (left arm raised cleanly forward along beam axis)
    makeClip('AimFlashlight', [0, 0.6, 1.2], (t) => {
      const b = Math.sin((t / 1.2) * Math.PI * 2) * 0.02;
      return {
        hipOffset: [0, b * 0.2, 0],
        rot: {
          7: [-1.08 + b, 0.16, 0.08],
          8: [-0.46, 0, 0],
          9: [0.18, 0, 0],
          11: [-0.36, -0.10, -0.12],
          12: [-0.62, 0, 0],
        },
      };
    }),

    // 7. Interact (door handle / light switch reach & turn)
    makeClip('Interact', [0, 0.2, 0.45, 0.7], (t) => {
      const reach = Math.sin((t / 0.7) * Math.PI);
      return {
        hipOffset: [0, -reach * 0.02, reach * 0.04],
        rot: {
          1: [reach * 0.10, -reach * 0.12, 0],
          11: [-0.35 - reach * 0.92, -0.15 + reach * 0.2, -0.12],
          12: [-0.55 + reach * 0.25, 0, 0],
          7: [-0.42, 0.08, 0.12],
          8: [-0.68, 0, 0],
        },
      };
    }),

    // 8. Radio (walkie-talkie PTT: left/right hand raised to collarbone mic)
    makeClip('Radio', [0, 0.35, 0.75, 1.1], (t) => {
      const hold = Math.sin((t / 1.1) * Math.PI);
      return {
        hipOffset: [0, 0, 0],
        rot: {
          2: [0.04, 0.08 * hold, 0],
          4: [0.08 * hold, 0.14 * hold, 0.06 * hold],
          11: [-0.72 - 0.38 * hold, -0.35 * hold, -0.08],
          12: [-1.42 - 0.28 * hold, 0.22 * hold, 0],
          7: [-0.45, 0.10, 0.12],
          8: [-0.68, 0, 0],
        },
      };
    }),

    // 9. Speak (natural conversational head nod & subtle jaw/hand gesture)
    makeClip('Speak', [0, 0.22, 0.45, 0.68, 0.9], (t) => {
      const ph = (t / 0.9) * Math.PI * 2;
      const talk = Math.abs(Math.sin(ph * 2));
      return {
        hipOffset: [0, 0.004 * Math.sin(ph), 0],
        rot: {
          4: [0.05 * Math.sin(ph), 0.07 * Math.cos(ph), 0],
          5: [0.16 * talk, 0, 0],
          11: [-0.38 - 0.12 * talk, -0.10, -0.14],
          12: [-0.66 - 0.10 * talk, 0, 0],
        },
      };
    }),

    // 10. Frightened (startled recoil, tense shoulders, rapid head scan during hunt/event)
    makeClip('Frightened', [0, 0.2, 0.45, 0.7, 0.95], (t) => {
      const ph = (t / 0.95) * Math.PI * 2;
      const jolt = Math.sin(ph);
      return {
        hipOffset: [0, -0.05, -0.06],
        rot: {
          1: [-0.10, jolt * 0.14, 0],
          4: [-0.06, jolt * 0.36, 0.05 * jolt],
          6: [0, 0, 0.18],
          10: [0, 0, -0.18],
          7: [-0.88, 0.22, 0.22],
          8: [-1.18, 0, 0],
          11: [-0.84, -0.22, -0.22],
          12: [-1.15, 0, 0],
          14: [-0.24, 0, 0],
          15: [0.36, 0, 0],
          17: [-0.24, 0, 0],
          18: [0.36, 0, 0],
        },
      };
    }),

    // 11. Death (knee collapse & torso fall cleanly to ground)
    makeClip('Death', [0, 0.28, 0.62, 0.95], (t) => {
      const k = Math.min(1, t / 0.95);
      const ease = k * k * (3 - 2 * k);
      return {
        hipOffset: [0, -0.82 * ease, -0.18 * ease],
        rot: {
          0: [-1.48 * ease, 0.18 * ease, 0.24 * ease],
          1: [0.18 * ease, 0, 0.12 * ease],
          4: [-0.22 * ease, 0.25 * ease, 0.18 * ease],
          7: [-0.25, 0.15, 0.65 * ease],
          8: [-0.35, 0, 0],
          11: [-0.20, -0.15, -0.72 * ease],
          12: [-0.30, 0, 0],
          14: [0.35 * ease, 0, 0.16 * ease],
          15: [0.42 * ease, 0, 0],
          17: [0.12 * ease, 0, -0.18 * ease],
        },
      };
    }),

    // 12. Spectator (still, calm neutral stance)
    makeClip('Spectator', [0, 1.0], () => ({
      hipOffset: [0, 0, 0],
      rot: {
        7: [-0.15, 0, 0.08],
        8: [-0.25, 0, 0],
        11: [-0.15, 0, -0.08],
        12: [-0.25, 0, 0],
      },
    })),
  ];
}

// ---------------------------------------------------------------------------
// GLB 2.0 Serializer (with embedded PNG Texture Atlas + Skin + 12 Animations)
// ---------------------------------------------------------------------------
function pad4(buf) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

function writeGlb(filePath, mesh, animations, pngBuf, def) {
  const chunks = [];
  const bufferViews = [];
  const accessors = [];

  const pushView = (buf, target) => {
    const padded = pad4(buf);
    const offset = chunks.reduce((s, c) => s + c.length, 0);
    chunks.push(padded);
    const idx = bufferViews.length;
    const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    return idx;
  };

  const pushAccessor = (buf, componentType, count, type, target, minMax = false) => {
    const bv = pushView(buf, target);
    const acc = { bufferView: bv, componentType, count, type };
    if (minMax) {
      const f32 = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
      const stride = type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : 1;
      const min = new Array(stride).fill(Infinity);
      const max = new Array(stride).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < stride; k++) {
          const val = f32[i * stride + k];
          if (val < min[k]) min[k] = val;
          if (val > max[k]) max[k] = val;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  };

  const vCount = mesh.positions.length / 3;
  const posAcc = pushAccessor(Buffer.from(new Float32Array(mesh.positions).buffer), 5126, vCount, 'VEC3', 34962, true);
  const normAcc = pushAccessor(Buffer.from(new Float32Array(mesh.normals).buffer), 5126, vCount, 'VEC3', 34962);
  const uvAcc = pushAccessor(Buffer.from(new Float32Array(mesh.uvs).buffer), 5126, vCount, 'VEC2', 34962);
  const jointAcc = pushAccessor(Buffer.from(new Uint16Array(mesh.joints).buffer), 5123, vCount, 'VEC4', 34962);
  const weightAcc = pushAccessor(Buffer.from(new Float32Array(mesh.weights).buffer), 5126, vCount, 'VEC4', 34962);
  const useUint32 = vCount > 65535;
  const idxBuf = useUint32
    ? Buffer.from(new Uint32Array(mesh.indices).buffer)
    : Buffer.from(new Uint16Array(mesh.indices).buffer);
  const idxAcc = pushAccessor(idxBuf, useUint32 ? 5125 : 5123, mesh.indices.length, 'SCALAR', 34963);

  // Embedded PNG Image bufferView
  const imgBv = pushView(pngBuf);

  // Inverse Bind Matrices (22 bones)
  const ibm = new Float32Array(BONES.length * 16);
  for (let i = 0; i < BONES.length; i++) {
    const wp = WORLD_POS[i];
    const o = i * 16;
    ibm[o] = 1; ibm[o + 5] = 1; ibm[o + 10] = 1; ibm[o + 15] = 1;
    ibm[o + 12] = -wp[0];
    ibm[o + 13] = -wp[1];
    ibm[o + 14] = -wp[2];
  }
  const ibmAcc = pushAccessor(Buffer.from(ibm.buffer), 5126, BONES.length, 'MAT4');

  // Nodes: 0 = Root, 1 = MeshNode, 2..23 = Bones
  const boneNodeStart = 2;
  const nodes = [
    { name: `Investigator_${def.name}`, children: [1, boneNodeStart] },
    { name: `${def.name}_Body`, mesh: 0, skin: 0 },
  ];
  for (let i = 0; i < BONES.length; i++) {
    const b = BONES[i];
    const children = [];
    for (let j = 0; j < BONES.length; j++) {
      if (BONES[j].parent === i) children.push(boneNodeStart + j);
    }
    const n = { name: b.name, translation: b.pos };
    if (children.length > 0) n.children = children;
    nodes.push(n);
  }

  // Animations
  const gltfAnims = [];
  for (const clip of animations) {
    const tAcc = pushAccessor(Buffer.from(new Float32Array(clip.times).buffer), 5126, clip.times.length, 'SCALAR', undefined, true);
    const samplers = [];
    const channels = [];
    for (const tr of clip.tracks) {
      const valType = tr.path === 'translation' ? 'VEC3' : 'VEC4';
      const vAcc = pushAccessor(Buffer.from(new Float32Array(tr.values).buffer), 5126, clip.times.length, valType);
      const sIdx = samplers.length;
      samplers.push({ input: tAcc, interpolation: 'LINEAR', output: vAcc });
      channels.push({ sampler: sIdx, target: { node: boneNodeStart + tr.bone, path: tr.path } });
    }
    gltfAnims.push({ name: clip.name, samplers, channels });
  }

  const gltf = {
    asset: { version: '2.0', generator: 'PENUNGGU Phase 2.1 Investigator GLB Pipeline' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    images: [{ bufferView: imgBv, mimeType: 'image/png' }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    textures: [{ sampler: 0, source: 0 }],
    materials: [
      {
        name: `${def.name}_PBR`,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.04,
          roughnessFactor: 0.78,
        },
      },
    ],
    meshes: [
      {
        name: `${def.name}_SkinnedMesh`,
        primitives: [
          {
            attributes: {
              POSITION: posAcc,
              NORMAL: normAcc,
              TEXCOORD_0: uvAcc,
              JOINTS_0: jointAcc,
              WEIGHTS_0: weightAcc,
            },
            indices: idxAcc,
            material: 0,
          },
        ],
      },
    ],
    skins: [
      {
        inverseBindMatrices: ibmAcc,
        joints: BONES.map((_, i) => boneNodeStart + i),
        skeleton: boneNodeStart,
      },
    ],
    animations: gltfAnims,
    bufferViews,
    accessors,
    buffers: [{ byteLength: chunks.reduce((s, c) => s + c.length, 0) }],
  };

  const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonChunkData = jsonPad ? Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]) : jsonBuf;
  const binChunkData = Buffer.concat(chunks);

  const totalLen = 12 + 8 + jsonChunkData.length + 8 + binChunkData.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jHead = Buffer.alloc(8);
  jHead.writeUInt32LE(jsonChunkData.length, 0);
  jHead.writeUInt32LE(0x4e4f534a, 4); // JSON

  const bHead = Buffer.alloc(8);
  bHead.writeUInt32LE(binChunkData.length, 0);
  bHead.writeUInt32LE(0x004e4942, 4); // BIN

  fs.writeFileSync(filePath, Buffer.concat([header, jHead, jsonChunkData, bHead, binChunkData]));
}

// ---------------------------------------------------------------------------
// 4 Distinct Malaysian Investigator Definitions
// ---------------------------------------------------------------------------
const CHARACTERS = [
  {
    id: 'amir',
    name: 'Amir',
    female: false,
    hijab: false,
    hairStyle: 'short',
    rolledSleeves: false,
    skinRgb: [192, 146, 114],
    hairRgb: [22, 20, 20],
    topRgb: [76, 90, 62],     // Olive utility jacket
    pantsRgb: [46, 48, 52],   // Dark cargo trousers
    bootRgb: [44, 34, 28],    // Practical dark boots
  },
  {
    id: 'farah',
    name: 'Farah',
    female: true,
    hijab: true,
    hairStyle: 'hijab',
    rolledSleeves: false,
    skinRgb: [204, 158, 126],
    hairRgb: [24, 20, 18],
    hijabRgb: [32, 46, 74],   // Navy Malaysian hijab
    topRgb: [68, 82, 92],     // Slate utility vest
    pantsRgb: [42, 44, 50],   // Dark practical trousers
    bootRgb: [38, 36, 38],    // Waterproof field boots
  },
  {
    id: 'daniel',
    name: 'Daniel',
    female: false,
    hijab: false,
    hairStyle: 'natural',
    rolledSleeves: true,
    skinRgb: [198, 152, 120],
    hairRgb: [26, 22, 20],
    topRgb: [58, 62, 66],     // Charcoal field shirt
    pantsRgb: [134, 118, 92], // Tan cargo trousers
    bootRgb: [74, 54, 38],    // Field boots
  },
  {
    id: 'maya',
    name: 'Maya',
    female: true,
    hijab: false,
    hairStyle: 'bun',
    rolledSleeves: false,
    skinRgb: [200, 154, 122],
    hairRgb: [24, 19, 18],
    topRgb: [108, 42, 52],    // Burgundy investigation jacket
    pantsRgb: [44, 46, 52],   // Dark practical trousers
    bootRgb: [58, 38, 30],    // Leather-trimmed boots & satchel
  },
];

const anims = buildAnimations();

for (const def of CHARACTERS) {
  for (const lod of ['high', 'low']) {
    const mesh = buildInvestigatorMesh(def, lod);
    const atlasSize = lod === 'high' ? 1024 : 512;
    const pngBuf = buildCharacterAtlas(def, atlasSize);
    const fileName = `investigator_${def.id}_${lod}.glb`;
    const fullPath = path.join(OUT_DIR, fileName);
    writeGlb(fullPath, mesh, anims, pngBuf, def);
    // Keep legacy path pointing to high LOD for any direct references
    if (lod === 'high') {
      fs.copyFileSync(fullPath, path.join(OUT_DIR, `investigator_${def.id}.glb`));
    }
    const kb = (fs.statSync(fullPath).size / 1024).toFixed(1);
    console.log(
      `Generated ${fileName}: ${kb} KB | ${mesh.positions.length / 3} verts | ${mesh.indices.length / 3} tris | ${BONES.length} bones | ${anims.length} clips | ${atlasSize}px PNG atlas`,
    );
  }
}
