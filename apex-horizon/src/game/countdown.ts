export const GO_CUE_DURATION_SECONDS = 0.9;

export interface RaceCountdownStep {
  secondsRemaining: number;
  raceTimeMs: number;
}

/** Advances the race countdown and the short GO! acknowledgement window. */
export function advanceRaceCountdown(
  secondsRemaining: number,
  deltaSeconds: number,
  raceTimeMs: number,
): RaceCountdownStep {
  const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
  if (secondsRemaining >= 0) {
    return { secondsRemaining: secondsRemaining - dt, raceTimeMs };
  }

  const nextSeconds = secondsRemaining > -GO_CUE_DURATION_SECONDS
    ? Math.max(-GO_CUE_DURATION_SECONDS, secondsRemaining - dt)
    : secondsRemaining;
  return { secondsRemaining: nextSeconds, raceTimeMs: raceTimeMs + dt * 1000 };
}
