import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Mark85PbrTextureSet } from './mark85Textures';

export type ShowroomLightingMood = 'studio' | 'golden' | 'night' | 'holo';

export interface ShowroomMoodPreset {
  id: ShowroomLightingMood;
  label: string;
  zenith: number;
  midSky: number;
  horizon: number;
  fogColor: number;
  fogDensity: number;
  sunDir: [number, number, number];
  sunColor: number;
  sunGlow: number;
  starVisibility: number;
  cloudAlpha: number;
  ambientColor: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: number;
  fillIntensity: number;
  rimColor: number;
  rimIntensity: number;
  waterShallow: number;
  waterDeep: number;
  waterFoam: number;
  rayColor: number;
  rayOpacity: number;
  particleColorA: number;
  particleColorB: number;
  gradeSaturation: number;
  gradeContrast: number;
  gradeWarmth: number;
  gradeTint: number;
}

export const SHOWROOM_MOOD_PRESETS: Record<ShowroomLightingMood, ShowroomMoodPreset> = {
  studio: {
    id: 'studio',
    label: 'Labor',
    zenith: 0x050c1a,
    midSky: 0x0c1b33,
    horizon: 0x1e3a5f,
    fogColor: 0x0c192d,
    fogDensity: 0.026,
    sunDir: [0.48, 0.42, 0.76],
    sunColor: 0xfff3dc,
    sunGlow: 0.35,
    starVisibility: 0.12,
    cloudAlpha: 0.18,
    ambientColor: 0xcbe2ff,
    ambientIntensity: 0.42,
    hemiSky: 0xd8ecff,
    hemiGround: 0x0f172a,
    hemiIntensity: 1.05,
    keyColor: 0xfff4e2,
    keyIntensity: 2.95,
    keyPos: [3.2, 4.4, 3.8],
    fillColor: 0x8cc2ff,
    fillIntensity: 0.95,
    rimColor: 0x67e8f9,
    rimIntensity: 2.1,
    waterShallow: 0x155278,
    waterDeep: 0x04101f,
    waterFoam: 0x8be4ff,
    rayColor: 0x99dcff,
    rayOpacity: 0.14,
    particleColorA: 0xbae6fd,
    particleColorB: 0xfde68a,
    gradeSaturation: 1.08,
    gradeContrast: 1.06,
    gradeWarmth: 0.02,
    gradeTint: -0.01,
  },
  golden: {
    id: 'golden',
    label: 'Gold',
    zenith: 0x141d3c,
    midSky: 0x46395c,
    horizon: 0xeb8d4d,
    fogColor: 0x5c3e45,
    fogDensity: 0.022,
    sunDir: [-0.45, 0.18, -0.87],
    sunColor: 0xffd292,
    sunGlow: 0.92,
    starVisibility: 0.08,
    cloudAlpha: 0.38,
    ambientColor: 0xffdfc2,
    ambientIntensity: 0.48,
    hemiSky: 0xffb884,
    hemiGround: 0x261a24,
    hemiIntensity: 1.15,
    keyColor: 0xffcfa0,
    keyIntensity: 3.3,
    keyPos: [-3.4, 2.8, 3.4],
    fillColor: 0x9fb8f5,
    fillIntensity: 0.9,
    rimColor: 0xff9a52,
    rimIntensity: 2.6,
    waterShallow: 0x5e4a52,
    waterDeep: 0x10172b,
    waterFoam: 0xffd7a8,
    rayColor: 0xffc684,
    rayOpacity: 0.18,
    particleColorA: 0xffdfa8,
    particleColorB: 0x7dd3fc,
    gradeSaturation: 1.14,
    gradeContrast: 1.08,
    gradeWarmth: 0.09,
    gradeTint: 0.02,
  },
  night: {
    id: 'night',
    label: 'Nacht',
    zenith: 0x02040c,
    midSky: 0x060f24,
    horizon: 0x102847,
    fogColor: 0x050c1d,
    fogDensity: 0.032,
    sunDir: [0.32, 0.56, -0.76],
    sunColor: 0xc2d8ff,
    sunGlow: 0.42,
    starVisibility: 1.0,
    cloudAlpha: 0.12,
    ambientColor: 0x89a9db,
    ambientIntensity: 0.32,
    hemiSky: 0x6ea8f0,
    hemiGround: 0x060b16,
    hemiIntensity: 0.72,
    keyColor: 0xdbeafe,
    keyIntensity: 2.45,
    keyPos: [2.8, 4.6, 3.6],
    fillColor: 0x60a5fa,
    fillIntensity: 0.72,
    rimColor: 0x38bdf8,
    rimIntensity: 2.55,
    waterShallow: 0x0d365c,
    waterDeep: 0x020812,
    waterFoam: 0x67e8f9,
    rayColor: 0x7dd3fc,
    rayOpacity: 0.16,
    particleColorA: 0x93c5fd,
    particleColorB: 0x67e8f9,
    gradeSaturation: 1.05,
    gradeContrast: 1.1,
    gradeWarmth: -0.05,
    gradeTint: 0.01,
  },
  holo: {
    id: 'holo',
    label: 'Holo',
    zenith: 0x020b18,
    midSky: 0x03203d,
    horizon: 0x0b5280,
    fogColor: 0x04192e,
    fogDensity: 0.025,
    sunDir: [0.0, 0.65, -0.76],
    sunColor: 0x7ef2ff,
    sunGlow: 0.58,
    starVisibility: 0.55,
    cloudAlpha: 0.24,
    ambientColor: 0x7dd3fc,
    ambientIntensity: 0.46,
    hemiSky: 0x67e8f9,
    hemiGround: 0x031126,
    hemiIntensity: 1.1,
    keyColor: 0xe0f7ff,
    keyIntensity: 2.65,
    keyPos: [2.6, 4.2, 3.8],
    fillColor: 0x38bdf8,
    fillIntensity: 1.15,
    rimColor: 0x22d3ee,
    rimIntensity: 2.8,
    waterShallow: 0x0ea5e9,
    waterDeep: 0x021226,
    waterFoam: 0xc2f5ff,
    rayColor: 0x38bdf8,
    rayOpacity: 0.2,
    particleColorA: 0x67e8f9,
    particleColorB: 0xe0f2fe,
    gradeSaturation: 1.16,
    gradeContrast: 1.08,
    gradeWarmth: -0.06,
    gradeTint: 0.02,
  },
};

