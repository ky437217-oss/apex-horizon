import * as THREE from 'three';
import type { CarSpec, LiveryId, PaintFinish } from './types';
import { clampPbrSettings, type PbrMaterialSettings, type PbrSurfaceId } from './pbr';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelPivots: THREE.Group[];
  wheelMeshes: THREE.Group[];
  steeringWheel?: THREE.Object3D;
  shiftLeds: THREE.MeshBasicMaterial[];
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshBasicMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  rotorMat: THREE.MeshStandardMaterial;
  paintMat: THREE.MeshPhysicalMaterial;
  wheelMat: THREE.MeshStandardMaterial;
  nitroFlames: THREE.Mesh[];
  damageSmokeOffset: THREE.Vector3;
  cockpitAnchor: THREE.Vector3;
  hoodAnchor: THREE.Vector3;
  wheelAnchor: THREE.Vector3;
  setAppearance: (hex: string, finish: PaintFinish, wheelHex: string) => void;
  setPbrPreview: (surface: PbrSurfaceId, settings: PbrMaterialSettings) => void;
  setLivery: (livery: LiveryId) => void;
  setHeadlights: (on: boolean) => void;
  setReverseLights: (on: boolean) => void;
  setBrakeHeat: (heat: number) => void;
  setRpmLights: (rpmNorm: number) => void;
  setDamageVisual: (damagePercent: number) => void;
}

export function applyFinishToMaterial(
  mat: THREE.MeshPhysicalMaterial,
  hex: string,
  finish: PaintFinish,
): void {
  mat.color.set(hex);
  switch (finish) {
    case 'matte':
      mat.metalness = 0.22;
      mat.roughness = 0.72;
      mat.clearcoat = 0.08;
      mat.clearcoatRoughness = 0.65;
      break;
    case 'chrome':
      mat.metalness = 0.98;
      mat.roughness = 0.06;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.02;
      break;
    case 'pearl':
      mat.metalness = 0.66;
      mat.roughness = 0.16;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.05;
      mat.iridescence = 0.45;
      break;
    case 'metallic':
    default:
      mat.metalness = 0.84;
      mat.roughness = 0.18;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.05;
      mat.iridescence = 0;
      break;
  }
  mat.needsUpdate = true;
}

function buildSculptedChassis(spec: CarSpec): THREE.Shape {
  const halfL = spec.bodyLength * 0.5;
  const s = new THREE.Shape();
  const base = 0.17;
  const noseTipY = spec.category === 'racing' ? 0.34 : spec.category === 'muscle' ? 0.56 : 0.38;
  const hoodPeakY = spec.category === 'muscle' ? 0.78 : spec.category === 'racing' ? 0.64 : 0.66;
  const rearDeckY = spec.category === 'muscle' ? 0.82 : spec.category === 'hypercar' ? 0.74 : 0.78;

  s.moveTo(-halfL, base + 0.12);
  s.lineTo(halfL - 0.14, base + 0.04);
  s.quadraticCurveTo(halfL + 0.04, base + 0.12, halfL, noseTipY);
  s.bezierCurveTo(halfL - 0.14, hoodPeakY - 0.08, halfL * 0.6, hoodPeakY, halfL * 0.25, hoodPeakY + 0.04);
  s.lineTo(-halfL * 0.38, rearDeckY - 0.04);
  s.bezierCurveTo(-halfL * 0.72, rearDeckY + 0.02, -halfL + 0.08, rearDeckY - 0.05, -halfL, base + 0.44);
  s.closePath();
  return s;
}

