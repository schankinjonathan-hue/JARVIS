import * as THREE from 'three';

export interface Mark85PbrTextureSet {
  armorBumpMap: THREE.CanvasTexture;
  armorRoughnessMap: THREE.CanvasTexture;
  frameBumpMap: THREE.CanvasTexture;
  frameRoughnessMap: THREE.CanvasTexture;
  coilBumpMap: THREE.CanvasTexture;
  weaponBumpMap: THREE.CanvasTexture;
  weaponRoughnessMap: THREE.CanvasTexture;
  carbonBumpMap: THREE.CanvasTexture;
  carbonRoughnessMap: THREE.CanvasTexture;
  deckAlbedoMap: THREE.CanvasTexture;
  deckBumpMap: THREE.CanvasTexture;
  deckRoughnessMap: THREE.CanvasTexture;
  glowSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureRepeatTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = false,
  anisotropy = 4
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-resolution procedural PBR maps for Mark 45 / Mark 85 armor,
 * tactical weapons (brushed gunmetal, knurling, carbon-fiber weave), and the
 * machined Stark showroom pedestal deck.
 */
export function createMark85PbrTextures(maxAnisotropy = 4): Mark85PbrTextureSet {
  const size = 512;
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Primary Armor Bump + Roughness (brushed metal grain + Stark CNC panel lines + micro-rivets)
  const [armorBumpCanvas, ab] = makeCanvas(size);
  const [armorRoughCanvas, ar] = makeCanvas(size);

  ab.fillStyle = '#909090';
  ab.fillRect(0, 0, size, size);
  ar.fillStyle = '#323232';
  ar.fillRect(0, 0, size, size);

  for (let i = 0; i < 1800; i++) {
    const y = (i * 79) % size;
    const x = (i * 173) % size;
    const len = 34 + ((i * 29) % 94);
    const v = 136 + ((i * 17) % 24);
    ab.fillStyle = `rgb(${v},${v},${v})`;
    ab.fillRect(x, y, len, 1);

    const rv = 36 + ((i * 19) % 24);
    ar.fillStyle = `rgb(${rv},${rv},${rv})`;
    ar.fillRect(x, y, len, 1);
  }

  const drawPanelGroove = (x1: number, y1: number, x2: number, y2: number, width = 2.0) => {
    ab.strokeStyle = '#242424';
    ab.lineWidth = width;
    ab.beginPath();
    ab.moveTo(x1, y1);
    ab.lineTo(x2, y2);
    ab.stroke();

    ab.strokeStyle = '#d8d8d8';
    ab.lineWidth = 1;
    ab.beginPath();
    ab.moveTo(x1 + 1.5, y1 + 1.5);
    ab.lineTo(x2 + 1.5, y2 + 1.5);
    ab.stroke();

    ar.strokeStyle = '#888888';
    ar.lineWidth = width + 0.8;
    ar.beginPath();
    ar.moveTo(x1, y1);
    ar.lineTo(x2, y2);
    ar.stroke();
  };

  for (const frac of [0.18, 0.5, 0.82]) {
    const y = size * frac;
    drawPanelGroove(0, y, size * 0.35, y, 2);
    drawPanelGroove(size * 0.35, y, size * 0.48, y + 26, 2);
    drawPanelGroove(size * 0.48, y + 26, size, y + 26, 2);
  }
  drawPanelGroove(size * 0.25, 0, size * 0.25, size, 1.8);
  drawPanelGroove(size * 0.75, 0, size * 0.75, size, 1.8);
  drawPanelGroove(size * 0.5, size * 0.18, size * 0.62, size * 0.5, 1.8);

  for (const [rx, ry] of [
    [0.25, 0.18],
    [0.75, 0.18],
    [0.25, 0.82],
    [0.75, 0.82],
    [0.5, 0.5],
  ]) {
    ab.fillStyle = '#303030';
    ab.beginPath();
    ab.arc(size * rx + 10, size * ry - 10, 3.2, 0, Math.PI * 2);
    ab.fill();
  }

  // 2. Inner Mechanical Frame Bump + Roughness (articulated actuator ribs)
  const [frameBumpCanvas, fb] = makeCanvas(size);
  const [frameRoughCanvas, fr] = makeCanvas(size);
  fb.fillStyle = '#606060';
  fb.fillRect(0, 0, size, size);
  fr.fillStyle = '#707070';
  fr.fillRect(0, 0, size, size);

  const step = 16;
  for (let y = 0; y < size; y += step) {
    fb.fillStyle = '#a8a8a8';
    fb.fillRect(0, y, size, 7);
    fb.fillStyle = '#252525';
    fb.fillRect(0, y + 7, size, 4);

    fr.fillStyle = '#585858';
    fr.fillRect(0, y, size, 7);
    fr.fillStyle = '#a0a0a0';
    fr.fillRect(0, y + 7, size, 4);
  }
  for (let x = 0; x < size; x += 32) {
    fb.fillStyle = 'rgba(20,20,20,0.45)';
    fb.fillRect(x, 0, 2, size);
  }

  // 3. Arc Reactor Copper-Wound Coil Micro-Wire Bump Map
  const [coilCanvas, cb] = makeCanvas(size);
  cb.fillStyle = '#787878';
  cb.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 8) {
    const grad = cb.createLinearGradient(0, y, 0, y + 8);
    grad.addColorStop(0, '#2a2a2a');
    grad.addColorStop(0.45, '#e8e8e8');
    grad.addColorStop(0.55, '#f4f4f4');
    grad.addColorStop(1, '#262626');
    cb.fillStyle = grad;
    cb.fillRect(0, y, size, 8);
  }

