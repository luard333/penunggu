import * as THREE from 'three';
import { presetToTextureSize } from '../core/settings';
import { SeededRng } from '../core/math';
import type { QualityPreset } from '../core/types';

export interface PbrMaterialMaps {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export interface TextureBank {
  timberWall: PbrMaterialMaps;
  floorPlanks: PbrMaterialMaps;
  zincRoof: PbrMaterialMaps;
  bambooWall: PbrMaterialMaps;
  plasterWood: PbrMaterialMaps;
  groundMud: PbrMaterialMaps;
  bathTile: PbrMaterialMaps;
  curtainLace: THREE.CanvasTexture;
  bananaLeaf: THREE.CanvasTexture;
  palmFrond: THREE.CanvasTexture;
  fernLeaf: THREE.CanvasTexture;
  mistPuff: THREE.CanvasTexture;
  glowHalo: THREE.CanvasTexture;
  doorTrace: THREE.CanvasTexture;
  batikCloth: THREE.CanvasTexture;
  familyPhotoNormal: THREE.Texture;
  familyPhotoAltered: THREE.Texture;
  puaKumbu: THREE.Texture;
  tikarMat: THREE.Texture;
  contactShadow: THREE.CanvasTexture;
  canopyCluster: THREE.CanvasTexture;
  grassTuft: THREE.CanvasTexture;
  biscuitTinLabel: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildTimberWall(size: number): PbrMaterialMaps {
  const rng = new SeededRng(1041);
  const [cCol, col] = makeCanvas(size);
  const [cBump, bump] = makeCanvas(size);
  const [cRough, rough] = makeCanvas(size);

  col.fillStyle = '#252620';
  col.fillRect(0, 0, size, size);
  bump.fillStyle = '#202020';
  bump.fillRect(0, 0, size, size);
  rough.fillStyle = '#d8d8d8';
  rough.fillRect(0, 0, size, size);

  const plankCount = 10;
  const pw = size / plankCount;

  for (let i = 0; i < plankCount; i++) {
    const x = i * pw;
    const shade = rng.int(44, 68);
    const warm = rng.int(-4, 6);
    const green = rng.int(0, 8);
    col.fillStyle = `rgb(${shade + warm},${shade + green},${shade - 6})`;
    col.fillRect(x + 2, 0, pw - 3, size);

    bump.fillStyle = `rgb(${rng.int(130, 185)},${rng.int(130, 185)},${rng.int(130, 185)})`;
    bump.fillRect(x + 2, 0, pw - 3, size);

    const rBase = rng.int(175, 225);
    rough.fillStyle = `rgb(${rBase},${rBase},${rBase})`;
    rough.fillRect(x + 2, 0, pw - 3, size);

    // Fine vertical wood grain lines
    for (let g = 0; g < 32; g++) {
      const gx = x + 3 + rng.next() * (pw - 6);
      const alpha = rng.range(0.08, 0.25);
      col.strokeStyle = rng.next() > 0.45 ? `rgba(14,15,12,${alpha})` : `rgba(115,112,96,${alpha * 0.65})`;
      col.lineWidth = rng.range(1, 2.2);
      col.beginPath();
      col.moveTo(gx, 0);
      for (let y = 0; y <= size; y += size / 8) {
        col.lineTo(gx + Math.sin(y * 0.02 + g) * 2.2, y);
      }
      col.stroke();

      bump.strokeStyle = `rgba(40,40,40,${alpha * 1.4})`;
      bump.beginPath();
      bump.moveTo(gx, 0);
      bump.lineTo(gx, size);
      bump.stroke();
    }

    // Occasional knot
    if (rng.next() < 0.45) {
      const kx = x + pw * rng.range(0.3, 0.7);
      const ky = rng.range(size * 0.15, size * 0.85);
      const rad = rng.range(size * 0.015, size * 0.03);
      const grad = col.createRadialGradient(kx, ky, 1, kx, ky, rad);
      grad.addColorStop(0, 'rgba(18,16,12,0.85)');
      grad.addColorStop(1, 'rgba(40,38,32,0)');
      col.fillStyle = grad;
      col.beginPath();
      col.ellipse(kx, ky, rad * 0.7, rad * 1.6, 0, 0, Math.PI * 2);
      col.fill();
    }

    // Deep plank seam
    col.fillStyle = '#0d0e0b';
    col.fillRect(x, 0, 3, size);
    bump.fillStyle = '#080808';
    bump.fillRect(x, 0, 3, size);
  }

  // Damp moss creeping up from bottom & rainwater grime from top
  const mossGrad = col.createLinearGradient(0, size * 0.52, 0, size);
  mossGrad.addColorStop(0, 'rgba(26,38,24,0)');
  mossGrad.addColorStop(1, 'rgba(22,36,20,0.68)');
  col.fillStyle = mossGrad;
  col.fillRect(0, 0, size, size);

  const roughGrad = rough.createLinearGradient(0, size * 0.55, 0, size);
  roughGrad.addColorStop(0, 'rgba(190,190,190,0)');
  roughGrad.addColorStop(1, 'rgba(75,75,75,0.55)');
  rough.fillStyle = roughGrad;
  rough.fillRect(0, 0, size, size);

  return {
    map: configureTex(cCol, 2, 1, true),
    bumpMap: configureTex(cBump, 2, 1, false),
    roughnessMap: configureTex(cRough, 2, 1, false),
  };
}

function buildFloorPlanks(size: number): PbrMaterialMaps {
  const rng = new SeededRng(2099);
  const [cCol, col] = makeCanvas(size);
  const [cBump, bump] = makeCanvas(size);
  const [cRough, rough] = makeCanvas(size);

  col.fillStyle = '#181410';
  col.fillRect(0, 0, size, size);
  bump.fillStyle = '#151515';
  bump.fillRect(0, 0, size, size);
  rough.fillStyle = '#b4b4b4';
  rough.fillRect(0, 0, size, size);

  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const base = rng.int(42, 62);
    col.fillStyle = `rgb(${base + 6},${base},${base - 9})`;
    col.fillRect(0, y + 2, size, rh - 3);
    bump.fillStyle = `rgb(${rng.int(135, 185)},${rng.int(135, 185)},${rng.int(135, 185)})`;
    bump.fillRect(0, y + 2, size, rh - 3);

    // Worn damp sheen variation (gives moody corridor flashlight specular!)
    const rb = rng.int(110, 175);
    rough.fillStyle = `rgb(${rb},${rb},${rb})`;
    rough.fillRect(0, y + 2, size, rh - 3);

    // Grain streaks
    for (let g = 0; g < 26; g++) {
      const gy = y + 3 + rng.next() * (rh - 6);
      col.strokeStyle = rng.next() > 0.5 ? 'rgba(14,11,8,0.28)' : 'rgba(102,88,68,0.16)';
      col.lineWidth = rng.range(1, 2.4);
      col.beginPath();
      col.moveTo(0, gy);
      col.lineTo(size, gy + rng.range(-3, 3));
      col.stroke();
    }

    // Staggered butt joint
    const jx = (r * 0.37 + rng.range(-0.08, 0.08)) % 1 * size;
    col.fillStyle = '#0c0a08';
    col.fillRect(jx, y, 3, rh);
    bump.fillStyle = '#0a0a0a';
    bump.fillRect(jx, y, 3, rh);

    // Plank nail dots
    for (const ny of [y + rh * 0.25, y + rh * 0.75]) {
      col.fillStyle = '#0e0d0c';
      col.fillRect(jx - 10, ny, 3, 3);
      col.fillRect(jx + 10, ny, 3, 3);
    }

    // Seam
    col.fillStyle = '#0b0a08';
    col.fillRect(0, y, size, 3);
    bump.fillStyle = '#050505';
    bump.fillRect(0, y, size, 3);
  }

