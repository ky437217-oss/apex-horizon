import type {
  CarSpec,
  DifficultyId,
  PaintFinish,
  TransmissionMode,
  VehicleInput,
  VehicleState,
} from './types';
import {
  forwardDeltaS,
  normalizeAngle,
  projectPointOntoTrack,
  sampleTrackAtS,
  type CompiledTrack,
} from './trackMath';

const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;

export interface PhysicsStepOptions {
  gripMultiplier: number; // from weather (1.0 dry, 0.79 rain, etc.)
  transmission: TransmissionMode;
  absEnabled: boolean;
  tractionControl: boolean;
  totalLaps: number;
  raceTimeMs: number;
  countingDown: boolean;
  freeRoam: boolean;
}

export interface PhysicsStepEvents {
  gearShifted: boolean;
  collidedBarrier: boolean;
  collisionIntensity: number; // 0..1
  lapCompleted: boolean;
  raceFinished: boolean;
  driftBanked: number;
}

export function createVehicleState(params: {
  id: string;
  name: string;
  spec: CarSpec;
  isPlayer: boolean;
  isTraffic?: boolean;
  paintHex: string;
  finish: PaintFinish;
  wheelHex: string;
  track: CompiledTrack;
  startS: number;
  lateralOffset: number;
  aiSkill?: number;
  aiAggression?: number;
  aiCornerSkill?: number;
}): VehicleState {
  const sample = sampleTrackAtS(params.track, params.startS);
  const heading = Math.atan2(sample.tx, sample.tz);
  const x = sample.x + sample.rx * params.lateralOffset;
  const z = sample.z + sample.rz * params.lateralOffset;
  const y = sample.y;

  return {
    id: params.id,
    name: params.name,
    carId: params.spec.id,
    isPlayer: params.isPlayer,
    isTraffic: Boolean(params.isTraffic),
    paintHex: params.paintHex,
    finish: params.finish,
    wheelHex: params.wheelHex,
    x,
    y,
    z,
    heading,
    vx: 0,
    vz: 0,
    speedMs: 0,
    lateralSpeedMs: 0,
    yawRate: 0,
    steerAngle: 0,
    gear: 1,
    rpm: params.spec.idleRpm,
    shiftTimer: 0,
    nitro: 100,
    nitroActive: false,
    absActive: false,
    tractionActive: false,
    slipAngleRad: 0,
    isDrifting: false,
    driftScoreCurrent: 0,
    driftCombo: 1,
    driftTotalScore: 0,
    driftTimer: 0,
    damage: 0,
    pitch: 0,
    roll: 0,
    heave: 0,
    weightTransfer: 0,
    brakeHeat: 0,
    tireTemp: 0.45,
    slipRatio: 0,
    wheelSpin: 0,
    brakingLights: false,
    trackS: sample.s,
    trackT: sample.t,
    lateralOffset: params.lateralOffset,
    lap: 1,
    checkpointIndex: Math.min(3, Math.max(0, Math.floor(sample.t * 4))),
    maxProgressS: 0,
    totalProgress: params.startS,
    lapStartTime: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    finished: false,
    finishTimeMs: 0,
    wrongWay: false,
    aiTargetOffset: params.lateralOffset,
    aiSkill: params.aiSkill ?? 0.9,
    aiAggression: params.aiAggression ?? 0.65,
    aiCornerSkill: params.aiCornerSkill ?? 1.0,
    aiLaneTimer: 1.5,
  };
}

/**
 * Pure torque multiplier curve based on normalized RPM (0..1)
 */
export function evaluateTorqueCurve(normRpm: number, isElectric: boolean): number {
  const n = Math.max(0, Math.min(1.05, normRpm));
  if (isElectric) {
    // EV delivers massive flat torque from 0 rpm, tapers gently near top end
    return n < 0.7 ? 1.0 : Math.max(0.62, 1.0 - (n - 0.7) * 1.15);
  }
  // Combustion curve peaks around 0.65 - 0.85 redline
  if (n < 0.25) return 0.68 + n * 1.1;
  if (n < 0.75) return 0.955 + (n - 0.25) * 0.25;
  return Math.max(0.68, 1.08 - (n - 0.75) * 1.35);
}

/**
 * Computes steering angle limit scaled by speed so high-speed driving feels planted.
 */
