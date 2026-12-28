export type HologramMode =
  | 'sphere'
  | 'arsenal'
  | 'ironman'
  | 'hand'
  | 'boots'
  | 'reactor'
  | 'weapons'
  | 'weapon_pistol'
  | 'weapon_sniper'
  | 'weapon_bomb'
  | 'weapon_rifle'
  | 'weapon_grenade';

export const IRONMAN_WORKBENCH_SEQUENCE: HologramMode[] = [
  'arsenal',
  'ironman',
  'hand',
  'boots',
  'reactor',
];

export const WEAPONS_WORKBENCH_SEQUENCE: HologramMode[] = [
  'weapons',
  'weapon_pistol',
  'weapon_sniper',
  'weapon_bomb',
  'weapon_rifle',
  'weapon_grenade',
];

export const HOLOGRAM_SEQUENCE: HologramMode[] = [
  'sphere',
  ...IRONMAN_WORKBENCH_SEQUENCE,
  ...WEAPONS_WORKBENCH_SEQUENCE,
];

export const HOLOGRAM_LABELS: Record<HologramMode, string> = {
  sphere: 'Sphäre',
  arsenal: 'Alles (Werkbank)',
  ironman: 'Mark 85 Anzug',
  hand: 'Repulsor-Hand',
  boots: 'Flugstiefel',
  reactor: 'Arc Reactor',
  weapons: 'Alle Handwaffen',
  weapon_pistol: 'Pistole',
  weapon_sniper: 'Sniper',
  weapon_bomb: 'Bombe',
  weapon_rifle: 'Sturmgewehr',
  weapon_grenade: 'Granate',
};

export type HologramAccent = 'primary' | 'gold' | 'reactor' | 'thruster';

export interface HologramPoint {
  x: number;
  y: number;
  z: number;
  accent: HologramAccent;
}

export interface HologramWireSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  accent: HologramAccent;
}

export interface HologramModelData {
  points: HologramPoint[];
  wires: HologramWireSegment[];
}

export const HOLOGRAM_POINT_COUNT = 2100;
export const SPHERE_OUTER_COUNT = 1380;
export const SPHERE_INNER_COUNT = 460;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function pushPoint(
  out: HologramPoint[],
  x: number,
  y: number,
  z: number,
  accent: HologramAccent = 'primary'
) {
  out.push({ x, y, z, accent });
}

function addWire(
  wires: HologramWireSegment[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  accent: HologramAccent = 'primary'
) {
  wires.push({ ax, ay, az, bx, by, bz, accent });
}

function addWirePath(
  wires: HologramWireSegment[],
  pts: Array<[number, number, number]>,
  closed = false,
  accent: HologramAccent = 'primary'
) {
  for (let i = 0; i < pts.length - 1; i++) {
    addWire(wires, pts[i][0], pts[i][1], pts[i][2], pts[i + 1][0], pts[i + 1][1], pts[i + 1][2], accent);
  }
  if (closed && pts.length >= 3) {
    const last = pts[pts.length - 1];
    addWire(wires, last[0], last[1], last[2], pts[0][0], pts[0][1], pts[0][2], accent);
  }
}

function addWireRingXY(
  wires: HologramWireSegment[],
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  segments = 18,
  accent: HologramAccent = 'reactor'
) {
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, cz]);
  }
  addWirePath(wires, pts, true, accent);
}

function addWireRingXZ(
  wires: HologramWireSegment[],
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  rz: number,
  segments = 18,
  accent: HologramAccent = 'primary'
) {
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rz]);
  }
  addWirePath(wires, pts, true, accent);
}

