import * as THREE from 'three';
import type { Mark85PbrTextureSet } from './mark85Textures';

export interface Mark85HoloPalette {
  primaryHolo: THREE.MeshPhysicalMaterial;
  detailHolo: THREE.MeshPhysicalMaterial;
  chromeHolo: THREE.MeshPhysicalMaterial;
  innerHolo: THREE.MeshPhysicalMaterial;
  coilHolo: THREE.MeshPhysicalMaterial;
  reactorCore: THREE.MeshStandardMaterial;
  thrusterPlume: THREE.ShaderMaterial;
  innerPlume: THREE.ShaderMaterial;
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
}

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
    float core = pow(abs(dot(N, V)), 1.15);
    float taperFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
    float flicker = 0.85 + 0.15 * sin(vWorldPos.y * 58.0 + uTime * 28.0);
    vec3 col = mix(uRimColor, uBaseColor, core);
    float alpha = clamp(uOpacity * core * taperFade * flicker, 0.0, 0.92);
    gl_FragColor = vec4(col, alpha);
  }
`;

function attachHoloScanToPbrMaterial(
  _mat: THREE.MeshPhysicalMaterial,
  _pbrUniforms: Array<{ uTime: { value: number }; uPulse: { value: number } }>,
  _rimColorHex: number,
  _scanStrength = 0.0
): void {
  // Zero self-illumination: armor relies strictly on physical studio PBR reflections.
}

export function createMark85Palette(textures?: Mark85PbrTextureSet | null): Mark85HoloPalette {
  const pbrUniforms: Array<{ uTime: { value: number }; uPulse: { value: number } }> = [];

  // 1. Primary Metallic Stark Cobalt-Blue Carapace (pure opaque die-cast lacquer, zero self-glow)
  const primaryHolo = new THREE.MeshPhysicalMaterial({
    color: 0x1652c4,
    metalness: 0.90,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    anisotropy: 0.65,
    reflectivity: 1.0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xdbeafe),
    iridescence: 0.12,
    iridescenceIOR: 1.45,
    envMapIntensity: 1.85,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    bumpMap: textures?.armorBumpMap ?? null,
    bumpScale: 0.008,
    roughnessMap: textures?.armorRoughnessMap ?? null,
  });

  // 2. Polished Titanium-Ice-Blue Secondary Armor Trim (crisp metallic contrast, zero self-glow)
  const detailHolo = new THREE.MeshPhysicalMaterial({
    color: 0x5aa8e6,
    metalness: 0.95,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    anisotropy: 0.72,
    reflectivity: 1.0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xf0f9ff),
    envMapIntensity: 1.95,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    bumpMap: textures?.armorBumpMap ?? null,
    bumpScale: 0.007,
    roughnessMap: textures?.armorRoughnessMap ?? null,
  });

  // 3. Mirror Titanium-Chrome Actuator Steel (hydraulic pistons, knee hinge pins, thruster bells)
  const chromeHolo = new THREE.MeshPhysicalMaterial({
    color: 0x94ccf5,
    metalness: 0.98,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    envMapIntensity: 2.1,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
  });

  // 4. Deep Anodized Navy-Steel Mechanical Inner Frame
  const innerHolo = new THREE.MeshPhysicalMaterial({
    color: 0x0c285e,
    metalness: 0.86,
    roughness: 0.28,
    clearcoat: 0.45,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.35,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    bumpMap: textures?.frameBumpMap ?? null,
    bumpScale: 0.014,
    roughnessMap: textures?.frameRoughnessMap ?? null,
  });

  // 5. Precision Wire-Wound Induction Coil Material (Arc Reactor)
  const coilHolo = new THREE.MeshPhysicalMaterial({
    color: 0x2e8be6,
    metalness: 0.96,
    roughness: 0.14,
    clearcoat: 0.92,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.85,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    bumpMap: textures?.coilBumpMap ?? null,
    bumpScale: 0.022,
  });

  // 6. Machined Crystal Ice-Blue Lens Material (zero self-illumination / zero glow)
  const reactorCore = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    roughness: 0.10,
    metalness: 0.38,
    envMapIntensity: 2.0,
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

  const glowSpriteMat = null;
  void attachHoloScanToPbrMaterial;

  return {
    primaryHolo,
    detailHolo,
    chromeHolo,
    innerHolo,
    coilHolo,
    reactorCore,
    thrusterPlume,
    innerPlume,
    glowSpriteMat,
    shaderMaterials: [thrusterPlume, innerPlume],
    pbrUniforms,
  };
}

function addPart(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  return mesh;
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
  verticalSamples = 20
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
  const mesh = addPart(parent, geo, material);
  mesh.position.addVectors(v0, v1).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Seamless Parametric Mark 45 Helmet Builder (low, heroic, chiseled jaw, crisp V-brow & eye pockets)
 */
function buildSculptedMark45Helmet(
  parent: THREE.Group,
  palette: Mark85HoloPalette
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
  addPart(head, craniumGeo, palette.primaryHolo);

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
  addPart(head, maskGeo, palette.detailHolo);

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
    const eye = addPart(head, eyeGeo, palette.reactorCore);
    eye.position.set(side * 0.036, 0.015, 0.118);
    eye.rotation.z = side * 0.14;
    eye.rotation.y = side * 0.28;
    addGlowHalo(head, palette, side * 0.036, 0.015, 0.125, 0.085);
  }

  const mouthVent = addPart(
    head,
    createContouredArmorPlate({ width: 0.048, height: 0.006, thickness: 0.006, bendX: 0.006, cornerRoundness: 6 }),
    palette.innerHolo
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
    const ear = addPart(head, earGeo, palette.detailHolo);
    ear.rotation.z = side * -Math.PI / 2;
    ear.position.set(side * 0.097, -0.006, -0.002);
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
    palette.innerHolo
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
      seg === 0 ? palette.detailHolo : palette.primaryHolo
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
  buildSculptedMark45Helmet(root, palette);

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
    const ring = addPart(root, new THREE.TorusGeometry(0.068 + nr * 0.008, 0.009, 10, 28), palette.primaryHolo);
    ring.rotation.x = Math.PI / 2 + 0.08;
    ring.position.set(0, 0.775 - nr * 0.032, 0.008);
  }

  // --- C. UNIFIED ANATOMICAL MARK 45 TORSO CARAPACE (cobalt primary + cyan detail + navy joints) ---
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
  addPart(root, torsoCarapaceGeo, palette.primaryHolo);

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
    palette.innerHolo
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
      palette.primaryHolo
    );
    pec.position.set(side * 0.126, 0.588, 0.142);
    pec.rotation.y = side * 0.28;
    pec.rotation.x = -0.10;
    pec.rotation.z = side * 0.08;

    // Clavicle & Trap Collar Accent Trim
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
      palette.detailHolo
    );
    clavTrim.position.set(side * 0.132, 0.658, 0.138);
    clavTrim.rotation.y = side * 0.28;
    clavTrim.rotation.z = side * 0.18;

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
      palette.primaryHolo
    );
    trapCowl.position.set(side * 0.146, 0.720, 0.040);
    trapCowl.rotation.y = side * 0.28;
    trapCowl.rotation.x = -0.62;
    trapCowl.rotation.z = side * -0.18;

    // Twin Glowing Blue Mark 45 Trapezoidal Under-Chest Vents (790e5bee!)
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
      palette.detailHolo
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
      palette.reactorCore
    );
    ventGlow.position.set(side * 0.135, 0.495, 0.152);
    ventGlow.rotation.y = side * 0.38;
    ventGlow.rotation.z = side * -0.22;

    // 4 Swept Oblique Rib Strakes wrapping cleanly around waist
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
        rv === 0 ? palette.detailHolo : palette.primaryHolo
      );
      rib.position.set(side * (0.148 - rv * 0.008), 0.415 - rv * 0.050, 0.114 - rv * 0.004);
      rib.rotation.y = side * 0.70;
      rib.rotation.z = side * -0.32;
    }
  }

  // Flush Circular Chest Arc Reactor Housing + Full Glowing Disk (never occluded by pecs!)
  const chestBezelProfile = [
    new THREE.Vector2(0.030, 0.0),
    new THREE.Vector2(0.078, 0.0),
    new THREE.Vector2(0.084, 0.012),
    new THREE.Vector2(0.068, 0.026),
    new THREE.Vector2(0.046, 0.026),
    new THREE.Vector2(0.036, 0.014),
    new THREE.Vector2(0.030, 0.014),
  ];
  const chestBezel = addPart(root, new THREE.LatheGeometry(chestBezelProfile, 44), palette.detailHolo);
  chestBezel.rotation.x = Math.PI / 2;
  chestBezel.position.set(0, 0.582, 0.162);

  const chestCoreGlow = addPart(root, new THREE.CylinderGeometry(0.044, 0.044, 0.012, 36), palette.reactorCore);
  chestCoreGlow.rotation.x = Math.PI / 2;
  chestCoreGlow.position.set(0, 0.582, 0.180);
  addGlowHalo(root, palette, 0, 0.582, 0.200, 0.28);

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
      palette.primaryHolo
    );
    ab.position.set(0, ay, 0.132 - i * 0.005);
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
    palette.primaryHolo
  );
  upperBackShroud.position.set(0, 0.648, -0.144);
  upperBackShroud.rotation.x = 0.18;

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
      palette.primaryHolo
    );
    scapula.position.set(side * 0.114, 0.515, -0.142);
    scapula.rotation.y = side * -0.26;
    scapula.rotation.x = 0.08;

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
      palette.detailHolo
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
      palette.primaryHolo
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
      sv % 2 === 0 ? palette.detailHolo : palette.primaryHolo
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
    palette.primaryHolo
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
    palette.detailHolo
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
    const hipMedallion = addPart(root, hipSocketGeo, palette.detailHolo);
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
    addPart(shoulderPivot, new THREE.SphereGeometry(0.078, 24, 20), palette.innerHolo);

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
      palette.primaryHolo
    );
    pauldron.position.set(side * 0.028, -0.006, 0.0);
    pauldron.rotation.z = side * 0.24;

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
      palette.detailHolo
    );
    pauldronCrest.position.set(side * 0.054, 0.036, 0.002);
    pauldronCrest.rotation.y = side * (Math.PI * 0.46);
    pauldronCrest.rotation.x = -0.34;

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
      14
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
      16
    );

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(side * 0.034, -0.31, 0.014);
    elbowPivot.rotation.x = -0.30;
    elbowPivot.rotation.z = side * -0.06;
    shoulderPivot.add(elbowPivot);

    const elbowCap = addPart(elbowPivot, new THREE.CylinderGeometry(0.054, 0.054, 0.106, 24), palette.innerHolo);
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
      20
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
      palette.detailHolo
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
      palette.primaryHolo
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
      palette.detailHolo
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
      18
    );

    // Muscular Sculpted Thigh Armor Shell (starts cleanly at hip crease!)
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
      24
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
      palette.detailHolo
    );
    thighTrim.position.set(side * 0.214, -0.185, 0.022);
    thighTrim.rotation.y = side * Math.PI * 0.44;
    thighTrim.rotation.z = side * 0.08;

    // Articulated Mechanical Knee Hinge + Overlapping Diamond Knee Armor
    const kneeHinge = addPart(root, new THREE.CylinderGeometry(0.058, 0.058, 0.124, 24), palette.innerHolo);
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
      palette.detailHolo
    );
    knee.position.set(side * 0.168, -0.462, 0.084);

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
      18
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
      24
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
      palette.detailHolo
    );
    shinCrest.position.set(side * 0.179, -0.715, 0.092);
    shinCrest.rotation.x = 0.05;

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
      palette.detailHolo
    );
    calfPod.position.set(side * 0.180, -0.665, -0.076);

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
      16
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
      palette.primaryHolo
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
      palette.detailHolo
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

  const emitterCore = addPart(root, new THREE.CylinderGeometry(0.070, 0.070, 0.016, 36), palette.reactorCore);
  emitterCore.rotation.x = Math.PI / 2;
  emitterCore.position.set(0, -0.105, 0.112);
  addGlowHalo(root, palette, 0, -0.105, 0.140, 0.44);

  const emitterRing = addPart(root, new THREE.TorusGeometry(0.088, 0.008, 12, 36), palette.reactorCore);
  emitterRing.position.set(0, -0.105, 0.115);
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
    const instepScales: Array<{ y: number; z: number; rx: number; w: number; h: number; mat: THREE.MeshPhysicalMaterial }> = [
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

  for (let b = 0; b < 3; b++) {
    const ba = (b / 3) * Math.PI * 2 + Math.PI / 2;
    const bx = Math.cos(ba);
    const by = Math.sin(ba);
    addPart(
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

    const boltCap = addPart(
      reactorHead,
      new THREE.CylinderGeometry(0.024, 0.024, 0.022, 24),
      palette.reactorCore
    );
    boltCap.rotation.x = Math.PI / 2;
    boltCap.position.set(bx * 0.325, by * 0.325, 0.110);
  }

  const innerBezelRing = addPart(
    reactorHead,
    new THREE.TorusGeometry(0.245, 0.016, 16, 56),
    palette.reactorCore
  );
  innerBezelRing.position.z = 0.096;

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
  addGlowHalo(reactorHead, palette, 0, 0, 0.135, 0.56);

  return root;
}