export function computeSpeedSensitiveSteer(
  steerInput: number,
  speedMs: number,
  maxSteerRad: number,
): number {
  const speedKmh = Math.abs(speedMs) * 3.6;
  // Smooth falloff from full lock at low speed to crisp precision at 300+ km/h
  const sensitivity = 1 / (1 + Math.pow(speedKmh / 145, 1.45));
  const clamped = Math.max(0.24, Math.min(1, sensitivity));
  return steerInput * maxSteerRad * clamped;
}

export function stepVehiclePhysics(
  state: VehicleState,
  spec: CarSpec,
  input: VehicleInput,
  track: CompiledTrack,
  dt: number,
  opts: PhysicsStepOptions,
): PhysicsStepEvents {
  const events: PhysicsStepEvents = {
    gearShifted: false,
    collidedBarrier: false,
    collisionIntensity: 0,
    lapCompleted: false,
    raceFinished: false,
    driftBanked: 0,
  };

  const clampedDt = Math.min(0.05, Math.max(0.0001, dt));

  // Forward and right unit vectors in world XZ (right-handed Y-up: forward = (sin h, cos h))
  const fx = Math.sin(state.heading);
  const fz = Math.cos(state.heading);
  const rx = -fz;
  const rz = fx;

  // Project world velocity into car local frame
  let forwardV = state.vx * fx + state.vz * fz;
  let lateralV = state.vx * rx + state.vz * rz;

  // Countdown lock (allow engine revving for authentic launch feel!)
  if (opts.countingDown) {
    const revTarget =
      spec.idleRpm + input.throttle * (spec.redlineRpm * 0.88 - spec.idleRpm);
    state.rpm += (revTarget - state.rpm) * Math.min(1, clampedDt * 8);
    state.brakingLights = input.brake > 0.1 || input.handbrake;
    state.steerAngle +=
      (input.steer * spec.maxSteerRad * 0.7 - state.steerAngle) *
      Math.min(1, clampedDt * 10);
    return events;
  }

  // Handle manual or automatic gear shifting
  state.shiftTimer = Math.max(0, state.shiftTimer - clampedDt);
  const topSpeedMs = spec.topSpeedKmh / 3.6;
  const isElectric = spec.engineType === 'electric';

  if (opts.transmission === 'manual') {
    if (input.shiftUp && state.gear < spec.gearCount && state.shiftTimer <= 0) {
      state.gear = state.gear <= 0 ? 1 : state.gear + 1;
      state.shiftTimer = isElectric ? 0.03 : 0.13;
      events.gearShifted = true;
    } else if (input.shiftDown && state.gear > -1 && state.shiftTimer <= 0) {
      state.gear = state.gear <= 1 ? -1 : state.gear - 1;
      state.shiftTimer = isElectric ? 0.03 : 0.12;
      events.gearShifted = true;
    }
  } else {
    // Automatic transmission logic
    if (forwardV < -1.5 && input.brake > 0.1) {
      if (state.gear !== -1) {
        state.gear = -1;
        state.shiftTimer = 0.16;
        events.gearShifted = true;
      }
    } else if (forwardV >= -1.0 && state.gear === -1 && input.throttle > 0.1) {
      state.gear = 1;
      state.shiftTimer = 0.16;
      events.gearShifted = true;
    } else if (state.gear >= 1 && state.shiftTimer <= 0) {
      const gearBand = topSpeedMs / spec.gearCount;
      const upshiftSpeed = gearBand * state.gear * (isElectric ? 1.05 : 0.94);
      const downshiftSpeed = gearBand * (state.gear - 1) * 0.78;
      if (forwardV > upshiftSpeed && state.gear < spec.gearCount) {
        state.gear += 1;
        state.shiftTimer = isElectric ? 0.04 : 0.12;
        events.gearShifted = true;
      } else if (forwardV < downshiftSpeed && state.gear > 1) {
        state.gear -= 1;
        state.shiftTimer = isElectric ? 0.04 : 0.11;
        events.gearShifted = true;
      }
    }
  }

  // Determine nitro state
  const canNitro = input.nitro && state.nitro > 1.5 && input.throttle > 0.05 && forwardV > 2;
  state.nitroActive = canNitro;
  if (canNitro) {
    state.nitro = Math.max(0, state.nitro - 28 * clampedDt);
  } else {
    // Passive trickle regen boosted by drifting
    const regen = state.isDrifting ? 16 : 4.2;
    state.nitro = Math.min(100, state.nitro + regen * clampedDt);
  }

  // Calculate RPM from wheel speed & active gear
  const absGear = Math.max(1, Math.abs(state.gear));
  const gearMaxSpeed = (topSpeedMs / spec.gearCount) * absGear * 1.1;
  const speedRatioInGear =
    gearMaxSpeed > 0.1 ? Math.abs(forwardV) / gearMaxSpeed : 0;
  const targetRpm =
    spec.idleRpm +
    Math.min(1.03, Math.max(speedRatioInGear, input.throttle * 0.25)) *
      (spec.redlineRpm - spec.idleRpm);
  state.rpm += (targetRpm - state.rpm) * Math.min(1, clampedDt * 12);

  // Tire thermal simulation (cold < 0.45 -> optimal 0.55..0.85 -> overheated > 0.9)
  const tireHeatInput = Math.min(1.5, state.slipAngleRad * 2.2 + (input.handbrake ? 0.65 : 0) + Math.abs(input.brake) * 0.35);
  const wetCool = opts.gripMultiplier < 0.88 ? 0.08 : 0;
  state.tireTemp = Math.max(
    0.25,
    Math.min(1.0, state.tireTemp + (tireHeatInput * 0.085 - 0.025 - wetCool) * clampedDt),
  );
  const thermalGrip =
    state.tireTemp < 0.45
      ? 0.95 + (state.tireTemp - 0.25) * 0.25
      : state.tireTemp > 0.88
        ? 1.0 - (state.tireTemp - 0.88) * 0.45
        : 1.03;

  // Off-track grip penalty
  const offTrack = Math.abs(state.lateralOffset) > track.halfWidth + 0.8;
  const surfaceGrip = offTrack ? 0.66 : 1.0;
  const effectiveGrip = opts.gripMultiplier * surfaceGrip * thermalGrip;

  // Longitudinal forces
  const damageFactor = 1 - Math.min(0.22, state.damage * 0.0022);
  let longForce = 0;

  if (state.gear === -1) {
    // Reverse drive
    if (input.brake > 0.05) {
      longForce -= input.brake * spec.engineForce * 0.55;
    } else if (input.throttle > 0.05) {
      longForce += input.throttle * spec.brakeForce * 0.8;
    }
  } else if (state.shiftTimer <= 0 || isElectric) {
    const normRpm =
      (state.rpm - spec.idleRpm) / Math.max(1, spec.redlineRpm - spec.idleRpm);
    const torque = evaluateTorqueCurve(normRpm, isElectric);
    const gearMult =
      spec.gearRatios[Math.min(spec.gearRatios.length - 1, Math.max(0, state.gear - 1))] ??
      1.0;
    const driveRatio = Math.min(1.65, gearMult * 0.52);
    longForce += input.throttle * spec.engineForce * torque * driveRatio * damageFactor;

    // Nitro boost
    if (canNitro) {
      longForce += spec.engineForce * (spec.nitroPower - 0.82);
    }

    // Traction control slightly moderates wheelspin on wet/low grip
    state.tractionActive = false;
    if (
      opts.tractionControl &&
      input.throttle > 0.7 &&
      effectiveGrip < 0.9 &&
      Math.abs(lateralV) > 4.5
    ) {
      longForce *= 0.82;
      state.tractionActive = true;
    }
  }

  // Braking & ABS simulation
  state.absActive = false;
  state.brakingLights = input.brake > 0.08 || input.handbrake;
  if (input.brake > 0.05 && forwardV > 0.8) {
    let brakeStrength = input.brake * spec.brakeForce * Math.min(1.0, effectiveGrip + 0.15);
    if (opts.absEnabled && input.brake > 0.65 && forwardV > 8) {
      // ABS modulates peak brake force to prevent lockup
      const pulse = 0.88 + 0.12 * Math.sin(opts.raceTimeMs * 0.055);
      brakeStrength *= pulse;
      state.absActive = true;
    }
    longForce -= brakeStrength;
  } else if (input.brake > 0.05 && forwardV <= 0.8 && forwardV > -20) {
    // Hold brake smoothly into reverse
    longForce -= input.brake * spec.engineForce * 0.5;
  }

  // Handbrake deceleration
  if (input.handbrake && Math.abs(forwardV) > 1) {
    longForce -= Math.sign(forwardV) * spec.brakeForce * 0.52;
  }

  // Aerodynamic drag & rolling resistance
  const aeroArea = 2.0;
  const cd = 0.34;
  const dragForce = 0.5 * AIR_DENSITY * cd * aeroArea * forwardV * Math.abs(forwardV);
  const rollingRes = (offTrack ? 2.8 : 0.75) * spec.weightKg * GRAVITY * 0.015 * Math.sign(forwardV);
  longForce -= dragForce + rollingRes;

  // Integrate longitudinal velocity
  const longAccel = longForce / spec.weightKg;
  forwardV += longAccel * clampedDt;

  // Dynamic axle weight transfer (-1 braking nose dive -> more front turn-in, +1 accel squat -> rear planted / power oversteer)
  const targetTransfer = Math.max(-1, Math.min(1, longAccel / 11));
  state.weightTransfer += (targetTransfer - state.weightTransfer) * Math.min(1, clampedDt * 7.5);

  // Brake rotor heat buildup under heavy braking at speed, cools organically via airflow
  const brakingLoad = input.brake > 0.15 && forwardV > 6 ? input.brake * Math.min(1, forwardV / 55) : 0;
  const coolRate = 0.22 + Math.min(0.45, Math.abs(forwardV) / 140);
  state.brakeHeat = Math.max(0, Math.min(1, state.brakeHeat + (brakingLoad * 0.95 - coolRate * (0.35 + state.brakeHeat)) * clampedDt));

  // Hard cap to top speed (with nitro headroom)
  const effectiveMaxSpeed = canNitro ? topSpeedMs * 1.24 : topSpeedMs;
  if (forwardV > effectiveMaxSpeed) {
    forwardV += (effectiveMaxSpeed - forwardV) * Math.min(1, clampedDt * 5);
  }
  if (forwardV < -18) forwardV = -18;
  // Tiny deadzone stop
  if (Math.abs(forwardV) < 0.08 && input.throttle < 0.05 && input.brake < 0.05) {
    forwardV = 0;
  }

  // Speed-dependent steering
  const targetSteer = computeSpeedSensitiveSteer(input.steer, forwardV, spec.maxSteerRad);
  const steerSpeed = Math.abs(input.steer) > 0.05 ? 8.5 : 11.5;
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, clampedDt * steerSpeed);

  // Turning / yaw rate with weight transfer (trail-braking bite vs power understeer/oversteer) & LSD differential bias
  const absSpeed = Math.abs(forwardV);
  const speedBlend = Math.min(1, absSpeed / 5.5);
  const dirSign = forwardV >= -0.1 ? 1 : -1;
  const downforceBonus = 1 + spec.aeroDownforce * Math.min(1, absSpeed / 85) * 0.35;

  const isDriftTurn =
    (input.handbrake || (Math.abs(lateralV) > 4.2 && Math.abs(state.steerAngle) > 0.12)) &&
    absSpeed > 7;

  // Trail braking sharpens front bite (-weightTransfer); heavy throttle mid-corner engages LSD oversteer slightly
  const trailBrakeBite = state.weightTransfer < -0.15 ? 1 + Math.abs(state.weightTransfer) * 0.18 : 1.0;
  const diffPowerOversteer = input.throttle > 0.72 && Math.abs(state.steerAngle) > 0.12 && absSpeed > 18 ? 1.12 : 1.0;
  const baseYawRate =
    (Math.tan(state.steerAngle) * Math.min(absSpeed, 55)) / (spec.wheelbase * 1.15);
  const driftYawBoost = input.handbrake ? 1.55 : isDriftTurn ? 1.24 : 1.0;
  const targetYawRate = baseYawRate * dirSign * speedBlend * driftYawBoost * trailBrakeBite * diffPowerOversteer;

  state.yawRate += (targetYawRate - state.yawRate) * Math.min(1, clampedDt * 10);
  state.heading = normalizeAngle(state.heading + state.yawRate * clampedDt);

  // Lateral grip & drift simulation (tire traction circle approximation + axle load)
  const lateralGrip =
    spec.gripLateral *
    effectiveGrip *
    downforceBonus *
    (input.handbrake ? spec.driftGripFactor : isDriftTurn ? 0.72 : 1.0);

  // Damp lateral slip velocity according to available tire grip
  const latDecay = Math.min(1, clampedDt * (3.2 + lateralGrip * 4.4));
  const cornerLateralKick = -state.yawRate * forwardV * 0.18;
  lateralV = lateralV * (1 - latDecay) + cornerLateralKick * (input.handbrake ? 0.9 : 0.25);
  state.slipRatio = Math.min(1, Math.hypot(lateralV / Math.max(8, absSpeed), brakingLoad * (state.absActive ? 0.25 : 0.5)));

  if (Math.abs(lateralV) < 0.05 && Math.abs(state.yawRate) < 0.02) {
    lateralV = 0;
  }

  // Reconstruct world velocity using NEW heading so car rotates smoothly around CG
  const nfx = Math.sin(state.heading);
  const nfz = Math.cos(state.heading);
  const nrx = -nfz;
  const nrz = nfx;

  state.vx = nfx * forwardV + nrx * lateralV;
  state.vz = nfz * forwardV + nrz * lateralV;
  state.speedMs = forwardV;
  state.lateralSpeedMs = lateralV;

  // Move car
  state.x += state.vx * clampedDt;
  state.z += state.vz * clampedDt;

  // Slip angle & Drift scoring
  state.slipAngleRad =
    absSpeed > 4 ? Math.atan2(Math.abs(lateralV), Math.max(1, absSpeed)) : 0;
  const slipDeg = (state.slipAngleRad * 180) / Math.PI;
  const activelyDrifting = slipDeg > 11 && absSpeed > 8 && !offTrack;

  if (activelyDrifting) {
    state.isDrifting = true;
    state.driftTimer = 1.4; // grace period before banking
    const rate = (slipDeg * absSpeed) * 0.45;
    state.driftScoreCurrent += rate * clampedDt;
    if (state.driftScoreCurrent > 1500) state.driftCombo = 4;
    else if (state.driftScoreCurrent > 700) state.driftCombo = 3;
    else if (state.driftScoreCurrent > 250) state.driftCombo = 2;
    else state.driftCombo = 1;
  } else if (state.driftTimer > 0) {
    state.isDrifting = false;
    state.driftTimer -= clampedDt;
    if (state.driftTimer <= 0 && state.driftScoreCurrent > 20) {
      const banked = Math.round(state.driftScoreCurrent * state.driftCombo);
      state.driftTotalScore += banked;
      events.driftBanked = banked;
      state.driftScoreCurrent = 0;
      state.driftCombo = 1;
    }
  } else {
    state.isDrifting = false;
  }

  // Suspension pitch (squat/dive), roll (cornering lean), wheel spin
  const targetPitch = Math.max(-0.065, Math.min(0.065, -longAccel * 0.0042));
  const lateralAccel = state.yawRate * forwardV;
  const targetRoll = Math.max(-0.085, Math.min(0.085, -lateralAccel * 0.0038));
  state.pitch += (targetPitch - state.pitch) * Math.min(1, clampedDt * 8);
  state.roll += (targetRoll - state.roll) * Math.min(1, clampedDt * 9);
  state.heave = Math.sin(opts.raceTimeMs * 0.025) * (offTrack ? 0.045 : 0.008) * Math.min(1, absSpeed / 25);
  state.wheelSpin += (forwardV / Math.max(0.2, spec.wheelRadius)) * clampedDt;

  // Project onto track spline for elevation, barriers, wrong-way & lap counting
  const prevS = state.trackS;
  const proj = projectPointOntoTrack(track, state.x, state.z);
  state.y += (proj.y - state.y) * Math.min(1, clampedDt * 18);
  state.trackS = proj.s;
  state.trackT = proj.t;
  state.checkpointIndex = Math.min(3, Math.max(0, Math.floor(proj.t * 4)));
  state.lateralOffset = proj.lateralOffset;

  // Barrier collision enforcement
  const maxLat = track.barrierHalfWidth - spec.bodyWidth * 0.45;
  if (Math.abs(proj.lateralOffset) > maxLat) {
    const sign = Math.sign(proj.lateralOffset);
    state.x = proj.x + proj.rx * sign * maxLat;
    state.z = proj.z + proj.rz * sign * maxLat;
    state.lateralOffset = sign * maxLat;

    // Reflect velocity component pointing into the wall
    const vn = state.vx * proj.rx * sign + state.vz * proj.rz * sign;
    if (vn > 0.5) {
      const impactIntensity = Math.min(1, vn / 22);
      state.vx -= proj.rx * sign * vn * 1.38;
      state.vz -= proj.rz * sign * vn * 1.38;
      // Friction slowdown along wall
      state.vx *= 0.88;
      state.vz *= 0.88;
      state.damage = Math.min(100, state.damage + impactIntensity * 12);
      // Cancel active unbanked drift on hard impact
      if (impactIntensity > 0.35 && state.driftScoreCurrent > 0) {
        state.driftScoreCurrent = 0;
        state.driftCombo = 1;
        state.driftTimer = 0;
      }
      events.collidedBarrier = true;
      events.collisionIntensity = impactIntensity;
    }
  }

  // Wrong-way detection
  const alignDot = nfx * proj.tx + nfz * proj.tz;
  state.wrongWay = absSpeed > 4 && alignDot < -0.45 && !state.isTraffic;

  // Track monotonic lap progress
  const ds = forwardDeltaS(track.totalLength, prevS, state.trackS);
  if (ds > -track.totalLength * 0.45 && ds < track.totalLength * 0.45) {
    state.maxProgressS += ds;
  }

  // Lap crossing detection (crossing S=0 forward after completing at least 70% of track)
  const crossedStartForward =
    prevS > track.totalLength * 0.78 && state.trackS < track.totalLength * 0.22;
  if (crossedStartForward && state.maxProgressS > track.totalLength * 0.65 && !state.finished) {
    const lapTime = opts.raceTimeMs - state.lapStartTime;
    if (lapTime > 5000) {
      state.lastLapMs = lapTime;
      if (state.bestLapMs === 0 || lapTime < state.bestLapMs) {
        state.bestLapMs = lapTime;
      }
      state.lapStartTime = opts.raceTimeMs;
      events.lapCompleted = true;

      if (!opts.freeRoam && state.lap >= opts.totalLaps) {
        state.finished = true;
        state.finishTimeMs = opts.raceTimeMs;
        events.raceFinished = true;
      } else {
        state.lap += 1;
      }
    }
  }

  state.totalProgress = Math.max(0, (state.lap - 1) * track.totalLength + state.trackS);
  return events;
}