function buildTeardropCanopy(spec: CarSpec): THREE.Shape {
  const halfL = spec.bodyLength * 0.5;
  const s = new THREE.Shape();
  const y0 = 0.64;
  const roofY = spec.bodyHeight - 0.03;
  const frontZ = spec.category === 'electric' ? halfL * 0.46 : halfL * 0.36;
  const peakF = spec.category === 'hypercar' ? halfL * 0.06 : halfL * 0.04;
  const peakR = spec.category === 'muscle' ? -halfL * 0.34 : -halfL * 0.24;
  const rearZ = spec.category === 'muscle' ? -halfL * 0.72 : -halfL * 0.72;

  s.moveTo(rearZ, y0 + 0.04);
  s.lineTo(frontZ, y0 - 0.02);
  s.bezierCurveTo(frontZ - 0.22, y0 + 0.22, peakF + 0.32, roofY, peakF, roofY);
  s.lineTo(peakR, roofY - 0.02);
  s.bezierCurveTo(peakR - 0.35, roofY - 0.04, rearZ + 0.24, y0 + 0.24, rearZ, y0 + 0.04);
  s.closePath();
  return s;
}

function createRealisticWheel(
  radius: number,
  width: number,
  wheelMat: THREE.MeshStandardMaterial,
  tireMat: THREE.MeshStandardMaterial,
  rotorMat: THREE.MeshStandardMaterial,
  caliperMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const grp = new THREE.Group();
  const innerR = radius * 0.68;

  // Open-ended tire tread cylinder (no solid black end-cap hiding the spokes!)
  const treadGeo = new THREE.CylinderGeometry(radius, radius, width, 28, 1, true);
  treadGeo.rotateZ(Math.PI / 2);
  const tread = new THREE.Mesh(treadGeo, tireMat);
  tread.castShadow = true;
  grp.add(tread);

  // Tire sidewalls (RingGeometry leaving the rim cavity genuinely open!)
  const sidewallGeo = new THREE.RingGeometry(innerR, radius, 28);
  const sidewallMat = tireMat.clone();
  sidewallMat.side = THREE.DoubleSide;
  const swL = new THREE.Mesh(sidewallGeo, sidewallMat);
  swL.rotation.y = Math.PI / 2;
  swL.position.x = width * 0.5;
  const swR = new THREE.Mesh(sidewallGeo, sidewallMat);
  swR.rotation.y = -Math.PI / 2;
  swR.position.x = -width * 0.5;
  grp.add(swL, swR);

  // Dark inner wheel barrel (recessed cavity depth behind spokes)
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.65, metalness: 0.55, side: THREE.DoubleSide });
  const barrelGeo = new THREE.CylinderGeometry(innerR, innerR, width * 0.94, 24, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  grp.add(new THREE.Mesh(barrelGeo, barrelMat));

  // Solid dark backing disc deep inside the barrel behind rotor
  const backDiscGeo = new THREE.CircleGeometry(innerR * 0.99, 20);
  const backMat = new THREE.MeshStandardMaterial({ color: 0x07090d, roughness: 0.9, side: THREE.DoubleSide });
  const backDisc = new THREE.Mesh(backDiscGeo, backMat);
  backDisc.rotation.y = Math.PI / 2;
  backDisc.position.x = 0;
  grp.add(backDisc);

  // Bright machined metallic outer rim lip sitting proud of the tire edge
  const lipGeo = new THREE.TorusGeometry(innerR + 0.008, radius * 0.044, 8, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lipOutL = new THREE.Mesh(lipGeo, wheelMat);
  lipOutL.position.x = width * 0.49;
  const lipOutR = lipOutL.clone();
  lipOutR.position.x = -width * 0.49;
  grp.add(lipOutL, lipOutR);

  // 10-spoke motorsport split-Y forged alloy spokes clearly visible on both faces
  const spokeGeo = new THREE.BoxGeometry(width * 0.09, radius * 0.056, innerR * 1.94);
  for (let i = 0; i < 5; i++) {
    const spokeA = new THREE.Mesh(spokeGeo, wheelMat);
    spokeA.rotation.x = (i * Math.PI) / 5 + 0.06;
    spokeA.position.x = width * 0.44;
    const spokeB = spokeA.clone();
    spokeB.position.x = -width * 0.44;
    grp.add(spokeA, spokeB);
  }

  // Center lock anodized racing nut
  const hubGeo = new THREE.CylinderGeometry(radius * 0.145, radius * 0.145, width + 0.04, 14);
  hubGeo.rotateZ(Math.PI / 2);
  grp.add(new THREE.Mesh(hubGeo, caliperMat));

  // Cross-drilled carbon-ceramic brake rotor visible right behind the spokes
  const rotorGeo = new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 0.56, 20);
  rotorGeo.rotateZ(Math.PI / 2);
  grp.add(new THREE.Mesh(rotorGeo, rotorMat));

  // 6-piston Brembo-style brake caliper peeking prominently through the spokes
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.72, radius * 0.34, radius * 0.25),
    caliperMat,
  );
  caliper.position.set(0, radius * 0.2, -radius * 0.24);
  grp.add(caliper);

  return grp;
}