export interface ShowroomEnvironmentSystem {
  group: THREE.Group;
  skyDome: THREE.Mesh;
  deckDisc: THREE.Mesh;
  waterMesh: THREE.Mesh;
  foliageMesh: THREE.InstancedMesh;
  boltsMesh: THREE.InstancedMesh;
  nodesMesh: THREE.InstancedMesh;
  shardsMesh: THREE.InstancedMesh;
  raysGroup: THREE.Group;
  particles: THREE.Points;
  applyMood: (
    mood: ShowroomLightingMoodPresetInput,
    lights: {
      ambient: THREE.AmbientLight;
      hemi: THREE.HemisphereLight;
      key: THREE.DirectionalLight;
      fill: THREE.DirectionalLight;
      rim: THREE.DirectionalLight;
    },
    scene: THREE.Scene,
    sphereMode: boolean,
    delta?: number
  ) => void;
  update: (elapsed: number, delta: number, sphereMode: boolean) => void;
  dispose: () => void;
}

type ShowroomLightingMoodPresetInput = ShowroomLightingMood;

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uZenith;
  uniform vec3 uMidSky;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunGlow;
  uniform float uStarVis;
  uniform float uCloudAlpha;
  uniform float uSphereMix;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -1.0, 1.0);
    float up = clamp(h, 0.0, 1.0);

    vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, up));
    col = mix(col, uZenith, smoothstep(0.18, 0.85, up));
    // Below horizon mirror tint so water/camera pitch down never hits black void
    col = mix(col, uMidSky * 0.42, smoothstep(0.0, -0.35, h));

    // Sun / moon Mie scattering glow
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunDot, 10.0) * 0.28 * uSunGlow;
    col += uSunColor * pow(sunDot, 240.0) * 1.45 * uSunGlow;

    // Soft high-altitude drifting clouds
    if (up > 0.02 && uCloudAlpha > 0.01) {
      vec2 cuv = dir.xz / (up + 0.24) * 1.45 + vec2(uTime * 0.012, uTime * 0.004);
      float c = smoothstep(0.46, 0.82, fbm(cuv));
      vec3 cCol = mix(uHorizon * 1.12, uSunColor * 0.92, pow(sunDot, 3.0) * 0.65);
      col = mix(col, cCol, c * uCloudAlpha * smoothstep(0.02, 0.22, up) * smoothstep(0.95, 0.45, up));
    }

    // Subtle crisp twinkling stars
    if (up > 0.06 && uStarVis > 0.02) {
      vec2 sUv = dir.xz / (up + 0.35) * 90.0;
      vec2 cell = floor(sUv);
      float rnd = hash(cell);
      if (rnd > 0.985) {
        vec2 local = fract(sUv) - 0.5;
        float dist = length(local);
        float twinkle = 0.65 + 0.35 * sin(uTime * (2.0 + rnd * 4.0) + rnd * 62.0);
        float star = smoothstep(0.24, 0.0, dist) * twinkle;
        col += vec3(0.84, 0.92, 1.0) * star * uStarVis * smoothstep(0.06, 0.3, up);
      }
    }

    // Smooth blend to sleek deep obsidian-indigo when viewing the J.A.R.V.I.S. dot-sphere
    vec3 sphereBg = mix(vec3(0.012, 0.032, 0.075), vec3(0.003, 0.008, 0.024), smoothstep(0.0, 0.65, abs(dir.y)));
    col = mix(col, sphereBg, uSphereMix);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float r = length(wp.xz);
    // Subtle multi-directional Gerstner-like swell (calmer near pedestal center)
    float mask = smoothstep(1.6, 5.2, r);
    float w1 = sin(wp.x * 1.15 + uTime * 1.35) * cos(wp.z * 0.92 + uTime * 1.05) * 0.032;
    float w2 = sin((wp.x * 0.7 - wp.z * 0.95) * 1.85 + uTime * 1.75) * 0.018;
    wp.y += (w1 + w2) * mask;
    vWorldPos = wp.xyz;
    vLocalXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uOpacity;
  uniform float uDeckRadius;

  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float waveHeight(vec2 p, float t) {
    float r = length(p);
    float ripple = sin(r * 7.8 - t * 2.4) * exp(-max(0.0, r - uDeckRadius) * 0.35) * 0.016;
    float n1 = noise(p * 1.35 + vec2(t * 0.32, -t * 0.24));
    float n2 = noise(p * 2.9 + vec2(-t * 0.44, t * 0.36));
    return ripple + (n1 * 0.6 + n2 * 0.4) * 0.055;
  }

  void main() {
    float eps = 0.06;
    float h0 = waveHeight(vLocalXZ, uTime);
    float hx = waveHeight(vLocalXZ + vec2(eps, 0.0), uTime);
    float hz = waveHeight(vLocalXZ + vec2(0.0, eps), uTime);
    vec3 N = normalize(vec3((h0 - hx) * 2.4, 1.0, (h0 - hz) * 2.4));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);

    float dist = length(vLocalXZ);
    float depthFactor = smoothstep(uDeckRadius, uDeckRadius + 7.5, dist);
    vec3 waterCol = mix(uShallowColor, uDeepColor, depthFactor);

    // Animated caustic network shimmer near the illuminated deck rim
    float c1 = noise(vLocalXZ * 3.8 + vec2(uTime * 0.55, uTime * 0.22));
    float c2 = noise(vLocalXZ * 4.2 - vec2(uTime * 0.35, uTime * 0.52));
    float caustics = pow(clamp(1.0 - abs(c1 - c2) * 2.4, 0.0, 1.0), 4.0);
    waterCol += uFoamColor * caustics * 0.42 * (1.0 - depthFactor * 0.85);

    // Fresnel sky reflection + specular sun/spotlight glint
    vec3 reflCol = mix(uSkyHorizon * 0.72, uSunColor * 0.42, clamp(L.y, 0.0, 1.0));
    vec3 col = mix(waterCol, reflCol, clamp(0.18 + fresnel * 0.78, 0.0, 0.92));

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 160.0);
    col += uSunColor * spec * 1.45;

    // Luminous shoreline foam / cooling-pool meniscus right around the pedestal deck
    float ringEdge = abs(dist - uDeckRadius);
    float foam = smoothstep(0.28, 0.02, ringEdge) * (0.62 + 0.38 * sin(uTime * 2.8 + vLocalXZ.x * 3.2));
    float outerRippleRing = smoothstep(0.11, 0.0, abs(fract((dist - uDeckRadius) * 0.42 - uTime * 0.16) - 0.5) - 0.04);
    col += uFoamColor * (foam * 0.72 + outerRippleRing * 0.12 * smoothstep(uDeckRadius + 4.5, uDeckRadius, dist));

    // Horizon fog integration
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float edgeFade = smoothstep(23.5, 16.5, dist);
    gl_FragColor = vec4(col, edgeFade * uOpacity);
  }
