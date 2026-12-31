import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_PERSONALITIES, getCarById, getEffectiveCarSpec, getTrackById } from './catalog';
import { compileTrack, forwardDeltaS, projectPointOntoTrack, sampleTrackAtS } from './trackMath';
import {
  computeAiInput,
  computeSpeedSensitiveSteer,
  createVehicleState,
  resolveVehicleCollision,
  stepVehiclePhysics,
} from './physics';
import { formatLapTime } from './storage';

test('compileTrack produces closed spline with valid length and bounds', () => {
  const track = compileTrack(getTrackById('circuit'));
  assert.ok(track.totalLength > 900, 'Expected circuit track length > 900m');
  assert.equal(track.samples.length, 360);
  assert.ok(track.minimapPoints.length > 30);

  const s0 = sampleTrackAtS(track, 0);
  const proj = projectPointOntoTrack(track, s0.x, s0.z);
  assert.ok(Math.abs(proj.lateralOffset) < 0.5);
});

test('forwardDeltaS wraps cleanly around closed loop', () => {
  assert.equal(forwardDeltaS(1000, 990, 10), 20);
  assert.equal(forwardDeltaS(1000, 10, 990), -20);
  assert.equal(forwardDeltaS(1000, 200, 260), 60);
});

test('vehicle accelerates smoothly forward and shifts gears automatically', () => {
  const track = compileTrack(getTrackById('circuit'));
  const car = getCarById('apex_gt_r');
  const v = createVehicleState({
    id: 'p1',
    name: 'Player',
    spec: car,
    isPlayer: true,
    paintHex: '#d41f2c',
    finish: 'metallic',
    wheelHex: '#ccc',
    track,
    startS: 20,
    lateralOffset: 0,
  });

  const opts = {
    gripMultiplier: 1.0,
    transmission: 'auto' as const,
    absEnabled: true,
    tractionControl: true,
    totalLaps: 3,
    raceTimeMs: 0,
    countingDown: false,
    freeRoam: false,
  };

  for (let i = 0; i < 200; i++) {
    opts.raceTimeMs += 20;
    stepVehiclePhysics(
      v,
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false, shiftUp: false, shiftDown: false },
      track,
      0.02,
      opts,
    );
  }

  assert.ok(v.speedMs > 28, `Expected speed > 28 m/s after 4s, got ${v.speedMs.toFixed(1)}`);
  assert.ok(v.gear >= 2, `Expected automatic upshift >= 2, got ${v.gear}`);
});

test('speed-sensitive steering tightens authority at high speed', () => {
  const lowSpeedSteer = computeSpeedSensitiveSteer(1, 5, 0.56);
  const highSpeedSteer = computeSpeedSensitiveSteer(1, 80, 0.56);
  assert.ok(lowSpeedSteer > highSpeedSteer * 1.8);
});

test('barrier clamping prevents vehicle from escaping track corridor', () => {
  const track = compileTrack(getTrackById('circuit'));
  const car = getCarById('apex_gt_r');
  const v = createVehicleState({
    id: 'p1',
    name: 'Player',
    spec: car,
    isPlayer: true,
    paintHex: '#d41f2c',
    finish: 'metallic',
    wheelHex: '#ccc',
    track,
    startS: 30,
    lateralOffset: track.barrierHalfWidth + 10,
  });
  v.vx = -25;

  const ev = stepVehiclePhysics(
    v,
    car,
    { throttle: 0.5, brake: 0, steer: 0, handbrake: false, nitro: false, shiftUp: false, shiftDown: false },
    track,
    0.02,
    {
      gripMultiplier: 1.0,
      transmission: 'auto',
      absEnabled: true,
      tractionControl: true,
      totalLaps: 3,
      raceTimeMs: 1000,
      countingDown: false,
      freeRoam: false,
    },
  );

  assert.ok(Math.abs(v.lateralOffset) <= track.barrierHalfWidth);
  assert.ok(ev.collidedBarrier);
});

test('resolveVehicleCollision separates overlapping cars and adds damage', () => {
  const track = compileTrack(getTrackById('circuit'));
  const car = getCarById('apex_gt_r');
  const a = createVehicleState({
    id: 'a',
    name: 'A',
    spec: car,
    isPlayer: true,
    paintHex: '#fff',
    finish: 'metallic',
    wheelHex: '#ccc',
    track,
    startS: 20,
    lateralOffset: 0,
  });
  const b = createVehicleState({
    id: 'b',
    name: 'B',
    spec: car,
    isPlayer: false,
    paintHex: '#000',
    finish: 'metallic',
    wheelHex: '#ccc',
    track,
    startS: 21,
    lateralOffset: 0,
  });
  a.vz = 15;
  b.vz = 0;

  const intensity = resolveVehicleCollision(a, b, 1.65, 1.65);
  assert.ok(intensity > 0);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) >= 3.25);
  assert.ok(a.damage > 0);
});

