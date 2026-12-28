import * as THREE from 'three';
import {
  addPart,
  Mark85AnimatedHandles,
  Mark85HoloPalette,
  registerExplodePart,
} from './mark85ThreeModels';

function extrudeBeveledShape(
  pts: Array<[number, number]>,
  depth: number,
  bevelThickness = 0.008,
  bevelSize = 0.006
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 12,
    steps: 1,
  });
  geo.center();
  return geo;
}

/**
 * 1. Taktische Pistole (Beveled slide, ergonomic grip, reflex sight, laser module & removable mag)
 */
export function buildWeaponPistolGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  // Contoured grip + polymer lower frame (side profile along X-Y, extruded along Z)
  const frameGeo = extrudeBeveledShape(
    [
      [-0.36, -0.02],
      [0.44, -0.02],
      [0.44, 0.06],
      [-0.34, 0.06],
      [-0.41, -0.04],
      [-0.49, -0.36],
      [-0.29, -0.38],
      [-0.20, -0.09],
      [-0.04, -0.09],
      [-0.04, -0.02],
    ],
    0.09,
    0.007,
    0.005
  );
  addPart(root, frameGeo, palette.primaryHolo);

  // Trigger guard + trigger
  const guardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.21, -0.05, 0),
    new THREE.Vector3(-0.18, -0.15, 0),
    new THREE.Vector3(0.02, -0.15, 0),
    new THREE.Vector3(0.05, -0.03, 0),
  ]);
  addPart(root, new THREE.TubeGeometry(guardCurve, 18, 0.011, 8, false), palette.detailHolo);
  const trigger = addPart(root, new THREE.BoxGeometry(0.018, 0.06, 0.016), palette.chromeHolo);
  trigger.position.set(-0.08, -0.085, 0);
  trigger.rotation.z = -0.32;

  // Machined upper slide + serrations (explodes upward)
  const slideGroup = new THREE.Group();
  root.add(slideGroup);
  const slideGeo = extrudeBeveledShape(
    [
      [-0.39, 0.06],
      [0.45, 0.06],
      [0.45, 0.21],
      [-0.36, 0.21],
    ],
    0.105,
    0.009,
    0.007
  );
  const slideMesh = addPart(slideGroup, slideGeo, palette.detailHolo);
  slideMesh.position.set(0.03, 0.135, 0);

  for (let i = 0; i < 6; i++) {
    const serration = addPart(
      slideGroup,
      new THREE.BoxGeometry(0.012, 0.11, 0.122),
      palette.chromeHolo
    );
    serration.position.set(-0.29 + i * 0.026, 0.135, 0);
  }
  registerExplodePart(handles, slideGroup, 0, 0.18, 0);

  // Inner barrel & muzzle brake + interior plasma bore, accelerator coils & recoil spring
  const barrel = addPart(
    root,
    new THREE.CylinderGeometry(0.026, 0.026, 0.92, 18),
    palette.chromeHolo
  );
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.06, 0.13, 0);

  const innerPlasmaBore = addPart(
    root,
    new THREE.CylinderGeometry(0.011, 0.011, 0.94, 14),
    palette.reactorCore
  );
  innerPlasmaBore.rotation.z = Math.PI / 2;
  innerPlasmaBore.position.set(0.06, 0.13, 0);

  for (let c = 0; c < 4; c++) {
    const coil = addPart(
      root,
      new THREE.TorusGeometry(0.036, 0.007, 10, 20),
      palette.coilHolo
    );
    coil.rotation.y = Math.PI / 2;
    coil.position.set(-0.08 + c * 0.145, 0.13, 0);
    handles.reactorRings.push(coil);
  }

  for (let s = 0; s < 5; s++) {
    const springRing = addPart(
      root,
      new THREE.TorusGeometry(0.018, 0.004, 8, 16),
      palette.detailHolo
    );
    springRing.rotation.y = Math.PI / 2;
    springRing.position.set(0.04 + s * 0.075, 0.078, 0);
  }

  const chamberCore = addPart(
    root,
    new THREE.OctahedronGeometry(0.034, 1),
    palette.reactorCore
  );
  chamberCore.position.set(-0.18, 0.128, 0);
  handles.holoReticles.push(chamberCore);

  const muzzle = addPart(
    root,
    new THREE.BoxGeometry(0.11, 0.095, 0.105),
    palette.primaryHolo
  );
  muzzle.position.set(0.51, 0.125, 0);
  registerExplodePart(handles, muzzle, 0.22, 0, 0);

  // Extended removable magazine + interior glowing plasma cell stack (explodes downward)
  const magGroup = new THREE.Group();
  root.add(magGroup);
  const magBody = addPart(
    magGroup,
    new THREE.BoxGeometry(0.13, 0.34, 0.068),
    palette.innerHolo
  );
  magBody.position.set(-0.34, -0.22, 0);
  magBody.rotation.z = 0.22;
  for (let mc = 0; mc < 4; mc++) {
    const cell = addPart(
      magGroup,
      new THREE.BoxGeometry(0.076, 0.042, 0.038),
      palette.reactorCore
    );
    cell.position.set(-0.315 - mc * 0.016, -0.10 - mc * 0.072, 0);
    cell.rotation.z = 0.22;
  }
  const magPad = addPart(
    magGroup,
    new THREE.BoxGeometry(0.17, 0.042, 0.092),
    palette.detailHolo
  );
  magPad.position.set(-0.39, -0.40, 0);
  magPad.rotation.z = 0.22;
  registerExplodePart(handles, magGroup, -0.07, -0.28, 0);

  // Under-barrel tactical laser sight + emitter
  const laserPod = addPart(
    root,
    new THREE.BoxGeometry(0.22, 0.058, 0.075),
    palette.innerHolo
  );
  laserPod.position.set(0.28, -0.01, 0);
  const laserLens = addPart(
    root,
    new THREE.CylinderGeometry(0.018, 0.018, 0.024, 16),
    palette.reactorCore
  );
  laserLens.rotation.z = Math.PI / 2;
  laserLens.position.set(0.395, -0.01, 0);

  // Top holographic reflex optic
  const opticGroup = new THREE.Group();
  root.add(opticGroup);
  const opticFrame = addPart(
    opticGroup,
    new THREE.BoxGeometry(0.15, 0.085, 0.088),
    palette.chromeHolo
  );
  opticFrame.position.set(-0.14, 0.265, 0);
  const opticLens = addPart(
    opticGroup,
    new THREE.CylinderGeometry(0.028, 0.028, 0.012, 16),
    palette.reactorCore
  );
  opticLens.rotation.z = Math.PI / 2;
  opticLens.position.set(-0.12, 0.265, 0);
  registerExplodePart(handles, opticGroup, 0, 0.34, 0);

  // Subtle holographic laser beam + muzzle halo ring
  const pistolLaserBeam = addPart(
    root,
    new THREE.CylinderGeometry(0.0035, 0.0018, 0.62, 8),
    palette.reactorCore
  );
  pistolLaserBeam.rotation.z = Math.PI / 2;
  pistolLaserBeam.position.set(0.71, -0.01, 0);
  const pistolMuzzleRing = addPart(
    root,
    new THREE.TorusGeometry(0.056, 0.005, 8, 28),
    palette.coilHolo
  );
  pistolMuzzleRing.rotation.y = Math.PI / 2;
  pistolMuzzleRing.position.set(0.58, 0.125, 0);
  handles.reactorRings.push(pistolMuzzleRing);

  root.scale.setScalar(1.18);
  return root;
}