  return {
    map: configureTex(cCol, 4, 4, true),
    bumpMap: configureTex(cBump, 4, 4, false),
    roughnessMap: configureTex(cRough, 4, 4, false),
  };
}

function buildZincRoof(size: number): PbrMaterialMaps {
  const rng = new SeededRng(3122);
  const [cCol, col] = makeCanvas(size);
  const [cBump, bump] = makeCanvas(size);
  const [cRough, rough] = makeCanvas(size);

  const imgCol = col.createImageData(size, size);
  const imgBump = bump.createImageData(size, size);
  const imgRough = rough.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const wave = 0.5 + 0.5 * Math.sin((x / size) * Math.PI * 2 * 24);
      const grime = Math.sin(x * 0.04) * Math.cos(y * 0.03) * 0.5 + 0.5;
      const rustMask = Math.max(0, Math.sin(x * 0.025 + y * 0.015) * 0.6 + Math.cos(y * 0.05) * 0.4 - 0.12);

      const base = 42 + wave * 34 - grime * 10;
      const r = Math.min(255, base + rustMask * 68);
      const g = Math.min(255, base + rustMask * 24 + grime * 6);
      const b = Math.min(255, base - rustMask * 8 + wave * 6);

      imgCol.data[idx] = r;
      imgCol.data[idx + 1] = g;
      imgCol.data[idx + 2] = b;
      imgCol.data[idx + 3] = 255;

      const bv = Math.floor(wave * 240);
      imgBump.data[idx] = bv;
      imgBump.data[idx + 1] = bv;
      imgBump.data[idx + 2] = bv;
      imgBump.data[idx + 3] = 255;

      const rv = Math.floor(110 + rustMask * 120 + (1 - wave) * 20);
      imgRough.data[idx] = Math.min(255, rv);
      imgRough.data[idx + 1] = Math.min(255, rv);
      imgRough.data[idx + 2] = Math.min(255, rv);
      imgRough.data[idx + 3] = 255;
    }
  }
  col.putImageData(imgCol, 0, 0);
  bump.putImageData(imgBump, 0, 0);
  rough.putImageData(imgRough, 0, 0);

  // Horizontal overlap seams & moss patches
  for (let i = 1; i < 3; i++) {
    const sy = Math.floor((size / 3) * i);
    col.fillStyle = 'rgba(12,12,10,0.65)';
    col.fillRect(0, sy, size, 4);
  }
  for (let p = 0; p < 16; p++) {
    const px = rng.range(0, size);
    const py = rng.range(0, size);
    const rad = rng.range(size * 0.04, size * 0.14);
    const g = col.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, rng.next() > 0.4 ? 'rgba(30,44,24,0.42)' : 'rgba(72,38,24,0.48)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    col.fillStyle = g;
    col.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  return {
    map: configureTex(cCol, 3, 2, true),
    bumpMap: configureTex(cBump, 3, 2, false),
    roughnessMap: configureTex(cRough, 3, 2, false),
  };
}