function sampleEllipsoid(
  out: HologramPoint[],
  count: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  accent: HologramAccent = 'primary'
) {
  const safeCount = Math.max(2, count);
  for (let i = 0; i < safeCount; i++) {
    const y = 1 - (i / (safeCount - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = GOLDEN_ANGLE * i;
    pushPoint(
      out,
      cx + Math.cos(theta) * r * rx,
      cy + y * ry,
      cz + Math.sin(theta) * r * rz,
      accent
    );
  }
}

function sampleSegmentLine(
  out: HologramPoint[],
  count: number,
  a: [number, number, number],
  b: [number, number, number],
  accent: HologramAccent = 'gold'
) {
  const safeCount = Math.max(2, count);
  for (let i = 0; i < safeCount; i++) {
    const t = i / (safeCount - 1);
    pushPoint(
      out,
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      accent
    );
  }
}

function sampleQuadPatch(
  out: HologramPoint[],
  rows: number,
  cols: number,
  p00: [number, number, number],
  p10: [number, number, number],
  p01: [number, number, number],
  p11: [number, number, number],
  accent: HologramAccent = 'primary'
) {
  for (let r = 0; r < rows; r++) {
    const v = rows === 1 ? 0.5 : r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const u = cols === 1 ? 0.5 : c / (cols - 1);
      const x =
        (1 - u) * (1 - v) * p00[0] +
        u * (1 - v) * p10[0] +
        (1 - u) * v * p01[0] +
        u * v * p11[0];
      const y =
        (1 - u) * (1 - v) * p00[1] +
        u * (1 - v) * p10[1] +
        (1 - u) * v * p01[1] +
        u * v * p11[1];
      const z =
        (1 - u) * (1 - v) * p00[2] +
        u * (1 - v) * p10[2] +
        (1 - u) * v * p01[2] +
        u * v * p11[2];
      pushPoint(out, x, y, z, accent);
    }
  }
}

function sampleTaperedTube(
  out: HologramPoint[],
  count: number,
  p0: [number, number, number],
  p1: [number, number, number],
  r0: number,
  r1: number,
  zRatio = 1,
  accent: HologramAccent = 'primary'
) {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const dz = p1[2] - p0[2];
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;

  const refX = Math.abs(ux) < 0.8 ? 1 : 0;
  const refY = Math.abs(ux) < 0.8 ? 0 : 1;
  let nx = uy * 0 - uz * refY;
  let ny = uz * refX - ux * 0;
  let nz = ux * refY - uy * refX;
  const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  const bx = uy * nz - uz * ny;
  const by = uz * nx - ux * nz;
  const bz = ux * ny - uy * nx;

  const rings = Math.max(2, Math.round(Math.sqrt(count * 0.85)));
  const perRing = Math.max(4, Math.floor(count / rings));
  let emitted = 0;

  for (let rIdx = 0; rIdx < rings && emitted < count; rIdx++) {
    const t = rings === 1 ? 0.5 : rIdx / (rings - 1);
    const radius = r0 + (r1 - r0) * t;
    const cx = p0[0] + dx * t;
    const cy = p0[1] + dy * t;
    const cz = p0[2] + dz * t;
    const angleOffset = (rIdx * Math.PI) / perRing;

    for (let s = 0; s < perRing && emitted < count; s++) {
      const a = angleOffset + (s / perRing) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a) * zRatio;
      pushPoint(
        out,
        cx + (nx * ca + bx * sa) * radius,
        cy + (ny * ca + by * sa) * radius,
        cz + (nz * ca + bz * sa) * radius,
        accent
      );
      emitted++;
    }
  }

  while (emitted < count) {
    const t = emitted / Math.max(1, count - 1);
    pushPoint(out, p0[0] + dx * t, p0[1] + dy * t, p0[2] + dz * t, accent);
    emitted++;
  }
}

function samplePolygonXY(
  out: HologramPoint[],
  count: number,
  verts: Array<[number, number, number]>,
  accent: HologramAccent = 'reactor'
) {
  if (verts.length < 2) return;
  const segCount = verts.length;
  for (let i = 0; i < count; i++) {
    const pos = (i / count) * segCount;
    const idx = Math.floor(pos) % segCount;
    const nextIdx = (idx + 1) % segCount;
    const f = pos - Math.floor(pos);
    const a = verts[idx];
    const b = verts[nextIdx];
    pushPoint(
      out,
      a[0] + (b[0] - a[0]) * f,
      a[1] + (b[1] - a[1]) * f,
      a[2] + (b[2] - a[2]) * f,
      accent
    );
  }
}

function sampleRingXY(
  out: HologramPoint[],
  count: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  accent: HologramAccent = 'reactor'
) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    pushPoint(out, cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, cz, accent);
  }
}

function sampleRingXZ(
  out: HologramPoint[],
  count: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  rz: number,
  accent: HologramAccent = 'thruster'
) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    pushPoint(out, cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rz, accent);
  }
}

function finalizePointCount(points: HologramPoint[]): HologramPoint[] {
  if (points.length === HOLOGRAM_POINT_COUNT) return points;
  if (points.length > HOLOGRAM_POINT_COUNT) {
    const trimmed: HologramPoint[] = [];
    const step = points.length / HOLOGRAM_POINT_COUNT;
    for (let i = 0; i < HOLOGRAM_POINT_COUNT; i++) {
      trimmed.push(points[Math.min(points.length - 1, Math.floor(i * step))]);
    }
    return trimmed;
  }
  const padded = [...points];
  let idx = 0;
  while (padded.length < HOLOGRAM_POINT_COUNT && points.length > 0) {
    const a = points[idx % points.length];
    const b = points[(idx + 1) % points.length];
    padded.push({
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
      z: (a.z + b.z) * 0.5,
      accent: a.accent,
    });
    idx++;
  }
  return padded;
}