/**
 * 2. Scharfschützengewehr / Sniper (Fluted barrel, precision scope, bipod, skeleton stock)
 */
export function buildWeaponSniperGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  // Long precision chassis receiver
  const chassisGeo = extrudeBeveledShape(
    [
      [-0.42, -0.04],
      [0.42, -0.04],
      [0.44, 0.08],
      [-0.42, 0.09],
    ],
    0.085,
    0.008,
    0.006
  );
  const chassis = addPart(root, chassisGeo, palette.primaryHolo);
  chassis.position.set(0.02, 0.02, 0);

  // Ergonomic grip
  const gripGeo = extrudeBeveledShape(
    [
      [-0.08, 0.11],
      [0.05, 0.11],
      [-0.02, -0.14],
      [-0.14, -0.13],
    ],
    0.068,
    0.006,
    0.005
  );
  const grip = addPart(root, gripGeo, palette.detailHolo);
  grip.position.set(-0.34, -0.12, 0);

  // Skeletonized sniper buttstock + cheek rest (explodes backward)
  const stockGroup = new THREE.Group();
  root.add(stockGroup);
  const topStrut = addPart(stockGroup, new THREE.BoxGeometry(0.46, 0.042, 0.06), palette.detailHolo);
  topStrut.position.set(-0.63, 0.045, 0);
  const botStrut = addPart(stockGroup, new THREE.BoxGeometry(0.44, 0.032, 0.055), palette.primaryHolo);
  botStrut.position.set(-0.62, -0.075, 0);
  botStrut.rotation.z = 0.14;
  const buttPad = addPart(stockGroup, new THREE.BoxGeometry(0.05, 0.21, 0.078), palette.chromeHolo);
  buttPad.position.set(-0.85, -0.015, 0);
  const cheekRiser = addPart(stockGroup, new THREE.BoxGeometry(0.22, 0.038, 0.072), palette.chromeHolo);
  cheekRiser.position.set(-0.64, 0.095, 0);
  registerExplodePart(handles, stockGroup, -0.34, 0, 0);

  // Long heavy fluted barrel + slotted muzzle brake + inner magnetic railgun core & coils
  const barrel = addPart(
    root,
    new THREE.CylinderGeometry(0.024, 0.032, 0.96, 18),
    palette.chromeHolo
  );
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.68, 0.055, 0);

  const innerRailCore = addPart(
    root,
    new THREE.CylinderGeometry(0.009, 0.012, 1.38, 12),
    palette.reactorCore
  );
  innerRailCore.rotation.z = Math.PI / 2;
  innerRailCore.position.set(0.46, 0.055, 0);

  for (let c = 0; c < 5; c++) {
    const accelRing = addPart(
      root,
      new THREE.TorusGeometry(0.038, 0.006, 10, 22),
      palette.coilHolo
    );
    accelRing.rotation.y = Math.PI / 2;
    accelRing.position.set(0.26 + c * 0.19, 0.055, 0);
    handles.reactorRings.push(accelRing);
  }

  const breechCrystal = addPart(
    root,
    new THREE.OctahedronGeometry(0.036, 1),
    palette.reactorCore
  );
  breechCrystal.position.set(-0.08, 0.042, 0);
  handles.holoReticles.push(breechCrystal);

  const muzzleBrake = addPart(
    root,
    new THREE.BoxGeometry(0.14, 0.072, 0.072),
    palette.detailHolo
  );
  muzzleBrake.position.set(1.18, 0.055, 0);
  registerExplodePart(handles, muzzleBrake, 0.28, 0, 0);

  // Perforated handguard rail shroud
  const handguard = addPart(
    root,
    new THREE.BoxGeometry(0.48, 0.088, 0.088),
    palette.primaryHolo
  );
  handguard.position.set(0.42, 0.048, 0);

  // Folding bipod legs
  for (const side of [-1, 1] as const) {
    const leg = addPart(
      root,
      new THREE.CylinderGeometry(0.013, 0.016, 0.28, 12),
      palette.detailHolo
    );
    leg.position.set(0.62, -0.10, side * 0.085);
    leg.rotation.x = side * 0.38;
    leg.rotation.z = -0.32;
    const foot = addPart(
      root,
      new THREE.CylinderGeometry(0.024, 0.028, 0.025, 12),
      palette.chromeHolo
    );
    foot.position.set(0.66, -0.22, side * 0.138);
  }

  // Long-range sniper optical scope + 2 internal prism optics (explodes upward)
  const scopeGroup = new THREE.Group();
  root.add(scopeGroup);
  const scopeProfile = [
    new THREE.Vector2(0.034, -0.24),
    new THREE.Vector2(0.036, -0.12),
    new THREE.Vector2(0.024, -0.07),
    new THREE.Vector2(0.024, 0.08),
    new THREE.Vector2(0.044, 0.15),
    new THREE.Vector2(0.048, 0.26),
    new THREE.Vector2(0.0, 0.26),
  ];
  const scopeBody = addPart(scopeGroup, new THREE.LatheGeometry(scopeProfile, 24), palette.chromeHolo);
  scopeBody.rotation.z = -Math.PI / 2;
  scopeBody.position.set(0.06, 0.195, 0);

  for (const px of [-0.04, 0.12]) {
    const prism = addPart(
      scopeGroup,
      new THREE.CylinderGeometry(0.019, 0.019, 0.014, 16),
      palette.reactorCore
    );
    prism.rotation.z = Math.PI / 2;
    prism.position.set(px, 0.195, 0);
  }

  for (const rx of [-0.07, 0.16]) {
    const ring = addPart(
      scopeGroup,
      new THREE.BoxGeometry(0.035, 0.085, 0.068),
      palette.detailHolo
    );
    ring.position.set(rx, 0.15, 0);
  }
  const turret = addPart(
    scopeGroup,
    new THREE.CylinderGeometry(0.024, 0.024, 0.04, 14),
    palette.detailHolo
  );
  turret.position.set(0.04, 0.235, 0);

  const objectiveLens = addPart(
    scopeGroup,
    new THREE.CylinderGeometry(0.041, 0.041, 0.012, 20),
    palette.reactorCore
  );
  objectiveLens.rotation.z = Math.PI / 2;
  objectiveLens.position.set(0.32, 0.195, 0);
  registerExplodePart(handles, scopeGroup, 0, 0.28, 0);

  // Box magazine + bolt handle
  const mag = addPart(root, new THREE.BoxGeometry(0.16, 0.19, 0.058), palette.innerHolo);
  mag.position.set(0.08, -0.11, 0);
  mag.rotation.z = 0.08;
  registerExplodePart(handles, mag, 0, -0.24, 0);

  const boltStem = addPart(root, new THREE.CylinderGeometry(0.008, 0.008, 0.08, 10), palette.chromeHolo);
  boltStem.rotation.x = Math.PI / 2;
  boltStem.position.set(-0.14, 0.06, 0.065);
  const boltKnob = addPart(root, new THREE.SphereGeometry(0.020, 12, 12), palette.reactorCore);
  boltKnob.position.set(-0.14, 0.06, 0.105);

  // Long-range holographic rangefinder beam + floating precision reticle halo
  const sniperLaser = addPart(
    root,
    new THREE.CylinderGeometry(0.003, 0.0015, 0.92, 8),
    palette.reactorCore
  );
  sniperLaser.rotation.z = Math.PI / 2;
  sniperLaser.position.set(1.66, 0.055, 0);
  const sniperMuzzleHalo = addPart(
    root,
    new THREE.TorusGeometry(0.068, 0.005, 8, 32),
    palette.reactorCore
  );
  sniperMuzzleHalo.rotation.y = Math.PI / 2;
  sniperMuzzleHalo.position.set(1.27, 0.055, 0);
  handles.reactorRings.push(sniperMuzzleHalo);
  const scopeHoloReticle = addPart(
    scopeGroup,
    new THREE.TorusGeometry(0.052, 0.004, 8, 28),
    palette.reactorCore
  );
  scopeHoloReticle.rotation.y = Math.PI / 2;
  scopeHoloReticle.position.set(0.36, 0.195, 0);

  root.scale.setScalar(0.92);
  return root;
}