function buildBambooWall(size: number): PbrMaterialMaps {
  const rng = new SeededRng(4211);
  const [cCol, col] = makeCanvas(size);
  const [cBump, bump] = makeCanvas(size);
  const [cRough, rough] = makeCanvas(size);

  col.fillStyle = '#1b1a14';
  col.fillRect(0, 0, size, size);
  bump.fillStyle = '#282828';
  bump.fillRect(0, 0, size, size);
  rough.fillStyle = '#d4d4d4';
  rough.fillRect(0, 0, size, size);

  // Authentic Bornean woven split-bamboo anyaman (diagonal herringbone ribbons)
  const cells = 12;
  const cw = size / cells;
  for (let y = -1; y <= cells; y++) {
    for (let x = -1; x <= cells; x++) {
      const diag = (x + y) & 1;
      const shade = rng.int(48, 76);
      const px = x * cw;
      const py = y * cw;

      col.save();
      col.translate(px + cw * 0.5, py + cw * 0.5);
      col.rotate(diag ? Math.PI * 0.25 : -Math.PI * 0.25);

      const g = col.createLinearGradient(0, -cw * 0.45, 0, cw * 0.45);
      if (diag) {
        g.addColorStop(0, `rgb(${shade - 10},${shade - 10},${shade - 18})`);
        g.addColorStop(0.5, `rgb(${shade + 14},${shade + 9},${shade - 6})`);
        g.addColorStop(1, `rgb(${shade - 14},${shade - 12},${shade - 20})`);
      } else {
        g.addColorStop(0, `rgb(${shade - 18},${shade - 15},${shade - 22})`);
        g.addColorStop(0.5, `rgb(${shade + 4},${shade + 2},${shade - 12})`);
        g.addColorStop(1, `rgb(${shade - 20},${shade - 18},${shade - 24})`);
      }
      col.fillStyle = g;
      col.fillRect(-cw * 0.72, -cw * 0.34, cw * 1.44, cw * 0.68);
      // Bamboo fiber striations
      col.strokeStyle = 'rgba(18,16,11,0.34)';
      col.lineWidth = 1;
      for (let f = -cw * 0.24; f <= cw * 0.24; f += cw * 0.14) {
        col.beginPath();
        col.moveTo(-cw * 0.7, f);
        col.lineTo(cw * 0.7, f);
        col.stroke();
      }
      col.restore();

      bump.save();
      bump.translate(px + cw * 0.5, py + cw * 0.5);
      bump.rotate(diag ? Math.PI * 0.25 : -Math.PI * 0.25);
      const bg = bump.createLinearGradient(0, -cw * 0.34, 0, cw * 0.34);
      bg.addColorStop(0, '#3a3a3a');
      bg.addColorStop(0.5, diag ? '#ececec' : '#a8a8a8');
      bg.addColorStop(1, '#363636');
      bump.fillStyle = bg;
      bump.fillRect(-cw * 0.72, -cw * 0.34, cw * 1.44, cw * 0.68);
      bump.restore();
    }
  }

  // Subtle seamless weave aging so vertical tiling shows zero horizontal seams
  for (let i = 0; i < 42; i++) {
    const px = rng.range(0, size);
    const py = rng.range(0, size);
    const rx = rng.range(size * 0.04, size * 0.14);
    const g = col.createRadialGradient(px, py, 2, px, py, rx);
    g.addColorStop(0, 'rgba(18,22,15,0.16)');
    g.addColorStop(1, 'rgba(18,22,15,0)');
    col.fillStyle = g;
    col.fillRect(px - rx, py - rx, rx * 2, rx * 2);
  }

  return {
    map: configureTex(cCol, 1, 1, true),
    bumpMap: configureTex(cBump, 1, 1, false),
    roughnessMap: configureTex(cRough, 1, 1, false),
  };
}