function buildSphereModel(): HologramModelData {
  const points: HologramPoint[] = [];
  const addShell = (count: number, scale: number) => {
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = GOLDEN_ANGLE * i;
      pushPoint(
        points,
        Math.cos(theta) * r * scale,
        y * scale,
        Math.sin(theta) * r * scale,
        'primary'
      );
    }
  };
  addShell(SPHERE_OUTER_COUNT, 1.0);
  addShell(SPHERE_INNER_COUNT, 0.56);
  addShell(HOLOGRAM_POINT_COUNT - SPHERE_OUTER_COUNT - SPHERE_INNER_COUNT, 0.25);
  return { points: finalizePointCount(points), wires: [] };
}

/**
 * Iron Man Mark 85 (Avengers: Endgame) — sleek nanotech silhouette:
 * - Crimson helmet crown with iconic Mark 85 gold angular faceplate & slanted reactor eyes
 * - Broad gold-accented collar & pectoral armor surrounding the notched hexagonal Mark 85 Arc Reactor
 * - Iconic Mark 85 dorsal Nano-Lightning Refocuser wing-blade pods behind shoulders
 * - Signature Mark 85 gold bicep sleeves, crimson+gold gauntlets, gold outer-thigh armor & thruster boots
 */
function buildIronManModel(): HologramModelData {
  const points: HologramPoint[] = [];
  const wires: HologramWireSegment[] = [];

  // 1. Mark 85 Helmet (crimson cranium + signature angular gold faceplate)
  sampleEllipsoid(points, 165, 0, -0.785, 0.015, 0.132, 0.162, 0.142, 'primary');
  // Gold faceplate shell on front face
  sampleQuadPatch(
    points,
    6,
    6,
    [-0.088, -0.89, -0.112],
    [0.088, -0.89, -0.112],
    [-0.072, -0.65, -0.125],
    [0.072, -0.65, -0.125],
    'gold'
  );
  // Angular jawline & chin plate
  sampleSegmentLine(points, 12, [-0.095, -0.74, -0.09], [-0.042, -0.615, -0.122], 'gold');
  sampleSegmentLine(points, 12, [0.095, -0.74, -0.09], [0.042, -0.615, -0.122], 'gold');
  sampleSegmentLine(points, 10, [-0.042, -0.615, -0.122], [0.042, -0.615, -0.122], 'gold');

  // Glowing slanted Mark 85 visor eyes
  sampleSegmentLine(points, 12, [-0.086, -0.79, -0.134], [-0.024, -0.77, -0.142], 'reactor');
  sampleSegmentLine(points, 12, [0.086, -0.79, -0.134], [0.024, -0.77, -0.142], 'reactor');
  addWirePath(
    wires,
    [
      [-0.088, -0.792, -0.134],
      [-0.022, -0.772, -0.144],
      [-0.032, -0.757, -0.142],
      [-0.082, -0.774, -0.132],
    ],
    true,
    'reactor'
  );
  addWirePath(
    wires,
    [
      [0.088, -0.792, -0.134],
      [0.022, -0.772, -0.144],
      [0.032, -0.757, -0.142],
      [0.082, -0.774, -0.132],
    ],
    true,
    'reactor'
  );
  // Gold faceplate outline + brow crease
  addWirePath(
    wires,
    [
      [0, -0.92, -0.085],
      [-0.072, -0.895, -0.105],
      [-0.105, -0.78, -0.11],
      [-0.078, -0.66, -0.115],
      [-0.042, -0.612, -0.124],
      [0.042, -0.612, -0.124],
      [0.078, -0.66, -0.115],
      [0.105, -0.78, -0.11],
      [0.072, -0.895, -0.105],
    ],
    true,
    'gold'
  );
  addWire(wires, 0, -0.94, -0.03, 0, -0.825, -0.128, 'primary');
  addWire(wires, -0.04, -0.655, -0.128, 0.04, -0.655, -0.128, 'primary');

  // 2. Neck Collar (crimson + gold clavicle trim)
  sampleTaperedTube(points, 48, [0, -0.61, 0], [0, -0.50, 0], 0.072, 0.118, 0.9, 'primary');
  addWireRingXZ(wires, 0, -0.515, 0, 0.124, 0.105, 14, 'gold');

  // 3. Broad Mark 85 Torso (chest + segmented abdominal armor + pelvic armor)
  sampleTaperedTube(points, 250, [0, -0.50, 0], [0, -0.17, 0], 0.258, 0.182, 0.60, 'primary');
  sampleTaperedTube(points, 140, [0, -0.17, 0], [0, 0.11, 0], 0.180, 0.196, 0.62, 'primary');

  // Mark 85 Notched Hexagonal / Inverted-Trapezoid Arc Reactor Housing
  const reactorOuter: Array<[number, number, number]> = [
    [-0.088, -0.40, -0.148],
    [0.088, -0.40, -0.148],
    [0.072, -0.32, -0.158],
    [0.036, -0.265, -0.156],
    [-0.036, -0.265, -0.156],
    [-0.072, -0.32, -0.158],
  ];
  const reactorInner: Array<[number, number, number]> = [
    [-0.050, -0.382, -0.158],
    [0.050, -0.382, -0.158],
    [0.036, -0.305, -0.165],
    [0, -0.285, -0.165],
    [-0.036, -0.305, -0.165],
  ];
  samplePolygonXY(points, 46, reactorOuter, 'reactor');
  samplePolygonXY(points, 32, reactorInner, 'reactor');
  sampleRingXY(points, 18, 0, -0.34, -0.168, 0.022, 0.022, 'reactor');
  addWirePath(wires, reactorOuter, true, 'reactor');
  addWirePath(wires, reactorInner, true, 'reactor');
  addWireRingXY(wires, 0, -0.34, -0.168, 0.024, 0.024, 12, 'reactor');

  // Mark 85 Gold Clavicle / Pectoral Trim & Segmented Ab Ribs
  addWirePath(
    wires,
    [
      [-0.25, -0.455, -0.095],
      [-0.12, -0.39, -0.148],
      [-0.088, -0.40, -0.148],
    ],
    false,
    'gold'
  );
  addWirePath(
    wires,
    [
      [0.25, -0.455, -0.095],
      [0.12, -0.39, -0.148],
      [0.088, -0.40, -0.148],
    ],
    false,
    'gold'
  );
  // Segmented Mark 85 pectoral & abdominal plates
  for (const abY of [-0.20, -0.12, -0.04]) {
    const w = 0.145 - (abY + 0.20) * 0.06;
    addWirePath(
      wires,
      [
        [-w, abY + 0.015, -0.12],
        [-0.04, abY, -0.132],
        [0.04, abY, -0.132],
        [w, abY + 0.015, -0.12],
      ],
      false,
      abY === -0.20 ? 'primary' : 'gold'
    );
    sampleSegmentLine(points, 12, [-w * 0.9, abY + 0.01, -0.122], [w * 0.9, abY + 0.01, -0.122], 'gold');
  }
  addWireRingXZ(wires, 0, 0.06, 0, 0.198, 0.125, 16, 'gold');

  // 4. Mark 85 Dorsal Nano-Lightning Refocuser Wing-Blades (Endgame back stabilizer array)
  const wingAngles = [
    [-0.18, -0.58, 0.16, -0.39, -0.76, 0.22],
    [-0.20, -0.44, 0.17, -0.46, -0.52, 0.23],
    [-0.18, -0.30, 0.16, -0.40, -0.28, 0.22],
    [0.18, -0.58, 0.16, 0.39, -0.76, 0.22],
    [0.20, -0.44, 0.17, 0.46, -0.52, 0.23],
    [0.18, -0.30, 0.16, 0.40, -0.28, 0.22],
  ];
  for (const [x0, y0, z0, x1, y1, z1] of wingAngles) {
    sampleSegmentLine(points, 12, [x0, y0, z0], [x1, y1, z1], 'gold');
    addWire(wires, x0, y0, z0, x1, y1, z1, 'gold');
    addWire(wires, x0, y0 + 0.04, z0, x1, y1 + 0.03, z1, 'primary');
    pushPoint(points, x1, y1, z1, 'reactor');
  }

  // 5. Mark 85 Shoulder Pauldrons (crimson dome + signature gold crest band)
  sampleEllipsoid(points, 85, -0.325, -0.425, 0, 0.118, 0.108, 0.115, 'primary');
  sampleEllipsoid(points, 85, 0.325, -0.425, 0, 0.118, 0.108, 0.115, 'primary');
  addWireRingXZ(wires, -0.325, -0.425, 0, 0.122, 0.118, 12, 'gold');
  addWireRingXZ(wires, 0.325, -0.425, 0, 0.122, 0.118, 12, 'gold');

  // 6. Mark 85 Arms (SIGNATURE GOLD BICEPS + Crimson/Gold Forearms + Repulsors)
  // Left Arm
  sampleTaperedTube(points, 105, [-0.34, -0.35, 0], [-0.435, -0.10, -0.02], 0.078, 0.064, 0.94, 'gold');
  sampleTaperedTube(points, 100, [-0.435, -0.10, -0.02], [-0.465, 0.15, -0.09], 0.066, 0.048, 0.94, 'primary');
  sampleSegmentLine(points, 12, [-0.44, -0.04, -0.06], [-0.46, 0.11, -0.11], 'gold');
  sampleEllipsoid(points, 32, -0.468, 0.195, -0.105, 0.052, 0.062, 0.046, 'reactor');
  // Right Arm
  sampleTaperedTube(points, 105, [0.34, -0.35, 0], [0.435, -0.10, -0.02], 0.078, 0.064, 0.94, 'gold');
  sampleTaperedTube(points, 100, [0.435, -0.10, -0.02], [0.465, 0.15, -0.09], 0.066, 0.048, 0.94, 'primary');
  sampleSegmentLine(points, 12, [0.44, -0.04, -0.06], [0.46, 0.11, -0.11], 'gold');
  sampleEllipsoid(points, 32, 0.468, 0.195, -0.105, 0.052, 0.062, 0.046, 'reactor');

  addWirePath(wires, [[-0.34, -0.35, 0], [-0.435, -0.10, -0.02]], false, 'gold');
  addWirePath(wires, [[-0.435, -0.10, -0.02], [-0.465, 0.15, -0.09]], false, 'primary');
  addWirePath(wires, [[0.34, -0.35, 0], [0.435, -0.10, -0.02]], false, 'gold');
  addWirePath(wires, [[0.435, -0.10, -0.02], [0.465, 0.15, -0.09]], false, 'primary');

  // 7. Mark 85 Pelvis, Gold-Trimmed Thighs, Angular Knees, Crimson Shins & Flight Boots
  const buildLeg = (side: -1 | 1) => {
    const hipX = side * 0.125;
    const kneeX = side * 0.168;
    const ankleX = side * 0.188;
    // Thigh (crimson base + signature Mark 85 gold outer/front thigh armor strip)
    sampleTaperedTube(points, 125, [hipX, 0.10, 0], [kneeX, 0.47, -0.02], 0.096, 0.074, 0.94, 'primary');
    sampleSegmentLine(points, 18, [hipX + side * 0.06, 0.15, -0.05], [kneeX + side * 0.05, 0.43, -0.065], 'gold');
    // Gold Knee Guard
    sampleEllipsoid(points, 28, kneeX, 0.47, -0.078, 0.052, 0.058, 0.036, 'gold');
    addWireRingXZ(wires, kneeX, 0.47, -0.02, 0.082, 0.082, 10, 'gold');
    // Shin Greave & Flight Boot
    sampleTaperedTube(points, 120, [kneeX, 0.48, -0.02], [ankleX, 0.85, 0.01], 0.076, 0.058, 0.94, 'primary');
    sampleEllipsoid(points, 38, ankleX, 0.89, -0.045, 0.072, 0.048, 0.115, 'gold');
    sampleRingXZ(points, 16, ankleX, 0.945, -0.03, 0.058, 0.072, 'thruster');

    addWirePath(wires, [[hipX, 0.10, 0], [kneeX, 0.47, -0.02], [ankleX, 0.87, -0.03]], false, 'primary');
    addWire(wires, hipX + side * 0.06, 0.15, -0.05, kneeX + side * 0.05, 0.43, -0.065, 'gold');
  };

  buildLeg(-1);
  buildLeg(1);

  return { points: finalizePointCount(points), wires };
}

