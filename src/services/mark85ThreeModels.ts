import * as THREE from 'three';
import type { Mark85PbrTextureSet } from './mark85Textures';

export type Mark85ArmorFinishMode = 'reference' | 'yellow' | 'holo';
export type Mark85ArmorRole = 'red' | 'gold' | 'gunmetal' | 'silver' | 'core' | 'eye';

export interface Mark85FinishMaterialSet {
  red: THREE.MeshPhysicalMaterial;
  gold: THREE.MeshPhysicalMaterial;
  gunmetal: THREE.MeshPhysicalMaterial;
  silver: THREE.MeshPhysicalMaterial;
  core: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
  weaponGunmetal: THREE.MeshPhysicalMaterial;
  weaponCarbon: THREE.MeshPhysicalMaterial;
  weaponTitanium: THREE.MeshPhysicalMaterial;
  weaponBrass: THREE.MeshPhysicalMaterial;
  weaponCoil: THREE.MeshStandardMaterial;
  weaponCore: THREE.MeshStandardMaterial;
  yellowBody: THREE.MeshPhysicalMaterial;
  yellowCrease: THREE.MeshPhysicalMaterial;
  yellowCore: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export interface ExplodePartEntry {
  obj: THREE.Object3D;
  basePos: THREE.Vector3;
  offset: THREE.Vector3;
}

export interface Mark85HoloPalette {
  primaryHolo: THREE.ShaderMaterial;
  detailHolo: THREE.ShaderMaterial;
  chromeHolo: THREE.ShaderMaterial;
  innerHolo: THREE.ShaderMaterial;
  coilHolo: THREE.ShaderMaterial;
  reactorCore: THREE.ShaderMaterial;
  thrusterPlume: THREE.ShaderMaterial;
  innerPlume: THREE.ShaderMaterial;
  edgePrimaryMat: THREE.LineBasicMaterial;
  edgeDetailMat: THREE.LineBasicMaterial;
  edgeInnerMat: THREE.LineBasicMaterial;
  edgeCoreMat: THREE.LineBasicMaterial;
  glowSpriteMat: THREE.SpriteMaterial | null;
  shaderMaterials: THREE.ShaderMaterial[];
  pbrUniforms: Array<{
    uTime: { value: number };
    uPulse: { value: number };
  }>;
}

export interface Mark85AnimatedHandles {
  reactorRings: THREE.Object3D[];
  thrusterPlumes: THREE.Object3D[];
  holoReticles: THREE.Object3D[];
  wingBlades: THREE.Object3D[];
  explodeParts?: ExplodePartEntry[];
}

const HOLO_SHELL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    vWorldPos = worldPos.xyz;
    vViewPos = -mvPos.xyz;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const HOLO_SHELL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPulse;
  uniform vec3 uInteriorColor;
  uniform vec3 uRimColor;
  uniform vec3 uStateTint;
  uniform float uBaseAlpha;
  uniform float uRimAlpha;
  uniform float uFresnelPower;
  uniform float uScanStrength;

  varying vec3 vWorldPos;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vViewNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(vViewPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, uFresnelPower);
    float sharpRim = pow(1.0 - ndotv, uFresnelPower + 1.9);

    // Dual-frequency Stark holographic scanlines + micro-grid interference
    float fineScan = 1.0 - uScanStrength + uScanStrength * (0.5 + 0.5 * sin(vWorldPos.y * 116.0 - uTime * 3.8));
    float crossGrid = 0.955 + 0.045 * (sin(vWorldPos.x * 62.0) * sin(vWorldPos.z * 62.0));
    float sweepMain = exp(-pow(fract(vWorldPos.y * 0.36 - uTime * 0.24) - 0.5, 2.0) * 60.0) * 0.34;
    float sweepSub = exp(-pow(fract(vWorldPos.y * 0.88 + uTime * 0.16) - 0.5, 2.0) * 92.0) * 0.14;
    float sweep = sweepMain + sweepSub;

    // Subtle chromatic contour shift toward platinum ice at extreme silhouette angles
    vec3 edgeHighlight = mix(vec3(0.86, 0.97, 1.0), uStateTint, 0.28);
    vec3 baseCol = mix(uInteriorColor, uRimColor * uStateTint, clamp(fresnel * 1.26 + sweep * 1.18, 0.0, 1.0));
    vec3 col = mix(baseCol, edgeHighlight, clamp(sharpRim * 0.56 + sweepMain * 0.46, 0.0, 0.76));
    col *= fineScan * crossGrid * (1.0 + uPulse * 0.36 + sweep * 0.44);

    // Cleaner backface attenuation so inner skeletons stay crisp without muddiness
    float sideScale = gl_FrontFacing ? 1.0 : 0.28;
    float alpha = clamp((uBaseAlpha + fresnel * uRimAlpha + sharpRim * 0.20 + sweep * 0.18) * sideScale, 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

const PLUME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    vWorldPos = worldPos.xyz;
    vViewPos = -mvPos.xyz;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLUME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uBaseColor;
  uniform vec3 uRimColor;
  uniform float uOpacity;

  varying vec3 vWorldPos;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vViewNormal);
    vec3 V = normalize(vViewPos);
    float core = pow(abs(dot(N, V)), 1.25);
    float taperFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.30, vUv.y);
    // Mach-diamond plasma shock rings along exhaust axis
    float machDiamonds = 0.78 + 0.22 * pow(0.5 + 0.5 * sin(vUv.y * 28.0 + uTime * 34.0), 3.0);
    float flicker = 0.88 + 0.12 * sin(vWorldPos.y * 64.0 + uTime * 30.0);
    vec3 hotCore = vec3(0.95, 0.99, 1.0);
    vec3 col = mix(uRimColor, uBaseColor, core);
    col = mix(col, hotCore, pow(core, 3.0) * 0.65 * machDiamonds);
    float alpha = clamp(uOpacity * core * taperFade * flicker * machDiamonds, 0.0, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

function createHoloShellShader(opts: {
  interiorHex: number;
  rimHex: number;
  baseAlpha: number;
  rimAlpha: number;
  fresnelPower: number;
  scanStrength: number;
  role: 'primary' | 'detail' | 'chrome' | 'inner' | 'coil' | 'core';
}): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uInteriorColor: { value: new THREE.Color(opts.interiorHex) },
      uRimColor: { value: new THREE.Color(opts.rimHex) },
      uStateTint: { value: new THREE.Color(0xffffff) },
      uBaseAlpha: { value: opts.baseAlpha },
      uRimAlpha: { value: opts.rimAlpha },
      uFresnelPower: { value: opts.fresnelPower },
      uScanStrength: { value: opts.scanStrength },
    },
    vertexShader: HOLO_SHELL_VERTEX_SHADER,
    fragmentShader: HOLO_SHELL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
  mat.userData.holoRole = opts.role;
  return mat;
}