/**
 * Resolve car-to-car elastic collision with separation impulse.
 */
export function resolveVehicleCollision(
  a: VehicleState,
  b: VehicleState,
  radiusA = 1.65,
  radiusB = 1.65,
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const distSq = dx * dx + dz * dz;
  const minDist = radiusA + radiusB;
  if (distSq >= minDist * minDist || distSq < 0.0001) return 0;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;

  // Separate equally (traffic cars weigh slightly more so hits feel solid)
  const pushA = b.isTraffic ? overlap * 0.65 : overlap * 0.5;
  const pushB = overlap - pushA;
  a.x -= nx * pushA;
  a.z -= nz * pushA;
  b.x += nx * pushB;
  b.z += nz * pushB;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const relVel = rvx * nx + rvz * nz;
  if (relVel > 0) return 0;

  const restitution = 0.42;
  const j = -(1 + restitution) * relVel * 0.5;
  a.vx -= nx * j;
  a.vz -= nz * j;
  b.vx += nx * j;
  b.vz += nz * j;

  const intensity = Math.min(1, Math.abs(relVel) / 22);
  if (!a.isTraffic) a.damage = Math.min(100, a.damage + intensity * 14);
  if (!b.isTraffic) b.damage = Math.min(100, b.damage + intensity * 10);
  return intensity;
}