/**
 * Mark 85 Nanotech Repulsor Gauntlet ("Hand"):
 * - Sculpted crimson forearm cuff with gold nanotech V-chevrons & wrist lock collar
 * - Faceted palm chassis with gold knuckle shield & dorsal border
 * - Iconic hexagonal/segmented Mark 85 Palm Repulsor Emitter + holo projection ring
 * - Five articulated 3-segment armored fingers with gold joint collars & glowing emitters
 */
function buildHandModel(): HologramModelData {
  const points: HologramPoint[] = [];
  const wires: HologramWireSegment[] = [];

  // 1. Mark 85 Forearm Armor Gauntlet Cuff (crimson shell + gold nanotech chevron ribs)
  sampleTaperedTube(points, 310, [0.0, 0.88, 0.06], [0.0, 0.35, 0.02], 0.178, 0.158, 0.72, 'primary');
  addWireRingXZ(wires, 0, 0.84, 0.06, 0.182, 0.132, 16, 'gold');
  addWireRingXZ(wires, 0, 0.60, 0.04, 0.172, 0.122, 16, 'primary');
  addWireRingXZ(wires, 0, 0.36, 0.02, 0.162, 0.118, 16, 'gold');
  // Signature Mark 85 V-chevron nanotech seams on forearm
  sampleSegmentLine(points, 16, [-0.14, 0.72, -0.08], [0, 0.60, -0.115], 'gold');
  sampleSegmentLine(points, 16, [0.14, 0.72, -0.08], [0, 0.60, -0.115], 'gold');
  sampleSegmentLine(points, 16, [-0.13, 0.54, -0.085], [0, 0.42, -0.115], 'gold');
  sampleSegmentLine(points, 16, [0.13, 0.54, -0.085], [0, 0.42, -0.115], 'gold');
  addWirePath(wires, [[-0.14, 0.72, -0.08], [0, 0.60, -0.115], [0.14, 0.72, -0.08]], false, 'gold');
  addWirePath(wires, [[-0.13, 0.54, -0.085], [0, 0.42, -0.115], [0.13, 0.54, -0.085]], false, 'gold');

  // 2. Sculpted Mark 85 Palm Chassis + Gold Knuckle Armor Bridge
  sampleTaperedTube(points, 410, [0.0, 0.34, 0.01], [0.0, -0.065, -0.02], 0.188, 0.238, 0.45, 'primary');
  // Gold palm perimeter & dorsal knuckle armor bar
  sampleSegmentLine(points, 22, [-0.21, -0.065, -0.085], [0.21, -0.065, -0.085], 'gold');
  sampleSegmentLine(points, 18, [-0.18, 0.32, -0.075], [-0.232, 0.02, -0.09], 'gold');
  sampleSegmentLine(points, 18, [0.18, 0.32, -0.075], [0.232, 0.04, -0.09], 'gold');
  addWirePath(
    wires,
    [
      [-0.18, 0.34, -0.075],
      [-0.235, 0.02, -0.09],
      [-0.21, -0.075, -0.09],
      [0.21, -0.075, -0.09],
      [0.235, 0.05, -0.09],
      [0.18, 0.34, -0.075],
    ],
    true,
    'gold'
  );

  // 3. Mark 85 Hexagonal Palm Repulsor Emitter + Projection Halo
  const hexVerts = (r: number, z: number): Array<[number, number, number]> => {
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      out.push([Math.cos(a) * r, 0.13 + Math.sin(a) * r, z]);
    }
    return out;
  };
  const outerBezel = hexVerts(0.118, -0.106);
  const innerEmitter = hexVerts(0.068, -0.116);
  samplePolygonXY(points, 60, outerBezel, 'gold');
  samplePolygonXY(points, 54, innerEmitter, 'reactor');
  sampleRingXY(points, 36, 0, 0.13, -0.122, 0.032, 0.032, 'reactor');
  sampleRingXY(points, 42, 0, 0.13, -0.195, 0.145, 0.145, 'reactor');
  addWirePath(wires, outerBezel, true, 'gold');
  addWirePath(wires, innerEmitter, true, 'reactor');
  addWireRingXY(wires, 0, 0.13, -0.122, 0.034, 0.034, 14, 'reactor');
  addWireRingXY(wires, 0, 0.13, -0.198, 0.148, 0.148, 24, 'reactor');
  // Radial stabilizer spokes connecting bezel -> inner emitter
  for (let i = 0; i < 6; i++) {
    addWire(
      wires,
      outerBezel[i][0],
      outerBezel[i][1],
      outerBezel[i][2],
      innerEmitter[i][0],
      innerEmitter[i][1],
      innerEmitter[i][2],
      'reactor'
    );
  }

  // 4. Five Articulated Mark 85 Armored Fingers (crimson plates + gold joint rings + glowing emitters)
  const fingers: Array<{
    pts: Array<[number, number, number]>;
    radii: [number, number, number, number];
    countPerSeg: number;
  }> = [
    {
      pts: [
        [-0.19, 0.24, -0.02],
        [-0.31, 0.13, -0.05],
        [-0.405, 0.01, -0.09],
        [-0.475, -0.11, -0.13],
      ],
      radii: [0.062, 0.054, 0.046, 0.036],
      countPerSeg: 66,
    },
    {
      pts: [
        [-0.175, -0.06, -0.02],
        [-0.195, -0.28, -0.04],
        [-0.21, -0.49, -0.07],
        [-0.22, -0.67, -0.10],
      ],
      radii: [0.054, 0.048, 0.041, 0.032],
      countPerSeg: 74,
    },
    {
      pts: [
        [-0.055, -0.08, -0.02],
        [-0.058, -0.33, -0.04],
        [-0.058, -0.57, -0.06],
        [-0.055, -0.77, -0.09],
      ],
      radii: [0.056, 0.050, 0.043, 0.034],
      countPerSeg: 82,
    },
    {
      pts: [
        [0.068, -0.07, -0.02],
        [0.082, -0.30, -0.04],
        [0.096, -0.52, -0.07],
        [0.108, -0.70, -0.10],
      ],
      radii: [0.052, 0.046, 0.039, 0.031],
      countPerSeg: 74,
    },
    {
      pts: [
        [0.18, -0.02, -0.02],
        [0.215, -0.21, -0.05],
        [0.248, -0.39, -0.08],
        [0.278, -0.54, -0.11],
      ],
      radii: [0.046, 0.040, 0.034, 0.027],
      countPerSeg: 64,
    },
  ];

  for (const finger of fingers) {
    for (let s = 0; s < finger.pts.length - 1; s++) {
      const a = finger.pts[s];
      const b = finger.pts[s + 1];
      const segAccent: HologramAccent = s === 1 ? 'gold' : 'primary';
      sampleTaperedTube(
        points,
        finger.countPerSeg,
        a,
        b,
        finger.radii[s],
        finger.radii[s + 1],
        0.92,
        segAccent
      );
      addWireRingXZ(
        wires,
        a[0],
        a[1],
        a[2],
        finger.radii[s] * 1.05,
        finger.radii[s] * 0.96,
        10,
        s === 0 || s === 1 ? 'gold' : 'primary'
      );
    }
    addWirePath(wires, finger.pts, false, 'primary');
    const tip = finger.pts[finger.pts.length - 1];
    sampleEllipsoid(points, 18, tip[0], tip[1], tip[2], 0.032, 0.034, 0.03, 'reactor');
  }

  return { points: finalizePointCount(points), wires };
}