  // 4. Tactical Weapon Brushed Gunmetal + Milled Serrations Bump/Roughness
  const [weaponBumpCanvas, wb] = makeCanvas(size);
  const [weaponRoughCanvas, wr] = makeCanvas(size);
  wb.fillStyle = '#808080';
  wb.fillRect(0, 0, size, size);
  wr.fillStyle = '#5a5a5a';
  wr.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const y = (i * 53) % size;
    const x = (i * 197) % size;
    const len = 18 + ((i * 31) % 64);
    const v = 112 + ((i * 23) % 34);
    wb.fillStyle = `rgb(${v},${v},${v})`;
    wb.fillRect(x, y, len, 1);

    const rv = 72 + ((i * 13) % 34);
    wr.fillStyle = `rgb(${rv},${rv},${rv})`;
    wr.fillRect(x, y, len, 1);
  }
  // Subtle CNC receiver panel seams
  for (const frac of [0.25, 0.75]) {
    wb.fillStyle = '#383838';
    wb.fillRect(0, Math.floor(size * frac), size, 2);
    wr.fillStyle = '#a8a8a8';
    wr.fillRect(0, Math.floor(size * frac), size, 3);
  }

  // 5. Carbon-Fiber Weave / Knurled Polymer Grip Bump/Roughness
  const [carbonBumpCanvas, kb] = makeCanvas(256);
  const [carbonRoughCanvas, kr] = makeCanvas(256);
  const cell = 8;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const parity = ((x / cell + y / cell) & 1) === 0;
      kb.fillStyle = parity ? '#bcbcbc' : '#4a4a4a';
      kb.fillRect(x, y, cell, cell);
      kb.fillStyle = parity ? '#dcdcdc' : '#303030';
      kb.fillRect(x + 1, y + 1, cell - 2, cell - 2);

      kr.fillStyle = parity ? '#6c6c6c' : '#9c9c9c';
      kr.fillRect(x, y, cell, cell);
    }
  }

  // 6. Machined Showroom Pedestal Deck (dark anodized slate + concentric Stark rings)
  const [deckAlbedoCanvas, da] = makeCanvas(size);
  const [deckBumpCanvas, db] = makeCanvas(size);
  const [deckRoughCanvas, dr] = makeCanvas(size);
  const half = size * 0.5;
  const daGrad = da.createRadialGradient(half, half, 12, half, half, half);
  daGrad.addColorStop(0, '#273244');
  daGrad.addColorStop(0.55, '#192231');
  daGrad.addColorStop(0.88, '#111827');
  daGrad.addColorStop(1, '#26344a');
  da.fillStyle = daGrad;
  da.fillRect(0, 0, size, size);

  db.fillStyle = '#808080';
  db.fillRect(0, 0, size, size);
  dr.fillStyle = '#4c4c4c';
  dr.fillRect(0, 0, size, size);

  // Fine radial brushed lathe grooves
  for (let r = 16; r < half - 2; r += 4) {
    const shade = r % 12 === 0 ? 150 : 122;
    db.strokeStyle = `rgb(${shade},${shade},${shade})`;
    db.lineWidth = 1;
    db.beginPath();
    db.arc(half, half, r, 0, Math.PI * 2);
    db.stroke();

    const rShade = r % 16 === 0 ? 95 : 64;
    dr.strokeStyle = `rgb(${rShade},${rShade},${rShade})`;
    dr.lineWidth = 1;
    dr.beginPath();
    dr.arc(half, half, r, 0, Math.PI * 2);
    dr.stroke();
  }
  // Machined seam lines
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const tx = half + Math.cos(ang) * half;
    const ty = half + Math.sin(ang) * half;
    da.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    da.lineWidth = 2;
    da.beginPath();
    da.moveTo(half + Math.cos(ang) * 44, half + Math.sin(ang) * 44);
    da.lineTo(tx, ty);
    da.stroke();

    db.strokeStyle = '#363636';
    db.lineWidth = 2.5;
    db.beginPath();
    db.moveTo(half + Math.cos(ang) * 44, half + Math.sin(ang) * 44);
    db.lineTo(tx, ty);
    db.stroke();
  }
  // Concentric brushed-titanium inlay rings
  for (const frac of [0.34, 0.62, 0.88, 0.96]) {
    da.strokeStyle = frac > 0.9 ? 'rgba(56, 189, 248, 0.55)' : 'rgba(148, 163, 184, 0.34)';
    da.lineWidth = frac > 0.9 ? 3 : 2;
    da.beginPath();
    da.arc(half, half, half * frac, 0, Math.PI * 2);
    da.stroke();

    dr.strokeStyle = '#262626';
    dr.lineWidth = 3;
    dr.beginPath();
    dr.arc(half, half, half * frac, 0, Math.PI * 2);
    dr.stroke();
  }

  // 7. Soft Optical Bloom Sprite Texture
  const [glowCanvas, gc] = makeCanvas(128);
  const gg = gc.createRadialGradient(64, 64, 2, 64, 64, 62);
  gg.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  gg.addColorStop(0.18, 'rgba(186, 230, 253, 0.85)');
  gg.addColorStop(0.45, 'rgba(56, 189, 248, 0.35)');
  gg.addColorStop(0.75, 'rgba(29, 78, 216, 0.10)');
  gg.addColorStop(1, 'rgba(15, 23, 42, 0)');
  gc.fillStyle = gg;
  gc.fillRect(0, 0, 128, 128);

  const armorBumpMap = configureRepeatTex(armorBumpCanvas, 2, 2, false, aniso);
  const armorRoughnessMap = configureRepeatTex(armorRoughCanvas, 2, 2, false, aniso);
  const frameBumpMap = configureRepeatTex(frameBumpCanvas, 3, 4, false, aniso);
  const frameRoughnessMap = configureRepeatTex(frameRoughCanvas, 3, 4, false, aniso);
  const coilBumpMap = configureRepeatTex(coilCanvas, 1, 3, false, aniso);
  const weaponBumpMap = configureRepeatTex(weaponBumpCanvas, 2, 2, false, aniso);
  const weaponRoughnessMap = configureRepeatTex(weaponRoughCanvas, 2, 2, false, aniso);
  const carbonBumpMap = configureRepeatTex(carbonBumpCanvas, 6, 6, false, aniso);
  const carbonRoughnessMap = configureRepeatTex(carbonRoughCanvas, 6, 6, false, aniso);
  const deckAlbedoMap = configureRepeatTex(deckAlbedoCanvas, 1, 1, true, aniso);
  const deckBumpMap = configureRepeatTex(deckBumpCanvas, 1, 1, false, aniso);
  const deckRoughnessMap = configureRepeatTex(deckRoughCanvas, 1, 1, false, aniso);
  deckAlbedoMap.wrapS = THREE.ClampToEdgeWrapping;
  deckAlbedoMap.wrapT = THREE.ClampToEdgeWrapping;
  deckBumpMap.wrapS = THREE.ClampToEdgeWrapping;
  deckBumpMap.wrapT = THREE.ClampToEdgeWrapping;
  deckRoughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  deckRoughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  const glowSpriteMap = configureRepeatTex(glowCanvas, 1, 1, true, aniso);
  glowSpriteMap.wrapS = THREE.ClampToEdgeWrapping;
  glowSpriteMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    armorBumpMap,
    armorRoughnessMap,
    frameBumpMap,
    frameRoughnessMap,
    coilBumpMap,
    weaponBumpMap,
    weaponRoughnessMap,
    carbonBumpMap,
    carbonRoughnessMap,
    deckAlbedoMap,
    deckBumpMap,
    deckRoughnessMap,
    glowSpriteMap,
    dispose: () => {
      armorBumpMap.dispose();
      armorRoughnessMap.dispose();
      frameBumpMap.dispose();
      frameRoughnessMap.dispose();
      coilBumpMap.dispose();
      weaponBumpMap.dispose();
      weaponRoughnessMap.dispose();
      carbonBumpMap.dispose();
      carbonRoughnessMap.dispose();
      deckAlbedoMap.dispose();
      deckBumpMap.dispose();
      deckRoughnessMap.dispose();
      glowSpriteMap.dispose();
    },
  };
}