`;

const RAY_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mv.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const RAY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    float edgeSoft = pow(abs(dot(N, V)), 2.2);
    float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
    float shimmer = 0.8 + 0.2 * sin(vUv.x * 24.0 + uTime * 0.7) * sin(vUv.y * 8.0 - uTime * 0.45);
    float alpha = edgeSoft * vFade * shimmer * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aKind;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vKind;
  varying float vAlpha;

  void main() {
    vKind = aKind;
    vec3 p = position;
    if (aKind < 0.5) {
      // Gentle swirling sunlit dust motes
      p.x += sin(uTime * 0.35 + aPhase * 6.28) * 0.24;
      p.y += sin(uTime * 0.28 + aPhase * 11.4) * 0.18;
      p.z += cos(uTime * 0.31 + aPhase * 4.9) * 0.24;
      vAlpha = 0.42 + 0.35 * sin(uTime * 1.4 + aPhase * 12.0);
    } else if (aKind < 1.5) {
      // Rising nano-tech / plasma sparks around suits & weapons
      float cycle = fract(aPhase + uTime * 0.14);
      p.y = -1.18 + cycle * 3.1;
      float swirl = uTime * 0.65 + aPhase * 6.28;
      p.x += cos(swirl) * 0.14 * cycle;
      p.z += sin(swirl) * 0.14 * cycle;
      vAlpha = sin(cycle * 3.14159) * 0.85;
    } else {
      // Ambient embers hovering above water basin
      p.y += sin(uTime * 0.6 + aPhase * 8.0) * 0.12;
      p.x += cos(uTime * 0.18 + aPhase * 5.0) * 0.35;
      vAlpha = 0.32 + 0.28 * sin(uTime * 2.2 + aPhase * 9.3);
    }

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(aSize * uPixelRatio * (52.0 / max(1.0, -mvPos.z)), 1.5, 22.0);
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uGlobalOpacity;
  varying float vKind;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.1);
    vec3 col = vKind < 0.5 ? uColorA : vKind < 1.5 ? uColorB : mix(uColorA, uColorB, 0.5);
    gl_FragColor = vec4(col, glow * vAlpha * uGlobalOpacity);
  }
`;

const FilmicColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.06 },
    uWarmth: { value: 0.02 },
    uTint: { value: -0.01 },
    uVignette: { value: 0.26 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uWarmth;
    uniform float uTint;
    uniform float uVignette;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Subtle S-curve filmic contrast
      col = mix(col, col * col * (3.0 - 2.0 * col), clamp((uContrast - 1.0) * 1.4, 0.0, 0.35));

      // Split-tone warmth / cool shadows
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col.r += uWarmth * smoothstep(0.15, 0.85, luma);
      col.b -= uWarmth * 0.75 * smoothstep(0.15, 0.85, luma);
      col.g += uTint * (1.0 - luma * 0.6);

      // Vibrance-aware saturation
      col = mix(vec3(luma), col, uSaturation);

      // Gentle cinematic vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 2.2;
      col *= clamp(vig, 0.62, 1.0);

      // Whisper-fine film grain preventing gradient banding in dark sky
      float grain = (fract(sin(dot(vUv * (1024.0 + mod(uTime * 17.0, 29.0)), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
      col = max(col + grain, 0.0);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

function createCurvedBladeGeometry(): THREE.BufferGeometry {
  const segs = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const width = 0.055 * (1.0 - t * 0.88);
    const y = t * 0.62;
    const zCurve = t * t * 0.16;
    positions.push(-width, y, zCurve, width, y, zCurve);
    uvs.push(0, t, 1, t);
    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildShowroomEnvironment(
  textures: Mark85PbrTextureSet,
  isSoftwareGl: boolean,
  pixelRatio: number
): ShowroomEnvironmentSystem {
  const group = new THREE.Group();
  const deckY = -1.25;
  const deckRadius = 3.65;

  // 1. Atmospheric Sky Dome (always opaque so UnrealBloomPass has zero alpha artifacts)
  const skyUniforms = {
    uTime: { value: 0 },
    uZenith: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.zenith) },
    uMidSky: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.midSky) },
    uHorizon: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.horizon) },
    uSunDir: { value: new THREE.Vector3(...SHOWROOM_MOOD_PRESETS.studio.sunDir).normalize() },
    uSunColor: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.sunColor) },
    uSunGlow: { value: SHOWROOM_MOOD_PRESETS.studio.sunGlow },
    uStarVis: { value: SHOWROOM_MOOD_PRESETS.studio.starVisibility },
    uCloudAlpha: { value: SHOWROOM_MOOD_PRESETS.studio.cloudAlpha },
    uSphereMix: { value: 1.0 },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(32, 32, 22),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  group.add(skyDome);

  // 2. Machined Anodized Stark Showroom Deck Disc (receives crisp directional shadows!)
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.deckAlbedoMap,
    bumpMap: textures.deckBumpMap,
    bumpScale: 0.015,
    roughnessMap: textures.deckRoughnessMap,
    roughness: 0.56,
    metalness: 0.78,
    envMapIntensity: 1.15,
  });
  const deckDisc = new THREE.Mesh(new THREE.CylinderGeometry(deckRadius, deckRadius + 0.14, 0.14, 64), deckMat);
  deckDisc.position.set(0, deckY - 0.072, 0);
  deckDisc.receiveShadow = !isSoftwareGl;
  deckDisc.castShadow = !isSoftwareGl;
  group.add(deckDisc);

  // Glowing chamfered titanium rim collar separating the deck from the infinity pool
  const deckRim = new THREE.Mesh(
    new THREE.TorusGeometry(deckRadius + 0.02, 0.026, 12, 96),
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.92,
      roughness: 0.24,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
    })
  );
  deckRim.rotation.x = Math.PI / 2;
  deckRim.position.set(0, 0.064, 0);
  deckDisc.add(deckRim);

  // 3. Infinity-Pool Reflective Water Shader Basin surrounding the showroom deck
  const waterUniforms = {
    uTime: { value: 0 },
    uShallowColor: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.waterShallow) },
    uDeepColor: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.waterDeep) },
    uFoamColor: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.waterFoam) },
    uSkyHorizon: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.horizon) },
    uSunColor: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.sunColor) },
    uSunDir: { value: new THREE.Vector3(...SHOWROOM_MOOD_PRESETS.studio.sunDir).normalize() },
    uFogColor: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.fogColor) },
    uFogDensity: { value: SHOWROOM_MOOD_PRESETS.studio.fogDensity },
    uOpacity: { value: 0.0 },
    uDeckRadius: { value: deckRadius + 0.06 },
  };
  const waterMesh = new THREE.Mesh(
    new THREE.CircleGeometry(24, 96),
    new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      depthWrite: true,
    })
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, deckY - 0.09, 0);
  waterMesh.renderOrder = 1;
  group.add(waterMesh);

  // 4. Instanced Details:
  //    (a) Swaying botanical foliage blades in outer architectural planters along far rim
  const bladeGeo = createCurvedBladeGeometry();
  const foliageTime = { value: 0 };
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  foliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = foliageTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sway = pow(clamp(position.y / 0.62, 0.0, 1.0), 1.6);
        float phase = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.7;
        transformed.x += sin(uWindTime * 1.65 + phase) * 0.08 * sway;
        transformed.z += cos(uWindTime * 1.25 + phase * 1.3) * 0.05 * sway;`
      );
  };

  const planterClusters = 6;
  const bladesPerCluster = 28;
  const foliageCount = planterClusters * bladesPerCluster;
  const foliageMesh = new THREE.InstancedMesh(bladeGeo, foliageMat, foliageCount);
  foliageMesh.castShadow = !isSoftwareGl;
  foliageMesh.receiveShadow = !isSoftwareGl;

  // Planter stone collars flanking the far edge of the infinity pool (clear of camera & hero center)
  const planterBaseGroup = new THREE.Group();
  const planterMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.65,
    roughness: 0.44,
    bumpMap: textures.weaponBumpMap,
    bumpScale: 0.008,
  });
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const foliagePalette = [0x15803d, 0x16a34a, 0x0f766e, 0x22c55e, 0x4d7c0f, 0x047857];

  let bladeIdx = 0;
  for (let c = 0; c < planterClusters; c++) {
    // Arc strictly around the rear/sides (-150° to -30° behind the heroes, never blocking front view!)
    const arcAngle = -Math.PI * 0.88 + (c / (planterClusters - 1)) * Math.PI * 0.76;
    const dist = 5.45 + (c % 2) * 0.45;
    const cx = Math.cos(arcAngle) * dist;
    const cz = Math.sin(arcAngle) * dist;

    const planter = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.24, 18), planterMat);
    planter.position.set(cx, deckY - 0.05, cz);
    planter.receiveShadow = !isSoftwareGl;
    planter.castShadow = !isSoftwareGl;
    planterBaseGroup.add(planter);

    for (let b = 0; b < bladesPerCluster; b++) {
      const rnd1 = ((bladeIdx * 73 + 17) % 100) / 100;
      const rnd2 = ((bladeIdx * 41 + 29) % 100) / 100;
      const rnd3 = ((bladeIdx * 97 + 11) % 100) / 100;
      const localA = rnd1 * Math.PI * 2;
      const localR = 0.06 + rnd2 * 0.34;
      dummy.position.set(cx + Math.cos(localA) * localR, deckY + 0.05, cz + Math.sin(localA) * localR);
      dummy.rotation.set(
        (rnd2 - 0.5) * 0.45,
        localA + rnd3 * 1.4,
        (rnd3 - 0.5) * 0.28
      );
      const s = 0.72 + rnd3 * 1.15;
      dummy.scale.set(s * 0.9, s, s);
      dummy.updateMatrix();
      foliageMesh.setMatrixAt(bladeIdx, dummy.matrix);
      color.setHex(foliagePalette[(bladeIdx + c) % foliagePalette.length]);
      color.offsetHSL(0, 0, (rnd2 - 0.5) * 0.12);
      foliageMesh.setColorAt(bladeIdx, color);
      bladeIdx++;
    }
  }
  foliageMesh.instanceMatrix.needsUpdate = true;
  if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
  group.add(planterBaseGroup, foliageMesh);

  //    (b) Instanced precision titanium hex-bolts recessed around the deck perimeter
  const boltCount = 48;
  const boltsMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.022, 6),
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.94,
      roughness: 0.22,
    }),
    boltCount
  );
  boltsMesh.receiveShadow = !isSoftwareGl;
  for (let i = 0; i < boltCount; i++) {
    const a = (i / boltCount) * Math.PI * 2;
    const r = deckRadius - 0.18;
    dummy.position.set(Math.cos(a) * r, deckY + 0.008, Math.sin(a) * r);
    dummy.rotation.set(0, a, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    boltsMesh.setMatrixAt(i, dummy.matrix);
  }
  boltsMesh.instanceMatrix.needsUpdate = true;
  group.add(boltsMesh);

  //    (c) Instanced glowing telemetry LED perimeter nodes around the machined deck
  const nodeCount = 24;
  const nodesMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 0.014, 0.028),
    new THREE.MeshStandardMaterial({
      color: 0xe0f7ff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.9,
      toneMapped: false,
      roughness: 0.1,
    }),
    nodeCount
  );
  for (let i = 0; i < nodeCount; i++) {
    const a = (i / nodeCount) * Math.PI * 2;
    const r = deckRadius - 0.34;
    dummy.position.set(Math.cos(a) * r, deckY + 0.006, Math.sin(a) * r);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    nodesMesh.setMatrixAt(i, dummy.matrix);
  }
  nodesMesh.instanceMatrix.needsUpdate = true;
  group.add(nodesMesh);

  //    (d) Instanced orbiting precision hex micro-shards around outer showroom column
  const shardCount = 32;
  const shardsMesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.035, 0),
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.35,
      metalness: 0.8,
      roughness: 0.2,
      transparent: true,
      opacity: 0.72,
    }),
    shardCount
  );
  const shardAngles = new Float32Array(shardCount);
  const shardRadii = new Float32Array(shardCount);
  const shardHeights = new Float32Array(shardCount);
  for (let i = 0; i < shardCount; i++) {
    shardAngles[i] = (i / shardCount) * Math.PI * 2;
    shardRadii[i] = 2.85 + ((i * 23) % 10) * 0.16;
    shardHeights[i] = -0.85 + ((i * 37) % 100) * 0.024;
  }
  group.add(shardsMesh);

  // 5. Volumetric Spotlight God-Ray Cones illuminating the suits & weapons from above
  const raysGroup = new THREE.Group();
  const rayUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.rayColor) },
    uOpacity: { value: 0.0 },
  };
  const rayMat = new THREE.ShaderMaterial({
    uniforms: rayUniforms,
    vertexShader: RAY_VERT,
    fragmentShader: RAY_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const raySpecs = [
    { pos: [0, 2.5, -0.35] as [number, number, number], rot: [0.06, 0, 0] as [number, number, number], rTop: 0.55, rBot: 2.35, h: 7.4 },
    { pos: [-2.1, 2.2, -1.1] as [number, number, number], rot: [0.16, 0, -0.36] as [number, number, number], rTop: 0.32, rBot: 1.45, h: 7.0 },
    { pos: [2.1, 2.2, -1.1] as [number, number, number], rot: [0.16, 0, 0.36] as [number, number, number], rTop: 0.32, rBot: 1.45, h: 7.0 },
  ];
  for (const spec of raySpecs) {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(spec.rTop, spec.rBot, spec.h, 28, 1, true), rayMat);
    cone.position.set(...spec.pos);
    cone.rotation.set(...spec.rot);
    raysGroup.add(cone);
  }
  group.add(raysGroup);

  // 6. Multi-layer GPU Particle System (dust motes, rising plasma sparks, water embers)
  const particleCount = isSoftwareGl ? 180 : 340;
  const pPos = new Float32Array(particleCount * 3);
  const pSize = new Float32Array(particleCount);
  const pPhase = new Float32Array(particleCount);
  const pKind = new Float32Array(particleCount);
  for (let i = 0; i < particleCount; i++) {
    const rnd1 = ((i * 73 + 11) % 1000) / 1000;
    const rnd2 = ((i * 197 + 43) % 1000) / 1000;
    const rnd3 = ((i * 313 + 7) % 1000) / 1000;
    const kind = i < particleCount * 0.48 ? 0 : i < particleCount * 0.78 ? 1 : 2;
    pKind[i] = kind;
    pPhase[i] = rnd1;
    const ang = rnd2 * Math.PI * 2;
    if (kind === 0) {
      const r = 0.6 + rnd3 * 4.4;
      pPos[i * 3] = Math.cos(ang) * r;
      pPos[i * 3 + 1] = -0.9 + rnd1 * 3.1;
      pPos[i * 3 + 2] = Math.sin(ang) * r;
      pSize[i] = 0.45 + rnd3 * 0.75;
    } else if (kind === 1) {
      const r = 0.5 + rnd3 * 2.5;
      pPos[i * 3] = Math.cos(ang) * r;
      pPos[i * 3 + 1] = -1.1 + rnd1 * 2.4;
      pPos[i * 3 + 2] = Math.sin(ang) * r;
      pSize[i] = 0.65 + rnd2 * 0.9;
    } else {
      const r = 3.2 + rnd3 * 6.5;
      pPos[i * 3] = Math.cos(ang) * r;
      pPos[i * 3 + 1] = -1.12 + rnd1 * 0.75;
      pPos[i * 3 + 2] = Math.sin(ang) * r;
      pSize[i] = 0.5 + rnd2 * 0.85;
    }
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
  pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
  pGeo.setAttribute('aKind', new THREE.BufferAttribute(pKind, 1));
  const particleUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uColorA: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.particleColorA) },
    uColorB: { value: new THREE.Color(SHOWROOM_MOOD_PRESETS.studio.particleColorB) },
    uGlobalOpacity: { value: 0.0 },
  };
  const particles = new THREE.Points(
    pGeo,
    new THREE.ShaderMaterial({
      uniforms: particleUniforms,
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  particles.frustumCulled = false;
  group.add(particles);

  const _tmpCol = new THREE.Color();
  const _tmpVec = new THREE.Vector3();

  let currentRayTarget = SHOWROOM_MOOD_PRESETS.studio.rayOpacity;

  const applyMood = (
    moodId: ShowroomLightingMood,
    lights: {
      ambient: THREE.AmbientLight;
      hemi: THREE.HemisphereLight;
      key: THREE.DirectionalLight;
      fill: THREE.DirectionalLight;
      rim: THREE.DirectionalLight;
    },
    scene: THREE.Scene,
    sphereMode: boolean,
    delta = 0.05
  ) => {
    const preset = SHOWROOM_MOOD_PRESETS[moodId];
    const t = Math.min(1, delta * 5.0);

    skyUniforms.uZenith.value.lerp(_tmpCol.setHex(preset.zenith), t);
    skyUniforms.uMidSky.value.lerp(_tmpCol.setHex(preset.midSky), t);
    skyUniforms.uHorizon.value.lerp(_tmpCol.setHex(preset.horizon), t);
    skyUniforms.uSunColor.value.lerp(_tmpCol.setHex(preset.sunColor), t);
    skyUniforms.uSunDir.value.lerp(_tmpVec.set(...preset.sunDir).normalize(), t).normalize();
    skyUniforms.uSunGlow.value = THREE.MathUtils.lerp(skyUniforms.uSunGlow.value, preset.sunGlow, t);
    skyUniforms.uStarVis.value = THREE.MathUtils.lerp(skyUniforms.uStarVis.value, preset.starVisibility, t);
    skyUniforms.uCloudAlpha.value = THREE.MathUtils.lerp(skyUniforms.uCloudAlpha.value, preset.cloudAlpha, t);
    skyUniforms.uSphereMix.value = THREE.MathUtils.lerp(skyUniforms.uSphereMix.value, sphereMode ? 1.0 : 0.0, t);

    waterUniforms.uShallowColor.value.lerp(_tmpCol.setHex(preset.waterShallow), t);
    waterUniforms.uDeepColor.value.lerp(_tmpCol.setHex(preset.waterDeep), t);
    waterUniforms.uFoamColor.value.lerp(_tmpCol.setHex(preset.waterFoam), t);
    waterUniforms.uSkyHorizon.value.lerp(_tmpCol.setHex(preset.horizon), t);
    waterUniforms.uSunColor.value.lerp(_tmpCol.setHex(preset.sunColor), t);
    waterUniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);
    waterUniforms.uFogColor.value.lerp(_tmpCol.setHex(preset.fogColor), t);
    waterUniforms.uFogDensity.value = THREE.MathUtils.lerp(waterUniforms.uFogDensity.value, preset.fogDensity, t);
    waterUniforms.uOpacity.value = THREE.MathUtils.lerp(waterUniforms.uOpacity.value, sphereMode ? 0.0 : 0.94, t);

    rayUniforms.uColor.value.lerp(_tmpCol.setHex(preset.rayColor), t);
    currentRayTarget = sphereMode ? 0.0 : preset.rayOpacity;
    rayUniforms.uOpacity.value = THREE.MathUtils.lerp(rayUniforms.uOpacity.value, currentRayTarget, t);

    particleUniforms.uColorA.value.lerp(_tmpCol.setHex(preset.particleColorA), t);
    particleUniforms.uColorB.value.lerp(_tmpCol.setHex(preset.particleColorB), t);
    particleUniforms.uGlobalOpacity.value = THREE.MathUtils.lerp(
      particleUniforms.uGlobalOpacity.value,
      sphereMode ? 0.0 : 0.9,
      t
    );

    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.lerp(_tmpCol.setHex(sphereMode ? 0x020817 : preset.fogColor), t);
      scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, sphereMode ? 0.032 : preset.fogDensity, t);
    }

    lights.ambient.color.lerp(_tmpCol.setHex(preset.ambientColor), t);
    lights.ambient.intensity = THREE.MathUtils.lerp(lights.ambient.intensity, preset.ambientIntensity, t);
    lights.hemi.color.lerp(_tmpCol.setHex(preset.hemiSky), t);
    lights.hemi.groundColor.lerp(_tmpCol.setHex(preset.hemiGround), t);
    lights.hemi.intensity = THREE.MathUtils.lerp(lights.hemi.intensity, preset.hemiIntensity, t);
    lights.key.color.lerp(_tmpCol.setHex(preset.keyColor), t);
    lights.key.intensity = THREE.MathUtils.lerp(lights.key.intensity, preset.keyIntensity, t);
    lights.key.position.lerp(_tmpVec.set(...preset.keyPos), t);
    lights.fill.color.lerp(_tmpCol.setHex(preset.fillColor), t);
    lights.fill.intensity = THREE.MathUtils.lerp(lights.fill.intensity, preset.fillIntensity, t);
    lights.rim.color.lerp(_tmpCol.setHex(preset.rimColor), t);
    lights.rim.intensity = THREE.MathUtils.lerp(lights.rim.intensity, preset.rimIntensity, t);
  };

  const update = (elapsed: number, _delta: number, sphereMode: boolean) => {
    skyUniforms.uTime.value = elapsed;
    waterUniforms.uTime.value = elapsed;
    rayUniforms.uTime.value = elapsed;
    particleUniforms.uTime.value = elapsed;
    foliageTime.value = elapsed;

    const showShowroom = !sphereMode;
    deckDisc.visible = showShowroom;
    waterMesh.visible = showShowroom || waterUniforms.uOpacity.value > 0.02;
    planterBaseGroup.visible = showShowroom;
    foliageMesh.visible = showShowroom;
    boltsMesh.visible = showShowroom;
    nodesMesh.visible = showShowroom;
    shardsMesh.visible = showShowroom;
    raysGroup.visible = showShowroom || rayUniforms.uOpacity.value > 0.005;
    particles.visible = showShowroom || particleUniforms.uGlobalOpacity.value > 0.01;

    if (showShowroom) {
      for (let i = 0; i < shardCount; i++) {
        const a = shardAngles[i] + elapsed * (0.08 + (i % 5) * 0.02);
        const r = shardRadii[i];
        dummy.position.set(
          Math.cos(a) * r,
          shardHeights[i] + Math.sin(elapsed * 1.4 + i) * 0.09,
          Math.sin(a) * r
        );
        dummy.rotation.set(elapsed * 0.7 + i, elapsed * 0.9, 0);
        dummy.scale.setScalar(0.75 + Math.sin(elapsed * 2.1 + i) * 0.25);
        dummy.updateMatrix();
        shardsMesh.setMatrixAt(i, dummy.matrix);
      }
      shardsMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
  };

  return {
    group,
    skyDome,
    deckDisc,
    waterMesh,
    foliageMesh,
    boltsMesh,
    nodesMesh,
    shardsMesh,
    raysGroup,
    particles,
    applyMood,
    update,
    dispose,
  };
}

export interface ShowroomPostFxPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  setSize: (w: number, h: number, pixelRatio: number) => void;
  setMoodGrade: (mood: ShowroomLightingMood, bloomEnabled: boolean, sphereMode: boolean, elapsed: number) => void;
  render: () => void;
  dispose: () => void;
}

export function createShowroomPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): ShowroomPostFxPipeline {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
    0.42,
    0.58,
    0.84
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(FilmicColorGradingShader);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const setSize = (w: number, h: number, pixelRatio: number) => {
    composer.setPixelRatio(pixelRatio);
    composer.setSize(Math.max(1, w), Math.max(1, h));
    bloomPass.resolution.set(Math.max(1, w), Math.max(1, h));
  };

  const setMoodGrade = (
    mood: ShowroomLightingMood,
    bloomEnabled: boolean,
    sphereMode: boolean,
    elapsed: number
  ) => {
    const p = SHOWROOM_MOOD_PRESETS[mood];
    bloomPass.enabled = bloomEnabled;
    if (bloomEnabled) {
      bloomPass.strength = sphereMode ? 0.56 : mood === 'holo' ? 0.52 : mood === 'night' ? 0.48 : 0.36;
      bloomPass.threshold = sphereMode ? 0.42 : 0.86;
      bloomPass.radius = sphereMode ? 0.65 : 0.54;
    }
    gradePass.uniforms.uSaturation.value = sphereMode ? 1.06 : p.gradeSaturation;
    gradePass.uniforms.uContrast.value = sphereMode ? 1.04 : p.gradeContrast;
    gradePass.uniforms.uWarmth.value = sphereMode ? -0.02 : p.gradeWarmth;
    gradePass.uniforms.uTint.value = sphereMode ? 0.0 : p.gradeTint;
    gradePass.uniforms.uVignette.value = sphereMode ? 0.22 : 0.28;
    gradePass.uniforms.uTime.value = elapsed;
  };

  const render = () => {
    composer.render();
  };

  const dispose = () => {
    bloomPass.dispose();
    composer.dispose();
  };

  return { composer, bloomPass, gradePass, setSize, setMoodGrade, render, dispose };
}