export function createMark85Palette(_textures?: Mark85PbrTextureSet | null): Mark85HoloPalette {
  const pbrUniforms: Array<{ uTime: { value: number }; uPulse: { value: number } }> = [];

  // 1. Primary Translucent Stark Sapphire-Blue Hologram Shell (crisp cyan-mint Fresnel contour)
  const primaryHolo = createHoloShellShader({
    interiorHex: 0x0a3b94,
    rimHex: 0x38e8ff,
    baseAlpha: 0.24,
    rimAlpha: 0.72,
    fresnelPower: 1.95,
    scanStrength: 0.09,
    role: 'primary',
  });

  // 2. Crisp Electric Ice-Cyan Outer Armor Trim & Seams
  const detailHolo = createHoloShellShader({
    interiorHex: 0x0c63a8,
    rimHex: 0xc2f2ff,
    baseAlpha: 0.30,
    rimAlpha: 0.78,
    fresnelPower: 1.65,
    scanStrength: 0.06,
    role: 'detail',
  });

  // 3. Bright Precision Titanium-Holo Actuators & Thruster Bells
  const chromeHolo = createHoloShellShader({
    interiorHex: 0x38bdf8,
    rimHex: 0xf8fdff,
    baseAlpha: 0.36,
    rimAlpha: 0.82,
    fresnelPower: 1.50,
    scanStrength: 0.04,
    role: 'chrome',
  });

  // 4. Deep Sub-Surface Mechanical Skeleton Layer (crisp inner contrast beneath shells)
  const innerHolo = createHoloShellShader({
    interiorHex: 0x051a44,
    rimHex: 0x22d3ee,
    baseAlpha: 0.16,
    rimAlpha: 0.46,
    fresnelPower: 2.25,
    scanStrength: 0.11,
    role: 'inner',
  });

  // 5. Arc Reactor Holographic Coil Windings (subtle teal-gold electric contrast)
  const coilHolo = createHoloShellShader({
    interiorHex: 0x1e40af,
    rimHex: 0x67e8f9,
    baseAlpha: 0.34,
    rimAlpha: 0.78,
    fresnelPower: 1.72,
    scanStrength: 0.06,
    role: 'coil',
  });

  // 6. Luminous Crisp White-Ice Core / Eyes / Repulsor Disk (clean razor glow)
  const reactorCore = createHoloShellShader({
    interiorHex: 0x7dd3fc,
    rimHex: 0xffffff,
    baseAlpha: 0.78,
    rimAlpha: 0.96,
    fresnelPower: 1.20,
    scanStrength: 0.02,
    role: 'core',
  });

  const thrusterPlume = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(0x93c5fd) },
      uRimColor: { value: new THREE.Color(0x0284c7) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: PLUME_VERTEX_SHADER,
    fragmentShader: PLUME_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  const innerPlume = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(0xe0f2fe) },
      uRimColor: { value: new THREE.Color(0x38bdf8) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: PLUME_VERTEX_SHADER,
    fragmentShader: PLUME_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  const edgePrimaryMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.50,
    depthWrite: false,
  });
  const edgeDetailMat = new THREE.LineBasicMaterial({
    color: 0xc2f2ff,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const edgeInnerMat = new THREE.LineBasicMaterial({
    color: 0x1e40af,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
  });
  const edgeCoreMat = new THREE.LineBasicMaterial({
    color: 0xf8fdff,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  });

  return {
    primaryHolo,
    detailHolo,
    chromeHolo,
    innerHolo,
    coilHolo,
    reactorCore,
    thrusterPlume,
    innerPlume,
    edgePrimaryMat,
    edgeDetailMat,
    edgeInnerMat,
    edgeCoreMat,
    glowSpriteMat: null,
    shaderMaterials: [
      primaryHolo,
      detailHolo,
      chromeHolo,
      innerHolo,
      coilHolo,
      reactorCore,
      thrusterPlume,
      innerPlume,
    ],
    pbrUniforms,
  };
}

const edgesCache = new WeakMap<THREE.BufferGeometry, THREE.EdgesGeometry>();

function getCachedEdgesGeometry(geometry: THREE.BufferGeometry, thresholdAngle: number): THREE.EdgesGeometry {
  let cached = edgesCache.get(geometry);
  if (!cached) {
    cached = new THREE.EdgesGeometry(geometry, thresholdAngle);
    edgesCache.set(geometry, cached);
  }
  return cached;
}

const edgeMatCache = new WeakMap<THREE.Material, THREE.LineBasicMaterial>();

function getEdgeLineMaterialForShell(shellMat: THREE.Material): THREE.LineBasicMaterial {
  const cached = edgeMatCache.get(shellMat);
  if (cached) return cached;
  const role = String(shellMat.userData?.holoRole || 'primary');
  const mat = new THREE.LineBasicMaterial({
    color:
      role === 'core'
        ? 0xf0f9ff
        : role === 'detail' || role === 'chrome'
          ? 0xbae6fd
          : role === 'inner'
            ? 0x2563eb
            : 0x38bdf8,
    transparent: true,
    opacity:
      role === 'core'
        ? 0.78
        : role === 'detail' || role === 'chrome'
          ? 0.58
          : role === 'inner'
            ? 0.28
            : 0.42,
    depthWrite: false,
  });
  edgeMatCache.set(shellMat, mat);
  return mat;
}

export function createMark85FinishMaterials(
  textures?: Mark85PbrTextureSet | null
): Mark85FinishMaterialSet {
  // Metallic crimson-red lacquer armor matching the attached Mark 85 reference
  const red = new THREE.MeshPhysicalMaterial({
    color: 0x9b0f1b,
    metalness: 0.90,
    roughness: 0.24,
    bumpMap: textures?.armorBumpMap || null,
    bumpScale: 0.008,
    roughnessMap: textures?.armorRoughnessMap || null,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.45,
  });

  // Champagne-titanium gold plates matching bicep, shoulder, thigh & faceplate
  const gold = new THREE.MeshPhysicalMaterial({
    color: 0xd4bb7e,
    metalness: 0.94,
    roughness: 0.21,
    bumpMap: textures?.armorBumpMap || null,
    bumpScale: 0.007,
    roughnessMap: textures?.armorRoughnessMap || null,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.5,
  });

  // Dark brushed titanium-gunmetal under-frame, oblique ribs & joints
  const gunmetal = new THREE.MeshPhysicalMaterial({
    color: 0x353b46,
    metalness: 0.84,
    roughness: 0.42,
    bumpMap: textures?.frameBumpMap || null,
    bumpScale: 0.011,
    roughnessMap: textures?.frameRoughnessMap || null,
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.18,
  });

  // Brushed silver reactor bezel & trim accents
  const silver = new THREE.MeshPhysicalMaterial({
    color: 0xc4cdd8,
    metalness: 0.93,
    roughness: 0.22,
    bumpMap: textures?.weaponBumpMap || null,
    bumpScale: 0.006,
    roughnessMap: textures?.weaponRoughnessMap || null,
    clearcoat: 0.65,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.45,
  });

  // Brilliant white-cyan glowing Arc Reactor & repulsors (tuned for UnrealBloomPass)
  const core = new THREE.MeshStandardMaterial({
    color: 0xf4feff,
    emissive: 0x7ce8ff,
    emissiveIntensity: 2.35,
    toneMapped: false,
    roughness: 0.1,
    metalness: 0.0,
  });

  // Crisp warm-white illuminated eye slits
  const eye = new THREE.MeshStandardMaterial({
    color: 0xfffdf2,
    emissive: 0xffe49c,
    emissiveIntensity: 2.05,
    toneMapped: false,
    roughness: 0.12,
    metalness: 0.0,
  });

  // Tactical PBR Weapons: machined brushed gunmetal, carbon-fiber grip, anodized titanium, brass trim, coils & plasma core
  const weaponGunmetal = new THREE.MeshPhysicalMaterial({
    color: 0x363e4a,
    metalness: 0.88,
    roughness: 0.36,
    bumpMap: textures?.weaponBumpMap || null,
    bumpScale: 0.012,
    roughnessMap: textures?.weaponRoughnessMap || null,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.4,
  });

  const weaponCarbon = new THREE.MeshPhysicalMaterial({
    color: 0x20252e,
    metalness: 0.24,
    roughness: 0.54,
    bumpMap: textures?.carbonBumpMap || null,
    bumpScale: 0.016,
    roughnessMap: textures?.carbonRoughnessMap || null,
    clearcoat: 0.18,
    clearcoatRoughness: 0.38,
    envMapIntensity: 0.95,
  });

  const weaponTitanium = new THREE.MeshPhysicalMaterial({
    color: 0x9aa6b8,
    metalness: 0.95,
    roughness: 0.21,
    bumpMap: textures?.weaponBumpMap || null,
    bumpScale: 0.008,
    roughnessMap: textures?.weaponRoughnessMap || null,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.55,
  });

  const weaponBrass = new THREE.MeshPhysicalMaterial({
    color: 0xb99658,
    metalness: 0.92,
    roughness: 0.28,
    bumpMap: textures?.coilBumpMap || null,
    bumpScale: 0.010,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.42,
  });

  const weaponCoil = new THREE.MeshStandardMaterial({
    color: 0xdcf4ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.55,
    bumpMap: textures?.coilBumpMap || null,
    bumpScale: 0.012,
    toneMapped: false,
    metalness: 0.45,
    roughness: 0.25,
  });

  const weaponCore = new THREE.MeshStandardMaterial({
    color: 0xf0fcff,
    emissive: 0x38e8ff,
    emissiveIntensity: 2.3,
    toneMapped: false,
    roughness: 0.1,
    metalness: 0.0,
  });

  // Matte yellow 3D-print sculpt matching the right-hand reference figure
  const yellowBody = new THREE.MeshPhysicalMaterial({
    color: 0xebd118,
    metalness: 0.06,
    roughness: 0.56,
    bumpMap: textures?.armorBumpMap || null,
    bumpScale: 0.004,
    clearcoat: 0.08,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.72,
  });

  const yellowCrease = new THREE.MeshPhysicalMaterial({
    color: 0xcab00e,
    metalness: 0.08,
    roughness: 0.64,
    bumpMap: textures?.frameBumpMap || null,
    bumpScale: 0.006,
    clearcoat: 0.04,
    envMapIntensity: 0.6,
  });

  const yellowCore = new THREE.MeshStandardMaterial({
    color: 0xfff275,
    emissive: 0xc7aa00,
    emissiveIntensity: 0.45,
    roughness: 0.5,
    metalness: 0.05,
  });

  return {
    red,
    gold,
    gunmetal,
    silver,
    core,
    eye,
    weaponGunmetal,
    weaponCarbon,
    weaponTitanium,
    weaponBrass,
    weaponCoil,
    weaponCore,
    yellowBody,
    yellowCrease,
    yellowCore,
    dispose: () => {
      red.dispose();
      gold.dispose();
      gunmetal.dispose();
      silver.dispose();
      core.dispose();
      eye.dispose();
      weaponGunmetal.dispose();
      weaponCarbon.dispose();
      weaponTitanium.dispose();
      weaponBrass.dispose();
      weaponCoil.dispose();
      weaponCore.dispose();
      yellowBody.dispose();
      yellowCrease.dispose();
      yellowCore.dispose();
    },
  };
}

export function applyMark85FinishMode(
  target: THREE.Object3D,
  mode: Mark85ArmorFinishMode,
  finishes: Mark85FinishMaterialSet,
  variant: 'armor' | 'weapon' = 'armor'
): void {
  target.traverse((child) => {
    if (child instanceof THREE.LineSegments) {
      child.visible = mode === 'holo';
      return;
    }
    if (!(child instanceof THREE.Mesh)) return;
    if (!child.userData.originalHoloMat) {
      child.userData.originalHoloMat = child.material;
    }
    const origMat = child.userData.originalHoloMat as THREE.Material;
    if (mode === 'holo') {
      child.material = origMat;
      return;
    }
    const explicitRole = child.userData.armorRole as Mark85ArmorRole | undefined;
    const holoRole = String(origMat?.userData?.holoRole || 'primary');

    if (variant === 'weapon') {
      if (mode === 'yellow') {
        if (holoRole === 'core' || holoRole === 'coil') {
          child.material = finishes.yellowCore;
        } else if (holoRole === 'inner') {
          child.material = finishes.yellowCrease;
        } else {
          child.material = finishes.yellowBody;
        }
        return;
      }
      if (holoRole === 'core') {
        child.material = finishes.weaponCore;
      } else if (holoRole === 'coil') {
        child.material = finishes.weaponCoil;
      } else if (holoRole === 'chrome') {
        child.material = finishes.weaponTitanium;
      } else if (holoRole === 'detail') {
        child.material = finishes.weaponBrass;
      } else if (holoRole === 'inner') {
        child.material = finishes.weaponCarbon;
      } else {
        child.material = finishes.weaponGunmetal;
      }
      return;
    }

    const resolvedRole: Mark85ArmorRole =
      explicitRole ||
      (holoRole === 'core'
        ? 'core'
        : holoRole === 'inner'
          ? 'gunmetal'
          : holoRole === 'chrome'
            ? 'silver'
            : holoRole === 'detail' || holoRole === 'coil'
              ? 'gold'
              : 'red');

    if (mode === 'yellow') {
      if (resolvedRole === 'core' || resolvedRole === 'eye') {
        child.material = finishes.yellowCore;
      } else if (resolvedRole === 'gunmetal') {
        child.material = finishes.yellowCrease;
      } else {
        child.material = finishes.yellowBody;
      }
      return;
    }

    child.material = finishes[resolvedRole];
  });
}

export function addPart(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  armorRole?: Mark85ArmorRole
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  if (armorRole) {
    mesh.userData.armorRole = armorRole;
  }
  const role = String(material.userData?.holoRole || 'primary');
  const threshold = role === 'detail' || role === 'chrome' || role === 'core' ? 19 : 23;
  const edgesGeo = getCachedEdgesGeometry(geometry, threshold);
  if (edgesGeo.attributes.position && edgesGeo.attributes.position.count > 0) {
    const edgeLines = new THREE.LineSegments(edgesGeo, getEdgeLineMaterialForShell(material));
    edgeLines.renderOrder = 2;
    mesh.add(edgeLines);
  }
  parent.add(mesh);
  return mesh;
}

export function registerExplodePart(
  handles: Mark85AnimatedHandles | undefined,
  obj: THREE.Object3D,
  dx: number,
  dy: number,
  dz: number
): void {
  if (!handles?.explodeParts) return;
  handles.explodeParts.push({
    obj,
    basePos: obj.position.clone(),
    offset: new THREE.Vector3(dx, dy, dz),
  });
}

function addGlowHalo(
  parent: THREE.Object3D,
  palette: Mark85HoloPalette,
  x: number,
  y: number,
  z: number,
  scale: number
) {
  if (!palette.glowSpriteMat) return;
  const sprite = new THREE.Sprite(palette.glowSpriteMat);
  sprite.position.set(x, y, z);
  sprite.scale.set(scale, scale, 1);
  parent.add(sprite);
}

interface LoftSlice {
  y: number;
  cx?: number;
  cz?: number;
  rx: number;
  rz: number;
  squareness?: number;
  frontPinch?: number;
  backPinch?: number;
  frontTaper?: number;
}

function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function interpolateSlicesCatmullRom(slices: LoftSlice[], verticalSamples: number): LoftSlice[] {
  if (slices.length <= 2 || verticalSamples <= slices.length) return slices;
  const result: LoftSlice[] = [];
  const n = slices.length;
  for (let i = 0; i < verticalSamples; i++) {
    const u = (i / (verticalSamples - 1)) * (n - 1);
    const seg = Math.min(n - 2, Math.floor(u));
    const t = u - seg;
    const s0 = slices[Math.max(0, seg - 1)];
    const s1 = slices[seg];
    const s2 = slices[Math.min(n - 1, seg + 1)];
    const s3 = slices[Math.min(n - 1, seg + 2)];

    result.push({
      y: catmullRomScalar(s0.y, s1.y, s2.y, s3.y, t),
      cx: catmullRomScalar(s0.cx ?? 0, s1.cx ?? 0, s2.cx ?? 0, s3.cx ?? 0, t),
      cz: catmullRomScalar(s0.cz ?? 0, s1.cz ?? 0, s2.cz ?? 0, s3.cz ?? 0, t),
      rx: Math.max(0.002, catmullRomScalar(s0.rx, s1.rx, s2.rx, s3.rx, t)),
      rz: Math.max(0.002, catmullRomScalar(s0.rz, s1.rz, s2.rz, s3.rz, t)),
      squareness: Math.max(
        1.0,
        catmullRomScalar(
          s0.squareness ?? 1.18,
          s1.squareness ?? 1.18,
          s2.squareness ?? 1.18,
          s3.squareness ?? 1.18,
          t
        )
      ),
      frontPinch: catmullRomScalar(s0.frontPinch ?? 0, s1.frontPinch ?? 0, s2.frontPinch ?? 0, s3.frontPinch ?? 0, t),
      backPinch: catmullRomScalar(s0.backPinch ?? 0, s1.backPinch ?? 0, s2.backPinch ?? 0, s3.backPinch ?? 0, t),
      frontTaper: catmullRomScalar(s0.frontTaper ?? 0, s1.frontTaper ?? 0, s2.frontTaper ?? 0, s3.frontTaper ?? 0, t),
    });
  }
  return result;
}

function createLoftedArmorGeometry(
  rawSlices: LoftSlice[],
  radialSegments = 48,
  verticalSamples = 24
): THREE.BufferGeometry {
  const slices = interpolateSlicesCatmullRom(rawSlices, verticalSamples);
  const rings = slices.length;
  const cols = radialSegments;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings; r++) {
    const s = slices[r];
    const vCoord = r / Math.max(1, rings - 1);
    const cx = s.cx ?? 0;
    const cz = s.cz ?? 0;
    const sq = s.squareness ?? 1.18;
    const fPinch = s.frontPinch ?? 0;
    const bPinch = s.backPinch ?? 0;
    const fTaper = s.frontTaper ?? 0;

    for (let c = 0; c < cols; c++) {
      const a = (c / cols) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 1 / sq);
      const sz = Math.sign(sa) * Math.pow(Math.abs(sa), 1 / sq);

      const frontMix = Math.max(0, sz);
      const backMix = Math.max(0, -sz);
      const taperScale = 1 + frontMix * fTaper;
      const x = cx + sx * s.rx * taperScale;
      const ridgeFront = Math.pow(1 - Math.min(1, Math.abs(sx)), 2) * frontMix * fPinch;
      const ridgeBack = Math.pow(1 - Math.min(1, Math.abs(sx)), 2) * backMix * bPinch;
      const z = cz + sz * s.rz + ridgeFront - ridgeBack;
      positions.push(x, s.y, z);
      uvs.push(c / cols, vCoord);
    }
  }

  for (let r = 0; r < rings - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const nextC = (c + 1) % cols;
      const a = r * cols + c;
      const b = r * cols + nextC;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + nextC;
      indices.push(a, e, b, a, d, e);
    }
  }

  const bottomCenterIdx = positions.length / 3;
  const s0 = slices[0];
  positions.push(s0.cx ?? 0, s0.y, s0.cz ?? 0);
  uvs.push(0.5, 0);
  for (let c = 0; c < cols; c++) {
    indices.push(bottomCenterIdx, c, (c + 1) % cols);
  }

  const topCenterIdx = positions.length / 3;
  const sLast = slices[rings - 1];
  positions.push(sLast.cx ?? 0, sLast.y, sLast.cz ?? 0);
  uvs.push(0.5, 1);
  const topRingStart = (rings - 1) * cols;
  for (let c = 0; c < cols; c++) {
    indices.push(topCenterIdx, topRingStart + ((c + 1) % cols), topRingStart + c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createContouredArmorPlate(opts: {
  width: number;
  height: number;
  thickness: number;
  bendX?: number;
  bendY?: number;
  dome?: number;
  ridge?: number;
  taperTop?: number;
  taperBottom?: number;
  skewX?: number;
  cornerRoundness?: number;
  gridU?: number;
  gridV?: number;
}): THREE.BufferGeometry {
  const gu = opts.gridU ?? 18;
  const gv = opts.gridV ?? 18;
  const bendX = opts.bendX ?? 0.03;
  const bendY = opts.bendY ?? 0.012;
  const dome = opts.dome ?? 0.016;
  const ridge = opts.ridge ?? 0.0;
  const taperTop = opts.taperTop ?? 1.0;
  const taperBot = opts.taperBottom ?? 1.0;
  const skewX = opts.skewX ?? 0.0;
  const p = opts.cornerRoundness ?? 4.8;

  const evalPoint = (u: number, v: number, isBack: boolean): [number, number, number] => {
    const norm = Math.pow(Math.pow(Math.abs(u), p) + Math.pow(Math.abs(v), p), 1 / p);
    const scale = norm > 1 ? 1 / norm : 1;
    const su = u * scale;
    const sv = v * scale;

    const vNorm = sv * 0.5 + 0.5;
    const widthTaper = taperBot + (taperTop - taperBot) * vNorm;

    const x = su * (opts.width * 0.5) * widthTaper + sv * skewX;
    const y = sv * (opts.height * 0.5);

    const edgeFactor = Math.min(1, Math.pow(norm, 1.5));
    const frontDome = dome * (1 - edgeFactor * 0.72);
    const centerCrease = ridge * Math.max(0, 1 - Math.abs(su) * 1.45);
    const wrapCurve = -bendX * (su * su) - bendY * (sv * sv);

    const zFront = wrapCurve + frontDome + centerCrease;
    const edgeThick = opts.thickness * (1 - 0.36 * edgeFactor);
    const z = isBack ? zFront - edgeThick : zFront;
    return [x, y, z];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= gv; j++) {
    const v = (j / gv) * 2 - 1;
    for (let i = 0; i <= gu; i++) {
      const u = (i / gu) * 2 - 1;
      positions.push(...evalPoint(u, v, false));
      uvs.push(i / gu, j / gv);
    }
  }
  const backOffset = (gv + 1) * (gu + 1);
  for (let j = 0; j <= gv; j++) {
    const v = (j / gv) * 2 - 1;
    for (let i = 0; i <= gu; i++) {
      const u = (i / gu) * 2 - 1;
      positions.push(...evalPoint(u, v, true));
      uvs.push(i / gu, j / gv);
    }
  }

  const stride = gu + 1;
  for (let j = 0; j < gv; j++) {
    for (let i = 0; i < gu; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      indices.push(a, b, e, a, e, d);
    }
  }
  for (let j = 0; j < gv; j++) {
    for (let i = 0; i < gu; i++) {
      const a = backOffset + j * stride + i;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      indices.push(a, e, b, a, d, e);
    }
  }
  for (let i = 0; i < gu; i++) {
    const f0 = i;
    const f1 = i + 1;
    const b0 = backOffset + f0;
    const b1 = backOffset + f1;
    indices.push(f0, b0, b1, f0, b1, f1);

    const tf0 = gv * stride + i;
    const tf1 = tf0 + 1;
    const tb0 = backOffset + tf0;
    const tb1 = backOffset + tf1;
    indices.push(tf0, tf1, tb1, tf0, tb1, tb0);
  }
  for (let j = 0; j < gv; j++) {
    const lf0 = j * stride;
    const lf1 = (j + 1) * stride;
    const lb0 = backOffset + lf0;
    const lb1 = backOffset + lf1;
    indices.push(lf0, lf1, lb1, lf0, lb1, lb0);

    const rf0 = j * stride + gu;
    const rf1 = (j + 1) * stride + gu;
    const rb0 = backOffset + rf0;
    const rb1 = backOffset + rf1;
    indices.push(rf0, rb0, rb1, rf0, rb1, rf1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSmoothSplinePlate(
  pts: Array<[number, number]>,
  depth: number,
  bevelThickness = 0.010,
  bevelSize = 0.008
): THREE.ExtrudeGeometry {
  const vecs = pts.map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve([...vecs, vecs[0]]);
  const sampled = curve.getPoints(Math.max(48, pts.length * 8));
  const shape = new THREE.Shape(sampled);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 5,
    curveSegments: 24,
    steps: 1,
  });
  geo.center();
  return geo;
}

function createSculptedSpineLimbGeometry(
  controlPts: Array<[number, number, number]>,
  radiusFn: (t: number) => { rx: number; rz: number },
  tubularSteps = 26,
  radialSegments = 22
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(controlPts.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(tubularSteps, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = radialSegments;

  for (let r = 0; r <= tubularSteps; r++) {
    const t = r / tubularSteps;
    const center = curve.getPointAt(t);
    const N = frames.normals[r];
    const B = frames.binormals[r];
    const rad = radiusFn(t);

    for (let c = 0; c < cols; c++) {
      const a = (c / cols) * Math.PI * 2;
      const ca = Math.cos(a) * rad.rx;
      const sa = Math.sin(a) * rad.rz;
      const px = center.x + N.x * ca + B.x * sa;
      const py = center.y + N.y * ca + B.y * sa;
      const pz = center.z + N.z * ca + B.z * sa;
      positions.push(px, py, pz);
      uvs.push(c / cols, t);
    }
  }

  for (let r = 0; r < tubularSteps; r++) {
    for (let c = 0; c < cols; c++) {
      const nextC = (c + 1) % cols;
      const a = r * cols + c;
      const b = r * cols + nextC;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + nextC;
      indices.push(a, b, e, a, e, d);
    }
  }

  const startCapIdx = positions.length / 3;
  const p0 = curve.getPointAt(0);
  const tan0 = curve.getTangentAt(0);
  positions.push(p0.x - tan0.x * 0.008, p0.y - tan0.y * 0.008, p0.z - tan0.z * 0.008);
  uvs.push(0.5, 0);
  for (let c = 0; c < cols; c++) {
    indices.push(startCapIdx, (c + 1) % cols, c);
  }

  const endCapIdx = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  const tanEnd = curve.getTangentAt(1);
  const endRad = radiusFn(1).rx;
  positions.push(
    pEnd.x + tanEnd.x * endRad * 0.65,
    pEnd.y + tanEnd.y * endRad * 0.65,
    pEnd.z + tanEnd.z * endRad * 0.65
  );
  uvs.push(0.5, 1);
  const topRingStart = tubularSteps * cols;
  for (let c = 0; c < cols; c++) {
    indices.push(endCapIdx, topRingStart + c, topRingStart + ((c + 1) % cols));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addOrientedLimb(
  parent: THREE.Object3D,
  p0: [number, number, number],
  p1: [number, number, number],
  slicesNormalized: Array<Omit<LoftSlice, 'y'> & { t: number }>,
  material: THREE.Material,
  radialSegments = 38,
  verticalSamples = 20,
  armorRole?: Mark85ArmorRole
): THREE.Mesh {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const dir = new THREE.Vector3().subVectors(v1, v0);
  const len = Math.max(0.001, dir.length());

  const slices: LoftSlice[] = slicesNormalized.map((sn) => ({
    ...sn,
    y: (sn.t - 0.5) * len,
  }));
  const geo = createLoftedArmorGeometry(slices, radialSegments, verticalSamples);
  const mesh = addPart(parent, geo, material, armorRole);
  mesh.position.addVectors(v0, v1).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Seamless Parametric Mark 45 Helmet Builder (low, heroic, chiseled jaw, crisp V-brow & eye pockets)
 */
function buildSculptedMark45Helmet(
  parent: THREE.Group,
  palette: Mark85HoloPalette,
  handles?: Mark85AnimatedHandles
): THREE.Group {
  const head = new THREE.Group();
  head.position.set(0, 0.905, 0.015);
  head.rotation.x = 0.06;
  parent.add(head);

  const rings = 40;
  const cols = 64;
  const hMin = -0.125;
  const hMax = 0.145;

  const evalHelmetVertex = (
    vNorm: number,
    theta: number,
    inlayOffset = 0
  ): [number, number, number] => {
    const y = THREE.MathUtils.lerp(hMin, hMax, vNorm);
    let rx = 0.098;
    let rz = 0.120;
    let cz = 0;

    if (vNorm < 0.16) {
      const k = vNorm / 0.16;
      rx = THREE.MathUtils.lerp(0.056, 0.086, Math.pow(k, 0.72));
      rz = THREE.MathUtils.lerp(0.078, 0.112, Math.pow(k, 0.72));
      cz = THREE.MathUtils.lerp(0.016, 0.006, k);
    } else if (vNorm < 0.56) {
      const k = (vNorm - 0.16) / 0.40;
      rx = THREE.MathUtils.lerp(0.086, 0.104, Math.sin(k * Math.PI * 0.5));
      rz = THREE.MathUtils.lerp(0.112, 0.126, Math.sin(k * Math.PI * 0.5));
      cz = THREE.MathUtils.lerp(0.006, 0, k);
    } else {
      const k = (vNorm - 0.56) / 0.44;
      const dome = Math.cos(k * Math.PI * 0.48);
      rx = Math.max(0.018, 0.104 * Math.pow(dome, 0.72));
      rz = Math.max(0.022, 0.126 * Math.pow(dome, 0.72));
      cz = -0.006 * k;
    }

    const ca = Math.cos(theta);
    const sa = Math.sin(theta);
    const sq = 1.22;
    const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 1 / sq);
    const sz = Math.sign(sa) * Math.pow(Math.abs(sa), 1 / sq);

    const front = Math.max(0, sz);
    const absX = Math.abs(sx);

    const jawTaper = vNorm < 0.38 ? (1 - vNorm / 0.38) * 0.18 * front : 0;
    let x = sx * rx * (1 - jawTaper);
    let z = cz + sz * rz;

    if (front > 0.1) {
      const cheek = Math.exp(-Math.pow((vNorm - 0.35) / 0.10, 2)) * Math.exp(-Math.pow((absX - 0.48) / 0.24, 2)) * 0.011;
      const nose = Math.exp(-Math.pow((vNorm - 0.42) / 0.14, 2)) * Math.exp(-Math.pow(absX / 0.16, 2)) * 0.012;
      const eyePocket =
        Math.exp(-Math.pow((vNorm - 0.52) / 0.055, 2)) *
        Math.exp(-Math.pow((absX - 0.34) / 0.18, 2)) *
        0.015;
      const browHeight = 0.62 - 0.04 * Math.exp(-Math.pow(absX / 0.20, 2));
      const brow = Math.exp(-Math.pow((vNorm - browHeight) / 0.055, 2)) * Math.exp(-Math.pow(absX / 0.68, 2)) * 0.012;
      const mouthGroove = Math.exp(-Math.pow((vNorm - 0.22) / 0.022, 2)) * Math.exp(-Math.pow(absX / 0.36, 2)) * 0.009;

      z += (cheek + nose + brow - eyePocket - mouthGroove) * front;
    }

    if (sz < -0.2) {
      const back = -sz;
      const ridge = Math.exp(-Math.pow(absX / 0.22, 2)) * Math.exp(-Math.pow((vNorm - 0.48) / 0.28, 2)) * 0.008;
      z -= ridge * back;
    }

    if (inlayOffset !== 0) {
      const len = Math.max(0.001, Math.hypot(x, z));
      x += (x / len) * inlayOffset;
      z += (z / len) * inlayOffset;
    }
    return [x, y, z];
  };

  const craniumPos: number[] = [];
  const craniumUvs: number[] = [];
  const craniumIdx: number[] = [];
  for (let r = 0; r < rings; r++) {
    const vNorm = r / (rings - 1);
    for (let c = 0; c < cols; c++) {
      const theta = (c / cols) * Math.PI * 2;
      craniumPos.push(...evalHelmetVertex(vNorm, theta, 0));
      craniumUvs.push(c / cols, vNorm);
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const nextC = (c + 1) % cols;
      const a = r * cols + c;
      const b = r * cols + nextC;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + nextC;
      craniumIdx.push(a, e, b, a, d, e);
    }
  }
  const botIdx = craniumPos.length / 3;
  craniumPos.push(0, hMin, 0.016);
  craniumUvs.push(0.5, 0);
  for (let c = 0; c < cols; c++) craniumIdx.push(botIdx, c, (c + 1) % cols);

  const topIdx = craniumPos.length / 3;
  craniumPos.push(0, hMax, -0.006);
  craniumUvs.push(0.5, 1);
  const topStart = (rings - 1) * cols;
  for (let c = 0; c < cols; c++) craniumIdx.push(topIdx, topStart + ((c + 1) % cols), topStart + c);

  const craniumGeo = new THREE.BufferGeometry();
  craniumGeo.setAttribute('position', new THREE.Float32BufferAttribute(craniumPos, 3));
  craniumGeo.setAttribute('uv', new THREE.Float32BufferAttribute(craniumUvs, 2));
  craniumGeo.setIndex(craniumIdx);
  craniumGeo.computeVertexNormals();
  addPart(head, craniumGeo, palette.primaryHolo, 'red');

  // Flush Mark 45 Faceplate Inlay Mask (wider across cheekbones, iconic center forehead notch)
  const fGu = 22;
  const fGv = 24;
  const fPos: number[] = [];
  const fUvs: number[] = [];
  const fIdx: number[] = [];

  const evalMask = (u: number, v: number, isBack: boolean): [number, number, number] => {
    const vN = 0.05 + v * 0.73;
    const foreheadNotch = v > 0.80 ? Math.max(0, 1 - Math.abs(u * 2 - 1) * 2.8) * 0.10 * ((v - 0.80) / 0.20) : 0;
    const vShaped = vN - foreheadNotch;
    const widthLimit =
      v < 0.35
        ? THREE.MathUtils.lerp(0.52, 0.96, v / 0.35)
        : THREE.MathUtils.lerp(0.96, 0.78, (v - 0.35) / 0.65);
    const theta = Math.PI * 0.5 - (u * 2 - 1) * widthLimit;
    const edgeDist = Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1));
    const offset = isBack ? -0.004 : 0.0048 * (1 - Math.pow(edgeDist, 3) * 0.65);
    return evalHelmetVertex(vShaped, theta, offset);
  };

  for (let j = 0; j <= fGv; j++) {
    for (let i = 0; i <= fGu; i++) {
      fPos.push(...evalMask(i / fGu, j / fGv, false));
      fUvs.push(i / fGu, j / fGv);
    }
  }
  const fBack = (fGv + 1) * (fGu + 1);
  for (let j = 0; j <= fGv; j++) {
    for (let i = 0; i <= fGu; i++) {
      fPos.push(...evalMask(i / fGu, j / fGv, true));
      fUvs.push(i / fGu, j / fGv);
    }
  }
  const fStr = fGu + 1;
  for (let j = 0; j < fGv; j++) {
    for (let i = 0; i < fGu; i++) {
      const a = j * fStr + i;
      const b = a + 1;
      const d = a + fStr;
      const e = d + 1;
      fIdx.push(a, b, e, a, e, d);
    }
  }
  for (let j = 0; j < fGv; j++) {
    for (let i = 0; i < fGu; i++) {
      const a = fBack + j * fStr + i;
      const b = a + 1;
      const d = a + fStr;
      const e = d + 1;
      fIdx.push(a, e, b, a, d, e);
    }
  }
  for (let i = 0; i < fGu; i++) {
    const f0 = i;
    const f1 = i + 1;
    const b0 = fBack + f0;
    const b1 = fBack + f1;
    fIdx.push(f0, b0, b1, f0, b1, f1);
    const tf0 = fGv * fStr + i;
    const tf1 = tf0 + 1;
    const tb0 = fBack + tf0;
    const tb1 = fBack + tf1;
    fIdx.push(tf0, tf1, tb1, tf0, tb1, tb0);
  }
  for (let j = 0; j < fGv; j++) {
    const lf0 = j * fStr;
    const lf1 = (j + 1) * fStr;
    const lb0 = fBack + lf0;
    const lb1 = fBack + lf1;
    fIdx.push(lf0, lf1, lb1, lf0, lb1, lb0);
    const rf0 = j * fStr + fGu;
    const rf1 = (j + 1) * fStr + fGu;
    const rb0 = fBack + rf0;
    const rb1 = fBack + rf1;
    fIdx.push(rf0, rb0, rb1, rf0, rb1, rf1);
  }

  const maskGeo = new THREE.BufferGeometry();
  maskGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  maskGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUvs, 2));
  maskGeo.setIndex(fIdx);
  maskGeo.computeVertexNormals();
  const maskMesh = addPart(head, maskGeo, palette.detailHolo, 'gold');
  registerExplodePart(handles, maskMesh, 0, 0.02, 0.14);

  // Twin Glowing Slanted Eyes nested cleanly inside brow shadows
  const eyeGeo = createContouredArmorPlate({
    width: 0.042,
    height: 0.011,
    thickness: 0.008,
    bendX: 0.006,
    dome: 0.003,
    taperTop: 0.94,
    taperBottom: 0.78,
    cornerRoundness: 5.5,
  });
  for (const side of [-1, 1] as const) {
    const eye = addPart(head, eyeGeo, palette.reactorCore, 'eye');
    eye.position.set(side * 0.036, 0.015, 0.118);
    eye.rotation.z = side * 0.14;
    eye.rotation.y = side * 0.28;
    addGlowHalo(head, palette, side * 0.036, 0.015, 0.125, 0.085);
  }

  const mouthVent = addPart(
    head,
    createContouredArmorPlate({ width: 0.048, height: 0.006, thickness: 0.006, bendX: 0.006, cornerRoundness: 6 }),
    palette.innerHolo,
    'gunmetal'
  );
  mouthVent.position.set(0, -0.066, 0.110);

  const earProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.028, 0),
    new THREE.Vector2(0.030, 0.008),
    new THREE.Vector2(0.022, 0.016),
    new THREE.Vector2(0.010, 0.018),
    new THREE.Vector2(0, 0.018),
  ];
  const earGeo = new THREE.LatheGeometry(earProfile, 30);
  for (const side of [-1, 1] as const) {
    const ear = addPart(head, earGeo, palette.detailHolo, 'gold');
    ear.rotation.z = side * -Math.PI / 2;
    ear.position.set(side * 0.097, -0.006, -0.002);
    registerExplodePart(handles, ear, side * 0.09, 0, 0);
  }

  return head;
}

/**
 * Helper to build an articulated 3-phalanx armored finger with matching armored fingertip
 */
function buildArticulatedArmoredFinger(
  parent: THREE.Object3D,
  joints: Array<[number, number, number]>,
  baseWidth: number,
  palette: Mark85HoloPalette
) {
  addPart(
    parent,
    createSculptedSpineLimbGeometry(
      joints,
      (t) => {
        const r = baseWidth * 0.40 * (1 - 0.34 * t);
        return { rx: r, rz: r * 0.86 };
      },
      16,
      14
    ),
    palette.innerHolo,
    'gunmetal'
  );

  for (let seg = 0; seg < joints.length - 1; seg++) {
    const a = new THREE.Vector3(...joints[seg]);
    const b = new THREE.Vector3(...joints[seg + 1]);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const segScale = 1 - seg * 0.13;
    const w = baseWidth * segScale;
    const isDistal = seg === joints.length - 2;

    const phalanx = addPart(
      parent,
      createLoftedArmorGeometry(
        [
          { y: -len * 0.44, rx: w * 0.56, rz: w * 0.48, squareness: 1.32, frontPinch: w * 0.08 },
          { y: 0, rx: w * 0.60, rz: w * 0.52, squareness: 1.36, frontPinch: w * 0.12 },
          {
            y: len * (isDistal ? 0.52 : 0.45),
            rx: w * (isDistal ? 0.34 : 0.52),
            rz: w * (isDistal ? 0.28 : 0.44),
            squareness: 1.28,
          },
        ],
        20,
        12
      ),
      seg === 0 ? palette.detailHolo : palette.primaryHolo,
      seg === 0 ? 'gunmetal' : 'red'
    );
    phalanx.position.copy(mid);
    phalanx.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
}

function createInvertedTriangleShape(radius: number): THREE.Shape {
  const pts: Array<[number, number]> = [
    [-radius * 0.94, radius * 0.68],
    [0, radius * 0.72],
    [radius * 0.94, radius * 0.68],
    [radius * 0.47, -radius * 0.14],
    [0, -radius * 0.94],
    [-radius * 0.47, -radius * 0.14],
  ];
  const vecs = pts.map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve([...vecs, vecs[0]]);
  return new THREE.Shape(curve.getPoints(48));
}

/**
 * 1. Photorealistic Mark 45 Monochrome Blue Stark Hologram Suit
 *    - Unified primary cobalt-blue anatomical armor torso & limbs (zero isolated blobs on black!)
 *    - Low muscular neck seated cleanly into trap cowl, broad curved pauldrons, flush circular
 *      chest Arc Reactor + glowing blue trapezoidal under-chest intakes, chevron abs & oblique ribs,
 *      continuous dorsal spine & scapula wings, seamless hierarchical arms & legs, sculpted boots.
 */
export function buildMark85SuitGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  // --- A. HELMET ---
  const helmetGroup = buildSculptedMark45Helmet(root, palette, handles);
  registerExplodePart(handles, helmetGroup, 0, 0.16, 0.02);

  // --- B. COMPACT MUSCULAR NECK & COLLAR COWL ---
  addOrientedLimb(
    root,
    [0, 0.80, 0.010],
    [0, 0.69, 0.002],
    [
      { t: 0, rx: 0.064, rz: 0.068, squareness: 1.15 },
      { t: 0.5, rx: 0.074, rz: 0.078, squareness: 1.18 },
      { t: 1, rx: 0.104, rz: 0.094, squareness: 1.22 },
    ],
    palette.innerHolo,
    32,
    12
  );
  for (let nr = 0; nr < 2; nr++) {
    const ring = addPart(
      root,
      new THREE.TorusGeometry(0.068 + nr * 0.008, 0.009, 10, 28),
      palette.primaryHolo,
      nr === 0 ? 'red' : 'gunmetal'
    );
    ring.rotation.x = Math.PI / 2 + 0.08;
    ring.position.set(0, 0.775 - nr * 0.032, 0.008);
  }

  // --- C. UNIFIED ANATOMICAL MARK 85 TORSO CARAPACE ---
  const torsoCarapaceGeo = createLoftedArmorGeometry(
    [
      { y: 0.04, rx: 0.150, rz: 0.114, squareness: 1.30, frontPinch: 0.012 },
      { y: 0.17, rx: 0.142, rz: 0.108, squareness: 1.28, frontPinch: 0.014 },
      { y: 0.30, rx: 0.156, rz: 0.118, squareness: 1.30, frontPinch: 0.018 },
      { y: 0.45, rx: 0.198, rz: 0.138, squareness: 1.34, frontPinch: 0.024 },
      { y: 0.58, rx: 0.244, rz: 0.154, squareness: 1.38, frontPinch: 0.028, backPinch: 0.018 },
      { y: 0.68, rx: 0.248, rz: 0.148, squareness: 1.34, frontPinch: 0.022, backPinch: 0.018 },
      { y: 0.74, rx: 0.192, rz: 0.122, squareness: 1.24 },
    ],
    56,
    34
  );
  addPart(root, torsoCarapaceGeo, palette.primaryHolo, 'red');

  // Subtle recessed waist mechanical belt band
  const waistBelt = addPart(
    root,
    createLoftedArmorGeometry(
      [
        { y: 0.145, rx: 0.146, rz: 0.112, squareness: 1.28 },
        { y: 0.185, rx: 0.144, rz: 0.110, squareness: 1.28 },
      ],
      40,
      8
    ),
    palette.innerHolo,
    'gunmetal'
  );
  waistBelt.position.z = 0.0;

  for (const side of [-1, 1] as const) {
    // Broad Contoured Pectoral Plate wrapping cleanly out toward shoulder
    const pec = addPart(
      root,
      createContouredArmorPlate({
        width: 0.215,
        height: 0.172,
        thickness: 0.032,
        bendX: 0.046,
        bendY: 0.024,
        dome: 0.020,
        ridge: 0.012,
        taperTop: 1.08,
        taperBottom: 0.76,
        skewX: side * 0.016,
        cornerRoundness: 4.8,
      }),
      palette.primaryHolo,
      'red'
    );
    pec.position.set(side * 0.126, 0.588, 0.142);
    pec.rotation.y = side * 0.28;
    pec.rotation.x = -0.10;
    pec.rotation.z = side * 0.08;
    registerExplodePart(handles, pec, side * 0.08, 0.05, 0.16);

    // Clavicle & Trap Collar Accent Trim (gold shoulder-collar accent matching reference)
    const clavTrim = addPart(
      root,
      createContouredArmorPlate({
        width: 0.165,
        height: 0.044,
        thickness: 0.020,
        bendX: 0.028,
        bendY: 0.010,
        dome: 0.008,
        taperTop: 1.04,
        taperBottom: 0.82,
        skewX: side * 0.014,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo,
      'gold'
    );
    clavTrim.position.set(side * 0.132, 0.658, 0.138);
    clavTrim.rotation.y = side * 0.28;
    clavTrim.rotation.z = side * 0.18;
    registerExplodePart(handles, clavTrim, side * 0.06, 0.08, 0.12);

    // Trapezius Shoulder Cowl bridging Neck to Pauldrons
    const trapCowl = addPart(
      root,
      createContouredArmorPlate({
        width: 0.178,
        height: 0.080,
        thickness: 0.028,
        bendX: 0.034,
        bendY: 0.018,
        dome: 0.012,
        taperTop: 0.85,
        taperBottom: 1.08,
        cornerRoundness: 4.8,
      }),
      palette.primaryHolo,
      'red'
    );
    trapCowl.position.set(side * 0.146, 0.720, 0.040);
    trapCowl.rotation.y = side * 0.28;
    trapCowl.rotation.x = -0.62;
    trapCowl.rotation.z = side * -0.18;

    // Twin Under-Chest Mechanical Vents
    const ventHousing = addPart(
      root,
      createContouredArmorPlate({
        width: 0.074,
        height: 0.030,
        thickness: 0.016,
        bendX: 0.014,
        dome: 0.004,
        taperTop: 1.08,
        taperBottom: 0.80,
        cornerRoundness: 5.2,
      }),
      palette.detailHolo,
      'gunmetal'
    );
    ventHousing.position.set(side * 0.132, 0.495, 0.144);
    ventHousing.rotation.y = side * 0.38;
    ventHousing.rotation.z = side * -0.22;

    const ventGlow = addPart(
      root,
      createContouredArmorPlate({
        width: 0.044,
        height: 0.013,
        thickness: 0.008,
        bendX: 0.008,
        cornerRoundness: 5.2,
      }),
      palette.reactorCore,
      'silver'
    );
    ventGlow.position.set(side * 0.135, 0.495, 0.152);
    ventGlow.rotation.y = side * 0.38;
    ventGlow.rotation.z = side * -0.22;

    // 4 Swept Oblique Rib Strakes wrapping cleanly around waist (gunmetal/gold trim matching reference)
    for (let rv = 0; rv < 4; rv++) {
      const rib = addPart(
        root,
        createContouredArmorPlate({
          width: 0.095,
          height: 0.024,
          thickness: 0.014,
          bendX: 0.020,
          bendY: 0.004,
          dome: 0.006,
          taperTop: 1.06,
          taperBottom: 0.88,
          cornerRoundness: 5.2,
        }),
        rv === 0 ? palette.detailHolo : palette.primaryHolo,
        rv === 0 ? 'gold' : 'gunmetal'
      );
      rib.position.set(side * (0.148 - rv * 0.008), 0.415 - rv * 0.050, 0.114 - rv * 0.004);
      rib.rotation.y = side * 0.70;
      rib.rotation.z = side * -0.32;
    }
  }

  // Iconic Mark 85 Rounded Inverted-Triangle Chest Arc Reactor Housing + Brilliant Core
  const triOuterShape = createInvertedTriangleShape(0.088);
  const triBezelGeo = new THREE.ExtrudeGeometry(triOuterShape, {
    depth: 0.020,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 4,
    curveSegments: 24,
  });
  triBezelGeo.center();
  const chestBezel = addPart(root, triBezelGeo, palette.detailHolo, 'silver');
  chestBezel.position.set(0, 0.582, 0.172);
  registerExplodePart(handles, chestBezel, 0, 0, 0.22);

  const triInnerShape = createInvertedTriangleShape(0.062);
  const triCoreGeo = new THREE.ExtrudeGeometry(triInnerShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 3,
    curveSegments: 24,
  });
  triCoreGeo.center();
  const chestCoreGlow = addPart(root, triCoreGeo, palette.reactorCore, 'core');
  chestCoreGlow.position.set(0, 0.582, 0.184);
  registerExplodePart(handles, chestCoreGlow, 0, 0, 0.12);
  addGlowHalo(root, palette, 0, 0.582, 0.200, 0.28);

  // Internal Chest Reactor Turbine Coil + Thoracic Energy Spine Bus (visible when diving inside chest)
  const chestInternalTurbine = addPart(root, new THREE.TorusGeometry(0.056, 0.010, 12, 36), palette.coilHolo, 'silver');
  chestInternalTurbine.position.set(0, 0.582, 0.118);
  handles.reactorRings.push(chestInternalTurbine);

  const innerSpineBus = addPart(root, new THREE.CylinderGeometry(0.020, 0.016, 0.52, 16), palette.reactorCore, 'gunmetal');
  innerSpineBus.position.set(0, 0.44, 0.01);

  for (const side of [-1, 1] as const) {
    const innerPowerConduit = addPart(root, new THREE.CylinderGeometry(0.012, 0.012, 0.26, 12), palette.coilHolo, 'gold');
    innerPowerConduit.position.set(side * 0.075, 0.52, 0.048);
    innerPowerConduit.rotation.z = side * 0.24;
  }

  // 4 Contoured Chevron Abdominal Armor Plates
  for (let i = 0; i < 4; i++) {
    const ay = 0.422 - i * 0.062;
    const w = 0.228 - i * 0.018;
    const ab = addPart(
      root,
      createContouredArmorPlate({
        width: w,
        height: 0.054,
        thickness: 0.022,
        bendX: 0.042,
        bendY: 0.008,
        dome: 0.012,
        ridge: 0.008,
        taperTop: 1.08,
        taperBottom: 0.86,
        cornerRoundness: 5.0,
      }),
      palette.primaryHolo,
      i === 3 ? 'gunmetal' : 'red'
    );
    ab.position.set(0, ay, 0.132 - i * 0.005);
    registerExplodePart(handles, ab, 0, -i * 0.015, 0.14);
  }

  // Dorsal Back Carapace, Scapula Airbrakes, 6 Spine Vertebrae & Glutes
  const upperBackShroud = addPart(
    root,
    createContouredArmorPlate({
      width: 0.36,
      height: 0.15,
      thickness: 0.028,
      bendX: -0.058,
      bendY: -0.016,
      dome: -0.018,
      taperTop: 1.08,
      taperBottom: 0.76,
      cornerRoundness: 4.8,
    }),
    palette.primaryHolo,
    'red'
  );
  upperBackShroud.position.set(0, 0.648, -0.144);
  upperBackShroud.rotation.x = 0.18;
  registerExplodePart(handles, upperBackShroud, 0, 0.06, -0.18);

  for (const side of [-1, 1] as const) {
    const scapula = addPart(
      root,
      createContouredArmorPlate({
        width: 0.168,
        height: 0.255,
        thickness: 0.026,
        bendX: -0.034,
        bendY: -0.014,
        dome: -0.016,
        taperTop: 1.14,
        taperBottom: 0.68,
        skewX: side * -0.012,
        cornerRoundness: 4.8,
      }),
      palette.primaryHolo,
      'red'
    );
    scapula.position.set(side * 0.114, 0.515, -0.142);
    scapula.rotation.y = side * -0.26;
    scapula.rotation.x = 0.08;
    registerExplodePart(handles, scapula, side * 0.12, 0.04, -0.18);
    handles.wingBlades.push(scapula);

    const dorsalTrim = addPart(
      root,
      createContouredArmorPlate({
        width: 0.074,
        height: 0.185,
        thickness: 0.014,
        bendX: -0.018,
        bendY: -0.008,
        dome: -0.009,
        taperTop: 1.10,
        taperBottom: 0.72,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo,
      'gold'
    );
    dorsalTrim.position.set(side * 0.142, 0.478, -0.128);
    dorsalTrim.rotation.y = side * -0.44;

    const glute = addPart(
      root,
      createContouredArmorPlate({
        width: 0.138,
        height: 0.168,
        thickness: 0.026,
        bendX: -0.030,
        bendY: -0.018,
        dome: -0.018,
        taperTop: 0.92,
        taperBottom: 0.78,
        cornerRoundness: 4.4,
      }),
      palette.primaryHolo,
      'red'
    );
    glute.position.set(side * 0.088, 0.082, -0.112);
    glute.rotation.y = side * -0.22;
    glute.rotation.x = -0.10;
  }

  for (let sv = 0; sv < 6; sv++) {
    const vy = 0.605 - sv * 0.082;
    const vw = 0.092 - sv * 0.005;
    const vert = addPart(
      root,
      createContouredArmorPlate({
        width: vw,
        height: 0.054,
        thickness: 0.022,
        bendX: -0.016,
        bendY: -0.006,
        dome: -0.012,
        taperTop: 1.06,
        taperBottom: 0.72,
        cornerRoundness: 5.0,
      }),
      sv % 2 === 0 ? palette.detailHolo : palette.primaryHolo,
      sv % 2 === 0 ? 'gold' : 'gunmetal'
    );
    vert.position.set(0, vy, -0.146 + sv * 0.005);
  }

  // --- D. V-SHAPED PELVIS & FLUSH HIP MEDALLIONS ---
  const pelvis = addPart(
    root,
    createLoftedArmorGeometry(
      [
        { y: -0.088, rx: 0.054, rz: 0.084, squareness: 1.24, frontTaper: -0.20 },
        { y: -0.028, rx: 0.130, rz: 0.110, squareness: 1.30, frontPinch: 0.014 },
        { y: 0.050, rx: 0.162, rz: 0.120, squareness: 1.34, frontPinch: 0.016 },
      ],
      40,
      16
    ),
    palette.primaryHolo,
    'red'
  );
  pelvis.position.set(0, 0.092, 0.005);

  const codpiecePlate = addPart(
    root,
    createContouredArmorPlate({
      width: 0.102,
      height: 0.134,
      thickness: 0.022,
      bendX: 0.020,
      bendY: 0.016,
      dome: 0.012,
      ridge: 0.010,
      taperTop: 1.18,
      taperBottom: 0.56,
      cornerRoundness: 5.0,
    }),
    palette.detailHolo,
    'red'
  );
  codpiecePlate.position.set(0, 0.078, 0.114);

  const hipSocketProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.070, 0.0),
    new THREE.Vector2(0.074, 0.012),
    new THREE.Vector2(0.058, 0.022),
    new THREE.Vector2(0.036, 0.020),
    new THREE.Vector2(0.024, 0.026),
    new THREE.Vector2(0.0, 0.026),
  ];
  const hipSocketGeo = new THREE.LatheGeometry(hipSocketProfile, 36);
  for (const side of [-1, 1] as const) {
    const hipMedallion = addPart(root, hipSocketGeo, palette.detailHolo, 'gold');
    hipMedallion.rotation.z = side * -Math.PI / 2;
    hipMedallion.position.set(side * 0.160, 0.088, 0.006);
  }

  // --- E. BROAD MUSCULAR PAULDRONS & CONTINUOUS HIERARCHICAL ARMS (790e5bee!) ---
  for (const side of [-1, 1] as const) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.258, 0.635, 0.002);
    shoulderPivot.rotation.z = side * 0.22;
    shoulderPivot.rotation.x = 0.05;
    root.add(shoulderPivot);

    // Shoulder Mechanical Socket + Sleek Sloped Mark 45 Pauldron Shell
    addPart(shoulderPivot, new THREE.SphereGeometry(0.078, 24, 20), palette.innerHolo, 'gunmetal');

    const pauldron = addPart(
      shoulderPivot,
      createLoftedArmorGeometry(
        [
          { y: -0.105, rx: 0.090, rz: 0.094, squareness: 1.28 },
          { y: -0.015, rx: 0.102, rz: 0.104, squareness: 1.32, frontPinch: 0.012 },
          { y: 0.062, rx: 0.084, rz: 0.086, squareness: 1.26 },
          { y: 0.100, rx: 0.044, rz: 0.046, squareness: 1.18 },
        ],
        36,
        18
      ),
      palette.primaryHolo,
      'red'
    );
    pauldron.position.set(side * 0.028, -0.006, 0.0);
    pauldron.rotation.z = side * 0.24;
    registerExplodePart(handles, pauldron, side * 0.14, 0.06, 0);

    const pauldronCrest = addPart(
      shoulderPivot,
      createContouredArmorPlate({
        width: 0.128,
        height: 0.090,
        thickness: 0.020,
        bendX: 0.032,
        bendY: 0.020,
        dome: 0.014,
        taperTop: 0.78,
        taperBottom: 1.06,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo,
      'gold'
    );
    pauldronCrest.position.set(side * 0.054, 0.036, 0.002);
    pauldronCrest.rotation.y = side * (Math.PI * 0.46);
    pauldronCrest.rotation.x = -0.34;
    registerExplodePart(handles, pauldronCrest, side * 0.18, 0.10, 0.02);

    // Seamless Upper Arm -> Bicep Sleeve -> Elbow
    addOrientedLimb(
      shoulderPivot,
      [side * 0.020, -0.02, 0],
      [side * 0.034, -0.31, 0.014],
      [
        { t: 0, rx: 0.068, rz: 0.070, squareness: 1.18 },
        { t: 0.5, rx: 0.070, rz: 0.072, squareness: 1.20 },
        { t: 1, rx: 0.056, rz: 0.058, squareness: 1.16 },
      ],
      palette.innerHolo,
      32,
      14,
      'gunmetal'
    );
    addOrientedLimb(
      shoulderPivot,
      [side * 0.024, -0.065, 0.003],
      [side * 0.034, -0.265, 0.012],
      [
        { t: 0, rx: 0.078, rz: 0.080, squareness: 1.28 },
        { t: 0.45, rx: 0.084, rz: 0.086, squareness: 1.32, frontPinch: 0.010 },
        { t: 1, rx: 0.068, rz: 0.070, squareness: 1.26 },
      ],
      palette.primaryHolo,
      34,
      16,
      'gold'
    );

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(side * 0.034, -0.31, 0.014);
    elbowPivot.rotation.x = -0.30;
    elbowPivot.rotation.z = side * -0.06;
    shoulderPivot.add(elbowPivot);

    const elbowCap = addPart(elbowPivot, new THREE.CylinderGeometry(0.054, 0.054, 0.106, 24), palette.innerHolo, 'gunmetal');
    elbowCap.rotation.z = Math.PI / 2;

    addOrientedLimb(
      elbowPivot,
      [0, -0.005, 0],
      [0, -0.295, 0.010],
      [
        { t: 0, rx: 0.062, rz: 0.066, squareness: 1.26 },
        { t: 0.30, rx: 0.076, rz: 0.080, squareness: 1.32, frontPinch: 0.014 },
        { t: 0.78, rx: 0.056, rz: 0.054, squareness: 1.28, frontPinch: 0.010 },
        { t: 1, rx: 0.046, rz: 0.042, squareness: 1.22 },
      ],
      palette.primaryHolo,
      36,
      20,
      'red'
    );

    const forearmBlade = addPart(
      elbowPivot,
      createContouredArmorPlate({
        width: 0.054,
        height: 0.21,
        thickness: 0.018,
        bendX: 0.014,
        dome: 0.008,
        ridge: 0.010,
        taperTop: 1.05,
        taperBottom: 0.68,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo,
      'gold'
    );
    forearmBlade.position.set(side * 0.058, -0.145, 0.006);
    forearmBlade.rotation.y = side * Math.PI * 0.5;

    const fistGroup = new THREE.Group();
    fistGroup.position.set(0, -0.34, 0.012);
    fistGroup.rotation.y = side * -Math.PI * 0.42;
    elbowPivot.add(fistGroup);

    addPart(
      fistGroup,
      createContouredArmorPlate({
        width: 0.076,
        height: 0.090,
        thickness: 0.032,
        bendX: 0.012,
        bendY: 0.008,
        dome: 0.006,
        cornerRoundness: 4.6,
      }),
      palette.primaryHolo,
      'red'
    );
    const dorsalKnuckle = addPart(
      fistGroup,
      createContouredArmorPlate({
        width: 0.080,
        height: 0.058,
        thickness: 0.020,
        bendX: 0.012,
        dome: 0.008,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo,
      'gunmetal'
    );
    dorsalKnuckle.position.set(0, 0.004, -0.020);

    for (let fi = 0; fi < 4; fi++) {
      const fx = (fi - 1.5) * 0.016;
      buildArticulatedArmoredFinger(
        fistGroup,
        [
          [fx, -0.038, -0.004],
          [fx, -0.062, 0.016],
          [fx * 0.94, -0.052, 0.034],
          [fx * 0.90, -0.032, 0.026],
        ],
        0.015,
        palette
      );
    }
    buildArticulatedArmoredFinger(
      fistGroup,
      [
        [-side * 0.034, -0.008, 0.010],
        [-side * 0.042, -0.030, 0.026],
        [-side * 0.026, -0.046, 0.036],
        [-side * 0.010, -0.042, 0.032],
      ],
      0.017,
      palette
    );
  }

  // --- F. SEAMLESS ATHLETIC LEGS, KNEE SHIELDS, SPLIT CALVES & ARMORED BOOTS (8ef9ba85) ---
  for (const side of [-1, 1] as const) {
    // Structural Inner Leg Frame (connects hip to ankle without dark black gaps)
    addOrientedLimb(
      root,
      [side * 0.118, 0.075, 0.004],
      [side * 0.168, -0.465, 0.016],
      [
        { t: 0, rx: 0.090, rz: 0.092, squareness: 1.20 },
        { t: 0.5, rx: 0.084, rz: 0.086, squareness: 1.22 },
        { t: 1, rx: 0.064, rz: 0.066, squareness: 1.18 },
      ],
      palette.innerHolo,
      36,
      18,
      'gunmetal'
    );

    // Muscular Sculpted Thigh Armor Shell (gold outer thigh matching Mark 85 reference)
    addOrientedLimb(
      root,
      [side * 0.122, 0.068, 0.008],
      [side * 0.166, -0.430, 0.022],
      [
        { t: 0, rx: 0.102, rz: 0.106, squareness: 1.28, frontPinch: 0.014 },
        { t: 0.34, rx: 0.108, rz: 0.114, squareness: 1.32, frontPinch: 0.024 },
        { t: 0.84, rx: 0.084, rz: 0.090, squareness: 1.28, frontPinch: 0.014 },
        { t: 1, rx: 0.072, rz: 0.078, squareness: 1.22 },
      ],
      palette.primaryHolo,
      44,
      24,
      'gold'
    );

    // Sweeping Outer Thigh Trim Panel
    const thighTrim = addPart(
      root,
      createContouredArmorPlate({
        width: 0.116,
        height: 0.320,
        thickness: 0.022,
        bendX: 0.026,
        bendY: 0.014,
        dome: 0.012,
        ridge: 0.008,
        taperTop: 1.12,
        taperBottom: 0.70,
        skewX: side * -0.012,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo,
      'red'
    );
    thighTrim.position.set(side * 0.214, -0.185, 0.022);
    thighTrim.rotation.y = side * Math.PI * 0.44;
    thighTrim.rotation.z = side * 0.08;
    registerExplodePart(handles, thighTrim, side * 0.16, 0, 0.04);

    // Articulated Mechanical Knee Hinge + Overlapping Diamond Knee Armor
    const kneeHinge = addPart(root, new THREE.CylinderGeometry(0.058, 0.058, 0.124, 24), palette.innerHolo, 'gunmetal');
    kneeHinge.rotation.z = Math.PI / 2;
    kneeHinge.position.set(side * 0.168, -0.465, 0.012);

    const knee = addPart(
      root,
      createContouredArmorPlate({
        width: 0.108,
        height: 0.140,
        thickness: 0.028,
        bendX: 0.026,
        bendY: 0.020,
        dome: 0.018,
        ridge: 0.014,
        taperTop: 0.88,
        taperBottom: 0.72,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo,
      'red'
    );
    knee.position.set(side * 0.168, -0.462, 0.084);
    registerExplodePart(handles, knee, side * 0.02, 0.02, 0.16);

    // Lower-Leg Inner Frame & Sculpted Shin/Calf Greave
    addOrientedLimb(
      root,
      [side * 0.168, -0.465, 0.014],
      [side * 0.188, -1.015, -0.008],
      [
        { t: 0, rx: 0.068, rz: 0.072, squareness: 1.18 },
        { t: 0.5, rx: 0.064, rz: 0.068, squareness: 1.20 },
        { t: 1, rx: 0.052, rz: 0.056, squareness: 1.18 },
      ],
      palette.innerHolo,
      36,
      18,
      'gunmetal'
    );

    addOrientedLimb(
      root,
      [side * 0.170, -0.495, 0.018],
      [side * 0.188, -0.960, -0.006],
      [
        { t: 0, rx: 0.082, rz: 0.088, squareness: 1.28, frontPinch: 0.016 },
        { t: 0.30, rx: 0.092, rz: 0.100, squareness: 1.32, frontPinch: 0.024, backPinch: 0.014 },
        { t: 0.76, rx: 0.068, rz: 0.076, squareness: 1.26, frontPinch: 0.016 },
        { t: 1, rx: 0.058, rz: 0.066, squareness: 1.24 },
      ],
      palette.primaryHolo,
      44,
      24,
      'red'
    );

    const shinCrest = addPart(
      root,
      createContouredArmorPlate({
        width: 0.076,
        height: 0.340,
        thickness: 0.022,
        bendX: 0.020,
        bendY: 0.010,
        dome: 0.010,
        ridge: 0.014,
        taperTop: 1.06,
        taperBottom: 0.62,
        cornerRoundness: 5.2,
      }),
      palette.detailHolo,
      'gold'
    );
    shinCrest.position.set(side * 0.179, -0.715, 0.092);
    shinCrest.rotation.x = 0.05;
    registerExplodePart(handles, shinCrest, side * 0.02, -0.02, 0.16);

    const calfPod = addPart(
      root,
      createContouredArmorPlate({
        width: 0.094,
        height: 0.210,
        thickness: 0.026,
        bendX: -0.022,
        bendY: -0.014,
        dome: -0.014,
        taperTop: 1.08,
        taperBottom: 0.72,
        cornerRoundness: 4.8,
      }),
      palette.detailHolo,
      'gunmetal'
    );
    calfPod.position.set(side * 0.180, -0.665, -0.076);
    registerExplodePart(handles, calfPod, side * 0.04, -0.02, -0.14);

    // Sculpted Ankle Bridge + Contoured Grounded Boot (proper size & silhouette!)
    addOrientedLimb(
      root,
      [side * 0.188, -0.955, -0.005],
      [side * 0.194, -1.080, 0.155],
      [
        { t: 0, rx: 0.074, rz: 0.082, squareness: 1.28 },
        { t: 0.55, rx: 0.082, rz: 0.062, squareness: 1.32 },
        { t: 1, rx: 0.070, rz: 0.048, squareness: 1.28 },
      ],
      palette.primaryHolo,
      36,
      16,
      'red'
    );

    const heelCup = addPart(
      root,
      createLoftedArmorGeometry(
        [
          { y: -0.048, rx: 0.072, rz: 0.092, squareness: 1.30 },
          { y: 0.0, rx: 0.074, rz: 0.096, squareness: 1.32 },
          { y: 0.048, rx: 0.064, rz: 0.080, squareness: 1.26 },
        ],
        32,
        12
      ),
      palette.primaryHolo,
      'red'
    );
    heelCup.position.set(side * 0.192, -1.058, -0.010);

    const toeArmor = addPart(
      root,
      createContouredArmorPlate({
        width: 0.136,
        height: 0.126,
        thickness: 0.032,
        bendX: 0.028,
        bendY: 0.020,
        dome: 0.016,
        ridge: 0.012,
        taperTop: 0.92,
        taperBottom: 0.74,
        cornerRoundness: 4.8,
      }),
      palette.detailHolo,
      'gold'
    );
    toeArmor.rotation.x = -Math.PI * 0.34;
    toeArmor.position.set(side * 0.194, -1.056, 0.140);
  }

  return root;
}

/**
 * 2. Mark 45/85 Repulsor Gauntlet Monochrome Blue Hologram ("Hand")
 *    - Matches images__4__936913d4.jpeg & b41eb497:
 *      protruding sculpted forearm armor cuffs, flush circular Repulsor emitter,
 *      naturally fanned & contoured 5 articulated armored fingers!
 */
export function buildMark85HandGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  // Inner Frame Forearm
  addOrientedLimb(
    root,
    [0, -0.98, -0.035],
    [0, -0.31, -0.01],
    [
      { t: 0, rx: 0.175, rz: 0.130, squareness: 1.24 },
      { t: 0.5, rx: 0.186, rz: 0.136, squareness: 1.26 },
      { t: 1, rx: 0.145, rz: 0.106, squareness: 1.22 },
    ],
    palette.innerHolo,
    40,
    18
  );

  // Outer Sculpted Forearm Gauntlet
  addOrientedLimb(
    root,
    [0, -0.95, -0.035],
    [0, -0.35, -0.01],
    [
      { t: 0, rx: 0.198, rz: 0.144, squareness: 1.32, frontPinch: 0.020 },
      { t: 0.32, rx: 0.214, rz: 0.154, squareness: 1.36, frontPinch: 0.026 },
      { t: 0.78, rx: 0.184, rz: 0.132, squareness: 1.34, frontPinch: 0.020 },
      { t: 1, rx: 0.160, rz: 0.114, squareness: 1.28 },
    ],
    palette.primaryHolo,
    50,
    26
  );

  // Layered Front & Dorsal Forearm Armor Cuffs (positioned proudly outside forearm radius!)
  for (const [cy, cw, ch, czFront, czBack] of [
    [-0.78, 0.30, 0.14, 0.156, -0.174],
    [-0.56, 0.31, 0.15, 0.158, -0.176],
    [-0.37, 0.25, 0.11, 0.126, -0.140],
  ] as const) {
    const cuff = addPart(
      root,
      createContouredArmorPlate({
        width: cw,
        height: ch,
        thickness: 0.032,
        bendX: 0.068,
        bendY: 0.014,
        dome: 0.018,
        ridge: 0.010,
        taperTop: 0.94,
        taperBottom: 1.06,
        cornerRoundness: 4.8,
      }),
      palette.detailHolo
    );
    cuff.position.set(0, cy, czFront);
    registerExplodePart(handles, cuff, 0, 0, 0.16);

    const dorsalCuff = addPart(
      root,
      createContouredArmorPlate({
        width: cw * 0.92,
        height: ch * 1.05,
        thickness: 0.030,
        bendX: -0.064,
        bendY: -0.012,
        dome: -0.016,
        ridge: -0.012,
        taperTop: 0.94,
        taperBottom: 1.04,
        cornerRoundness: 4.8,
      }),
      palette.detailHolo
    );
    dorsalCuff.position.set(0, cy, czBack);
    registerExplodePart(handles, dorsalCuff, 0, 0, -0.16);
  }

  // Sculpted Palm + Dorsal Hand Shield
  const palm = addPart(
    root,
    createLoftedArmorGeometry(
      [
        { y: -0.35, rx: 0.162, rz: 0.102, squareness: 1.30 },
        { y: -0.18, rx: 0.228, rz: 0.098, squareness: 1.36, frontPinch: 0.010 },
        { y: 0.02, rx: 0.236, rz: 0.092, squareness: 1.38, frontPinch: 0.008 },
        { y: 0.140, rx: 0.208, rz: 0.080, squareness: 1.34 },
      ],
      48,
      22
    ),
    palette.primaryHolo
  );
  palm.position.set(0, 0, -0.004);

  const dorsalHandShield = addPart(
    root,
    createContouredArmorPlate({
      width: 0.37,
      height: 0.34,
      thickness: 0.036,
      bendX: -0.048,
      bendY: -0.020,
      dome: -0.022,
      taperTop: 1.04,
      taperBottom: 0.84,
      cornerRoundness: 4.8,
    }),
    palette.detailHolo
  );
  dorsalHandShield.position.set(0, -0.08, -0.094);
  registerExplodePart(handles, dorsalHandShield, 0, 0, -0.18);

  const knuckleBar = addPart(
    root,
    createContouredArmorPlate({
      width: 0.42,
      height: 0.098,
      thickness: 0.034,
      bendX: 0.052,
      bendY: 0.016,
      dome: 0.018,
      ridge: 0.008,
      taperTop: 0.94,
      taperBottom: 1.04,
      cornerRoundness: 5.0,
    }),
    palette.detailHolo
  );
  knuckleBar.position.set(0, 0.105, 0.072);
  registerExplodePart(handles, knuckleBar, 0, 0.08, 0.14);

  // Recessed Circular Palm Repulsor Housing + Glowing Core (proudly flush at z=0.092..0.115)
  const bezelProfile = [
    new THREE.Vector2(0.052, 0.0),
    new THREE.Vector2(0.136, 0.0),
    new THREE.Vector2(0.144, 0.014),
    new THREE.Vector2(0.120, 0.032),
    new THREE.Vector2(0.088, 0.032),
    new THREE.Vector2(0.074, 0.018),
    new THREE.Vector2(0.052, 0.018),
  ];
  const palmBezel = addPart(root, new THREE.LatheGeometry(bezelProfile, 48), palette.detailHolo);
  palmBezel.rotation.x = Math.PI / 2;
  palmBezel.position.set(0, -0.105, 0.088);
  registerExplodePart(handles, palmBezel, 0, 0, 0.22);

  const emitterCore = addPart(root, new THREE.CylinderGeometry(0.070, 0.070, 0.016, 36), palette.reactorCore);
  emitterCore.rotation.x = Math.PI / 2;
  emitterCore.position.set(0, -0.105, 0.112);
  registerExplodePart(handles, emitterCore, 0, 0, 0.12);
  addGlowHalo(root, palette, 0, -0.105, 0.140, 0.44);

  // Internal Forearm Capacitor Conduits & Palm Energy Prism (revealed inside gauntlet dive)
  const palmInnerPrism = addPart(root, new THREE.OctahedronGeometry(0.056, 1), palette.reactorCore);
  palmInnerPrism.position.set(0, -0.105, 0.02);
  handles.holoReticles.push(palmInnerPrism);

  for (const cSide of [-1, 1] as const) {
    const forearmConduit = addPart(root, new THREE.CylinderGeometry(0.018, 0.022, 0.66, 14), palette.coilHolo);
    forearmConduit.position.set(cSide * 0.068, -0.54, 0.01);
  }

  const emitterRing = addPart(root, new THREE.TorusGeometry(0.088, 0.008, 12, 36), palette.reactorCore);
  emitterRing.position.set(0, -0.105, 0.115);
  registerExplodePart(handles, emitterRing, 0, 0, 0.28);
  handles.reactorRings.push(palmBezel);

  // Five Naturally Fanned & Gently Cupped Repulsor Fingers (matching images__4__936913d4!)
  const fingers: Array<{ pts: Array<[number, number, number]>; w: number }> = [
    // Thumb angled strongly outward & forward
    {
      pts: [
        [-0.20, -0.20, 0.025],
        [-0.35, -0.07, 0.068],
        [-0.47, 0.07, 0.125],
        [-0.55, 0.19, 0.182],
      ],
      w: 0.102,
    },
    // Index finger fanned left & curved gently forward
    {
      pts: [
        [-0.175, 0.095, 0.010],
        [-0.220, 0.310, 0.044],
        [-0.258, 0.500, 0.095],
        [-0.285, 0.655, 0.152],
      ],
      w: 0.086,
    },
    // Middle finger tall & slightly cupped
    {
      pts: [
        [-0.055, 0.115, 0.010],
        [-0.068, 0.350, 0.042],
        [-0.075, 0.570, 0.092],
        [-0.078, 0.755, 0.150],
      ],
      w: 0.092,
    },
    // Ring finger fanned right & gently curved
    {
      pts: [
        [0.068, 0.105, 0.010],
        [0.105, 0.320, 0.044],
        [0.142, 0.520, 0.098],
        [0.172, 0.685, 0.156],
      ],
      w: 0.084,
    },
    // Pinky finger splayed outward
    {
      pts: [
        [0.185, 0.055, 0.010],
        [0.252, 0.225, 0.052],
        [0.312, 0.380, 0.108],
        [0.362, 0.505, 0.168],
      ],
      w: 0.074,
    },
  ];

  for (const finger of fingers) {
    buildArticulatedArmoredFinger(root, finger.pts, finger.w, palette);
  }

  return root;
}

/**
 * 3. Mark 45 Dynamic Flight Thruster Boots Monochrome Blue Hologram ("Schuhe")
 *    - Seamless thigh-knee-shin-calf-boot anatomy in flying thruster pose (5451ae08)
 *      with NO black thigh bucket and NO protruding sole slab!
 */
export function buildMark85BootsGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  const buildSingleBoot = (
    ox: number,
    oy: number,
    oz: number,
    rotX: number,
    rotY: number,
    rotZ: number,
    side: -1 | 1
  ) => {
    const boot = new THREE.Group();
    boot.position.set(ox, oy, oz);
    boot.rotation.set(rotX, rotY, rotZ);
    root.add(boot);

    // 1. Lower-Thigh Sculpted Armor Sleeve + Smooth Beveled Collar + Swept Lateral Thigh Wing (8ef9ba85)
    addOrientedLimb(
      boot,
      [0, 0.91, -0.02],
      [0, 0.59, -0.01],
      [
        { t: 0, rx: 0.056, rz: 0.058, squareness: 1.15 },
        { t: 0.05, rx: 0.142, rz: 0.148, squareness: 1.24 },
        { t: 0.16, rx: 0.172, rz: 0.178, squareness: 1.30, frontPinch: 0.022 },
        { t: 0.62, rx: 0.154, rz: 0.160, squareness: 1.28, frontPinch: 0.018 },
        { t: 1, rx: 0.128, rz: 0.134, squareness: 1.22 },
      ],
      palette.primaryHolo,
      44,
      22
    );

    const thighRimCap = addPart(boot, new THREE.CylinderGeometry(0.068, 0.068, 0.024, 32), palette.innerHolo);
    thighRimCap.position.set(0, 0.902, -0.02);

    const lateralThighWing = addPart(
      boot,
      createContouredArmorPlate({
        width: 0.114,
        height: 0.255,
        thickness: 0.026,
        bendX: 0.026,
        bendY: 0.014,
        dome: 0.014,
        ridge: 0.010,
        taperTop: 1.12,
        taperBottom: 0.68,
        skewX: side * -0.014,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo
    );
    lateralThighWing.position.set(side * 0.156, 0.74, 0.018);
    lateralThighWing.rotation.y = side * Math.PI * 0.44;
    lateralThighWing.rotation.z = side * 0.06;
    registerExplodePart(handles, lateralThighWing, side * 0.18, 0.04, 0.02);

    // 2. Articulated 3-Piece Knee System + Lateral Patella Wings + Rear Popliteal Hydraulics
    const kneeHinge = addPart(boot, new THREE.CylinderGeometry(0.112, 0.112, 0.232, 28), palette.innerHolo);
    kneeHinge.rotation.z = Math.PI / 2;
    kneeHinge.position.set(0, 0.580, -0.012);

    const kneePin = addPart(boot, new THREE.CylinderGeometry(0.056, 0.056, 0.248, 24), palette.chromeHolo);
    kneePin.rotation.z = Math.PI / 2;
    kneePin.position.set(0, 0.580, -0.012);

    const kneeCrest = addPart(
      boot,
      createContouredArmorPlate({
        width: 0.194,
        height: 0.255,
        thickness: 0.044,
        bendX: 0.052,
        bendY: 0.028,
        dome: 0.028,
        ridge: 0.026,
        taperTop: 0.82,
        taperBottom: 0.68,
        cornerRoundness: 5.2,
      }),
      palette.detailHolo
    );
    kneeCrest.position.set(0, 0.592, 0.144);
    registerExplodePart(handles, kneeCrest, 0, 0.04, 0.22);

    for (const pSide of [-1, 1] as const) {
      const patellaWing = addPart(
        boot,
        createContouredArmorPlate({
          width: 0.092,
          height: 0.180,
          thickness: 0.026,
          bendX: 0.024,
          bendY: 0.016,
          dome: 0.014,
          taperTop: 0.88,
          taperBottom: 0.72,
          cornerRoundness: 5.0,
        }),
        palette.primaryHolo
      );
      patellaWing.position.set(pSide * 0.120, 0.580, 0.062);
      patellaWing.rotation.y = pSide * 0.90;
      registerExplodePart(handles, patellaWing, pSide * 0.14, 0.02, 0.08);

      // Rear Upper Knee Hydraulic Piston Rods (8ef9ba85 back view)
      const kneeRod = addPart(boot, new THREE.CylinderGeometry(0.016, 0.016, 0.16, 16), palette.chromeHolo);
      kneeRod.position.set(pSide * 0.044, 0.578, -0.120);
      kneeRod.rotation.x = 0.12;
    }

    // 3. Faceted Mark 45 Shin Greave, Chevron Collar, Dorsal Blade & Dual Lateral Shin Strakes
    addOrientedLimb(
      boot,
      [0, 0.56, -0.02],
      [0, -0.11, -0.01],
      [
        { t: 0, rx: 0.122, rz: 0.126, squareness: 1.20 },
        { t: 0.5, rx: 0.116, rz: 0.122, squareness: 1.22 },
        { t: 1, rx: 0.090, rz: 0.096, squareness: 1.18 },
      ],
      palette.innerHolo,
      36,
      18
    );

    addOrientedLimb(
      boot,
      [0, 0.55, -0.015],
      [0, -0.080, -0.008],
      [
        { t: 0, rx: 0.150, rz: 0.158, squareness: 1.28, frontPinch: 0.028 },
        { t: 0.30, rx: 0.164, rz: 0.174, squareness: 1.34, frontPinch: 0.038, backPinch: 0.022 },
        { t: 0.76, rx: 0.124, rz: 0.136, squareness: 1.28, frontPinch: 0.026 },
        { t: 1, rx: 0.104, rz: 0.114, squareness: 1.24 },
      ],
      palette.primaryHolo,
      52,
      28
    );

    const upperShinCollar = addPart(
      boot,
      createContouredArmorPlate({
        width: 0.218,
        height: 0.076,
        thickness: 0.028,
        bendX: 0.056,
        bendY: 0.012,
        dome: 0.016,
        ridge: 0.014,
        taperTop: 0.92,
        taperBottom: 1.06,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo
    );
    upperShinCollar.position.set(0, 0.452, 0.138);
    upperShinCollar.rotation.x = 0.06;
    registerExplodePart(handles, upperShinCollar, 0, 0.02, 0.16);

    const shinBlade = addPart(
      boot,
      createContouredArmorPlate({
        width: 0.124,
        height: 0.50,
        thickness: 0.036,
        bendX: 0.034,
        bendY: 0.016,
        dome: 0.016,
        ridge: 0.026,
        taperTop: 1.12,
        taperBottom: 0.58,
        cornerRoundness: 5.2,
      }),
      palette.detailHolo
    );
    shinBlade.position.set(0, 0.222, 0.160);
    registerExplodePart(handles, shinBlade, 0, 0, 0.22);

    // Sweeping Diagonal Lateral Shin Strakes (iconic Mark 45 contour accents!)
    for (const sSide of [-1, 1] as const) {
      const lateralStrake = addPart(
        boot,
        createContouredArmorPlate({
          width: 0.046,
          height: 0.37,
          thickness: 0.020,
          bendX: 0.014,
          bendY: 0.008,
          dome: 0.008,
          ridge: 0.008,
          taperTop: 1.08,
          taperBottom: 0.56,
          skewX: sSide * 0.018,
          cornerRoundness: 5.2,
        }),
        palette.detailHolo
      );
      lateralStrake.position.set(sSide * 0.132, 0.22, 0.054);
      lateralStrake.rotation.y = sSide * 1.12;
      lateralStrake.rotation.x = 0.24;
      registerExplodePart(handles, lateralStrake, sSide * 0.16, 0, 0.04);
    }

    // 4. Rear Split Calf Airbrakes & Dual Achilles Hydraulic Pistons (8ef9ba85 back view)
    for (const cSide of [-1, 1] as const) {
      const calfPod = addPart(
        boot,
        createContouredArmorPlate({
          width: 0.104,
          height: 0.30,
          thickness: 0.034,
          bendX: -0.024,
          bendY: -0.018,
          dome: -0.016,
          ridge: -0.010,
          taperTop: 1.08,
          taperBottom: 0.70,
          cornerRoundness: 4.8,
        }),
        palette.primaryHolo
      );
      calfPod.position.set(cSide * 0.068, 0.29, -0.148);
      calfPod.rotation.y = cSide * -0.26;
      registerExplodePart(handles, calfPod, cSide * 0.10, 0, -0.16);

      const calfTrim = addPart(
        boot,
        createContouredArmorPlate({
          width: 0.050,
          height: 0.22,
          thickness: 0.020,
          bendX: -0.014,
          dome: -0.010,
          taperTop: 1.04,
          taperBottom: 0.68,
          cornerRoundness: 5.2,
        }),
        palette.detailHolo
      );
      calfTrim.position.set(cSide * 0.074, 0.30, -0.174);
      calfTrim.rotation.y = cSide * -0.26;
      registerExplodePart(handles, calfTrim, cSide * 0.12, 0, -0.22);

      // Dual Achilles Damper Sleeves + Chrome Actuator Rods
      const damperSleeve = addPart(boot, new THREE.CylinderGeometry(0.020, 0.018, 0.15, 18), palette.innerHolo);
      damperSleeve.position.set(cSide * 0.042, 0.09, -0.138);
      damperSleeve.rotation.x = -0.08;

      const pistonRod = addPart(boot, new THREE.CylinderGeometry(0.011, 0.011, 0.21, 16), palette.chromeHolo);
      pistonRod.position.set(cSide * 0.036, -0.07, -0.126);
      pistonRod.rotation.x = -0.08;

      // Bilateral Ankle Stabilizer Fins
      const ankleFin = addPart(
        boot,
        createSmoothSplinePlate(
          [
            [0, 0.125],
            [cSide * 0.112, 0.032],
            [cSide * 0.092, -0.135],
            [0, -0.125],
          ],
          0.018,
          0.007,
          0.006
        ),
        palette.detailHolo
      );
      ankleFin.position.set(cSide * 0.114, -0.045, -0.024);
      ankleFin.rotation.y = cSide * -0.24;
      registerExplodePart(handles, ankleFin, cSide * 0.14, -0.02, 0);
    }

    // 5. Articulated Multi-Segment Foot: Ankle Collar + 3 Overlapping Instep Scales + Split Toe Box + Heel Spur
    const ankleCollar = addPart(
      boot,
      createContouredArmorPlate({
        width: 0.216,
        height: 0.092,
        thickness: 0.030,
        bendX: 0.058,
        bendY: 0.014,
        dome: 0.018,
        ridge: 0.014,
        taperTop: 0.96,
        taperBottom: 1.06,
        cornerRoundness: 4.8,
      }),
      palette.detailHolo
    );
    ankleCollar.position.set(0, -0.048, 0.106);
    ankleCollar.rotation.x = -0.44;
    registerExplodePart(handles, ankleCollar, 0, 0.05, 0.14);

    // Slimmer Inner Foot Bridge Core tucked UNDER the overlapping armor scales
    addOrientedLimb(
      boot,
      [0, -0.092, -0.025],
      [0, -0.268, 0.265],
      [
        { t: 0, rx: 0.098, rz: 0.068, squareness: 1.28 },
        { t: 0.55, rx: 0.090, rz: 0.056, squareness: 1.32 },
        { t: 1, rx: 0.074, rz: 0.044, squareness: 1.26 },
      ],
      palette.innerHolo,
      36,
      16
    );

    // 3 Overlapping Articulated Instep Armor Scales sitting PROUDLY on dorsal foot bridge
    const instepScales: Array<{ y: number; z: number; rx: number; w: number; h: number; mat: THREE.Material }> = [
      { y: -0.092, z: 0.128, rx: -0.68, w: 0.210, h: 0.102, mat: palette.primaryHolo },
      { y: -0.140, z: 0.184, rx: -0.84, w: 0.200, h: 0.098, mat: palette.detailHolo },
      { y: -0.188, z: 0.238, rx: -0.98, w: 0.190, h: 0.094, mat: palette.primaryHolo },
    ];
    for (const sc of instepScales) {
      const scalePlate = addPart(
        boot,
        createContouredArmorPlate({
          width: sc.w,
          height: sc.h,
          thickness: 0.028,
          bendX: 0.050,
          bendY: 0.014,
          dome: 0.018,
          ridge: 0.016,
          taperTop: 0.94,
          taperBottom: 1.06,
          cornerRoundness: 4.8,
        }),
        sc.mat
      );
      scalePlate.position.set(0, sc.y, sc.z);
      scalePlate.rotation.x = sc.rx;
      registerExplodePart(handles, scalePlate, 0, 0.09, 0.12);
    }

    // Sculpted Heel Cup + Rear Heel Spur Blade
    const heelCup = addPart(
      boot,
      createLoftedArmorGeometry(
        [
          { y: -0.058, rx: 0.104, rz: 0.130, squareness: 1.32 },
          { y: 0.0, rx: 0.110, rz: 0.138, squareness: 1.34 },
          { y: 0.058, rx: 0.094, rz: 0.116, squareness: 1.28 },
        ],
        36,
        14
      ),
      palette.primaryHolo
    );
    heelCup.position.set(0, -0.236, -0.036);

    const heelSpur = addPart(
      boot,
      createContouredArmorPlate({
        width: 0.108,
        height: 0.092,
        thickness: 0.026,
        bendX: -0.024,
        bendY: -0.012,
        dome: -0.010,
        ridge: -0.012,
        taperTop: 0.78,
        taperBottom: 1.06,
        cornerRoundness: 5.0,
      }),
      palette.detailHolo
    );
    heelSpur.position.set(0, -0.242, -0.142);

    // Chamfered Split-Seam Mark 45 Toe Box
    const toeBase = addPart(
      boot,
      createContouredArmorPlate({
        width: 0.194,
        height: 0.156,
        thickness: 0.042,
        bendX: 0.048,
        bendY: 0.026,
        dome: 0.024,
        ridge: 0.012,
        taperTop: 0.94,
        taperBottom: 0.78,
        cornerRoundness: 4.8,
      }),
      palette.primaryHolo
    );
    toeBase.rotation.x = -Math.PI * 0.39;
    toeBase.position.set(0, -0.240, 0.280);

    for (const tSide of [-1, 1] as const) {
      const toePanel = addPart(
        boot,
        createContouredArmorPlate({
          width: 0.074,
          height: 0.114,
          thickness: 0.018,
          bendX: 0.016,
          bendY: 0.014,
          dome: 0.009,
          ridge: 0.006,
          taperTop: 0.92,
          taperBottom: 0.72,
          skewX: tSide * -0.006,
          cornerRoundness: 5.0,
        }),
        palette.detailHolo
      );
      toePanel.rotation.x = -Math.PI * 0.39;
      toePanel.rotation.y = tSide * 0.08;
      toePanel.position.set(tSide * 0.042, -0.232, 0.286);
    }

    // Contoured Sole Plate & Dual Recessed Machined Jet Thrusters
    const solePad = addPart(
      boot,
      createLoftedArmorGeometry(
        [
          { y: -0.018, rx: 0.098, rz: 0.234, squareness: 1.38 },
          { y: 0.018, rx: 0.106, rz: 0.242, squareness: 1.38 },
        ],
        38,
        6
      ),
      palette.innerHolo
    );
    solePad.position.set(0, -0.304, 0.098);

    const nozzleBellProfile = [
      new THREE.Vector2(0.056, 0),
      new THREE.Vector2(0.076, 0.016),
      new THREE.Vector2(0.064, 0.036),
      new THREE.Vector2(0.0, 0.036),
    ];
    const bellGeo = new THREE.LatheGeometry(nozzleBellProfile, 36);
    for (const tz of [-0.015, 0.185]) {
      const bell = addPart(boot, bellGeo, palette.chromeHolo);
      bell.rotation.x = Math.PI;
      bell.position.set(0, -0.314, tz);

      const coreDisk = addPart(
        boot,
        new THREE.CylinderGeometry(0.046, 0.046, 0.012, 28),
        palette.chromeHolo
      );
      coreDisk.position.set(0, -0.338, tz);
      handles.reactorRings.push(bell);
    }

    // Internal Flight Turbine Shaft & Thrust Chamber Core (revealed inside boot dive)
    const innerTurbineShaft = addPart(
      boot,
      new THREE.CylinderGeometry(0.026, 0.032, 0.56, 18),
      palette.reactorCore
    );
    innerTurbineShaft.position.set(0, 0.18, -0.01);

    for (let tr = 0; tr < 3; tr++) {
      const turbineRing = addPart(
        boot,
        new THREE.TorusGeometry(0.068 - tr * 0.008, 0.009, 10, 24),
        palette.coilHolo
      );
      turbineRing.rotation.x = Math.PI / 2;
      turbineRing.position.set(0, 0.34 - tr * 0.18, -0.01);
      handles.reactorRings.push(turbineRing);
    }
  };

  // SH Figuarts Mark 45 Iconic Flying Pose (5451ae08)
  buildSingleBoot(-0.27, 0.12, 0.06, 0.08, 0.14, 0.04, -1);
  buildSingleBoot(0.29, 0.24, -0.18, 0.64, -0.16, -0.06, 1);

  return root;
}

/**
 * 4. Arc Reactor Monochrome Blue Hologram ("Arc Reactor")
 */
export function buildMark85ArcReactorGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  const standGroup = new THREE.Group();
  standGroup.position.set(0, -0.92, -0.02);
  root.add(standGroup);

  const basePlateProfile = [
    new THREE.Vector2(0.16, 0.0),
    new THREE.Vector2(0.62, 0.0),
    new THREE.Vector2(0.61, 0.024),
    new THREE.Vector2(0.53, 0.026),
    new THREE.Vector2(0.51, 0.014),
    new THREE.Vector2(0.43, 0.014),
    new THREE.Vector2(0.41, 0.030),
    new THREE.Vector2(0.32, 0.030),
    new THREE.Vector2(0.28, 0.016),
    new THREE.Vector2(0.16, 0.016),
  ];
  addPart(standGroup, new THREE.LatheGeometry(basePlateProfile, 60), palette.primaryHolo);

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const dx = Math.sin(ang);
    const dz = Math.cos(ang);
    addPart(
      standGroup,
      createSculptedSpineLimbGeometry(
        [
          [dx * 0.14, 0.07, dz * 0.14],
          [dx * 0.42, 0.04, dz * 0.42],
          [dx * 0.66, 0.022, dz * 0.66],
        ],
        (t) => ({ rx: 0.034 * (1 - 0.2 * t), rz: 0.022 }),
        18,
        18
      ),
      palette.detailHolo
    );
  }

  const colProfile = [
    new THREE.Vector2(0, 0.01),
    new THREE.Vector2(0.15, 0.01),
    new THREE.Vector2(0.115, 0.09),
    new THREE.Vector2(0.088, 0.24),
    new THREE.Vector2(0.106, 0.35),
    new THREE.Vector2(0, 0.37),
  ];
  addPart(standGroup, new THREE.LatheGeometry(colProfile, 36), palette.detailHolo);

  const pivotHub = addPart(standGroup, new THREE.CapsuleGeometry(0.068, 0.22, 12, 24), palette.primaryHolo);
  pivotHub.rotation.z = Math.PI / 2;
  pivotHub.position.set(0, 0.37, -0.02);

  for (const side of [-1, 1] as const) {
    addPart(
      standGroup,
      createSculptedSpineLimbGeometry(
        [
          [side * 0.10, 0.37, -0.02],
          [side * 0.56, 0.42, -0.02],
          [side * 0.72, 0.64, -0.01],
          [side * 0.71, 0.92, 0.00],
        ],
        (t) => ({ rx: 0.034 - 0.005 * t, rz: 0.040 - 0.005 * t }),
        26,
        20
      ),
      palette.detailHolo
    );

    const trunnion = addPart(standGroup, new THREE.CylinderGeometry(0.048, 0.048, 0.06, 28), palette.primaryHolo);
    trunnion.rotation.z = Math.PI / 2;
    trunnion.position.set(side * 0.695, 0.92, 0.00);
  }

  const reactorHead = new THREE.Group();
  reactorHead.position.set(0, 0.0, 0.0);
  reactorHead.rotation.x = -0.44;
  root.add(reactorHead);

  const drumProfile = [
    new THREE.Vector2(0.42, -0.092),
    new THREE.Vector2(0.65, -0.092),
    new THREE.Vector2(0.69, -0.062),
    new THREE.Vector2(0.69, 0.068),
    new THREE.Vector2(0.65, 0.098),
    new THREE.Vector2(0.56, 0.098),
    new THREE.Vector2(0.50, 0.052),
    new THREE.Vector2(0.42, 0.052),
    new THREE.Vector2(0.42, -0.092),
  ];
  const housingDrum = addPart(reactorHead, new THREE.LatheGeometry(drumProfile, 64), palette.primaryHolo);
  housingDrum.rotation.x = Math.PI / 2;

  const rearDomeProfile = [
    new THREE.Vector2(0, -0.19),
    new THREE.Vector2(0.36, -0.175),
    new THREE.Vector2(0.56, -0.11),
    new THREE.Vector2(0.59, -0.088),
    new THREE.Vector2(0, -0.088),
  ];
  const rearDome = addPart(reactorHead, new THREE.LatheGeometry(rearDomeProfile, 48), palette.primaryHolo);
  rearDome.rotation.x = Math.PI / 2;

  // Rear cooling ring fin on back dome (detailed 360° back silhouette!)
  const rearCapRing = addPart(reactorHead, new THREE.TorusGeometry(0.28, 0.024, 16, 48), palette.detailHolo);
  rearCapRing.position.z = -0.155;
  const rearCapCenter = addPart(reactorHead, new THREE.CylinderGeometry(0.14, 0.14, 0.025, 32), palette.detailHolo);
  rearCapCenter.rotation.x = Math.PI / 2;
  rearCapCenter.position.z = -0.185;

  const mainTorus = addPart(reactorHead, new THREE.TorusGeometry(0.505, 0.082, 32, 72), palette.detailHolo);
  mainTorus.position.z = 0.042;

  const plasmaGlowRing = addPart(reactorHead, new THREE.TorusGeometry(0.485, 0.022, 16, 64), palette.reactorCore);
  plasmaGlowRing.position.z = 0.066;

  for (let c = 0; c < 10; c++) {
    const ang = (c / 10) * Math.PI * 2;
    const coilWrap = new THREE.Group();
    coilWrap.rotation.z = ang;
    coilWrap.position.z = 0.044;

    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.405, 0, -0.052),
      new THREE.Vector3(0.422, 0, 0.064),
      new THREE.Vector3(0.510, 0, 0.102),
      new THREE.Vector3(0.602, 0, 0.068),
      new THREE.Vector3(0.620, 0, -0.052),
    ]);
    const archGeo = new THREE.TubeGeometry(archCurve, 26, 0.047, 18, false);
    archGeo.scale(1.0, 1.32, 1.0);
    addPart(coilWrap, archGeo, palette.coilHolo);

    for (const rFrac of [0.24, 0.37, 0.50, 0.63, 0.76]) {
      const p = archCurve.getPointAt(rFrac);
      const tVec = archCurve.getTangentAt(rFrac);
      const wireRib = addPart(coilWrap, new THREE.CapsuleGeometry(0.050, 0.038, 6, 14), palette.detailHolo);
      wireRib.position.copy(p);
      wireRib.scale.set(1.0, 1.28, 0.24);
      wireRib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tVec);
    }

    reactorHead.add(coilWrap);
    registerExplodePart(handles, coilWrap, Math.cos(ang) * 0.16, Math.sin(ang) * 0.16, 0.06);
  }

  const statorProfile = [
    new THREE.Vector2(0.30, -0.02),
    new THREE.Vector2(0.39, -0.02),
    new THREE.Vector2(0.40, 0.015),
    new THREE.Vector2(0.35, 0.028),
    new THREE.Vector2(0.30, 0.020),
  ];
  const statorCollar = addPart(reactorHead, new THREE.LatheGeometry(statorProfile, 48), palette.innerHolo);
  statorCollar.rotation.x = Math.PI / 2;
  statorCollar.position.z = 0.076;
  registerExplodePart(handles, statorCollar, 0, 0, 0.12);

  const turbineGroup = new THREE.Group();
  turbineGroup.position.z = 0.078;
  reactorHead.add(turbineGroup);

  const vaneGeo = new THREE.CapsuleGeometry(0.010, 0.072, 6, 12);
  for (let v = 0; v < 18; v++) {
    const va = (v / 18) * Math.PI * 2;
    const vane = addPart(turbineGroup, vaneGeo, palette.detailHolo);
    vane.position.set(Math.cos(va) * 0.31, Math.sin(va) * 0.31, 0);
    vane.rotation.z = va - Math.PI / 2;
    vane.rotation.y = 0.35;
  }
  handles.reactorRings.push(turbineGroup);
  registerExplodePart(handles, turbineGroup, 0, 0, 0.24);

  for (let b = 0; b < 3; b++) {
    const ba = (b / 3) * Math.PI * 2 + Math.PI / 2;
    const bx = Math.cos(ba);
    const by = Math.sin(ba);
    const strut = addPart(
      reactorHead,
      createSculptedSpineLimbGeometry(
        [
          [bx * 0.22, by * 0.22, 0.098],
          [bx * 0.31, by * 0.31, 0.104],
          [bx * 0.39, by * 0.39, 0.090],
        ],
        (t) => ({ rx: 0.022 + 0.008 * Math.sin(t * Math.PI), rz: 0.014 }),
        14,
        16
      ),
      palette.detailHolo
    );
    registerExplodePart(handles, strut, bx * 0.08, by * 0.08, 0.34);

    const boltCap = addPart(
      reactorHead,
      new THREE.CylinderGeometry(0.024, 0.024, 0.022, 24),
      palette.reactorCore
    );
    boltCap.rotation.x = Math.PI / 2;
    boltCap.position.set(bx * 0.325, by * 0.325, 0.110);
    registerExplodePart(handles, boltCap, bx * 0.08, by * 0.08, 0.42);
  }

  const innerBezelRing = addPart(
    reactorHead,
    new THREE.TorusGeometry(0.245, 0.016, 16, 56),
    palette.reactorCore
  );
  innerBezelRing.position.z = 0.096;
  registerExplodePart(handles, innerBezelRing, 0, 0, 0.36);

  const recessedCoreBacking = addPart(
    reactorHead,
    new THREE.CylinderGeometry(0.235, 0.235, 0.022, 48),
    palette.innerHolo
  );
  recessedCoreBacking.rotation.x = Math.PI / 2;
  recessedCoreBacking.position.z = 0.076;

  for (let t = 0; t < 3; t++) {
    const ta = (t / 3) * Math.PI * 2 + Math.PI / 6;
    const bar = addPart(
      reactorHead,
      createSmoothSplinePlate(
        [
          [-0.148, 0.022],
          [0.148, 0.022],
          [0.098, -0.022],
          [-0.098, -0.022],
        ],
        0.020,
        0.007,
        0.006
      ),
      palette.detailHolo
    );
    bar.position.set(Math.cos(ta) * 0.144, Math.sin(ta) * 0.144, 0.096);
    bar.rotation.z = ta - Math.PI / 2;
    registerExplodePart(handles, bar, Math.cos(ta) * 0.06, Math.sin(ta) * 0.06, 0.38);
  }

  const triCoreGeo = new THREE.ExtrudeGeometry(createInvertedTriangleShape(0.118), {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 4,
    curveSegments: 24,
  });
  triCoreGeo.center();
  const triCore = addPart(reactorHead, triCoreGeo, palette.reactorCore);
  triCore.position.z = 0.098;
  registerExplodePart(handles, triCore, 0, 0, 0.48);
  addGlowHalo(reactorHead, palette, 0, 0, 0.135, 0.56);

  return root;
}

export interface StarkHoloPedestalHandles {
  group: THREE.Group;
  outerSegRing: THREE.Group;
  innerTickRing: THREE.Group;
  schematicBadge: THREE.Group;
  pulseRing: THREE.Mesh;
}

function createPedestalDialTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Soft radial cyan pool in center
  const glow = ctx.createRadialGradient(c, c, 8, c, c, c * 0.96);
  glow.addColorStop(0, 'rgba(125, 211, 252, 0.34)');
  glow.addColorStop(0.32, 'rgba(14, 165, 233, 0.16)');
  glow.addColorStop(0.72, 'rgba(2, 132, 199, 0.05)');
  glow.addColorStop(1, 'rgba(2, 132, 199, 0.0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.98, 0, Math.PI * 2);
  ctx.fill();

  // Concentric fine rings
  const ringRadii = [0.28, 0.44, 0.62, 0.78, 0.91];
  ringRadii.forEach((rn, idx) => {
    ctx.strokeStyle = idx === 3 ? 'rgba(186, 230, 253, 0.65)' : 'rgba(56, 189, 248, 0.36)';
    ctx.lineWidth = idx === 3 ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.arc(c, c, c * rn, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Precision degree tick marks around outer band
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const isMid = i % 3 === 0;
    const r0 = c * (isMajor ? 0.72 : isMid ? 0.75 : 0.77);
    const r1 = c * 0.82;
    ctx.strokeStyle = isMajor ? 'rgba(224, 242, 254, 0.82)' : 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = isMajor ? 2.0 : 1.0;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Crosshair cardinal axes
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * c * 0.16, c + Math.sin(a) * c * 0.16);
    ctx.lineTo(c + Math.cos(a) * c * 0.62, c + Math.sin(a) * c * 0.62);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const PROJECTION_CONE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PROJECTION_CONE_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    float verticalFade = pow(1.0 - vUv.y, 1.85) * smoothstep(0.0, 0.08, vUv.y);
    float facing = abs(dot(normalize(vNormal), normalize(vViewPos)));
    float streak = 0.72 + 0.28 * pow(0.5 + 0.5 * sin(vUv.x * 37.69911), 2.0);
    float alpha = verticalFade * (0.045 + (1.0 - facing) * 0.065) * streak;
    vec3 col = mix(vec3(0.08, 0.52, 0.96), vec3(0.62, 0.92, 1.0), 1.0 - vUv.y);
    gl_FragColor = vec4(col, alpha);
  }
`;

let sharedPedestalDialTex: THREE.CanvasTexture | null = null;
function getSharedPedestalDialTexture(): THREE.CanvasTexture | null {
  if (!sharedPedestalDialTex) {
    sharedPedestalDialTex = createPedestalDialTexture();
  }
  return sharedPedestalDialTex;
}

/**
 * Stark Industries Luminous Hologram Projection Pedestal:
 * Procedural radial calibration dial, volumetric light cone, segmented bright ice-cyan arc emitters,
 * radial calibration ticks, hair-thin vertical projection beams, floating telemetry micro-particles,
 * and a floating wireframe schematic emblem beside the unit.
 */
export function buildStarkHoloPedestalGroup(
  radius: number,
  beamHeight: number,
  schematicKind: 'suit' | 'hand' | 'boots' | 'reactor'
): StarkHoloPedestalHandles {
  const group = new THREE.Group();

  const arcBrightMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const arcCyanMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const reflectMat = new THREE.MeshBasicMaterial({
    color: 0x0284c7,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Procedural holographic radial dial disc beneath the unit
  const dialTex = getSharedPedestalDialTexture();
  if (dialTex) {
    const dialDisc = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 1.18, 56),
      new THREE.MeshBasicMaterial({
        map: dialTex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    dialDisc.rotation.x = -Math.PI / 2;
    dialDisc.position.y = -0.004;
    group.add(dialDisc);
  }

  // Subtle volumetric rising projection light cone
  const coneGeo = new THREE.CylinderGeometry(radius * 1.06, radius * 0.72, beamHeight * 0.85, 32, 1, true);
  const coneMesh = new THREE.Mesh(
    coneGeo,
    new THREE.ShaderMaterial({
      vertexShader: PROJECTION_CONE_VERT,
      fragmentShader: PROJECTION_CONE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  coneMesh.position.y = beamHeight * 0.425;
  group.add(coneMesh);

  // Outer segmented Stark emitter ring
  const outerSegRing = new THREE.Group();
  const segCount = 12;
  const stepAngle = (Math.PI * 2) / segCount;
  for (let i = 0; i < segCount; i++) {
    const startAngle = i * stepAngle + 0.045;
    const lenAngle = stepAngle - 0.11;
    const segMesh = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.91, radius * 0.99, 10, 1, startAngle, lenAngle),
      i % 2 === 0 ? arcBrightMat : arcCyanMat
    );
    segMesh.rotation.x = -Math.PI / 2;
    outerSegRing.add(segMesh);
  }
  const outerHairline = new THREE.Mesh(
    new THREE.RingGeometry(radius * 1.03, radius * 1.045, 64),
    arcCyanMat
  );
  outerHairline.rotation.x = -Math.PI / 2;
  outerSegRing.add(outerHairline);
  group.add(outerSegRing);

  // Inner dashed calibration tick ring
  const innerTickRing = new THREE.Group();
  const tickPts: number[] = [];
  const tickCount = 36;
  for (let i = 0; i < tickCount; i++) {
    const a = (i / tickCount) * Math.PI * 2;
    const r0 = radius * 0.72;
    const r1 = i % 3 === 0 ? radius * 0.84 : radius * 0.78;
    tickPts.push(Math.cos(a) * r0, 0.002, Math.sin(a) * r0, Math.cos(a) * r1, 0.002, Math.sin(a) * r1);
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
  innerTickRing.add(
    new THREE.LineSegments(
      tickGeo,
      new THREE.LineBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    )
  );
  const innerCoreRing = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.56, radius * 0.578, 48),
    arcCyanMat
  );
  innerCoreRing.rotation.x = -Math.PI / 2;
  innerTickRing.add(innerCoreRing);
  group.add(innerTickRing);

  // Subtle floating telemetry micro-particles hovering around the projection column
  const dustCount = 24;
  const dustPos = new Float32Array(dustCount * 3);
  for (let d = 0; d < dustCount; d++) {
    const a = (d / dustCount) * Math.PI * 2 + (d % 3) * 0.37;
    const dr = radius * (0.52 + ((d * 19) % 10) * 0.055);
    const dy = 0.08 + ((d * 37) % 100) * 0.01 * (beamHeight * 0.78);
    dustPos[d * 3] = Math.cos(a) * dr;
    dustPos[d * 3 + 1] = dy;
    dustPos[d * 3 + 2] = Math.sin(a) * dr;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  innerTickRing.add(
    new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: 0xbae6fd,
        size: 0.022,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    )
  );

  // Reflection ring beneath base
  const reflectRing = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.85, radius * 1.12, 56),
    reflectMat
  );
  reflectRing.rotation.x = -Math.PI / 2;
  reflectRing.position.y = -0.055;
  group.add(reflectRing);

  // Pulse expansion ring
  const pulseRing = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.86, radius * 0.90, 56),
    arcBrightMat.clone()
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.visible = false;
  group.add(pulseRing);

  // Hair-thin vertical holographic projection beams rising beside the unit
  const beamPts: number[] = [];
  for (let b = 0; b < 4; b++) {
    const ba = b * (Math.PI / 2) + Math.PI / 4;
    const bx = Math.cos(ba) * radius * 0.96;
    const bz = Math.sin(ba) * radius * 0.96;
    beamPts.push(bx, 0, bz, bx, beamHeight, bz);
  }
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(beamPts, 3));
  const beamLines = new THREE.LineSegments(
    beamGeo,
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  group.add(beamLines);

  // Floating rotating wireframe schematic badge right beside the unit
  const schematicBadge = new THREE.Group();
  schematicBadge.position.set(radius * 0.92, beamHeight * 0.56, 0.08);
  const badgeMat = new THREE.LineBasicMaterial({
    color: 0xc2f2ff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  let badgeGeo: THREE.BufferGeometry;
  if (schematicKind === 'reactor') {
    badgeGeo = new THREE.OctahedronGeometry(0.11, 0);
  } else if (schematicKind === 'hand') {
    badgeGeo = new THREE.TorusGeometry(0.095, 0.022, 6, 12);
  } else if (schematicKind === 'boots') {
    badgeGeo = new THREE.ConeGeometry(0.085, 0.17, 6);
  } else {
    badgeGeo = new THREE.CylinderGeometry(0.075, 0.055, 0.17, 6);
  }
  const badgeEdges = new THREE.EdgesGeometry(badgeGeo, 12);
  badgeGeo.dispose();
  schematicBadge.add(new THREE.LineSegments(badgeEdges, badgeMat));

  const badgeHaloRing = new THREE.Mesh(
    new THREE.RingGeometry(0.125, 0.138, 24),
    arcCyanMat
  );
  schematicBadge.add(badgeHaloRing);
  group.add(schematicBadge);

  return {
    group,
    outerSegRing,
    innerTickRing,
    schematicBadge,
    pulseRing,
  };
}

const WORKBENCH_GRID_VERT = /* glsl */ `
  varying vec2 vWorldXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WORKBENCH_GRID_FRAG = /* glsl */ `
  varying vec2 vWorldXZ;
  void main() {
    vec2 cell = abs(fract(vWorldXZ / 0.34 - 0.5) - 0.5) / 0.34;
    float line = 1.0 - min(min(cell.x, cell.y) * 18.0, 1.0);
    vec2 fineCell = abs(fract(vWorldXZ / 0.085 - 0.5) - 0.5) / 0.085;
    float fineLine = (1.0 - min(min(fineCell.x, fineCell.y) * 28.0, 1.0)) * 0.22;
    float dist = length(vWorldXZ * vec2(0.75, 1.05));
    float radialFade = smoothstep(3.4, 0.5, dist);
    float centerGlow = exp(-dist * dist * 0.35) * 0.10;
    float alpha = clamp((line * 0.28 + fineLine * 0.14 + centerGlow) * radialFade, 0.0, 0.42);
    vec3 col = mix(vec3(0.06, 0.42, 0.92), vec3(0.45, 0.88, 1.0), line * 0.75);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Stark Workbench Dark HUD Floor Grid + Corner Bracket Markers for Multi-Unit Arsenal View
 */
export function buildStarkWorkbenchFloorGrid(): THREE.Group {
  const root = new THREE.Group();

  // Radial-fading holographic floor grid plane
  const gridPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 5.8),
    new THREE.ShaderMaterial({
      vertexShader: WORKBENCH_GRID_VERT,
      fragmentShader: WORKBENCH_GRID_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  gridPlane.rotation.x = -Math.PI / 2;
  gridPlane.position.y = -0.002;
  root.add(gridPlane);

  const halfW = 3.8;
  const halfD = 2.6;
  // Crisp Stark perimeter frame & bright corner L-brackets
  const cLen = 0.48;
  const framePts: number[] = [
    -halfW, 0.003, -halfD, halfW, 0.003, -halfD,
    halfW, 0.003, -halfD, halfW, 0.003, halfD,
    halfW, 0.003, halfD, -halfW, 0.003, halfD,
    -halfW, 0.003, halfD, -halfW, 0.003, -halfD,
  ];
  const frameGeo = new THREE.BufferGeometry();
  frameGeo.setAttribute('position', new THREE.Float32BufferAttribute(framePts, 3));
  root.add(
    new THREE.LineSegments(
      frameGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    )
  );

  const bracketPts: number[] = [
    -halfW, 0.006, -halfD, -halfW + cLen, 0.006, -halfD,
    -halfW, 0.006, -halfD, -halfW, 0.006, -halfD + cLen,
    halfW, 0.006, -halfD, halfW - cLen, 0.006, -halfD,
    halfW, 0.006, -halfD, halfW, 0.006, -halfD + cLen,
    -halfW, 0.006, halfD, -halfW + cLen, 0.006, halfD,
    -halfW, 0.006, halfD, -halfW, 0.006, halfD - cLen,
    halfW, 0.006, halfD, halfW - cLen, 0.006, halfD,
    halfW, 0.006, halfD, halfW, 0.006, halfD - cLen,
  ];
  const bracketGeo = new THREE.BufferGeometry();
  bracketGeo.setAttribute('position', new THREE.Float32BufferAttribute(bracketPts, 3));
  root.add(
    new THREE.LineSegments(
      bracketGeo,
      new THREE.LineBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    )
  );

  // Sleek background Stark telemetry CAD panels rising along rear workbench edge
  const backPanelPts: number[] = [];
  for (let p = 0; p < 3; p++) {
    const px = (p - 1) * 2.15;
    const pw = 0.90;
    const py0 = 0.20;
    const py1 = 1.68;
    const pz = -2.28;
    backPanelPts.push(
      px - pw, py0, pz, px + pw, py0, pz,
      px + pw, py0, pz, px + pw, py1, pz,
      px + pw, py1, pz, px - pw, py1, pz,
      px - pw, py1, pz, px - pw, py0, pz,
      px - pw * 0.78, py1 - 0.16, pz, px + pw * 0.78, py1 - 0.16, pz,
      px - pw * 0.78, py0 + 0.16, pz, px - pw * 0.2, py0 + 0.16, pz,
      px + pw * 0.2, py0 + 0.16, pz, px + pw * 0.78, py0 + 0.16, pz,
      // Center subtle crosshair ticks
      px - 0.10, (py0 + py1) * 0.5, pz, px + 0.10, (py0 + py1) * 0.5, pz,
      px, (py0 + py1) * 0.5 - 0.10, pz, px, (py0 + py1) * 0.5 + 0.10, pz
    );
  }
  const backGeo = new THREE.BufferGeometry();
  backGeo.setAttribute('position', new THREE.Float32BufferAttribute(backPanelPts, 3));
  root.add(
    new THREE.LineSegments(
      backGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      })
    )
  );

  return root;
}

