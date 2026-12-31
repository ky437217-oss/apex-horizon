import * as THREE from 'three';

function setupTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor = true,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  groundMap: THREE.CanvasTexture;
  barrierMap: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  sponsorMap: THREE.CanvasTexture;
  buildingWindowMap: THREE.CanvasTexture;
  buildingWindowEmissive: THREE.CanvasTexture;
  shadowDiscMap: THREE.CanvasTexture;
  smokeSpriteMap: THREE.CanvasTexture;
  startBannerMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(
  maxAnisotropy: number,
  theme: {
    groundColor: string;
    roadColor: string;
    curbColorA: string;
    curbColorB: string;
    accentColor: string;
  },
): ProceduralTextureSet {
  const textures: THREE.CanvasTexture[] = [];

  // 1. Photorealistic weathered FIA racing asphalt (1024x512)
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 512;
  asphaltCanvas.height = 1024;
  const actx = asphaltCanvas.getContext('2d')!;
  actx.fillStyle = '#252930';
  actx.fillRect(0, 0, 512, 1024);

  // Subtle macro patch tonal variation (repaved tarmac strips & wear)
  for (let i = 0; i < 60; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 1024;
    const pw = 40 + Math.random() * 140;
    const ph = 80 + Math.random() * 240;
    const tone = Math.random() > 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.04)';
    actx.fillStyle = tone;
    actx.fillRect(px, py, pw, ph);
  }

  // Realistic rubberized dark racing-line grooves
  const tireGrooves = [110, 185, 326, 402];
  for (const gx of tireGrooves) {
    const grad = actx.createLinearGradient(gx - 34, 0, gx + 34, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(10,12,15,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = grad;
    actx.fillRect(gx - 34, 0, 68, 1024);
  }

  // Subtle longitudinal tar seal seams
  actx.fillStyle = 'rgba(12,14,18,0.45)';
  actx.fillRect(254, 0, 2, 1024);
  actx.fillRect(126, 0, 1.5, 1024);
  actx.fillRect(386, 0, 1.5, 1024);

  // Ultra-fine mineral aggregate micro-grain (never chunky white speckles!)
  for (let i = 0; i < 36000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 1024;
    const isLight = Math.random() > 0.48;
    actx.fillStyle = isLight
      ? `rgba(210,215,222,${0.018 + Math.random() * 0.032})`
      : `rgba(8,10,14,${0.04 + Math.random() * 0.06})`;
    actx.fillRect(x, y, 1.5, 1.5);
  }

  // Crisp weathered white FIA edge shoulder lines
  actx.fillStyle = 'rgba(228, 232, 238, 0.9)';
  actx.fillRect(18, 0, 11, 1024);
  actx.fillRect(483, 0, 11, 1024);

  // Center dashed line
  actx.fillStyle = 'rgba(232, 224, 198, 0.82)';
  for (let y = 0; y < 1024; y += 128) {
    actx.fillRect(252, y + 18, 8, 62);
  }

  // Subtle scuff marks across shoulder lines
  for (let i = 0; i < 180; i++) {
    actx.fillStyle = 'rgba(20,22,26,0.18)';
    const sideX = Math.random() > 0.5 ? 16 : 480;
    actx.fillRect(sideX + Math.random() * 14, Math.random() * 1024, 4, 18);
  }

  const asphaltMap = setupTexture(asphaltCanvas, maxAnisotropy, true, 1, 1);
  textures.push(asphaltMap);

  // 2. Asphalt micro-bump relief
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 14000; i++) {
    const g = 96 + Math.floor(Math.random() * 68);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  const asphaltBump = setupTexture(bumpCanvas, maxAnisotropy, false, 1, 2);
  textures.push(asphaltBump);

  // 3. Asphalt Roughness / Wet Puddle Map (subtle when dry, gleaming when wetLevel drops roughness!)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#ececec'; // ~0.92 dry matte tarmac
  rctx.fillRect(0, 0, 256, 512);
  // Subtle rubberized racing-line sheen variation
  for (const gx of [55, 92, 163, 200]) {
    const grad = rctx.createLinearGradient(gx - 20, 0, gx + 20, 0);
    grad.addColorStop(0, 'rgba(200,200,200,0)');
    grad.addColorStop(0.5, 'rgba(165,165,165,0.45)');
    grad.addColorStop(1, 'rgba(200,200,200,0)');
    rctx.fillStyle = grad;
    rctx.fillRect(gx - 20, 0, 40, 512);
  }
  // Organic damp patches that gleam under rain lighting without looking blotchy when dry
  for (let i = 0; i < 18; i++) {
    const px = 24 + Math.random() * 208;
    const py = Math.random() * 512;
    const pr = 18 + Math.random() * 34;
    const pg = rctx.createRadialGradient(px, py, 2, px, py, pr);
    pg.addColorStop(0, 'rgba(110,110,110,0.55)');
    pg.addColorStop(1, 'rgba(220,220,220,0)');
    rctx.fillStyle = pg;
    rctx.beginPath();
    rctx.arc(px, py, pr, 0, Math.PI * 2);
    rctx.fill();
  }
  const asphaltRoughness = setupTexture(roughCanvas, maxAnisotropy, false, 1, 1);
  textures.push(asphaltRoughness);

  // 4. Weathered FIA Racing Curb Texture
  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 128;
  curbCanvas.height = 256;
  const cctx = curbCanvas.getContext('2d')!;
  for (let i = 0; i < 4; i++) {
    cctx.fillStyle = i % 2 === 0 ? theme.curbColorA : theme.curbColorB;
    cctx.fillRect(0, i * 64, 128, 64);
    // Bevel shadow grooves between curb blocks
    cctx.fillStyle = 'rgba(0,0,0,0.28)';
    cctx.fillRect(0, i * 64, 128, 4);
  }
  // Black tire scuff marks
  for (let i = 0; i < 240; i++) {
    cctx.fillStyle = `rgba(14,16,20,${0.08 + Math.random() * 0.22})`;
    cctx.fillRect(Math.random() * 116, Math.random() * 256, 8 + Math.random() * 12, 3);
  }
  const curbMap = setupTexture(curbCanvas, maxAnisotropy, true, 1, 1);
  textures.push(curbMap);

  // 5. Organic Multi-Tone Meadow Grass / Soil Terrain (512x512, zero blurry stripes!)
  const groundCanvas = document.createElement('canvas');
  groundCanvas.width = 512;
  groundCanvas.height = 512;
  const gctx = groundCanvas.getContext('2d')!;
  gctx.fillStyle = theme.groundColor;
  gctx.fillRect(0, 0, 512, 512);
  // Broad organic soil/moss blotches
  for (let i = 0; i < 260; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const r = 14 + Math.random() * 44;
    const gg = gctx.createRadialGradient(gx, gy, 2, gx, gy, r);
    const tone = i % 3 === 0 ? 'rgba(22,38,16,0.24)' : i % 3 === 1 ? 'rgba(130,118,68,0.16)' : 'rgba(54,82,36,0.2)';
    gg.addColorStop(0, tone);
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    gctx.fillStyle = gg;
    gctx.beginPath();
    gctx.arc(gx, gy, r, 0, Math.PI * 2);
    gctx.fill();
  }
  // Fine blade/grain noise
  for (let i = 0; i < 16000; i++) {
    gctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.08)';
    gctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const groundMap = setupTexture(groundCanvas, maxAnisotropy, true, 48, 48);
  textures.push(groundMap);

  // 6. Concrete Trackside Barrier with Expansion Joints & Tire Scuffs
  const barCanvas = document.createElement('canvas');
  barCanvas.width = 256;
  barCanvas.height = 128;
  const brctx = barCanvas.getContext('2d')!;
  brctx.fillStyle = '#8b929c';
  brctx.fillRect(0, 0, 256, 128);
  // Subtle grime gradient darker near road bottom
  const bg = brctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, 'rgba(255,255,255,0.12)');
  bg.addColorStop(0.65, 'rgba(0,0,0,0.05)');
  bg.addColorStop(1, 'rgba(0,0,0,0.42)');
  brctx.fillStyle = bg;
  brctx.fillRect(0, 0, 256, 128);
  // Top & bottom guardrail steel beam lines
  brctx.fillStyle = '#cbd5e1';
  brctx.fillRect(0, 20, 256, 14);
  brctx.fillRect(0, 62, 256, 14);
  brctx.fillStyle = '#334155';
  brctx.fillRect(0, 34, 256, 4);
  brctx.fillRect(0, 76, 256, 4);
  // Vertical expansion joints
  brctx.fillStyle = 'rgba(15,18,22,0.45)';
  brctx.fillRect(0, 0, 4, 128);
  brctx.fillRect(126, 0, 4, 128);
  for (let i = 0; i < 1400; i++) {
    brctx.fillStyle = 'rgba(0,0,0,0.08)';
    brctx.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
  }
  const barrierMap = setupTexture(barCanvas, maxAnisotropy, true, 1, 1);
  textures.push(barrierMap);

  // 7. Granite / Alpine Rock Mountain Strata Texture
  const rockCanvas = document.createElement('canvas');
  rockCanvas.width = 256;
  rockCanvas.height = 256;
  const rkctx = rockCanvas.getContext('2d')!;
  const rgrad = rkctx.createLinearGradient(0, 0, 0, 256);
  rgrad.addColorStop(0, '#cfd8e3'); // Subtle high-altitude snow dust
  rgrad.addColorStop(0.28, '#737d87');
  rgrad.addColorStop(0.68, '#525b63');
  rgrad.addColorStop(1, '#3b4a3d'); // Lower forested foothills
  rkctx.fillStyle = rgrad;
  rkctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const ry = Math.random() * 256;
    rkctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.14)';
    rkctx.fillRect(Math.random() * 256, ry, 2 + Math.random() * 10, 2);
  }
  const rockMap = setupTexture(rockCanvas, maxAnisotropy, true, 2, 1);
  textures.push(rockMap);

  // 8. Motorsport Sponsor Advertising Board Texture
  const spCanvas = document.createElement('canvas');
  spCanvas.width = 512;
  spCanvas.height = 96;
  const spctx = spCanvas.getContext('2d')!;
  const ads = [
    { bg: '#0f172a', fg: '#f59e0b', text: 'APEX MOTORSPORT' },
    { bg: '#991b1b', fg: '#f8fafc', text: 'VALENTI CORSA' },
    { bg: '#1e293b', fg: '#38bdf8', text: 'CHRONO GP' },
    { bg: '#111827', fg: '#eab308', text: 'PIRELLA TIRES' },
  ];
  ads.forEach((ad, idx) => {
    const x = idx * 128;
    spctx.fillStyle = ad.bg;
    spctx.fillRect(x, 0, 128, 96);
    spctx.fillStyle = ad.fg;
    spctx.fillRect(x, 0, 128, 5);
    spctx.fillRect(x, 91, 128, 5);
    spctx.font = 'bold 14px sans-serif';
    spctx.textAlign = 'center';
    spctx.textBaseline = 'middle';
    spctx.fillText(ad.text, x + 64, 48);
  });
  const sponsorMap = setupTexture(spCanvas, maxAnisotropy, true, 1, 1);
  textures.push(sponsorMap);

  // 9. Skyscraper facade color + emissive window lights
  const winCanvas = document.createElement('canvas');
  winCanvas.width = 256;
  winCanvas.height = 512;
  const wctx = winCanvas.getContext('2d')!;
  wctx.fillStyle = '#1f2630';
  wctx.fillRect(0, 0, 256, 512);

  const emCanvas = document.createElement('canvas');
  emCanvas.width = 256;
  emCanvas.height = 512;
  const ectx = emCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 512);

  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 8; c++) {
      const wx = c * 32 + 5;
      const wy = r * 25 + 6;
      const lit = Math.random();
      if (lit > 0.52) {
        wctx.fillStyle = lit > 0.85 ? '#dce8f5' : '#6b7e96';
        ectx.fillStyle = lit > 0.9 ? theme.accentColor : lit > 0.72 ? '#ffd89a' : '#7dd3fc';
        ectx.fillRect(wx, wy, 22, 15);
      } else {
        wctx.fillStyle = '#2c384a';
      }
      wctx.fillRect(wx, wy, 22, 15);
    }
  }
  const buildingWindowMap = setupTexture(winCanvas, maxAnisotropy, true, 1, 1);
  const buildingWindowEmissive = setupTexture(emCanvas, maxAnisotropy, true, 1, 1);
  textures.push(buildingWindowMap, buildingWindowEmissive);

  // 10. Soft radial contact shadow disc for grounding cars
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const sgrad = sctx.createRadialGradient(64, 64, 18, 64, 64, 62);
  sgrad.addColorStop(0, 'rgba(0,0,0,0.92)');
  sgrad.addColorStop(0.58, 'rgba(0,0,0,0.52)');
  sgrad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 128, 128);
  const shadowDiscMap = new THREE.CanvasTexture(shadowCanvas);
  shadowDiscMap.needsUpdate = true;
  textures.push(shadowDiscMap);

  // 11. Soft smoke/spray puff sprite
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 64;
  smokeCanvas.height = 64;
  const smctx = smokeCanvas.getContext('2d')!;
  const smGrad = smctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  smGrad.addColorStop(0, 'rgba(255,255,255,0.85)');
  smGrad.addColorStop(0.45, 'rgba(235,240,248,0.45)');
  smGrad.addColorStop(1, 'rgba(255,255,255,0)');
  smctx.fillStyle = smGrad;
  smctx.fillRect(0, 0, 64, 64);
  const smokeSpriteMap = new THREE.CanvasTexture(smokeCanvas);
  smokeSpriteMap.needsUpdate = true;
  textures.push(smokeSpriteMap);

  // 12. Checkered Start/Finish Gantry Banner
  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 512;
  bannerCanvas.height = 128;
  const bnctx = bannerCanvas.getContext('2d')!;
  bnctx.fillStyle = '#090d14';
  bnctx.fillRect(0, 0, 512, 128);
  const sq = 16;
  for (let x = 0; x < 512; x += sq) {
    for (let y = 0; y < 24; y += sq) {
      bnctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#e2e8f0' : '#0f172a';
      bnctx.fillRect(x, y, sq, sq);
      bnctx.fillRect(x, 104 + y, sq, sq);
    }
  }
  bnctx.fillStyle = theme.accentColor;
  bnctx.font = 'bold 46px sans-serif';
  bnctx.textAlign = 'center';
  bnctx.textBaseline = 'middle';
  bnctx.fillText('APEX HORIZON', 256, 65);
  const startBannerMap = setupTexture(bannerCanvas, maxAnisotropy, true, 1, 1);
  textures.push(startBannerMap);

  // 13. Woven Carbon Fiber micro-texture
  const carbCanvas = document.createElement('canvas');
  carbCanvas.width = 64;
  carbCanvas.height = 64;
  const cbctx = carbCanvas.getContext('2d')!;
  cbctx.fillStyle = '#14171d';
  cbctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      cbctx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#232833' : '#101318';
      cbctx.fillRect(x, y, 6, 4);
      cbctx.fillStyle = '#1a1f28';
      cbctx.fillRect(x + 2, y + 4, 6, 4);
    }
  }
  const carbonMap = setupTexture(carbCanvas, maxAnisotropy, true, 6, 6);
  textures.push(carbonMap);

  return {
    asphaltMap,
    asphaltBump,
    asphaltRoughness,
    curbMap,
    groundMap,
    barrierMap,
    rockMap,
    sponsorMap,
    buildingWindowMap,
    buildingWindowEmissive,
    shadowDiscMap,
    smokeSpriteMap,
    startBannerMap,
    carbonMap,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
