import * as THREE from 'three';
import { sampleTrackAtS, type CompiledTrack } from './trackMath';
import type { ProceduralTextureSet } from './textures';
import type { WeatherId } from './types';

export interface EnvironmentRig {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  skyUniforms: {
    topColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunIntensity: { value: number };
    uCloudCover: { value: number };
    uCloudDarkness: { value: number };
  };
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rainPoints: THREE.Points;
  streetLampBulbs: THREE.MeshStandardMaterial;
  startLights: THREE.MeshBasicMaterial[];
  setWeatherLighting: (weather: WeatherId, timeOfDayHour: number) => void;
  updateSky: (dt: number) => void;
  updateRain: (playerX: number, playerY: number, playerZ: number, intensity: number, dt: number) => void;
  dispose: () => void;
}

function createRibbonGeometry(
  track: CompiledTrack,
  offsetLeft: number,
  offsetRight: number,
  yOffset: number,
  uvRepeatLen: number,
  uMin = 0,
  uMax = 1,
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const dist = i === n ? track.totalLength : s.s;
    const v = dist / uvRepeatLen;

    // Left edge (negative right vector = -rx, -rz)
    const lx = s.x - s.rx * offsetLeft;
    const lz = s.z - s.rz * offsetLeft;
    const rx = s.x + s.rx * offsetRight;
    const rz = s.z + s.rz * offsetRight;

    positions.push(lx, s.y + yOffset, lz);
    uvs.push(uMin, v);

    positions.push(rx, s.y + yOffset, rz);
    uvs.push(uMax, v);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Right-handed CCW winding facing UP (+Y):
      // a=left(z0), b=right(z0), c=left(z1) => (b-a)x(c-a) = (-X)x(+Z) = +Y
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createWallRibbonGeometry(
  track: CompiledTrack,
  side: -1 | 1, // -1 left, +1 right
  offsetFromCenter: number,
  height: number,
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const dist = i === n ? track.totalLength : s.s;
    const u = dist / 14;
    const wx = s.x + s.rx * side * offsetFromCenter;
    const wz = s.z + s.rz * side * offsetFromCenter;

    positions.push(wx, s.y - 0.3, wz);
    uvs.push(u, 0);
    positions.push(wx, s.y + height, wz);
    uvs.push(u, 1);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (side === 1) {
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildEnvironment(
  track: CompiledTrack,
  textures: ProceduralTextureSet,
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): EnvironmentRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const spec = track.spec;
  const theme = spec.theme;

  // Upgraded atmospheric sky dome with solar disc, Mie corona & drifting procedural FBM clouds
  const skyUniforms = {
    topColor: { value: new THREE.Color(theme.skyTop) },
    bottomColor: { value: new THREE.Color(theme.skyBottom) },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.28, 0.78).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uSunIntensity: { value: 1.0 },
    uCloudCover: { value: 0.42 },
    uCloudDarkness: { value: 0.12 },
  };
  const skyGeo = new THREE.SphereGeometry(980, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunIntensity;
      uniform float uCloudCover;
      uniform float uCloudDarkness;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p *= 2.08;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);

        // Smooth Rayleigh-inspired vertical gradient
        vec3 col = mix(bottomColor, topColor, pow(h, 0.52));

        // Solar disc + soft warm horizon corona (Mie scattering)
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float corona = pow(sunDot, 10.0) * 0.42 * uSunIntensity;
        float glow = pow(sunDot, 96.0) * 0.85 * uSunIntensity;
        float disc = smoothstep(0.9982, 0.9994, sunDot) * 2.2 * uSunIntensity;
        col += uSunColor * (corona + glow + disc) * smoothstep(-0.04, 0.08, d.y);

        // Soft drifting procedural cloud deck above horizon
        if (d.y > 0.025 && uCloudCover > 0.02) {
          vec2 cloudUv = d.xz / (d.y + 0.22) * 1.45 + vec2(uTime * 0.012, uTime * 0.005);
          float n = fbm(cloudUv);
          float threshold = mix(0.76, 0.26, uCloudCover);
          float cloudMask = smoothstep(threshold, threshold + 0.28, n);
          float horizonFade = smoothstep(0.025, 0.24, d.y);

          // Sunlit silver-gold rim & cooler cloud belly
          vec3 cloudLit = mix(vec3(0.94, 0.95, 0.97), uSunColor, 0.35 * uSunIntensity);
          vec3 cloudShade = mix(bottomColor * 0.72, vec3(0.24, 0.28, 0.35), uCloudDarkness);
          float shade = smoothstep(0.35, 0.85, n);
          vec3 cloudCol = mix(cloudShade, cloudLit, shade * (0.45 + 0.55 * pow(sunDot, 2.0)));
          col = mix(col, cloudCol, cloudMask * horizonFade * 0.82);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // Horizon-matched fog
  scene.fog = new THREE.FogExp2(theme.fogColor, 0.0021);
  scene.background = new THREE.Color(theme.fogColor);

  // Physically based lighting rig: warm directional key sun + cool hemisphere sky/ground bounce
  const hemiLight = new THREE.HemisphereLight(0xaad0ff, 0x3b352d, 0.78);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff0d4, 2.35);
  sunLight.position.set(160, 140, 120);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 550;
    const d = 135;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
  }
  group.add(sunLight);

  // Subdivided terrain with gentle rolling relief, flattened around the racing corridor.
  const terrainSize = 1900;
  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
  const reliefSamples = track.samples.filter((_, index) => index % 4 === 0);
  const terrainReliefAt = (worldX: number, worldZ: number): number => {
    let nearestSq = Number.POSITIVE_INFINITY;
    for (const sample of reliefSamples) {
      const dx = worldX - sample.x;
      const dz = worldZ - sample.z;
      nearestSq = Math.min(nearestSq, dx * dx + dz * dz);
    }
    const distance = Math.sqrt(nearestSq);
    const blend = THREE.MathUtils.smoothstep(distance, 52, 250);
    const broad =
      Math.sin(worldX * 0.007 + worldZ * 0.004) * 2.8 +
      Math.cos(worldZ * 0.006 - worldX * 0.003) * 2.2;
    const detail = Math.sin((worldX - worldZ) * 0.018) * 0.65;
    return (broad + detail) * blend;
  };

  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const terrainPositions = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < terrainPositions.count; i++) {
    const worldX = cx + terrainPositions.getX(i);
    const worldZ = cz + terrainPositions.getZ(i);
    terrainPositions.setY(i, terrainReliefAt(worldX, worldZ));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.groundMap,
    normalMap: textures.groundNormal,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: textures.groundRoughness,
    roughness: 0.94,
    metalness: 0.015,
    envMapIntensity: 0.22,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.position.set(cx, -0.35, cz);
  terrain.receiveShadow = true;
  group.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // Ocean water plane on Coastal track
  if (spec.id === 'coastal') {
    const seaGeo = new THREE.PlaneGeometry(1900, 1900);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b5e8a,
      roughness: 0.14,
      metalness: 0.35,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.position.set(cx - 560, 0.2, cz);
    group.add(sea);
    disposables.push(seaGeo, seaMat);
  }

  // Asphalt road ribbon mesh with roughnessMap (dry matte tarmac + glossy rubber & wet puddle patches!)
  const hw = track.halfWidth;
  const roadGeo = createRibbonGeometry(track, hw, hw, 0.04, 18);
  const roadMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: textures.asphaltRoughness,
    roughness: spec.id === 'night_city' ? 0.66 : 0.94,
    metalness: 0.015,
    clearcoat: 0.08,
    clearcoatRoughness: 0.48,
    envMapIntensity: spec.id === 'night_city' ? 0.42 : 0.2,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  // Left & Right rumble curbs
  const curbW = 1.25;
  const curbGeoL = createRibbonGeometry(track, hw + curbW, -hw + 0.05, 0.065, 10);
  const curbGeoR = createRibbonGeometry(track, -hw + 0.05, hw + curbW, 0.065, 10);
  const curbMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.curbMap,
    normalMap: textures.curbNormal,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: textures.curbRoughness,
    roughness: 0.82,
    metalness: 0.015,
    clearcoat: 0.06,
    clearcoatRoughness: 0.62,
    envMapIntensity: 0.26,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const curbL = new THREE.Mesh(curbGeoL, curbMat);
  const curbR = new THREE.Mesh(curbGeoR, curbMat);
  group.add(curbL, curbR);
  disposables.push(curbGeoL, curbGeoR, curbMat);

  // Shoulder gravel / concrete apron
  const apronGeoL = createRibbonGeometry(track, track.barrierHalfWidth + 0.3, -hw - curbW, 0.02, 16);
  const apronGeoR = createRibbonGeometry(track, -hw - curbW, track.barrierHalfWidth + 0.3, 0.02, 16);
  const apronMat = new THREE.MeshStandardMaterial({
    color: spec.id === 'desert' ? 0x9b7a58 : 0x5c6169,
    normalMap: textures.groundNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: textures.groundRoughness,
    roughness: 0.94,
    metalness: 0.015,
    envMapIntensity: 0.2,
  });
  group.add(new THREE.Mesh(apronGeoL, apronMat), new THREE.Mesh(apronGeoR, apronMat));
  disposables.push(apronGeoL, apronGeoR, apronMat);

  // Textured concrete barrier & steel guardrail ribbons
  const wallMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.barrierMap,
    normalMap: textures.barrierNormal,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: textures.barrierRoughness,
    roughness: 0.76,
    metalness: 0.12,
    clearcoat: 0.16,
    clearcoatRoughness: 0.36,
    envMapIntensity: 0.42,
    side: THREE.DoubleSide,
  });
  const wallL = createWallRibbonGeometry(track, -1, track.barrierHalfWidth, 1.12);
  const wallR = createWallRibbonGeometry(track, 1, track.barrierHalfWidth, 1.12);
  group.add(new THREE.Mesh(wallL, wallMat), new THREE.Mesh(wallR, wallMat));
  disposables.push(wallL, wallR, wallMat);

  const dummy = new THREE.Object3D();

  // Trackside angled sponsor advertising boards around straight & corners
  const sponsorGeo = new THREE.BoxGeometry(0.28, 1.25, 11.5);
  const sponsorMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.sponsorMap,
    roughness: 0.34,
    metalness: 0.16,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.5,
  });
  const sponsorCount = Math.max(16, Math.floor(track.totalLength / 52));
  const sponsors = new THREE.InstancedMesh(sponsorGeo, sponsorMat, sponsorCount);
  for (let i = 0; i < sponsorCount; i++) {
    const s = sampleTrackAtS(track, i * 52 + 8);
    const side = i % 2 === 0 ? 1 : -1;
    const ox = s.x + s.rx * side * (track.barrierHalfWidth + 0.55);
    const oz = s.z + s.rz * side * (track.barrierHalfWidth + 0.55);
    dummy.position.set(ox, s.y + 1.55, oz);
    dummy.rotation.set(0, Math.atan2(s.tx, s.tz) + (side === 1 ? Math.PI : 0), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sponsors.setMatrixAt(i, dummy.matrix);
  }
  sponsors.computeBoundingSphere();
  group.add(sponsors);
  disposables.push(sponsorGeo, sponsorMat);

  // Start / Finish Gantry Arch + Starting Lights
  const startSample = sampleTrackAtS(track, 0);
  const gantry = new THREE.Group();
  gantry.position.set(startSample.x, startSample.y, startSample.z);
  gantry.rotation.y = Math.atan2(startSample.tx, startSample.tz);

  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x1e2430,
    roughness: 0.38,
    metalness: 0.78,
  });
  const pillarGeo = new THREE.BoxGeometry(0.95, 9.4, 0.95);
  const pLeft = new THREE.Mesh(pillarGeo, pillarMat);
  pLeft.position.set(hw + 2.2, 4.7, 0);
  const pRight = pLeft.clone();
  pRight.position.x = -(hw + 2.2);
  gantry.add(pLeft, pRight);

  const bannerGeo = new THREE.BoxGeometry(hw * 2 + 5.2, 2.35, 1.25);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.startBannerMap,
    emissive: 0x2a3345,
    emissiveIntensity: 0.55,
    roughness: 0.34,
  });
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(0, 8.3, 0);
  gantry.add(banner);

  // 5 starting light pods
  const startLights: THREE.MeshBasicMaterial[] = [];
  const podGeo = new THREE.CircleGeometry(0.32, 12);
  for (let i = 0; i < 5; i++) {
    const lMat = new THREE.MeshBasicMaterial({ color: 0x22262e });
    const lMesh = new THREE.Mesh(podGeo, lMat);
    lMesh.position.set((i - 2) * 1.15, 6.85, -0.64);
    lMesh.rotation.y = Math.PI;
    gantry.add(lMesh);
    startLights.push(lMat);
  }
  // Checkered start/finish line decal under gantry
  const lineGeo = new THREE.PlaneGeometry(hw * 2, 2.3);
  lineGeo.rotateX(-Math.PI / 2);
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.position.set(0, 0.08, 0);
  gantry.add(lineMesh);

  group.add(gantry);
  disposables.push(pillarMat, pillarGeo, bannerGeo, bannerMat, podGeo, lineGeo, lineMat);

  // Street lamps along the circuit (InstancedMesh)
  const streetLampBulbs = new THREE.MeshStandardMaterial({
    color: 0xfff5db,
    emissive: spec.id === 'night_city' ? 0x38bdf8 : 0xffd28a,
    emissiveIntensity: spec.id === 'night_city' ? 3.0 : 0.4,
    roughness: 0.2,
  });
  const lampCount = Math.floor(track.totalLength / 42);
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x272d38, roughness: 0.48, metalness: 0.72 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const bulbGeo = new THREE.BoxGeometry(1.85, 0.2, 0.45);
  const bulbs = new THREE.InstancedMesh(bulbGeo, streetLampBulbs, lampCount);

  for (let i = 0; i < lampCount; i++) {
    const s = sampleTrackAtS(track, i * 42 + 12);
    const side = i % 2 === 0 ? 1 : -1;
    const ox = s.x + s.rx * side * (track.barrierHalfWidth + 1.4);
    const oz = s.z + s.rz * side * (track.barrierHalfWidth + 1.4);
    dummy.position.set(ox, s.y + 3.8, oz);
    dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    const bx = s.x + s.rx * side * (track.barrierHalfWidth + 0.45);
    const bz = s.z + s.rz * side * (track.barrierHalfWidth + 0.45);
    dummy.position.set(bx, s.y + 7.55, bz);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
  }
  poles.computeBoundingSphere();
  bulbs.computeBoundingSphere();
  group.add(poles, bulbs);
  disposables.push(poleGeo, poleMat, bulbGeo, streetLampBulbs);

  // Deterministic pseudo-random helper for organic natural variation
  const rng = (seed: number) => {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  if (spec.id === 'city' || spec.id === 'night_city') {
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.buildingWindowMap,
      normalMap: textures.buildingNormal,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughnessMap: textures.buildingRoughness,
      emissive: 0xffffff,
      emissiveMap: textures.buildingWindowEmissive,
      emissiveIntensity: spec.id === 'night_city' ? 1.35 : 0.25,
      roughness: 0.38,
      metalness: 0.5,
      clearcoat: 0.36,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.76,
    });
    const bCount = 132;
    const buildings = new THREE.InstancedMesh(bGeo, bMat, bCount);
    const col = new THREE.Color();

    for (let i = 0; i < bCount; i++) {
      const s = sampleTrackAtS(track, (i / bCount) * track.totalLength);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = track.barrierHalfWidth + 16 + rng(i * 1.7) * 42;
      const w = 12 + rng(i * 2.3) * 14;
      const h = 22 + rng(i * 3.1) * 78;
      const d = 12 + rng(i * 4.7) * 16;
      const bx = s.x + s.rx * side * dist;
      const bz = s.z + s.rz * side * dist;
      dummy.position.set(bx, h * 0.5 - 0.3 + terrainReliefAt(bx, bz), bz);
      dummy.rotation.set(0, Math.atan2(s.tx, s.tz) + (rng(i) - 0.5) * 0.2, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      buildings.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.58 + rng(i * 5) * 0.08, 0.12, spec.id === 'night_city' ? 0.55 + rng(i * 6) * 0.3 : 0.72 + rng(i * 6) * 0.2);
      buildings.setColorAt(i, col);
    }
    buildings.computeBoundingSphere();
    group.add(buildings);
    disposables.push(bGeo, bMat);
  } else if (spec.id === 'desert') {
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rockMap,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(0.78, 0.78),
      roughnessMap: textures.rockRoughness,
      roughness: 0.96,
      metalness: 0.005,
      envMapIntensity: 0.24,
      flatShading: true,
    });
    const rCount = 136;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rCount);
    const col = new THREE.Color();
    for (let i = 0; i < rCount; i++) {
      const s = sampleTrackAtS(track, (i / rCount) * track.totalLength);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = track.barrierHalfWidth + 14 + rng(i * 2.9) * 85;
      const sc = 4 + rng(i * 4.1) * 20;
      const h = sc * (0.8 + rng(i * 5.2) * 1.4);
      const rx = s.x + s.rx * side * dist;
      const rz = s.z + s.rz * side * dist;
      dummy.position.set(rx, h * 0.35 - 0.3 + terrainReliefAt(rx, rz), rz);
      dummy.rotation.set(0, rng(i) * Math.PI * 2, 0);
      dummy.scale.set(sc * 1.25, h, sc * 0.9);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.06 + rng(i * 7) * 0.03, 0.42, 0.56 + rng(i * 8) * 0.18);
      rocks.setColorAt(i, col);
    }
    rocks.computeBoundingSphere();
    group.add(rocks);
    disposables.push(rockGeo, rockMat);
  } else {
    // 3-tier detailed evergreen pine trees (or coastal palms) with organic variation
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.46, 5.6, 6);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x3f2d20,
      roughness: 0.96,
      envMapIntensity: 0.12,
    });
    const crownLowGeo = new THREE.ConeGeometry(2.95, 5.2, 8);
    const crownMidGeo = new THREE.ConeGeometry(2.3, 4.7, 8);
    const crownHighGeo = new THREE.ConeGeometry(1.55, 4.2, 7);
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.15,
      flatShading: true,
    });
    const tCount = 225;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, tCount);
    const crownsLow = new THREE.InstancedMesh(crownLowGeo, crownMat, tCount);
    const crownsMid = new THREE.InstancedMesh(crownMidGeo, crownMat, tCount);
    const crownsHigh = new THREE.InstancedMesh(crownHighGeo, crownMat, tCount);
    const col = new THREE.Color();

    for (let i = 0; i < tCount; i++) {
      // Keep grandstand & pit-lane zone clear on Apex Grand Circuit main straight
      const distAlong = (i / tCount) * track.totalLength;
      const nearStart = spec.id === 'circuit' && (distAlong < 95 || distAlong > track.totalLength - 45);
      const s = sampleTrackAtS(track, distAlong);
      const side = spec.id === 'coastal' ? (i % 3 === 0 ? -1 : 1) : (i % 2 === 0 ? 1 : -1);
      const minOffset = nearStart ? track.barrierHalfWidth + 36 : track.barrierHalfWidth + 9;
      const dist = minOffset + rng(i * 3.3) * 68;
      const sc = 0.78 + rng(i * 4.4) * 0.92;
      const tx = s.x + s.rx * side * dist;
      const tz = s.z + s.rz * side * dist;

      const leanX = (rng(i * 9.1) - 0.5) * 0.06;
      const leanZ = (rng(i * 8.3) - 0.5) * 0.06;

      const groundRelief = terrainReliefAt(tx, tz);
      dummy.position.set(tx, s.y + groundRelief + 2.45 * sc - 0.3, tz);
      dummy.rotation.set(leanX, rng(i) * Math.PI, leanZ);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, s.y + groundRelief + 4.8 * sc - 0.3, tz);
      dummy.scale.set(sc * (spec.id === 'coastal' ? 1.25 : 1), sc, sc);
      dummy.updateMatrix();
      crownsLow.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, s.y + groundRelief + 7.2 * sc - 0.3, tz);
      dummy.rotation.set(leanX, rng(i) * Math.PI + 0.55, leanZ);
      dummy.scale.set(sc * (spec.id === 'coastal' ? 1.05 : 1), sc, sc);
      dummy.updateMatrix();
      crownsMid.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, s.y + groundRelief + 9.4 * sc - 0.3, tz);
      dummy.rotation.set(leanX, rng(i) * Math.PI + 1.1, leanZ);
      dummy.scale.set(sc * (spec.id === 'coastal' ? 0.85 : 1), sc, sc);
      dummy.updateMatrix();
      crownsHigh.setMatrixAt(i, dummy.matrix);

      const hue = spec.id === 'coastal' ? 0.27 : 0.33 + rng(i * 5.7) * 0.04;
      col.setHSL(hue, 0.42, 0.07 + rng(i * 6.8) * 0.04);
      crownsLow.setColorAt(i, col);
      col.setHSL(hue, 0.44, 0.095 + rng(i * 7.0) * 0.04);
      crownsMid.setColorAt(i, col);
      col.setHSL(hue, 0.46, 0.13 + rng(i * 7.2) * 0.05);
      crownsHigh.setColorAt(i, col);
    }
    trunks.computeBoundingSphere();
    crownsLow.computeBoundingSphere();
    crownsMid.computeBoundingSphere();
    crownsHigh.computeBoundingSphere();
    group.add(trunks, crownsLow, crownsMid, crownsHigh);
    disposables.push(trunkGeo, trunkMat, crownLowGeo, crownMidGeo, crownHighGeo, crownMat);

    // Instanced low roadside bushes/shrubs for natural organic ground cover
    const bushGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.14,
      flatShading: true,
    });
    const bushCount = 220;
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
    for (let i = 0; i < bushCount; i++) {
      const distAlong = (i / bushCount) * track.totalLength;
      const s = sampleTrackAtS(track, distAlong);
      const side = i % 2 === 0 ? -1 : 1;
      const dist = track.barrierHalfWidth + 3.2 + rng(i * 6.1) * 14;
      const sx = 0.9 + rng(i * 4.3) * 1.4;
      const sy = 0.55 + rng(i * 2.7) * 0.65;
      const bx = s.x + s.rx * side * dist;
      const bz = s.z + s.rz * side * dist;
      dummy.position.set(bx, s.y + terrainReliefAt(bx, bz) + sy * 0.38 - 0.28, bz);
      dummy.rotation.set(0, rng(i) * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sx * (0.8 + rng(i * 5.9) * 0.5));
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.28 + rng(i * 3.1) * 0.08, 0.38, 0.12 + rng(i * 8.1) * 0.07);
      bushes.setColorAt(i, col);
    }
    bushes.computeBoundingSphere();
    group.add(bushes);
    disposables.push(bushGeo, bushMat);

    // Tiered Stadium Grandstand + Spectators + Opposite Pit-Lane Garages on Apex Grand Circuit
    if (spec.id === 'circuit') {
      const gsGroup = new THREE.Group();
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82, envMapIntensity: 0.25 });
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88, envMapIntensity: 0.2 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.78 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.42 });
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.85 });

      const grandstandX = startSample.x + startSample.rx * (hw + 19);
      const grandstandZ = startSample.z + startSample.rz * (hw + 19) + startSample.tz * 24;
      gsGroup.position.set(grandstandX, startSample.y + terrainReliefAt(grandstandX, grandstandZ), grandstandZ);
      gsGroup.rotation.y = Math.atan2(startSample.tx, startSample.tz);

      // Front fascia wall with racing stripe
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 74), baseMat);
      wall.position.set(-6.2, 1.1, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 74), accentMat);
      stripe.position.set(-6.25, 2.1, 0);
      gsGroup.add(wall, stripe);

      // 5 stepped seating tiers
      for (let t = 0; t < 5; t++) {
        const tier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 74), t % 2 === 0 ? seatMat : baseMat);
        tier.position.set(-4.6 + t * 2.4, 2.2 + t * 1.1, 0);
        gsGroup.add(tier);
      }

      // Instanced spectators seated across all 5 tiers with varied clothing hues
      const specGeo = new THREE.BoxGeometry(0.5, 0.92, 0.48);
      const specMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        envMapIntensity: 0.2,
      });
      const specCount = 260;
      const spectators = new THREE.InstancedMesh(specGeo, specMat, specCount);
      const headGeo = new THREE.SphereGeometry(0.22, 10, 8);
      const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
      const spectatorHeads = new THREE.InstancedMesh(headGeo, headMat, specCount);
      for (let i = 0; i < specCount; i++) {
        const tier = i % 5;
        const z = -34 + ((Math.floor(i / 5) + 0.5) / (specCount / 5)) * 68 + (rng(i * 4.2) - 0.5) * 0.6;
        const x = -4.8 + tier * 2.4 + (rng(i * 2.3) - 0.5) * 0.4;
        const y = 3.12 + tier * 1.1 + rng(i * 1.7) * 0.08;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, (rng(i * 7.1) - 0.5) * 0.4, 0);
        const hVar = 0.88 + rng(i * 3.9) * 0.24;
        dummy.scale.set(1, hVar, 1);
        dummy.updateMatrix();
        spectators.setMatrixAt(i, dummy.matrix);

        // Realistic spectator jacket palette (reds, blues, whites, blacks, golds)
        const palette = [0xd92626, 0x1d4ed8, 0xe2e8f0, 0x1e293b, 0xf59e0b, 0x059669, 0x64748b];
        col.setHex(palette[Math.floor(rng(i * 9.3) * palette.length)]);
        spectators.setColorAt(i, col);

        const headDummy = new THREE.Object3D();
        headDummy.position.set(x, y + 0.62, z);
        headDummy.rotation.copy(dummy.rotation);
        headDummy.scale.setScalar(0.92);
        headDummy.updateMatrix();
        spectatorHeads.setMatrixAt(i, headDummy.matrix);
        spectatorHeads.setColorAt(i, col);
      }
      spectators.computeBoundingSphere();
      spectatorHeads.computeBoundingSphere();
      gsGroup.add(spectators, spectatorHeads);

      // Cantilevered dark steel roof canopy + vertical trusses
      const roof = new THREE.Mesh(new THREE.BoxGeometry(18.5, 0.72, 76), roofMat);
      roof.position.set(0.5, 11.4, 0);
      roof.rotation.z = 0.08;
      gsGroup.add(roof);

      const postGeo = new THREE.BoxGeometry(0.65, 11.6, 0.65);
      for (let z = -30; z <= 30; z += 15) {
        const post = new THREE.Mesh(postGeo, steelMat);
        post.position.set(6.8, 5.8, z);
        gsGroup.add(post);
      }

      group.add(gsGroup);

      // Two additional roofed spectator stands make the Grand Circuit feel like a live race venue.
      const addRemoteGrandstand = (fraction: number, side: number) => {
        const sample = sampleTrackAtS(track, track.totalLength * fraction);
        const standX = sample.x + sample.rx * side * (hw + 20);
        const standZ = sample.z + sample.rz * side * (hw + 20);
        const stand = gsGroup.clone(true);
        stand.position.set(standX, sample.y + terrainReliefAt(standX, standZ), standZ);
        stand.rotation.y = Math.atan2(sample.tx, sample.tz);
        group.add(stand);
      };
      addRemoteGrandstand(0.28, 1);
      addRemoteGrandstand(0.72, -1);

      // Opposite Pit-Lane Garage Complex & Race Control Tower
      const pitGroup = new THREE.Group();
      const pitX = startSample.x - startSample.rx * (hw + 17);
      const pitZ = startSample.z - startSample.rz * (hw + 17) + startSample.tz * 24;
      pitGroup.position.set(pitX, startSample.y + terrainReliefAt(pitX, pitZ), pitZ);
      pitGroup.rotation.y = Math.atan2(startSample.tx, startSample.tz);

      const pitMain = new THREE.Mesh(new THREE.BoxGeometry(12, 5.2, 68), baseMat);
      pitMain.position.set(0, 2.6, 0);
      pitGroup.add(pitMain);

      const pitFascia = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.85, 69), roofMat);
      pitFascia.position.set(0.3, 5.5, 0);
      pitGroup.add(pitFascia);

      const pitStripe = new THREE.Mesh(new THREE.BoxGeometry(12.9, 0.28, 69), accentMat);
      pitStripe.position.set(0.35, 5.15, 0);
      pitGroup.add(pitStripe);

      // Recessed dark garage bays with warm bay light strips FACING the racing straight (-X toward track center)
      const bayMat = new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.7 });
      const bayLightMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      for (let z = -26; z <= 26; z += 10.4) {
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.3, 7.6), bayMat);
        bay.position.set(-6.0, 1.65, z);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 6.2), bayLightMat);
        strip.position.set(-6.02, 3.15, z);
        pitGroup.add(bay, strip);
      }

      // Upper VIP Race Control glass box overlooking the track
      const vipGlass = new THREE.Mesh(
        new THREE.BoxGeometry(6.5, 3.4, 22),
        new THREE.MeshPhysicalMaterial({
          color: 0x16243a,
          roughness: 0.08,
          metalness: 0.82,
          clearcoat: 1.0,
        }),
      );
      vipGlass.position.set(1.0, 7.6, -12);
      const vipRoof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.5, 23.5), roofMat);
      vipRoof.position.set(1.0, 9.5, -12);
      pitGroup.add(vipGlass, vipRoof);

      group.add(pitGroup);
      disposables.push(baseMat, seatMat, roofMat, accentMat, steelMat, postGeo, specGeo, specMat, headGeo, headMat, bayMat, bayLightMat);
    }
  }

  // Illuminated Highway Tunnel Archway on City, Night City & Mountain circuits
  if (spec.id === 'city' || spec.id === 'night_city' || spec.id === 'mountain') {
    const tunMat = new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      roughness: 0.82,
      metalness: 0.22,
      envMapIntensity: 0.2,
    });
    const tunStripMat = new THREE.MeshBasicMaterial({
      color: spec.id === 'night_city' ? 0x38bdf8 : 0xfde68a,
    });
    const tunStart = track.totalLength * 0.48;
    const tunSegs = 6;
    const spanW = track.barrierHalfWidth * 2 + 1.2;
    for (let i = 0; i < tunSegs; i++) {
      const ts = sampleTrackAtS(track, tunStart + i * 11.5);
      const arch = new THREE.Group();
      arch.position.set(ts.x, ts.y, ts.z);
      arch.rotation.y = Math.atan2(ts.tx, ts.tz);

      const wallLMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.6, 12.2), tunMat);
      wallLMesh.position.set(spanW * 0.5, 3.8, 0);
      const wallRMesh = wallLMesh.clone();
      wallRMesh.position.x = -spanW * 0.5;
      const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(spanW + 1.2, 0.9, 12.2), tunMat);
      roofMesh.position.set(0, 7.8, 0);
      const ceilingLight = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 7.2), tunStripMat);
      ceilingLight.position.set(0, 7.32, 0);
      arch.add(wallLMesh, wallRMesh, roofMesh, ceilingLight);
      group.add(arch);
    }
    disposables.push(tunMat, tunStripMat);
  }

  // Trackside Corner Braking Distance Marker Boards (100 / 200 / 300 style)
  const makeBoardTex = (label: string) => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#d92626';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 118, 118);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 64, 68);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const boardGeo = new THREE.BoxGeometry(1.25, 1.25, 0.16);
  const boardTexList = [makeBoardTex('300'), makeBoardTex('200'), makeBoardTex('100')];
  const boardMats = boardTexList.map(
    (tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1 }),
  );
  // Find up to 2 sharpest corners and place 300 / 200 / 100 braking boards approaching them
  let placedCorners = 0;
  for (let i = 30; i < track.samples.length - 30 && placedCorners < 2; i += 45) {
    if (Math.abs(track.samples[i].curvature) > 0.011) {
      const side = track.samples[i].curvature > 0 ? -1 : 1;
      [300, 200, 100].forEach((distM, bIdx) => {
        const bs = sampleTrackAtS(track, track.samples[i].s - distM * 0.25);
        const bm = new THREE.Mesh(boardGeo, boardMats[bIdx]);
        bm.position.set(
          bs.x + bs.rx * side * (track.barrierHalfWidth + 1.8),
          bs.y + 1.8,
          bs.z + bs.rz * side * (track.barrierHalfWidth + 1.8),
        );
        bm.rotation.y = Math.atan2(bs.tx, bs.tz);
        group.add(bm);
      });
      placedCorners++;
    }
  }
  disposables.push(boardGeo, ...boardTexList, ...boardMats);

  // Broad textured distant mountain ridges (granite strata + snow-dusted peaks)
  const ridgeGeo = new THREE.DodecahedronGeometry(98, 3);
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: spec.id === 'desert' ? 0xc4956a : spec.id === 'night_city' ? 0x222c42 : 0xbcc7d4,
    map: textures.rockMap,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(0.84, 0.84),
    roughnessMap: textures.rockRoughness,
    roughness: 0.97,
    metalness: 0.005,
    envMapIntensity: 0.2,
    flatShading: true,
  });
  const ridgeCount = 28;
  const ridges = new THREE.InstancedMesh(ridgeGeo, ridgeMat, ridgeCount);
  for (let i = 0; i < ridgeCount; i++) {
    const a = (i / ridgeCount) * Math.PI * 2;
    const rad = 590 + rng(i * 9.1) * 170;
    const hScale = 0.45 + rng(i * 3.7) * 0.62;
    const wScale = 1.65 + rng(i * 2.1) * 1.15;
    const ridgeX = cx + Math.cos(a) * rad;
     const ridgeZ = cz + Math.sin(a) * rad;
     dummy.position.set(ridgeX, -10 + hScale * 34 + terrainReliefAt(ridgeX, ridgeZ), ridgeZ);
    dummy.rotation.set(0, a + rng(i) * 0.8, 0);
    dummy.scale.set(wScale, hScale, 1.45);
    dummy.updateMatrix();
    ridges.setMatrixAt(i, dummy.matrix);
  }
  ridges.computeBoundingSphere();
  group.add(ridges);
  disposables.push(ridgeGeo, ridgeMat);

  // 3D Weather Rain Particle Field (drawRange scaled by light vs heavy rain intensity)
  const rainCount = 900;
  const rainPositions = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 90;
    rainPositions[i * 3 + 1] = Math.random() * 45;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xcbe3ff,
    size: 0.44,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  rainPoints.frustumCulled = false;
  group.add(rainPoints);
  disposables.push(rainGeo, rainMat);

  scene.add(group);

  const setWeatherLighting = (weather: WeatherId, timeOfDayHour: number) => {
    const isNight =
      weather === 'night' ||
      (spec.id === 'night_city' && weather !== 'sunny') ||
      timeOfDayHour < 6 ||
      timeOfDayHour > 20;

    let topHex = theme.skyTop;
    let botHex = theme.skyBottom;
    let fogHex = theme.fogColor;
    let fogDensity = 0.0019;
    let sunInt = 2.35;
    let hemiInt = 0.78;
    let sunColor = 0xfff0d4;
    let lampEmissive = 0.35;
    let cloudCover = 0.36;
    let cloudDarkness = 0.08;
    let sunSkyIntensity = 1.05;

    if (weather === 'cloudy') {
      topHex = '#4b5b70';
      botHex = '#9ba9b8';
      fogHex = '#96a5b5';
      fogDensity = 0.0032;
      sunInt = 1.25;
      hemiInt = 0.92;
      cloudCover = 0.76;
      cloudDarkness = 0.32;
      sunSkyIntensity = 0.35;
      roadMat.roughness = 0.96;
      roadMat.metalness = 0.015;
      roadMat.clearcoat = 0.1;
      roadMat.clearcoatRoughness = 0.46;
      roadMat.envMapIntensity = 0.16;
    } else if (weather === 'light_rain') {
      topHex = '#3b4a5e';
      botHex = '#7c8b9c';
      fogHex = '#768697';
      fogDensity = 0.0044;
      sunInt = 1.0;
      hemiInt = 0.8;
      lampEmissive = 1.7;
      cloudCover = 0.82;
      cloudDarkness = 0.45;
      sunSkyIntensity = 0.22;
      roadMat.roughness = 0.56;
      roadMat.metalness = 0.015;
      roadMat.clearcoat = 0.48;
      roadMat.clearcoatRoughness = 0.18;
      roadMat.envMapIntensity = 0.62;
    } else if (weather === 'rain' || weather === 'heavy_rain') {
      topHex = '#263140';
      botHex = '#566578';
      fogHex = '#516072';
      fogDensity = 0.0062;
      sunInt = 0.78;
      hemiInt = 0.68;
      lampEmissive = 2.6;
      cloudCover = 0.94;
      cloudDarkness = 0.68;
      sunSkyIntensity = 0.12;
      roadMat.roughness = 0.38;
      roadMat.metalness = 0.02;
      roadMat.clearcoat = 0.74;
      roadMat.clearcoatRoughness = 0.1;
      roadMat.envMapIntensity = 0.92;
    } else if (weather === 'fog') {
      topHex = '#7b8a9b';
      botHex = '#cad3dc';
      fogHex = '#c2ccd6';
      fogDensity = 0.0112;
      sunInt = 0.95;
      hemiInt = 0.9;
      lampEmissive = 2.0;
      cloudCover = 0.7;
      cloudDarkness = 0.25;
      sunSkyIntensity = 0.28;
      roadMat.roughness = 0.98;
      roadMat.metalness = 0.01;
      roadMat.clearcoat = 0.015;
      roadMat.clearcoatRoughness = 0.72;
      roadMat.envMapIntensity = 0.14;
    } else {
      topHex = '#1d539e';
      botHex = '#b7cde6';
      fogHex = '#b3c8df';
      fogDensity = 0.0017;
      roadMat.roughness = spec.id === 'night_city' ? 0.66 : 0.94;
      roadMat.metalness = 0.015;
      roadMat.clearcoat = spec.id === 'night_city' ? 0.22 : 0.08;
      roadMat.clearcoatRoughness = spec.id === 'night_city' ? 0.24 : 0.48;
      roadMat.envMapIntensity = spec.id === 'night_city' ? 0.46 : 0.2;
    }

    if (isNight) {
      topHex = '#060a13';
      botHex = '#19243d';
      fogHex = '#121a2b';
      fogDensity = weather === 'fog' ? 0.012 : 0.0038;
      sunInt = 0.48;
      sunColor = 0x9ab8ff;
      hemiInt = 0.44;
      lampEmissive = 3.2;
      cloudDarkness = 0.85;
      sunSkyIntensity = 0.16;
    } else if (timeOfDayHour >= 17.5 && timeOfDayHour <= 20.0) {
      // Subtle warm golden sunset atmosphere
      const isDry = weather === 'sunny' || weather === 'dynamic';
      if (isDry) {
        topHex = '#2a5691';
        botHex = '#e6b896';
        fogHex = '#cfb29a';
        sunColor = 0xffca96;
        sunInt = 2.15;
        hemiInt = 0.8;
        lampEmissive = 1.4;
        sunSkyIntensity = 1.25;
      }
    }

    skyUniforms.topColor.value.set(topHex);
    skyUniforms.bottomColor.value.set(botHex);
    skyUniforms.uSunColor.value.set(sunColor);
    skyUniforms.uSunIntensity.value = sunSkyIntensity;
    skyUniforms.uCloudCover.value = cloudCover;
    skyUniforms.uCloudDarkness.value = cloudDarkness;

    scene.background = new THREE.Color(fogHex);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(fogHex);
      scene.fog.density = fogDensity;
    }
    sunLight.intensity = sunInt;
    sunLight.color.set(sunColor);
    hemiLight.intensity = hemiInt;
    streetLampBulbs.emissiveIntensity = lampEmissive;

    // Move sun arc across sky based on timeOfDayHour & mirror direction into sky dome shader
    const sunAngle = ((timeOfDayHour - 6) / 12) * Math.PI;
    const sunDirX = Math.cos(sunAngle);
    const sunDirY = Math.max(0.18, Math.sin(sunAngle));
    const sunDirZ = 0.55;
    skyUniforms.uSunDir.value.set(sunDirX, sunDirY, sunDirZ).normalize();
    sunLight.position.set(
      cx + sunDirX * 260,
      Math.max(48, sunDirY * 260),
      cz + sunDirZ * 210,
    );
  };

  const updateSky = (dt: number) => {
    skyUniforms.uTime.value += dt;
  };

  const updateRain = (
    playerX: number,
    playerY: number,
    playerZ: number,
    intensity: number,
    dt: number,
  ) => {
    const active = intensity > 0.01;
    rainPoints.visible = active;
    if (!active) return;

    const clamped = Math.max(0.1, Math.min(1, intensity));
    rainGeo.setDrawRange(0, Math.round(rainCount * clamped));
    rainMat.opacity = 0.35 + clamped * 0.35;
    rainPoints.position.set(playerX, playerY, playerZ);
    const pos = rainGeo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const fall = (36 + clamped * 20) * dt;
    const activeCount = Math.round(rainCount * clamped);
    for (let i = 0; i < activeCount; i++) {
      let y = arr[i * 3 + 1] - fall;
      if (y < -2) {
        y = 38 + Math.random() * 8;
        arr[i * 3] = (Math.random() - 0.5) * 90;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 90;
      }
      arr[i * 3 + 1] = y;
    }
    pos.needsUpdate = true;
  };

  return {
    group,
    skyMesh,
    skyUniforms,
    sunLight,
    hemiLight,
    rainPoints,
    streetLampBulbs,
    startLights,
    setWeatherLighting,
    updateSky,
    updateRain,
    dispose: () => {
      scene.remove(group);
      disposables.forEach((d) => d.dispose());
    },
  };
}