function buildPlasterWood(size: number): PbrMaterialMaps {
  const rng = new SeededRng(5088);
  const [cCol, col] = makeCanvas(size);
  const [cBump, bump] = makeCanvas(size);
  const [cRough, rough] = makeCanvas(size);

  col.fillStyle = '#3b3c33';
  col.fillRect(0, 0, size, size);
  bump.fillStyle = '#9e9e9e';
  bump.fillRect(0, 0, size, size);
  rough.fillStyle = '#dcdcdc';
  rough.fillRect(0, 0, size, size);

  // Subtle horizontal limewash trowel texture (no blotchy spheres!)
  for (let i = 0; i < 160; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const w = rng.range(size * 0.08, size * 0.34);
    const h = rng.range(size * 0.015, size * 0.06);
    const tone = rng.next() > 0.45 ? 'rgba(84,84,72,0.13)' : 'rgba(26,28,22,0.18)';
    col.fillStyle = tone;
    col.fillRect(x, y, w, h);
    bump.fillStyle = rng.next() > 0.5 ? 'rgba(180,180,180,0.22)' : 'rgba(110,110,110,0.22)';
    bump.fillRect(x, y, w, h);
  }

  // Vertical rainwater seepage streaks from ceiling eaves & lower floor damp
  for (let s = 0; s < 38; s++) {
    const sx = rng.range(0, size);
    const sw = rng.range(2, size * 0.032);
    const sh = rng.range(size * 0.25, size * 0.82);
    const sg = col.createLinearGradient(sx, 0, sx, sh);
    sg.addColorStop(0, 'rgba(18,22,16,0.42)');
    sg.addColorStop(0.65, 'rgba(24,28,20,0.18)');
    sg.addColorStop(1, 'rgba(24,28,20,0)');
    col.fillStyle = sg;
    col.fillRect(sx, 0, sw, sh);
  }

  // Fine hairline plaster cracks
  col.strokeStyle = 'rgba(14,15,12,0.5)';
  col.lineWidth = 1.2;
  for (let k = 0; k < 8; k++) {
    let cx = rng.range(0, size);
    let cy = rng.range(0, size * 0.7);
    col.beginPath();
    col.moveTo(cx, cy);
    for (let p = 0; p < 7; p++) {
      cx += rng.range(-18, 18);
      cy += rng.range(8, 28);
      col.lineTo(cx, cy);
    }
    col.stroke();
  }

  return {
    map: configureTex(cCol, 2, 1, true),
    bumpMap: configureTex(cBump, 2, 1, false),
    roughnessMap: configureTex(cRough, 2, 1, false),
  };
}

