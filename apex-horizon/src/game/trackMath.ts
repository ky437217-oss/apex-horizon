import type { MinimapPoint, TrackSpec, Vec3 } from './types';

export interface TrackSample {
  s: number; // arc length from start (meters)
  t: number; // normalized 0..1
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent X (forward)
  ty: number;
  tz: number; // unit tangent Z (forward)
  rx: number; // unit right vector X (forward × up)
  rz: number; // unit right vector Z
  curvature: number; // signed turn rate (rad/m)
}

export interface TrackProjection {
  sampleIndex: number;
  s: number;
  t: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  lateralOffset: number; // positive = right of centerline
  distSq: number;
  curvature: number;
}

export interface CompiledTrack {
  spec: TrackSpec;
  samples: TrackSample[];
  totalLength: number;
  halfWidth: number;
  barrierHalfWidth: number;
  minimapPoints: MinimapPoint[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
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

export function compileTrack(spec: TrackSpec, sampleCount = 360): CompiledTrack {
  const pts = spec.controlPoints;
  const n = pts.length;
  const rawPts: Vec3[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = (i / sampleCount) * n;
    const seg = Math.floor(u) % n;
    const localT = u - Math.floor(u);
    const p0 = pts[(seg - 1 + n) % n];
    const p1 = pts[seg];
    const p2 = pts[(seg + 1) % n];
    const p3 = pts[(seg + 2) % n];
    rawPts.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
      y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
      z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
    });
  }

  // Compute cumulative arc length
  const lengths: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i <= sampleCount; i++) {
    const prev = rawPts[i - 1];
    const curr = rawPts[i % sampleCount];
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    const dz = curr.z - prev.z;
    totalLength += Math.hypot(dx, dy, dz);
    lengths.push(totalLength);
  }

  // Build evenly-indexed samples with tangent, right vector, and signed curvature
  const samples: TrackSample[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < sampleCount; i++) {
    const prev = rawPts[(i - 1 + sampleCount) % sampleCount];
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % sampleCount];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const hLen = Math.hypot(tx, tz) || 1;
    // Right vector in right-handed Y-up: forward × up = (-tz, 0, tx)
    const rx = -tz / hLen;
    const rz = tx / hLen;

    // Curvature via change in heading between prev->curr and curr->next
    const a1 = Math.atan2(curr.x - prev.x, curr.z - prev.z);
    const a2 = Math.atan2(next.x - curr.x, next.z - curr.z);
    const dAngle = normalizeAngle(a2 - a1);
    const segLen = Math.hypot(next.x - curr.x, next.z - curr.z) || 1;
    const curvature = dAngle / segLen;

    samples.push({
      s: lengths[i],
      t: lengths[i] / totalLength,
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      ty,
      tz,
      rx,
      rz,
      curvature,
    });

    if (curr.x < minX) minX = curr.x;
    if (curr.x > maxX) maxX = curr.x;
    if (curr.z < minZ) minZ = curr.z;
    if (curr.z > maxZ) maxZ = curr.z;
  }

  // Subsample minimap outline for fast SVG rendering
  const minimapPoints: MinimapPoint[] = [];
  const step = Math.max(1, Math.floor(sampleCount / 90));
  for (let i = 0; i < sampleCount; i += step) {
    minimapPoints.push({ x: samples[i].x, z: samples[i].z });
  }

  const halfWidth = spec.roadWidth * 0.5;
  return {
    spec,
    samples,
    totalLength,
    halfWidth,
    barrierHalfWidth: halfWidth + 2.4,
    minimapPoints,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function sampleTrackAtS(track: CompiledTrack, s: number): TrackSample {
  const len = track.totalLength;
  let wrapped = s % len;
  if (wrapped < 0) wrapped += len;
  const samples = track.samples;
  const n = samples.length;

  // Binary search on s
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % n];
  const segLen = lo === n - 1 ? len - a.s : b.s - a.s;
  const alpha = segLen > 0.0001 ? Math.max(0, Math.min(1, (wrapped - a.s) / segLen)) : 0;

  const tx = a.tx + (b.tx - a.tx) * alpha;
  const ty = a.ty + (b.ty - a.ty) * alpha;
  const tz = a.tz + (b.tz - a.tz) * alpha;
  const hLen = Math.hypot(tx, tz) || 1;

  return {
    s: wrapped,
    t: wrapped / len,
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    tx: tx / hLen,
    ty,
    tz: tz / hLen,
    rx: -tz / hLen,
    rz: tx / hLen,
    curvature: a.curvature + (b.curvature - a.curvature) * alpha,
  };
}

export function projectPointOntoTrack(
  track: CompiledTrack,
  x: number,
  z: number,
  hintIndex?: number,
): TrackProjection {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    const windowSize = 24;
    for (let offset = -windowSize; offset <= windowSize; offset++) {
      const idx = (hintIndex + offset + n) % n;
      const p = samples[idx];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    // Fallback full scan if far from hint (e.g. reset or huge jump)
    if (bestDistSq > 900) {
      return projectPointOntoTrack(track, x, z, undefined);
    }
  } else {
    for (let i = 0; i < n; i++) {
      const p = samples[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const p = samples[bestIdx];
  const dx = x - p.x;
  const dz = z - p.z;
  const lateralOffset = dx * p.rx + dz * p.rz;

  return {
    sampleIndex: bestIdx,
    s: p.s,
    t: p.t,
    x: p.x,
    y: p.y,
    z: p.z,
    tx: p.tx,
    ty: p.ty,
    tz: p.tz,
    rx: p.rx,
    rz: p.rz,
    lateralOffset,
    distSq: bestDistSq,
    curvature: p.curvature,
  };
}

/**
 * Signed forward delta from s1 -> s2 along a closed loop of totalLength.
 * Positive means s2 is ahead of s1; negative means behind.
 */
export function forwardDeltaS(totalLength: number, s1: number, s2: number): number {
  let d = s2 - s1;
  if (d < -totalLength * 0.5) d += totalLength;
  if (d > totalLength * 0.5) d -= totalLength;
  return d;
}

export function getGroundHeightNearTrack(
  track: CompiledTrack,
  x: number,
  z: number,
): number {
  const proj = projectPointOntoTrack(track, x, z);
  return proj.y;
}
