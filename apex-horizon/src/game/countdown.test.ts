import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceRaceCountdown, GO_CUE_DURATION_SECONDS } from './countdown';

test('GO! countdown window expires instead of remaining at zero', () => {
  let remaining = 0.02;
  let raceTimeMs = 0;
  let step = advanceRaceCountdown(remaining, 0.04, raceTimeMs);
  remaining = step.secondsRemaining;
  raceTimeMs = step.raceTimeMs;
  assert.ok(remaining < 0);
  assert.equal(raceTimeMs, 0);

  for (let i = 0; i < 20; i++) {
    step = advanceRaceCountdown(remaining, 0.05, raceTimeMs);
    remaining = step.secondsRemaining;
    raceTimeMs = step.raceTimeMs;
  }
  assert.equal(remaining, -GO_CUE_DURATION_SECONDS);
  assert.ok(raceTimeMs >= 900);
});

test('races without a countdown never show GO!', () => {
  const step = advanceRaceCountdown(-1, 0.016, 125);
  assert.equal(step.secondsRemaining, -1);
  assert.equal(step.raceTimeMs, 141);
});

test('zero or invalid frame deltas do not extend the GO! timer', () => {
  assert.equal(advanceRaceCountdown(-0.2, 0, 0).secondsRemaining, -0.2);
  assert.equal(advanceRaceCountdown(-0.2, Number.NaN, 0).secondsRemaining, -0.2);
});
