const DEFAULT_REFERENCE_STAT_SPEED = 20;
const DEFAULT_REFERENCE_UNITS_PER_SECOND = 240;

export const MOVE_UNITS_PER_STAT = DEFAULT_REFERENCE_UNITS_PER_SECOND / DEFAULT_REFERENCE_STAT_SPEED;

export function getMoveUnitsPerSecond(statSpeed: number): number {
  return Math.max(0, statSpeed) * MOVE_UNITS_PER_STAT;
}

export function getMoveDistanceForElapsed(statSpeed: number, elapsedMs: number): number {
  return getMoveUnitsPerSecond(statSpeed) * Math.max(0, elapsedMs) / 1000;
}