test('AI controller returns valid steering and throttle toward spline', () => {
  const track = compileTrack(getTrackById('circuit'));
  const car = getCarById('apex_gt_r');
  const ai = createVehicleState({
    id: 'ai1',
    name: 'AI',
    spec: car,
    isPlayer: false,
    paintHex: '#1a6ed8',
    finish: 'metallic',
    wheelHex: '#ccc',
    track,
    startS: 40,
    lateralOffset: 2,
  });
  const inp = computeAiInput(ai, car, track, [ai], 'pro', 0.016, 40);
  assert.ok(inp.throttle >= 0 && inp.throttle <= 1);
  assert.ok(inp.steer >= -1 && inp.steer <= 1);
});

test('formatLapTime formats mm:ss.mmm cleanly', () => {
  assert.equal(formatLapTime(0), '--:--.---');
  assert.equal(formatLapTime(65432), '01:05.432');
});

test('heavy braking transfers weight forward, heats rotors, and tracks sector index', () => {
  const track = compileTrack(getTrackById('circuit'));
  const car = getCarById('apex_gt_r');
  const v = createVehicleState({
    id: 'p_brake',
    name: 'Tester',
    spec: car,
    isPlayer: true,
    paintHex: '#d41f2c',
    finish: 'metallic',
    wheelHex: '#ccc',
    track,
    startS: track.totalLength * 0.3,
    lateralOffset: 0,
  });
  // Launch to high speed along tangent
  const s = sampleTrackAtS(track, track.totalLength * 0.3);
  v.vx = s.tx * 60;
  v.vz = s.tz * 60;
  v.speedMs = 60;

  const opts = {
    gripMultiplier: 1.0,
    transmission: 'auto' as const,
    absEnabled: true,
    tractionControl: true,
    totalLaps: 3,
    raceTimeMs: 5000,
    countingDown: false,
    freeRoam: false,
  };

  for (let i = 0; i < 40; i++) {
    opts.raceTimeMs += 20;
    stepVehiclePhysics(
      v,
      car,
      { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false, shiftUp: false, shiftDown: false },
      track,
      0.02,
      opts,
    );
  }

  assert.ok(v.brakeHeat > 0.15, `Expected brakeHeat > 0.15 under heavy braking, got ${v.brakeHeat}`);
  assert.ok(v.weightTransfer < 0 || v.pitch > 0, 'Expected forward weight transfer / nose dive under braking');
  assert.ok(v.checkpointIndex >= 1 && v.checkpointIndex <= 3, `Expected valid mid-lap sector checkpointIndex, got ${v.checkpointIndex}`);
});

test('getEffectiveCarSpec boosts power, grip, braking, top speed and lowers weight', () => {
  const base = getCarById('apex_gt_r');
  const upgraded = getEffectiveCarSpec(base, {
    engine: 3,
    brakes: 2,
    suspension: 2,
    tires: 3,
  });
  assert.ok(upgraded.powerHp > base.powerHp);
  assert.ok(upgraded.topSpeedKmh > base.topSpeedKmh);
  assert.ok(upgraded.brakeForce > base.brakeForce);
  assert.ok(upgraded.gripLateral > base.gripLateral);
  assert.ok(upgraded.weightKg < base.weightKg);
});

test('tireTemp rises under aggressive cornering and handbrake drift', () => {
  const track = compileTrack(getTrackById('circuit'));
  const car = getCarById('apex_gt_r');
  const v = createVehicleState({
    id: 'p_tire',
    name: 'Drifter',
    spec: car,
    isPlayer: true,
    paintHex: '#d41f2c',
    finish: 'metallic',
    wheelHex: '#ccc',
    track,
    startS: 30,
    lateralOffset: 0,
  });
  const startTemp = v.tireTemp;
  const s = sampleTrackAtS(track, 30);
  v.vx = s.tx * 45;
  v.vz = s.tz * 45;
  v.speedMs = 45;

  const opts = {
    gripMultiplier: 1.0,
    transmission: 'auto' as const,
    absEnabled: true,
    tractionControl: false,
    totalLaps: 3,
    raceTimeMs: 2000,
    countingDown: false,
    freeRoam: false,
  };

  for (let i = 0; i < 60; i++) {
    opts.raceTimeMs += 20;
    stepVehiclePhysics(
      v,
      car,
      { throttle: 1, brake: 0, steer: 0.85, handbrake: i < 20, nitro: false, shiftUp: false, shiftDown: false },
      track,
      0.02,
      opts,
    );
  }

  assert.ok(v.tireTemp > startTemp, `Expected tireTemp to rise from ${startTemp}, got ${v.tireTemp}`);
});

test('AI_PERSONALITIES provide distinct driver attributes', () => {
  assert.equal(AI_PERSONALITIES.length, 6);
  const skills = new Set(AI_PERSONALITIES.map((p) => p.skill));
  const aggressions = new Set(AI_PERSONALITIES.map((p) => p.aggression));
  assert.ok(skills.size >= 4, 'Expected varied AI skills');
  assert.ok(aggressions.size >= 4, 'Expected varied AI aggression levels');
});


