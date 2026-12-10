import * as THREE from 'three';

export interface Mark85PbrTextureSet {
  armorBumpMap: THREE.CanvasTexture;
  armorRoughnessMap: THREE.CanvasTexture;
  frameBumpMap: THREE.CanvasTexture;
  frameRoughnessMap: THREE.CanvasTexture;
  coilBumpMap: THREE.CanvasTexture;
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
  isColor = false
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

/**
 * Generates high-resolution procedural PBR maps for Mark 45 / Mark 85 armor:
 * - Brushed aerospace titanium grain + crisp CNC panel seam grooves & rivets
 * - Articulated inner mechanical carbon-weave & actuator ribs
 * - Precision wire-wound induction coil grooves for the Arc Reactor
 * - Soft optical bloom sprite for eyes, chest reactor, repulsors & thrusters
 */
export function createMark85PbrTextures(): Mark85PbrTextureSet {
  const size = 512;

  // 1. Primary Armor Bump + Roughness (brushed metal grain + Stark CNC panel lines + micro-rivets)
  const [armorBumpCanvas, ab] = makeCanvas(size);
  const [armorRoughCanvas, ar] = makeCanvas(size);

  ab.fillStyle = '#909090';
  ab.fillRect(0, 0, size, size);
  ar.fillStyle = '#222222'; // ~0.133 high-gloss die-cast clearcoat roughness
  ar.fillRect(0, 0, size, size);

  // Fine directional brushed aerospace alloy micro-grain
  for (let i = 0; i < 1600; i++) {
    const y = (i * 79) % size;
    const x = (i * 173) % size;
    const len = 32 + ((i * 29) % 90);
    const v = 138 + ((i * 17) % 20);
    ab.fillStyle = `rgb(${v},${v},${v})`;
    ab.fillRect(x, y, len, 1);

    const rv = 28 + ((i * 19) % 18);
    ar.fillStyle = `rgb(${rv},${rv},${rv})`;
    ar.fillRect(x, y, len, 1);
  }

  // Subtle geometric Stark CNC armor panel seam grooves (matching Mark 45 micro-paneling)
  const drawPanelGroove = (x1: number, y1: number, x2: number, y2: number, width = 2.0) => {
    ab.strokeStyle = '#242424';
    ab.lineWidth = width;
    ab.beginPath();
    ab.moveTo(x1, y1);
    ab.lineTo(x2, y2);
    ab.stroke();

    // Crisp specular chamfer highlight alongside groove
    ab.strokeStyle = '#d4d4d4';
    ab.lineWidth = 1;
    ab.beginPath();
    ab.moveTo(x1 + 1.5, y1 + 1.5);
    ab.lineTo(x2 + 1.5, y2 + 1.5);
    ab.stroke();

    // Slightly rougher inside panel seam for realistic light occlusion
    ar.strokeStyle = '#747474';
    ar.lineWidth = width + 0.8;
    ar.beginPath();
    ar.moveTo(x1, y1);
    ar.lineTo(x2, y2);
    ar.stroke();
  };

  // Horizontal & angled armor seam grids
  for (const frac of [0.18, 0.5, 0.82]) {
    const y = size * frac;
    drawPanelGroove(0, y, size * 0.35, y, 2);
    drawPanelGroove(size * 0.35, y, size * 0.48, y + 26, 2);
    drawPanelGroove(size * 0.48, y + 26, size, y + 26, 2);
  }
  drawPanelGroove(size * 0.25, 0, size * 0.25, size, 1.8);
  drawPanelGroove(size * 0.75, 0, size * 0.75, size, 1.8);
  drawPanelGroove(size * 0.5, size * 0.18, size * 0.62, size * 0.5, 1.8);

  // Subtle recessed micro-fastener dots at seam intersections
  for (const [rx, ry] of [
    [0.25, 0.18],
    [0.75, 0.18],
    [0.25, 0.82],
    [0.75, 0.82],
  ]) {
    ab.fillStyle = '#303030';
    ab.beginPath();
    ab.arc(size * rx + 10, size * ry - 10, 3.2, 0, Math.PI * 2);
    ab.fill();
  }

  // 2. Inner Mechanical Frame Bump + Roughness (articulated actuator ribs & hex weave)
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

  // 4. Soft Optical Bloom Sprite Texture
  const [glowCanvas, gc] = makeCanvas(128);
  const gg = gc.createRadialGradient(64, 64, 2, 64, 64, 62);
  gg.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  gg.addColorStop(0.18, 'rgba(186, 230, 253, 0.85)');
  gg.addColorStop(0.45, 'rgba(56, 189, 248, 0.35)');
  gg.addColorStop(0.75, 'rgba(29, 78, 216, 0.10)');
  gg.addColorStop(1, 'rgba(15, 23, 42, 0)');
  gc.fillStyle = gg;
  gc.fillRect(0, 0, 128, 128);

  const armorBumpMap = configureRepeatTex(armorBumpCanvas, 2, 2);
  const armorRoughnessMap = configureRepeatTex(armorRoughCanvas, 2, 2);
  const frameBumpMap = configureRepeatTex(frameBumpCanvas, 3, 4);
  const frameRoughnessMap = configureRepeatTex(frameRoughCanvas, 3, 4);
  const coilBumpMap = configureRepeatTex(coilCanvas, 1, 3);
  const glowSpriteMap = configureRepeatTex(glowCanvas, 1, 1, true);
  glowSpriteMap.wrapS = THREE.ClampToEdgeWrapping;
  glowSpriteMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    armorBumpMap,
    armorRoughnessMap,
    frameBumpMap,
    frameRoughnessMap,
    coilBumpMap,
    glowSpriteMap,
    dispose: () => {
      armorBumpMap.dispose();
      armorRoughnessMap.dispose();
      frameBumpMap.dispose();
      frameRoughnessMap.dispose();
      coilBumpMap.dispose();
      glowSpriteMap.dispose();
    },
  };
}