/**
 * Intelligent AI driver controller with cornering speed prediction,
 * racing-line apex targeting, overtaking, and collision avoidance.
 */
export function computeAiInput(
  ai: VehicleState,
  aiSpec: CarSpec,
  track: CompiledTrack,
  others: VehicleState[],
  difficulty: DifficultyId,
  dt: number,
  playerProgress?: number,
): VehicleInput {
  const diffScale =
    difficulty === 'easy' ? 0.78 : difficulty === 'pro' ? 0.91 : 1.01;

  // Gentle rubber-banding for close exciting packs without feeling unfair
  let rubberBand = 1.0;
  if (playerProgress !== undefined && !ai.isTraffic) {
    const gap = ai.totalProgress - playerProgress;
    if (gap > 140) rubberBand = 0.9;
    else if (gap < -120) rubberBand = 1.09;
  }

  ai.aiLaneTimer -= dt;
  if (ai.aiLaneTimer <= 0) {
    ai.aiLaneTimer = 1.6 + (Math.abs(Math.sin(ai.trackS * 0.03)) * 2.2);
    // Subtle apex offset based on upcoming curvature
    const aheadCurv = sampleTrackAtS(track, ai.trackS + 32).curvature;
    ai.aiTargetOffset = Math.max(
      -track.halfWidth * 0.62,
      Math.min(track.halfWidth * 0.62, -aheadCurv * 65),
    );
  }

  // Collision avoidance & overtaking
  let avoidShift = 0;
  let emergencyBrake = false;
  for (let i = 0; i < others.length; i++) {
    const o = others[i];
    if (o.id === ai.id) continue;
    const ds = forwardDeltaS(track.totalLength, ai.trackS, o.trackS);
    if (ds > 2 && ds < 22) {
      const latDiff = ai.lateralOffset - o.lateralOffset;
      if (Math.abs(latDiff) < 3.4) {
        // Steer around car ahead into wider side of track
        const openSide = o.lateralOffset > 0 ? -1 : 1;
        avoidShift = openSide * 4.2;
        if (ds < 8 && ai.speedMs > o.speedMs + 5) {
          emergencyBrake = true;
        }
      }
    }
  }

  const desiredOffset = Math.max(
    -track.halfWidth * 0.72,
    Math.min(track.halfWidth * 0.72, ai.aiTargetOffset + avoidShift),
  );

  // Lookahead point on spline (further at higher speed)
  const lookAheadDist = Math.max(18, Math.min(48, 16 + ai.speedMs * 0.55));
  const targetSample = sampleTrackAtS(track, ai.trackS + lookAheadDist);
  const tx = targetSample.x + targetSample.rx * desiredOffset;
  const tz = targetSample.z + targetSample.rz * desiredOffset;

  const desiredHeading = Math.atan2(tx - ai.x, tz - ai.z);
  const headingErr = normalizeAngle(desiredHeading - ai.heading);
  const steer = Math.max(-1, Math.min(1, headingErr * 2.1));

  // Cornering speed lookahead modulated by unique AI driver personality
  const cornerSkill = ai.aiCornerSkill ?? 1.0;
  const aggression = ai.aiAggression ?? 0.65;
  const midCurv = Math.abs(sampleTrackAtS(track, ai.trackS + 28).curvature);
  const farCurv = Math.abs(sampleTrackAtS(track, ai.trackS + 55).curvature);
  const peakCurv = Math.max(midCurv, farCurv);
  const maxSafeCornerSpeed =
    peakCurv > 0.008 ? Math.sqrt((aiSpec.gripLateral * 11.5 * cornerSkill) / peakCurv) : 200;

  const topTarget =
    (aiSpec.topSpeedKmh / 3.6) * diffScale * ai.aiSkill * rubberBand;
  const targetSpeed = Math.min(topTarget, maxSafeCornerSpeed * (1.01 + aggression * 0.08));

  let throttle = ai.speedMs < targetSpeed ? 0.96 : 0.25;
  let brake = 0;
  if (ai.speedMs > targetSpeed + 4 + aggression * 2 || emergencyBrake) {
    throttle = 0;
    brake = emergencyBrake ? 0.92 : 0.62 + aggression * 0.16;
  }

  const wantNitro =
    peakCurv < 0.004 &&
    ai.speedMs > 28 &&
    ai.nitro > 45 - aggression * 15 &&
    !emergencyBrake &&
    rubberBand >= 1.0;

  return {
    throttle,
    brake,
    steer,
    handbrake: false,
    nitro: wantNitro,
    shiftUp: false,
    shiftDown: false,
  };
}

/**
 * Simple cruise step for ambient road traffic vehicles.
 */
export function stepTrafficVehicle(
  t: VehicleState,
  track: CompiledTrack,
  dt: number,
  cruiseSpeedMs: number,
): void {
  const clampedDt = Math.min(0.05, dt);
  t.trackS = (t.trackS + cruiseSpeedMs * clampedDt) % track.totalLength;
  const sample = sampleTrackAtS(track, t.trackS);
  t.x = sample.x + sample.rx * t.lateralOffset;
  t.z = sample.z + sample.rz * t.lateralOffset;
  t.y = sample.y;
  t.heading = Math.atan2(sample.tx, sample.tz);
  t.vx = sample.tx * cruiseSpeedMs;
  t.vz = sample.tz * cruiseSpeedMs;
  t.speedMs = cruiseSpeedMs;
  t.wheelSpin += (cruiseSpeedMs / 0.34) * clampedDt;
  t.brakingLights = false;
}