function buildGroundMud(size: number): PbrMaterialMaps {
  const rng = new SeededRng(6190);
  const [cCol, col] = makeCanvas(size);
  const [cBump, bump] = makeCanvas(size);
  const [cRough, rough] = makeCanvas(size);

  col.fillStyle = '#1b1d16';
  col.fillRect(0, 0, size, size);
  bump.fillStyle = '#808080';
  bump.fillRect(0, 0, size, size);
  rough.fillStyle = '#d4d4d4';
  rough.fillRect(0, 0, size, size);

  // Mud / moss blotches
  for (let i = 0; i < 120; i++) {
    const px = rng.range(0, size);
    const py = rng.range(0, size);
    const rad = rng.range(size * 0.03, size * 0.16);
    const kind = rng.next();
    const g = col.createRadialGradient(px, py, 2, px, py, rad);
    if (kind < 0.35) {
      g.addColorStop(0, 'rgba(30,42,26,0.52)');
    } else if (kind < 0.7) {
      g.addColorStop(0, 'rgba(42,34,24,0.46)');
    } else {
      g.addColorStop(0, 'rgba(14,15,12,0.55)');
    }
    g.addColorStop(1, 'rgba(0,0,0,0)');
    col.fillStyle = g;
    col.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Wet smooth puddles inside roughnessMap!
  for (let p = 0; p < 10; p++) {
    const px = rng.range(size * 0.1, size * 0.9);
    const py = rng.range(size * 0.1, size * 0.9);
    const rad = rng.range(size * 0.05, size * 0.13);
    const rg = rough.createRadialGradient(px, py, rad * 0.1, px, py, rad);
    rg.addColorStop(0, 'rgba(18,18,18,0.92)');
    rg.addColorStop(0.7, 'rgba(34,34,34,0.65)');
    rg.addColorStop(1, 'rgba(200,200,200,0)');
    rough.fillStyle = rg;
    rough.beginPath();
    rough.ellipse(px, py, rad, rad * rng.range(0.55, 0.95), rng.range(0, Math.PI), 0, Math.PI * 2);
    rough.fill();

    // Slightly darker wet mud edge
    col.fillStyle = 'rgba(12,16,14,0.28)';
    col.beginPath();
    col.ellipse(px, py, rad * 1.05, rad * 0.85, 0, 0, Math.PI * 2);
    col.fill();
  }

  // Fallen tropical leaves & twigs
  for (let i = 0; i < 240; i++) {
    const lx = rng.range(0, size);
    const ly = rng.range(0, size);
    col.save();
    col.translate(lx, ly);
    col.rotate(rng.range(0, Math.PI * 2));
    col.fillStyle = rng.next() > 0.5 ? 'rgba(64,52,32,0.55)' : 'rgba(36,48,28,0.55)';
    col.beginPath();
    col.ellipse(0, 0, rng.range(2, 9), rng.range(1, 3.2), 0, 0, Math.PI * 2);
    col.fill();
    col.restore();

    bump.fillStyle = 'rgba(200,200,200,0.45)';
    bump.fillRect(lx, ly, 3, 2);
  }

  return {
    map: configureTex(cCol, 10, 10, true),
    bumpMap: configureTex(cBump, 10, 10, false),
    roughnessMap: configureTex(cRough, 10, 10, false),
  };
}

function buildBathTile(size: number): PbrMaterialMaps {
  const rng = new SeededRng(7033);
  const [cCol, col] = makeCanvas(size);
  const [cBump, bump] = makeCanvas(size);
  const [cRough, rough] = makeCanvas(size);

  col.fillStyle = '#18201b';
  col.fillRect(0, 0, size, size);
  bump.fillStyle = '#151515';
  bump.fillRect(0, 0, size, size);
  rough.fillStyle = '#707070';
  rough.fillRect(0, 0, size, size);

  const cells = 8;
  const cw = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const s = rng.int(64, 88);
      col.fillStyle = `rgb(${s - 8},${s + 4},${s})`;
      col.fillRect(x * cw + 3, y * cw + 3, cw - 6, cw - 6);
      bump.fillStyle = '#d4d4d4';
      bump.fillRect(x * cw + 3, y * cw + 3, cw - 6, cw - 6);
      const r = rng.int(75, 135);
      rough.fillStyle = `rgb(${r},${r},${r})`;
      rough.fillRect(x * cw + 3, y * cw + 3, cw - 6, cw - 6);

      if (rng.next() < 0.35) {
        col.fillStyle = 'rgba(22,38,24,0.38)';
        col.fillRect(x * cw + 3, y * cw + cw * 0.65, cw - 6, cw * 0.32);
      }
    }
  }
  return {
    map: configureTex(cCol, 2, 2, true),
    bumpMap: configureTex(cBump, 2, 2, false),
    roughnessMap: configureTex(cRough, 2, 2, false),
  };
}