/**
 * Mark 85 Flight Thruster Boots ("Schuhe"):
 * - Angular Mark 85 gold knee-cap crest + layered crimson & gold nanotech shin greaves
 * - Swept aerodynamic ankle stabilizer fins + calf vector-thruster pods
 * - Faceted armored instep & gold-trimmed toe box
 * - Dual high-output sole thrusters + animated Mach shock-ring ion exhaust cones
 */
function buildBootsModel(): HologramModelData {
  const points: HologramPoint[] = [];
  const wires: HologramWireSegment[] = [];

  const buildSingleBoot = (
    offsetX: number,
    offsetY: number,
    offsetZ: number,
    sideSign: -1 | 1
  ) => {
    // 1. Mark 85 Angular Knee-Cap Crest (gold bevel) + Shin Greave
    sampleEllipsoid(points, 42, offsetX, offsetY - 0.65, offsetZ - 0.035, 0.088, 0.072, 0.068, 'gold');
    addWirePath(
      wires,
      [
        [offsetX - 0.085, offsetY - 0.63, offsetZ - 0.075],
        [offsetX, offsetY - 0.72, offsetZ - 0.095],
        [offsetX + 0.085, offsetY - 0.63, offsetZ - 0.075],
        [offsetX, offsetY - 0.56, offsetZ - 0.09],
      ],
      true,
      'gold'
    );

    sampleTaperedTube(
      points,
      320,
      [offsetX, offsetY - 0.58, offsetZ + 0.08],
      [offsetX, offsetY + 0.06, offsetZ + 0.05],
      0.145,
      0.106,
      0.92,
      'primary'
    );
    // Gold nanotech shin V-ribs + side armor strips
    sampleSegmentLine(
      points,
      16,
      [offsetX + sideSign * 0.11, offsetY - 0.50, offsetZ + 0.02],
      [offsetX + sideSign * 0.095, offsetY + 0.02, offsetZ + 0.01],
      'gold'
    );
    addWireRingXZ(wires, offsetX, offsetY - 0.56, offsetZ + 0.08, 0.148, 0.136, 16, 'gold');
    addWireRingXZ(wires, offsetX, offsetY - 0.28, offsetZ + 0.065, 0.132, 0.12, 16, 'primary');
    addWireRingXZ(wires, offsetX, offsetY + 0.04, offsetZ + 0.05, 0.112, 0.104, 16, 'gold');
    addWirePath(
      wires,
      [
        [offsetX, offsetY - 0.62, offsetZ - 0.09],
        [offsetX, offsetY - 0.30, offsetZ - 0.092],
        [offsetX, offsetY + 0.06, offsetZ - 0.072],
        [offsetX, offsetY + 0.24, offsetZ - 0.30],
      ],
      false,
      'gold'
    );

    // Swept Mark 85 Ankle Stabilizer Wing-Fin + Calf Vector Thruster Pod
    sampleQuadPatch(
      points,
      5,
      4,
      [offsetX + sideSign * 0.105, offsetY - 0.15, offsetZ + 0.05],
      [offsetX + sideSign * 0.205, offsetY - 0.05, offsetZ + 0.13],
      [offsetX + sideSign * 0.105, offsetY + 0.13, offsetZ + 0.04],
      [offsetX + sideSign * 0.175, offsetY + 0.15, offsetZ + 0.11],
      'gold'
    );
    addWirePath(
      wires,
      [
        [offsetX + sideSign * 0.105, offsetY - 0.15, offsetZ + 0.05],
        [offsetX + sideSign * 0.205, offsetY - 0.05, offsetZ + 0.13],
        [offsetX + sideSign * 0.175, offsetY + 0.15, offsetZ + 0.11],
        [offsetX + sideSign * 0.105, offsetY + 0.13, offsetZ + 0.04],
      ],
      true,
      'gold'
    );
    // Rear calf vector thruster micro-ring
    sampleRingXY(points, 18, offsetX, offsetY - 0.12, offsetZ + 0.19, 0.042, 0.042, 'thruster');
    addWireRingXY(wires, offsetX, offsetY - 0.12, offsetZ + 0.19, 0.045, 0.045, 12, 'thruster');

    // 2. Faceted Boot Instep & Gold-Trimmed Armored Toe Box
    sampleTaperedTube(
      points,
      290,
      [offsetX, offsetY + 0.09, offsetZ + 0.09],
      [offsetX, offsetY + 0.22, offsetZ - 0.30],
      0.116,
      0.084,
      0.78,
      'primary'
    );
    sampleEllipsoid(points, 96, offsetX, offsetY + 0.225, offsetZ - 0.325, 0.098, 0.068, 0.092, 'gold');

    // Sole perimeter armor wireframe
    const soleY = offsetY + 0.295;
    addWirePath(
      wires,
      [
        [offsetX - 0.112, soleY, offsetZ + 0.165],
        [offsetX - 0.116, soleY, offsetZ - 0.18],
        [offsetX - 0.082, soleY - 0.01, offsetZ - 0.395],
        [offsetX + 0.082, soleY - 0.01, offsetZ - 0.395],
        [offsetX + 0.116, soleY, offsetZ - 0.18],
        [offsetX + 0.112, soleY, offsetZ + 0.165],
      ],
      true,
      'gold'
    );

    // 3. Dual High-Output Sole Flight Thrusters & Ion Jet Plume
    sampleRingXZ(points, 42, offsetX, soleY + 0.018, offsetZ - 0.02, 0.090, 0.112, 'reactor');
    sampleRingXZ(points, 36, offsetX, soleY + 0.024, offsetZ - 0.225, 0.072, 0.082, 'reactor');
    addWireRingXZ(wires, offsetX, soleY + 0.018, offsetZ - 0.02, 0.094, 0.115, 16, 'reactor');
    addWireRingXZ(wires, offsetX, soleY + 0.024, offsetZ - 0.225, 0.075, 0.085, 14, 'reactor');

    sampleTaperedTube(
      points,
      105,
      [offsetX, soleY + 0.038, offsetZ - 0.09],
      [offsetX, soleY + 0.48, offsetZ - 0.09],
      0.085,
      0.018,
      1.0,
      'thruster'
    );
    sampleRingXZ(points, 28, offsetX, soleY + 0.21, offsetZ - 0.09, 0.066, 0.066, 'reactor');
    sampleRingXZ(points, 22, offsetX, soleY + 0.35, offsetZ - 0.09, 0.042, 0.042, 'thruster');
    addWireRingXZ(wires, offsetX, soleY + 0.21, offsetZ - 0.09, 0.07, 0.07, 14, 'reactor');
  };

  buildSingleBoot(-0.285, 0.04, 0.055, -1);
  buildSingleBoot(0.285, -0.04, -0.07, 1);

  return { points: finalizePointCount(points), wires };
}

const MODEL_CACHE: Partial<Record<HologramMode, HologramModelData>> = {};

export function getHologramModelData(mode: HologramMode): HologramModelData {
  if (!MODEL_CACHE[mode]) {
    switch (mode) {
      case 'ironman':
        MODEL_CACHE[mode] = buildIronManModel();
        break;
      case 'hand':
        MODEL_CACHE[mode] = buildHandModel();
        break;
      case 'boots':
        MODEL_CACHE[mode] = buildBootsModel();
        break;
      case 'reactor':
      case 'arsenal':
      case 'weapons':
      case 'weapon_pistol':
      case 'weapon_sniper':
      case 'weapon_bomb':
      case 'weapon_rifle':
      case 'weapon_grenade':
      case 'sphere':
      default:
        MODEL_CACHE[mode] = buildSphereModel();
        break;
    }
  }
  return MODEL_CACHE[mode]!;
}