/**
 * 3. Taktische Bombe / Plasmaladung (Armored warhead sphere, containment fins, gyro rings & glowing core)
 */
export function buildWeaponBombGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  // Inner unstable plasma core + internal reactor lattice & 3 vertical capacitor tubes
  const core = addPart(root, new THREE.IcosahedronGeometry(0.20, 1), palette.reactorCore);
  handles.holoReticles.push(core);

  const innerCoreRing = addPart(root, new THREE.TorusGeometry(0.25, 0.014, 10, 32), palette.coilHolo);
  innerCoreRing.rotation.x = Math.PI / 2;
  handles.reactorRings.push(innerCoreRing);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const capTube = addPart(
      root,
      new THREE.CylinderGeometry(0.022, 0.022, 0.34, 12),
      palette.coilHolo
    );
    capTube.position.set(Math.cos(a) * 0.23, 0, Math.sin(a) * 0.23);
    registerExplodePart(handles, capTube, Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14);
  }

  // Upper & lower armored blast shell hemispheres (explode outward vertically)
  const upperShell = addPart(
    root,
    new THREE.SphereGeometry(0.34, 24, 14, 0, Math.PI * 2, 0.12, Math.PI * 0.39),
    palette.primaryHolo
  );
  registerExplodePart(handles, upperShell, 0, 0.22, 0);

  const lowerShell = addPart(
    root,
    new THREE.SphereGeometry(0.34, 24, 14, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.39),
    palette.primaryHolo
  );
  registerExplodePart(handles, lowerShell, 0, -0.22, 0);

  // Heavy equatorial containment collar + 4 radial blast ribs
  const equatorCollar = addPart(
    root,
    new THREE.TorusGeometry(0.355, 0.038, 12, 32),
    palette.detailHolo
  );
  equatorCollar.rotation.x = Math.PI / 2;
  registerExplodePart(handles, equatorCollar, 0, 0, 0.18);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const fin = addPart(
      root,
      new THREE.BoxGeometry(0.065, 0.44, 0.13),
      palette.chromeHolo
    );
    fin.position.set(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35);
    fin.rotation.y = -a;
    registerExplodePart(handles, fin, Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22);
  }

  // Counter-rotating energy gyro rings
  const gyro1 = addPart(root, new THREE.TorusGeometry(0.45, 0.012, 8, 40), palette.reactorCore);
  gyro1.rotation.x = 0.72;
  handles.reactorRings.push(gyro1);

  const gyro2 = addPart(root, new THREE.TorusGeometry(0.49, 0.010, 8, 40), palette.detailHolo);
  gyro2.rotation.y = 0.85;
  gyro2.rotation.x = -0.55;
  handles.reactorRings.push(gyro2);

  // Top digital detonator cap + arming handle + pin ring
  const capGroup = new THREE.Group();
  root.add(capGroup);
  const capCyl = addPart(
    capGroup,
    new THREE.CylinderGeometry(0.14, 0.18, 0.11, 20),
    palette.detailHolo
  );
  capCyl.position.set(0, 0.37, 0);
  const armGlow = addPart(
    capGroup,
    new THREE.CylinderGeometry(0.065, 0.065, 0.03, 18),
    palette.reactorCore
  );
  armGlow.position.set(0, 0.43, 0);
  const pinRing = addPart(
    capGroup,
    new THREE.TorusGeometry(0.07, 0.011, 8, 20),
    palette.chromeHolo
  );
  pinRing.position.set(0.14, 0.38, 0);
  pinRing.rotation.y = Math.PI / 2;
  registerExplodePart(handles, capGroup, 0, 0.34, 0);

  // Bottom stabilizer base ring
  const baseRing = addPart(
    root,
    new THREE.CylinderGeometry(0.20, 0.26, 0.07, 20),
    palette.innerHolo
  );
  baseRing.position.set(0, -0.35, 0);
  registerExplodePart(handles, baseRing, 0, -0.28, 0);

  // Floating countdown arming halo ring above detonator cap
  const armingHalo = addPart(
    root,
    new THREE.TorusGeometry(0.24, 0.006, 8, 36),
    palette.reactorCore
  );
  armingHalo.rotation.x = Math.PI / 2;
  armingHalo.position.set(0, 0.49, 0);
  handles.reactorRings.push(armingHalo);

  root.scale.setScalar(1.05);
  return root;
}