function buildCurtainLace(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512);
  ctx.clearRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x++) {
    const fold = 0.62 + 0.38 * Math.sin(x * 0.085);
    const alpha = Math.floor(fold * 165);
    ctx.fillStyle = `rgba(212,213,205,${alpha / 255})`;
    ctx.fillRect(x, 0, 1, 512);
  }
  // Lace floral holes & tattered bottom
  ctx.globalCompositeOperation = 'destination-out';
  for (let y = 16; y < 480; y += 26) {
    for (let x = 16; x < 500; x += 26) {
      ctx.beginPath();
      ctx.arc(x + ((y / 26) % 2) * 12, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const rng = new SeededRng(8811);
  for (let x = 0; x < 512; x += 12) {
    const tearY = 420 + rng.range(0, 82);
    ctx.beginPath();
    ctx.moveTo(x, tearY);
    ctx.lineTo(x + 14, 512);
    ctx.lineTo(x - 4, 512);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBatikCloth(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.fillStyle = '#212d25';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      ctx.strokeStyle = 'rgba(182,175,148,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + 16, y + 16, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(116,58,48,0.5)';
      ctx.beginPath();
      ctx.arc(x + 16, y + 16, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return configureTex(c, 2, 2, true);
}

function buildBananaLeaf(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  // Central midrib + split ragged banana blade silhouette
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#132116');
  grad.addColorStop(0.5, '#274229');
  grad.addColorStop(1, '#101d13');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(128, 8);
  ctx.bezierCurveTo(212, 30, 224, 150, 128, 250);
  ctx.bezierCurveTo(32, 150, 44, 30, 128, 8);
  ctx.fill();

  // Midrib
  ctx.strokeStyle = '#385734';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 6);
  ctx.lineTo(128, 250);
  ctx.stroke();

  // Rib lines & natural leaf splits
  ctx.strokeStyle = 'rgba(10,18,12,0.45)';
  ctx.lineWidth = 2;
  for (let y = 26; y < 230; y += 16) {
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(205, y + 10);
    ctx.moveTo(128, y);
    ctx.lineTo(51, y + 10);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPalmFrond(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = '#1b2b1d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 250);
  ctx.lineTo(128, 12);
  ctx.stroke();

  for (let y = 24; y < 236; y += 11) {
    const span = Math.sin((y / 256) * Math.PI) * 108;
    ctx.fillStyle = y % 22 === 0 ? '#182b1c' : '#203622';
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(128 + span, y - 16);
    ctx.lineTo(128 + span * 0.72, y + 5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(128 - span, y - 16);
    ctx.lineTo(128 - span * 0.72, y + 5);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFernLeaf(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = '#1c301e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 124);
  ctx.lineTo(64, 8);
  ctx.stroke();
  for (let y = 16; y < 112; y += 10) {
    const w = (y / 120) * 44;
    ctx.fillStyle = '#243d25';
    ctx.beginPath();
    ctx.ellipse(64 - w * 0.5, y, w * 0.55, 3.8, -0.25, 0, Math.PI * 2);
    ctx.ellipse(64 + w * 0.5, y, w * 0.55, 3.8, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSoftRadial(inner: string, mid: string, outer: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildDoorTrace(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  // Damp pale ash & muddy handprint smudge
  ctx.fillStyle = 'rgba(182,190,178,0.62)';
  ctx.beginPath();
  ctx.ellipse(128, 152, 34, 44, 0.08, 0, Math.PI * 2);
  ctx.fill();

  const fingers: Array<[number, number, number, number, number]> = [
    [94, 102, 11, 30, -0.32],
    [114, 78, 10, 34, -0.08],
    [136, 74, 10, 36, 0.05],
    [156, 86, 10, 31, 0.16],
    [172, 134, 11, 28, 0.55],
  ];
  for (const [fx, fy, rx, ry, rot] of fingers) {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCanopyCluster(): THREE.CanvasTexture {
  const rng = new SeededRng(9182);
  const [c, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  // Dark organic woody branches radiating from lower center
  ctx.strokeStyle = '#141712';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (let b = 0; b < 5; b++) {
    ctx.beginPath();
    ctx.moveTo(128, 224);
    ctx.quadraticCurveTo(128 + rng.range(-40, 40), 140, rng.range(36, 220), rng.range(48, 128));
    ctx.stroke();
  }
  // Irregular clustered tropical foliage leaves (eliminates spherical dodecahedron look!)
  for (let i = 0; i < 165; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const rad = Math.pow(rng.next(), 0.72) * 96;
    const lx = 128 + Math.cos(angle) * rad * 1.12;
    const ly = 118 + Math.sin(angle) * rad * 0.88;
    const rx = rng.range(8, 24);
    const ry = rng.range(5, 13);
    const g = rng.int(24, 52);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rng.range(0, Math.PI * 2));
    ctx.fillStyle = `rgba(${g - 10},${g + 6},${g - 8},${rng.range(0.75, 0.98)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGrassTuft(): THREE.CanvasTexture {
  const rng = new SeededRng(3304);
  const [c, ctx] = makeCanvas(128);
  ctx.clearRect(0, 0, 128, 128);
  // Sharp tapered wild tropical alang-alang grass blades
  for (let i = 0; i < 26; i++) {
    const bx = rng.range(16, 112);
    const halfW = rng.range(1.6, 3.6);
    const tipX = bx + rng.range(-28, 28);
    const tipY = rng.range(6, 52);
    const ctrlX = (bx + tipX) * 0.5 + rng.range(-10, 10);
    const ctrlY = rng.range(64, 96);
    const g = rng.int(28, 56);
    const grad = ctx.createLinearGradient(bx, 126, tipX, tipY);
    grad.addColorStop(0, `rgb(${g - 14},${g - 2},${g - 18})`);
    grad.addColorStop(1, `rgb(${g + 6},${g + 18},${g - 8})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - halfW, 128);
    ctx.quadraticCurveTo(ctrlX - halfW * 0.45, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + halfW * 0.45, ctrlY, bx + halfW, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBiscuitTinLabel(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  // Vintage muted heritage Malaysian tin biskut body (aged crimson, tarnished cream band, worn metal rim)
  ctx.fillStyle = '#682d27';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#a89f86';
  ctx.fillRect(0, 82, 256, 92);
  ctx.fillStyle = '#3d1c18';
  ctx.fillRect(0, 74, 256, 8);
  ctx.fillRect(0, 174, 256, 8);
  ctx.fillStyle = '#2c221d';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('BISKUT CAP', 128, 118);
  ctx.font = 'bold 16px monospace';
  ctx.fillText('KAMPUNG · 1978', 128, 146);
  // Subtle patina flecks
  const rng = new SeededRng(5512);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(28,22,18,${rng.range(0.1, 0.35)})`;
    ctx.fillRect(rng.range(0, 256), rng.range(0, 256), rng.range(2, 8), rng.range(2, 6));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextureBank(preset: QualityPreset): TextureBank {
  const size = presetToTextureSize(preset);
  const loader = new THREE.TextureLoader();

  const timberWall = buildTimberWall(size);
  const floorPlanks = buildFloorPlanks(size);
  const zincRoof = buildZincRoof(size);
  const bambooWall = buildBambooWall(size);
  const plasterWood = buildPlasterWood(size);
  const groundMud = buildGroundMud(size);
  const bathTile = buildBathTile(size);
  const curtainLace = buildCurtainLace();
  const bananaLeaf = buildBananaLeaf();
  const palmFrond = buildPalmFrond();
  const fernLeaf = buildFernLeaf();
  const canopyCluster = buildCanopyCluster();
  const grassTuft = buildGrassTuft();
  const biscuitTinLabel = buildBiscuitTinLabel();
  const mistPuff = buildSoftRadial(
    'rgba(182,196,192,0.42)',
    'rgba(128,144,138,0.16)',
    'rgba(60,72,68,0)',
  );
  const glowHalo = buildSoftRadial(
    'rgba(255,244,218,0.95)',
    'rgba(218,228,214,0.28)',
    'rgba(20,24,20,0)',
  );
  const contactShadow = buildSoftRadial(
    'rgba(0,0,0,0.68)',
    'rgba(0,0,0,0.28)',
    'rgba(0,0,0,0)',
  );
  const doorTrace = buildDoorTrace();
  const batikCloth = buildBatikCloth();

  const familyPhotoNormal = loader.load('./assets/family_photo_vintage.jpg');
  familyPhotoNormal.colorSpace = THREE.SRGBColorSpace;
  const familyPhotoAltered = loader.load('./assets/family_photo_altered.jpg');
  familyPhotoAltered.colorSpace = THREE.SRGBColorSpace;

  const puaKumbu = loader.load('./assets/pua_kumbu_textile.jpg');
  puaKumbu.colorSpace = THREE.SRGBColorSpace;
  puaKumbu.anisotropy = 4;

  const tikarMat = loader.load('./assets/tikar_mengkuang.jpg');
  tikarMat.colorSpace = THREE.SRGBColorSpace;
  tikarMat.wrapS = THREE.RepeatWrapping;
  tikarMat.wrapT = THREE.RepeatWrapping;
  tikarMat.repeat.set(2, 2);
  tikarMat.anisotropy = 4;

  const allTex: THREE.Texture[] = [
    timberWall.map,
    timberWall.bumpMap!,
    timberWall.roughnessMap!,
    floorPlanks.map,
    floorPlanks.bumpMap!,
    floorPlanks.roughnessMap!,
    zincRoof.map,
    zincRoof.bumpMap!,
    zincRoof.roughnessMap!,
    bambooWall.map,
    bambooWall.bumpMap!,
    bambooWall.roughnessMap!,
    plasterWood.map,
    plasterWood.bumpMap!,
    plasterWood.roughnessMap!,
    groundMud.map,
    groundMud.bumpMap!,
    groundMud.roughnessMap!,
    bathTile.map,
    bathTile.bumpMap!,
    bathTile.roughnessMap!,
    curtainLace,
    bananaLeaf,
    palmFrond,
    fernLeaf,
    canopyCluster,
    grassTuft,
    biscuitTinLabel,
    mistPuff,
    glowHalo,
    doorTrace,
    batikCloth,
    familyPhotoNormal,
    familyPhotoAltered,
    puaKumbu,
    tikarMat,
    contactShadow,
  ];

  return {
    timberWall,
    floorPlanks,
    zincRoof,
    bambooWall,
    plasterWood,
    groundMud,
    bathTile,
    curtainLace,
    bananaLeaf,
    palmFrond,
    fernLeaf,
    mistPuff,
    glowHalo,
    doorTrace,
    batikCloth,
    familyPhotoNormal,
    familyPhotoAltered,
    puaKumbu,
    tikarMat,
    contactShadow,
    canopyCluster,
    grassTuft,
    biscuitTinLabel,
    dispose: () => {
      for (const tex of allTex) tex.dispose();
    },
  };
}