export function buildCarModel(
  spec: CarSpec,
  paintHex: string,
  finish: PaintFinish,
  wheelHex: string,
  carbonTex: THREE.Texture | null,
  shadowDiscMap: THREE.Texture | null,
  isSoftwareGl = false,
  carbonNormalTex: THREE.Texture | null = null,
  tireNormalTex: THREE.Texture | null = null,
  tireRoughnessTex: THREE.Texture | null = null,
): CarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.84,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.45,
  });
  applyFinishToMaterial(paintMat, paintHex, finish);

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: carbonTex ? 0xffffff : 0x161920,
    map: carbonTex ?? undefined,
    normalMap: carbonNormalTex ?? undefined,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.38,
    metalness: 0.42,
    clearcoat: 0.28,
    clearcoatRoughness: 0.32,
    envMapIntensity: 0.8,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x0d1015,
    roughness: 0.62,
    metalness: 0.24,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x080f1c,
    roughness: 0.04,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: isSoftwareGl ? 0.82 : 0.88,
  });

  const wheelMat = new THREE.MeshPhysicalMaterial({
    color: wheelHex,
    roughness: 0.2,
    metalness: 0.94,
    clearcoat: 0.24,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.0,
  });

  const tireMat = new THREE.MeshPhysicalMaterial({
    color: 0x111316,
    normalMap: tireNormalTex ?? undefined,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughnessMap: tireRoughnessTex ?? undefined,
    roughness: 0.88,
    metalness: 0.015,
    clearcoat: 0.015,
    clearcoatRoughness: 0.9,
    envMapIntensity: 0.22,
  });

  // Dynamic glowing carbon-ceramic rotor material!
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x7e8590,
    emissive: 0xff3b00,
    emissiveIntensity: 0,
    roughness: 0.3,
    metalness: 0.88,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: spec.category === 'electric' ? 0x06b6d4 : 0xdc2626,
    roughness: 0.3,
    metalness: 0.48,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fbff,
    emissive: 0xdbeeff,
    emissiveIntensity: 2.2,
    roughness: 0.06,
  });

  const drlMat = new THREE.MeshBasicMaterial({ color: 0xf8fbff });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991119,
    emissive: 0xff1e2d,
    emissiveIntensity: 0.95,
    roughness: 0.12,
  });

  const reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
  const indicatorMat = new THREE.MeshBasicMaterial({ color: 0xd97706 });

  const halfL = spec.bodyLength * 0.5;
  const halfW = spec.bodyWidth * 0.5;

  // 1. Sculpted beveled lower chassis hull
  const coreWidth = spec.bodyWidth - 0.24;
  const hullGeo = new THREE.ExtrudeGeometry(buildSculptedChassis(spec), {
    depth: coreWidth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.065,
    bevelThickness: 0.085,
  });
  hullGeo.translate(0, 0, -coreWidth * 0.5);
  hullGeo.rotateY(-Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 2. Sculpted tapered teardrop glass greenhouse canopy
  const canopyW = spec.bodyWidth * 0.62;
  const canopyGeo = new THREE.ExtrudeGeometry(buildTeardropCanopy(spec), {
    depth: canopyW,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.045,
    bevelThickness: 0.11,
  });
  canopyGeo.translate(0, 0, -canopyW * 0.5);
  canopyGeo.rotateY(-Math.PI / 2);
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  canopyMesh.castShadow = true;
  bodyGroup.add(canopyMesh);

  // Painted or Carbon Roof Panel + A-Pillar accent rails
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(canopyW * 0.94, 0.055, spec.bodyLength * 0.28),
    spec.category === 'racing' || spec.category === 'hypercar' ? carbonMat : paintMat,
  );
  roofCap.position.set(0, spec.bodyHeight - 0.02, -spec.bodyLength * 0.08);
  bodyGroup.add(roofCap);

  // Subtle recessed center hood NACA vent (flush with hood slope)
  const hoodLine = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bodyWidth * 0.22, 0.018, spec.bodyLength * 0.14),
    trimMat,
  );
  hoodLine.position.set(0, 0.56, halfL * 0.52);
  hoodLine.rotation.x = 0.24;
  bodyGroup.add(hoodLine);

  // Rear engine deck louvered vents (mid-engine exotic feel!)
  const louverGeo = new THREE.BoxGeometry(canopyW * 0.78, 0.025, 0.08);
  for (let i = 0; i < 4; i++) {
    const lv = new THREE.Mesh(louverGeo, trimMat);
    lv.position.set(0, 0.78 - i * 0.015, -halfL * 0.42 - i * 0.16);
    lv.rotation.x = -0.18;
    bodyGroup.add(lv);
  }

  // 3. Carbon aero side skirts + front splitter + rear diffuser with strakes
  const skirts = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bodyWidth + 0.08, 0.08, spec.wheelbase - 0.32),
    carbonMat,
  );
  skirts.position.set(0, 0.18, 0);
  bodyGroup.add(skirts);

  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bodyWidth - 0.04, 0.045, 0.34),
    carbonMat,
  );
  splitter.position.set(0, 0.16, halfL - 0.09);
  bodyGroup.add(splitter);

  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bodyWidth * 0.88, 0.22, 0.2),
    carbonMat,
  );
  diffuser.position.set(0, 0.26, -(halfL + 0.05));
  bodyGroup.add(diffuser);

  const finGeo = new THREE.BoxGeometry(0.032, 0.22, 0.26);
  for (const fx of [-0.62, -0.31, 0, 0.31, 0.62]) {
    const df = new THREE.Mesh(finGeo, trimMat);
    df.position.set(fx, 0.24, -(halfL + 0.08));
    bodyGroup.add(df);
  }

  // 4. Cockpit dashboard, steering wheel & LIVE LED RPM SHIFT LIGHT BAR!
  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(canopyW * 0.9, 0.18, 0.36),
    trimMat,
  );
  dash.position.set(0, spec.bodyHeight * 0.62, spec.bodyLength * 0.14);
  bodyGroup.add(dash);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.32, spec.bodyHeight * 0.68, spec.bodyLength * 0.06);
  steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 18), carbonMat));
  steeringWheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.02), caliperMat));
  bodyGroup.add(steeringWheel);

  // Live RPM shift light strip mounted atop steering hub / dashboard
  const shiftLeds: THREE.MeshBasicMaterial[] = [];
  const ledGeo = new THREE.BoxGeometry(0.022, 0.014, 0.012);
  for (let i = 0; i < 8; i++) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const led = new THREE.Mesh(ledGeo, lm);
    led.position.set(0.32 + (i - 3.5) * 0.03, spec.bodyHeight * 0.72, spec.bodyLength * 0.12);
    bodyGroup.add(led);
    shiftLeds.push(lm);
  }

  // Category aero details
  if (spec.category === 'muscle') {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.13, 0.9), carbonMat);
    scoop.position.set(0, 0.8, halfL * 0.42);
    bodyGroup.add(scoop);
  }
  if (spec.category === 'racing' || spec.category === 'hypercar') {
    const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.25, 0.92), carbonMat);
    sharkFin.position.set(0, spec.bodyHeight - 0.12, -halfL * 0.44);
    bodyGroup.add(sharkFin);
  }

  // Side mirrors on slender carbon stalks
  const mirrorGeo = new THREE.BoxGeometry(0.2, 0.075, 0.15);
  const mL = new THREE.Mesh(mirrorGeo, carbonMat);
  mL.position.set(halfW * 0.88, 0.74, spec.bodyLength * 0.14);
  const mR = mL.clone();
  mR.position.x = -halfW * 0.88;
  bodyGroup.add(mL, mR);

  // Sculpted Rear GT Wing
  if (spec.wingStyle === 'gt' || spec.wingStyle === 'hyper') {
    const wingY = spec.wingStyle === 'hyper' ? spec.bodyHeight + 0.09 : spec.bodyHeight - 0.02;
    const pylonGeo = new THREE.BoxGeometry(0.05, 0.36, 0.24);
    const pL = new THREE.Mesh(pylonGeo, carbonMat);
    pL.position.set(spec.bodyWidth * 0.29, wingY - 0.19, -halfL + 0.19);
    const pR = pL.clone();
    pR.position.x = -spec.bodyWidth * 0.29;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(spec.bodyWidth + 0.14, 0.05, 0.38),
      carbonMat,
    );
    blade.position.set(0, wingY, -halfL + 0.14);
    blade.rotation.x = 0.14;
    const endplateGeo = new THREE.BoxGeometry(0.032, 0.25, 0.48);
    const eL = new THREE.Mesh(endplateGeo, paintMat);
    eL.position.set(halfW + 0.07, wingY, -halfL + 0.14);
    const eR = eL.clone();
    eR.position.x = -halfW - 0.07;
    bodyGroup.add(pL, pR, blade, eL, eR);
  } else if (spec.wingStyle === 'lip' || spec.wingStyle === 'ducktail') {
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(spec.bodyWidth * 0.88, spec.wingStyle === 'ducktail' ? 0.14 : 0.06, 0.2),
      spec.wingStyle === 'ducktail' ? paintMat : carbonMat,
    );
    lip.position.set(0, 0.78, -halfL + 0.08);
    lip.rotation.x = -0.35;
    bodyGroup.add(lip);
  }

  // Dual-projector LED headlights tucked cleanly into the front fascia bevel
  const hlHouseGeo = new THREE.BoxGeometry(0.46, 0.095, 0.08);
  const hlLHouse = new THREE.Mesh(hlHouseGeo, trimMat);
  hlLHouse.position.set(halfW - 0.38, 0.42, halfL + 0.01);
  hlLHouse.rotation.y = 0.16;
  const hlRHouse = new THREE.Mesh(hlHouseGeo, trimMat);
  hlRHouse.position.set(-(halfW - 0.38), 0.42, halfL + 0.01);
  hlRHouse.rotation.y = -0.16;
  bodyGroup.add(hlLHouse, hlRHouse);

  const hlGeo = new THREE.BoxGeometry(0.38, 0.048, 0.035);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(halfW - 0.38, 0.42, halfL + 0.042);
  hlL.rotation.y = 0.16;
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(-(halfW - 0.38), 0.42, halfL + 0.042);
  hlR.rotation.y = -0.16;
  bodyGroup.add(hlL, hlR);

  // Thin crisp white DRL eyebrow strip
  const drlGeo = new THREE.BoxGeometry(0.44, 0.016, 0.035);
  const dL = new THREE.Mesh(drlGeo, drlMat);
  dL.position.set(halfW - 0.38, 0.462, halfL + 0.045);
  dL.rotation.y = 0.16;
  const dR = new THREE.Mesh(drlGeo, drlMat);
  dR.position.set(-(halfW - 0.38), 0.462, halfL + 0.045);
  dR.rotation.y = -0.16;
  bodyGroup.add(dL, dR);

  // Wide lower front racing grille intake
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bodyWidth * 0.68, 0.16, 0.08),
    trimMat,
  );
  grille.position.set(0, 0.25, halfL + 0.02);
  bodyGroup.add(grille);

  // Full-width wraparound LED taillight blade inside dark housing
  const tlHouse = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bodyWidth * 0.88, 0.13, 0.06),
    trimMat,
  );
  tlHouse.position.set(0, 0.56, -(halfL + 0.072));
  const tlBar = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bodyWidth * 0.84, 0.062, 0.045),
    brakeLightMat,
  );
  tlBar.position.set(0, 0.56, -(halfL + 0.095));
  // Rear license plate recess & white reverse LED bar
  const rearPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.12, 0.05),
    trimMat,
  );
  rearPlate.position.set(0, 0.42, -(halfL + 0.08));
  const revL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, 0.032), reverseLightMat);
  revL.position.set(halfW * 0.48, 0.42, -(halfL + 0.095));
  const revR = revL.clone();
  revR.position.x = -halfW * 0.48;
  bodyGroup.add(tlHouse, tlBar, rearPlate, revL, revR);

  // Sleek flush aerodynamic door handles + subtle amber side indicator strips
  const handleGeo = new THREE.BoxGeometry(0.018, 0.02, 0.14);
  const hL = new THREE.Mesh(handleGeo, trimMat);
  hL.position.set(halfW - 0.04, 0.65, -0.02);
  const hR = hL.clone();
  hR.position.x = -(halfW - 0.04);
  const indGeo = new THREE.BoxGeometry(0.018, 0.018, 0.11);
  const iL = new THREE.Mesh(indGeo, indicatorMat);
  iL.position.set(halfW - 0.042, 0.46, spec.wheelbase * 0.25);
  const iR = iL.clone();
  iR.position.x = -(halfW - 0.042);
  bodyGroup.add(hL, hR, iL, iR);

  // Custom Livery Overlays (matched to beveled sculpted chassis surface per category!)
  const hoodPeakSurfaceY =
    (spec.category === 'muscle' ? 0.78 : spec.category === 'racing' ? 0.64 : 0.66) + 0.068;
  const noseSurfaceY =
    (spec.category === 'racing' ? 0.34 : spec.category === 'muscle' ? 0.56 : 0.38) + 0.068;
  const rearDeckSurfaceY =
    (spec.category === 'muscle' ? 0.82 : spec.category === 'hypercar' ? 0.74 : 0.78) + 0.068;
  const hoodZStart = halfL * 0.36;
  const hoodZEnd = halfL * 0.92;
  const hoodZMid = (hoodZStart + hoodZEnd) * 0.5;
  const hoodLen = hoodZEnd - hoodZStart;
  const hoodStartY = hoodPeakSurfaceY + 0.025;
  const hoodEndY = (hoodPeakSurfaceY + noseSurfaceY) * 0.5 + 0.14;
  const hoodSlopeAngle = Math.atan2(hoodStartY - hoodEndY, hoodLen);
  const hoodMidY = (hoodStartY + hoodEndY) * 0.5 + 0.008;

  const liveryStripes = new THREE.Group();
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, opacity: 0.95, transparent: true });
  const hoodStripeGeo = new THREE.BoxGeometry(0.14, 0.014, hoodLen);
  const roofStripeGeo = new THREE.BoxGeometry(0.14, 0.014, spec.bodyLength * 0.28);
  const deckStripeGeo = new THREE.BoxGeometry(0.14, 0.014, spec.bodyLength * 0.22);
  for (const sx of [-0.125, 0.125]) {
    const hoodStripe = new THREE.Mesh(hoodStripeGeo, stripeMat);
    hoodStripe.position.set(sx, hoodMidY, hoodZMid);
    hoodStripe.rotation.x = hoodSlopeAngle;
    liveryStripes.add(hoodStripe);

    const roofStripe = new THREE.Mesh(roofStripeGeo, stripeMat);
    roofStripe.position.set(sx, spec.bodyHeight + 0.018, -spec.bodyLength * 0.08);
    liveryStripes.add(roofStripe);

    const deckStripe = new THREE.Mesh(deckStripeGeo, stripeMat);
    deckStripe.position.set(sx, rearDeckSurfaceY - 0.015, -halfL * 0.56);
    deckStripe.rotation.x = -0.06;
    liveryStripes.add(deckStripe);
  }
  liveryStripes.visible = false;
  bodyGroup.add(liveryStripes);

  const liverySideNum = new THREE.Group();
  const roundelMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  const roundelGeo = new THREE.CircleGeometry(0.21, 18);
  const rL = new THREE.Mesh(roundelGeo, roundelMat);
  rL.position.set(halfW - 0.036, 0.49, 0.02);
  rL.rotation.y = Math.PI / 2;
  const rR = new THREE.Mesh(roundelGeo, roundelMat);
  rR.position.set(-(halfW - 0.036), 0.49, 0.02);
  rR.rotation.y = -Math.PI / 2;
  const sideAccentMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const accentBarL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.048, spec.wheelbase * 0.8), sideAccentMat);
  accentBarL.position.set(halfW - 0.04, 0.3, 0);
  const accentBarR = accentBarL.clone();
  accentBarR.position.x = -(halfW - 0.04);
  liverySideNum.add(rL, rR, accentBarL, accentBarR);
  liverySideNum.visible = false;
  bodyGroup.add(liverySideNum);

  const liveryTwoTone = new THREE.Group();
  const twoToneMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.55,
    roughness: 0.25,
    clearcoat: 1.0,
  });
  const ttHood = new THREE.Mesh(new THREE.BoxGeometry(spec.bodyWidth * 0.78, 0.014, hoodLen * 0.96), twoToneMat);
  ttHood.position.set(0, hoodMidY - 0.002, hoodZMid);
  ttHood.rotation.x = hoodSlopeAngle;
  const ttRoof = new THREE.Mesh(new THREE.BoxGeometry(spec.bodyWidth * 0.62, 0.032, spec.bodyLength * 0.3), twoToneMat);
  ttRoof.position.set(0, spec.bodyHeight + 0.01, -spec.bodyLength * 0.08);
  liveryTwoTone.add(ttHood, ttRoof);
  liveryTwoTone.visible = false;
  bodyGroup.add(liveryTwoTone);

  // Slim recessed side air intake ducts behind doors
  const ventGeo = new THREE.BoxGeometry(0.022, 0.075, 0.34);
  const vL = new THREE.Mesh(ventGeo, trimMat);
  vL.position.set(halfW - 0.048, 0.47, -0.34);
  vL.rotation.x = 0.08;
  const vR = vL.clone();
  vR.position.x = -(halfW - 0.048);
  bodyGroup.add(vL, vR);

  // Quad titanium exhaust tips + Nitro flame cones
  const nitroFlames: THREE.Mesh[] = [];
  const exhaustOffsets = spec.category === 'electric' ? [] : [-0.46, -0.32, 0.32, 0.46];
  const exGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.2, 12);
  exGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.08, 0.95, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (const ex of exhaustOffsets) {
    const tip = new THREE.Mesh(exGeo, wheelMat);
    tip.position.set(ex, 0.26, -(halfL + 0.15));
    bodyGroup.add(tip);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.26, -(halfL + 0.64));
    flame.visible = false;
    bodyGroup.add(flame);
    nitroFlames.push(flame);
  }
  if (spec.category === 'electric') {
    for (const ex of [-0.55, 0.55]) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(ex, 0.26, -(halfL + 0.56));
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);
    }
  }

  // Articulated 10-spoke racing wheels (positioned cleanly outside body bevels!)
  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const halfTrack = spec.trackWidth * 0.5 + 0.1;
  const frontZ = spec.wheelbase * 0.5;
  const rearZ = -spec.wheelbase * 0.5;
  const positions: Array<[number, number, number]> = [
    [halfTrack, spec.wheelRadius, frontZ],
    [-halfTrack, spec.wheelRadius, frontZ],
    [halfTrack, spec.wheelRadius, rearZ],
    [-halfTrack, spec.wheelRadius, rearZ],
  ];

  for (const [wx, wy, wz] of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    const wheelMesh = createRealisticWheel(
      spec.wheelRadius,
      spec.wheelWidth,
      wheelMat,
      tireMat,
      rotorMat,
      caliperMat,
    );
    pivot.add(wheelMesh);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelMeshes.push(wheelMesh);
  }

  // Grounded deep contact shadow beneath chassis
  if (shadowDiscMap) {
    const shadowGeo = new THREE.PlaneGeometry(spec.bodyWidth * 1.54, spec.bodyLength * 1.35);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMesh = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({
        map: shadowDiscMap,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    shadowMesh.position.set(0, 0.055, 0);
    root.add(shadowMesh);
  }

  return {
    root,
    bodyGroup,
    wheelPivots,
    wheelMeshes,
    steeringWheel,
    shiftLeds,
    brakeLightMat,
    reverseLightMat,
    headlightMat,
    rotorMat,
    paintMat,
    wheelMat,
    nitroFlames,
    damageSmokeOffset: new THREE.Vector3(0, 0.62, halfL * 0.65),
    cockpitAnchor: new THREE.Vector3(0.32, spec.bodyHeight * 0.85, -0.18),
    hoodAnchor: new THREE.Vector3(0, spec.bodyHeight * 0.84, halfL * 0.28),
    wheelAnchor: new THREE.Vector3(halfTrack + 0.42, spec.wheelRadius + 0.18, frontZ - 0.72),
    setAppearance: (hex: string, newFinish: PaintFinish, newWheelHex: string) => {
      applyFinishToMaterial(paintMat, hex, newFinish);
      wheelMat.color.set(newWheelHex);
    },
    setPbrPreview: (surface: PbrSurfaceId, settings: PbrMaterialSettings) => {
      const values = clampPbrSettings(settings);
      const material =
        surface === 'paint' ? paintMat :
        surface === 'carbon' ? carbonMat :
        surface === 'alloy' ? wheelMat :
        tireMat;
      material.metalness = values.metalness;
      material.roughness = values.roughness;
      if (material instanceof THREE.MeshPhysicalMaterial) {
        material.clearcoat = values.clearcoat;
      }
    },
    setLivery: (livery: LiveryId) => {
      liveryStripes.visible = livery === 'racing_stripes';
      liverySideNum.visible = livery === 'side_number';
      liveryTwoTone.visible = livery === 'two_tone';
    },
    setHeadlights: (on: boolean) => {
      headlightMat.emissiveIntensity = on ? 4.2 : 1.6;
    },
    setReverseLights: (on: boolean) => {
      reverseLightMat.color.setHex(on ? 0xf8fafc : 0x334155);
    },
    setBrakeHeat: (heat: number) => {
      const h = Math.max(0, Math.min(1, heat));
      rotorMat.emissiveIntensity = h > 0.15 ? (h - 0.15) * 4.2 : 0;
    },
    setRpmLights: (rpmNorm: number) => {
      for (let i = 0; i < shiftLeds.length; i++) {
        const thresh = 0.55 + (i / shiftLeds.length) * 0.42;
        if (rpmNorm >= thresh) {
          shiftLeds[i].color.setHex(i < 3 ? 0x22c55e : i < 6 ? 0xf59e0b : 0xef4444);
        } else {
          shiftLeds[i].color.setHex(0x1e293b);
        }
      }
    },
    setDamageVisual: (damagePercent: number) => {
      const d = Math.max(0, Math.min(1, damagePercent / 100));
      paintMat.roughness = 0.18 + d * 0.48;
      hullMesh.rotation.z = d > 0.35 ? (d - 0.35) * 0.048 : 0;
      if (d > 0.65) {
        headlightMat.emissiveIntensity *= 0.6;
      }
    },
  };
}