/**
 * 4. Taktisches Sturmgewehr (Modular receiver, perforated handguard, curved mag, holo sight)
 */
export function buildWeaponRifleGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  // Upper & lower receiver
  const receiverGeo = extrudeBeveledShape(
    [
      [-0.28, -0.05],
      [0.24, -0.05],
      [0.24, 0.11],
      [-0.28, 0.11],
    ],
    0.088,
    0.008,
    0.006
  );
  addPart(root, receiverGeo, palette.primaryHolo);

  // Pistol grip
  const gripGeo = extrudeBeveledShape(
    [
      [-0.06, 0.10],
      [0.05, 0.10],
      [-0.02, -0.15],
      [-0.13, -0.14],
    ],
    0.066,
    0.006,
    0.005
  );
  const grip = addPart(root, gripGeo, palette.detailHolo);
  grip.position.set(-0.20, -0.14, 0);

  // Tactical collapsible stock (explodes backward)
  const stockGroup = new THREE.Group();
  root.add(stockGroup);
  const bufferTube = addPart(
    stockGroup,
    new THREE.CylinderGeometry(0.026, 0.026, 0.34, 14),
    palette.chromeHolo
  );
  bufferTube.rotation.z = Math.PI / 2;
  bufferTube.position.set(-0.44, 0.055, 0);
  const stockBody = addPart(
    stockGroup,
    extrudeBeveledShape(
      [
        [-0.20, -0.11],
        [0.14, -0.02],
        [0.14, 0.09],
        [-0.20, 0.09],
      ],
      0.072,
      0.007,
      0.005
    ),
    palette.primaryHolo
  );
  stockBody.position.set(-0.56, 0.0, 0);
  registerExplodePart(handles, stockGroup, -0.28, 0, 0);

  // M-LOK Handguard + vertical foregrip
  const handguard = addPart(
    root,
    new THREE.BoxGeometry(0.38, 0.11, 0.092),
    palette.detailHolo
  );
  handguard.position.set(0.43, 0.042, 0);

  const foregrip = addPart(
    root,
    new THREE.CylinderGeometry(0.026, 0.022, 0.16, 14),
    palette.chromeHolo
  );
  foregrip.position.set(0.42, -0.09, 0);
  foregrip.rotation.z = -0.18;

  // Barrel & flash suppressor + internal bolt carrier, cooling coils & chamber core
  const barrel = addPart(
    root,
    new THREE.CylinderGeometry(0.022, 0.024, 0.56, 16),
    palette.chromeHolo
  );
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.56, 0.045, 0);

  const gasPiston = addPart(
    root,
    new THREE.CylinderGeometry(0.010, 0.010, 0.72, 12),
    palette.reactorCore
  );
  gasPiston.rotation.z = Math.PI / 2;
  gasPiston.position.set(0.26, 0.072, 0);

  const chamberCore = addPart(
    root,
    new THREE.OctahedronGeometry(0.036, 1),
    palette.reactorCore
  );
  chamberCore.position.set(0.04, 0.036, 0);
  handles.holoReticles.push(chamberCore);

  for (let i = 0; i < 5; i++) {
    const coolingCoil = addPart(
      root,
      new THREE.TorusGeometry(0.035, 0.006, 8, 18),
      palette.coilHolo
    );
    coolingCoil.rotation.y = Math.PI / 2;
    coolingCoil.position.set(0.28 + i * 0.08, 0.045, 0);
  }

  const flashHider = addPart(
    root,
    new THREE.CylinderGeometry(0.032, 0.026, 0.11, 10),
    palette.detailHolo
  );
  flashHider.rotation.z = Math.PI / 2;
  flashHider.position.set(0.86, 0.045, 0);
  registerExplodePart(handles, flashHider, 0.22, 0, 0);

  // Curved high-capacity magazine (explodes downward)
  const magCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.09, -0.04, 0),
    new THREE.Vector3(0.11, -0.18, 0),
    new THREE.Vector3(0.17, -0.32, 0),
  ]);
  const magGroup = new THREE.Group();
  root.add(magGroup);
  const mag = addPart(magGroup, new THREE.TubeGeometry(magCurve, 14, 0.042, 8, false), palette.innerHolo);
  mag.scale.set(1.2, 1, 0.68);
  const magCore = addPart(magGroup, new THREE.TubeGeometry(magCurve, 12, 0.016, 8, false), palette.reactorCore);
  magCore.scale.set(1.0, 1, 0.5);
  registerExplodePart(handles, magGroup, 0.04, -0.28, 0);

  // Top holographic red-dot sight (explodes upward)
  const sightGroup = new THREE.Group();
  root.add(sightGroup);
  const sightBody = addPart(
    sightGroup,
    new THREE.BoxGeometry(0.14, 0.095, 0.088),
    palette.chromeHolo
  );
  sightBody.position.set(0.02, 0.17, 0);
  const sightCore = addPart(
    sightGroup,
    new THREE.CylinderGeometry(0.028, 0.028, 0.014, 16),
    palette.reactorCore
  );
  sightCore.rotation.z = Math.PI / 2;
  sightCore.position.set(0.04, 0.17, 0);
  registerExplodePart(handles, sightGroup, 0, 0.26, 0);

  // Rifle muzzle energy ring + optic holographic ring
  const rifleMuzzleRing = addPart(
    root,
    new THREE.TorusGeometry(0.058, 0.005, 8, 28),
    palette.reactorCore
  );
  rifleMuzzleRing.rotation.y = Math.PI / 2;
  rifleMuzzleRing.position.set(0.93, 0.045, 0);
  handles.reactorRings.push(rifleMuzzleRing);
  const rifleOpticRing = addPart(
    sightGroup,
    new THREE.TorusGeometry(0.044, 0.004, 8, 24),
    palette.coilHolo
  );
  rifleOpticRing.rotation.y = Math.PI / 2;
  rifleOpticRing.position.set(0.11, 0.17, 0);

  root.scale.setScalar(1.06);
  return root;
}

/**
 * 5. Taktische Splittergranate (Segmented body, plasma core, fuse head, spoon lever & pull ring)
 */
export function buildWeaponGrenadeGroup(
  palette: Mark85HoloPalette,
  handles: Mark85AnimatedHandles
): THREE.Group {
  const root = new THREE.Group();

  // Inner explosive plasma core + striker pin rod, coil rings & containment gyro
  const core = addPart(root, new THREE.OctahedronGeometry(0.16, 1), palette.reactorCore);
  handles.holoReticles.push(core);

  const strikerPin = addPart(
    root,
    new THREE.CylinderGeometry(0.016, 0.012, 0.36, 12),
    palette.chromeHolo
  );
  strikerPin.position.set(0, 0.04, 0);

  const containmentRing = addPart(
    root,
    new THREE.TorusGeometry(0.195, 0.011, 10, 28),
    palette.coilHolo
  );
  containmentRing.rotation.x = Math.PI / 3;
  handles.reactorRings.push(containmentRing);

  // Segmented outer fragmentation body (3 stacked beveled rings + vertical ribs)
  const ringRadii = [0.22, 0.265, 0.22];
  const ringHeights = [-0.14, 0, 0.14];
  ringRadii.forEach((r, idx) => {
    const seg = addPart(
      root,
      new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.11, 10),
      idx === 1 ? palette.detailHolo : palette.primaryHolo
    );
    seg.position.set(0, ringHeights[idx], 0);
    registerExplodePart(handles, seg, 0, (idx - 1) * 0.16, 0);
  });

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rib = addPart(
      root,
      new THREE.BoxGeometry(0.042, 0.39, 0.048),
      palette.chromeHolo
    );
    rib.position.set(Math.cos(a) * 0.255, 0, Math.sin(a) * 0.255);
    rib.rotation.y = -a;
    registerExplodePart(handles, rib, Math.cos(a) * 0.20, 0, Math.sin(a) * 0.20);
  }

  // Fuse head, safety spoon lever & pull-pin ring (explodes upward)
  const fuseGroup = new THREE.Group();
  root.add(fuseGroup);
  const neck = addPart(
    fuseGroup,
    new THREE.CylinderGeometry(0.085, 0.11, 0.14, 16),
    palette.chromeHolo
  );
  neck.position.set(0, 0.29, 0);

  const spoonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 0.36, 0),
    new THREE.Vector3(0.18, 0.34, 0),
    new THREE.Vector3(0.28, 0.14, 0),
    new THREE.Vector3(0.30, -0.14, 0),
  ]);
  addPart(fuseGroup, new THREE.TubeGeometry(spoonCurve, 18, 0.020, 8, false), palette.detailHolo);

  const pinRing = addPart(
    fuseGroup,
    new THREE.TorusGeometry(0.075, 0.012, 8, 22),
    palette.reactorCore
  );
  pinRing.position.set(-0.13, 0.32, 0.04);
  pinRing.rotation.y = 0.4;
  registerExplodePart(handles, fuseGroup, 0, 0.28, 0);

  // Bottom cap
  const botCap = addPart(
    root,
    new THREE.CylinderGeometry(0.16, 0.11, 0.06, 12),
    palette.innerHolo
  );
  botCap.position.set(0, -0.23, 0);
  registerExplodePart(handles, botCap, 0, -0.22, 0);

  // Floating holographic arming telemetry ring orbiting the grenade
  const grenadeHalo = addPart(
    root,
    new THREE.TorusGeometry(0.35, 0.006, 8, 36),
    palette.reactorCore
  );
  grenadeHalo.rotation.x = Math.PI / 2 - 0.18;
  handles.reactorRings.push(grenadeHalo);

  root.scale.setScalar(1.06);
  return root;
}
