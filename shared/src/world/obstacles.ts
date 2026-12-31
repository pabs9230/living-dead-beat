import { ExtendedObstacleType, Obstacle, WORLD_HEIGHT, WORLD_WIDTH } from '../types';

const AUTHORITATIVE_OBSTACLE_HALF_WIDTHS: Record<ExtendedObstacleType, number> = {
  tomb: 14,
  dead_tree: 12,
  dry_branch: 20,
  bush: 18,
  lake: 140,
  bone_throne: 30,
  bone_mast: 16,
  blood_fountain: 26,
  mutant_tree: 52,
  planter: 46,
  thorn_coral: 20,
  void_disc: 18,
};

const AUTHORITATIVE_OBSTACLE_HALF_HEIGHTS: Record<ExtendedObstacleType, number> = {
  tomb: 20,
  dead_tree: 12,
  dry_branch: 6,
  bush: 12,
  lake: 80,
  bone_throne: 22,
  bone_mast: 28,
  blood_fountain: 26,
  mutant_tree: 62,
  planter: 22,
  thorn_coral: 16,
  void_disc: 18,
};

export const SERVER_OBSTACLE_HALF_WIDTHS: Record<ExtendedObstacleType, number> = {
  ...AUTHORITATIVE_OBSTACLE_HALF_WIDTHS,
};

export const SERVER_OBSTACLE_HALF_HEIGHTS: Record<ExtendedObstacleType, number> = {
  ...AUTHORITATIVE_OBSTACLE_HALF_HEIGHTS,
};

export const PLAYER_COLLISION_HALF_WIDTH = 14;
export const PLAYER_COLLISION_HALF_HEIGHT = 20;

export function OverlapsObstacle(px: number, py: number, obstacle: Obstacle): boolean {
  const halfWidth = (obstacle.rx ?? AUTHORITATIVE_OBSTACLE_HALF_WIDTHS[obstacle.type]) + PLAYER_COLLISION_HALF_WIDTH;
  const halfHeight = (obstacle.ry ?? AUTHORITATIVE_OBSTACLE_HALF_HEIGHTS[obstacle.type]) + PLAYER_COLLISION_HALF_HEIGHT;
  const dx = Math.abs(px - obstacle.x);
  const dy = Math.abs(py - obstacle.y);

  if (obstacle.type === 'lake') {
    return (dx / halfWidth) ** 2 + (dy / halfHeight) ** 2 <= 1;
  }
  return dx < halfWidth && dy < halfHeight;
}

export function ResolveMove(
  from: { x: number; y: number },
  to: { x: number; y: number },
  obstacles: Obstacle[]
): { x: number; y: number } {
  // A dash or a pull can end inside an obstacle; ignoring that one lets the creature walk out.
  const blockers = obstacles.filter((o) => !OverlapsObstacle(from.x, from.y, o));
  const isFree = (x: number, y: number) => !blockers.some((o) => OverlapsObstacle(x, y, o));

  if (isFree(to.x, to.y)) return { x: to.x, y: to.y };
  if (isFree(to.x, from.y)) return { x: to.x, y: from.y };
  if (isFree(from.x, to.y)) return { x: from.x, y: to.y };
  return { x: from.x, y: from.y };
}

// The furthest free point of a dash, or null when there is no room to move.
export function ResolveDash(
  from: { x: number; y: number },
  toward: { x: number; y: number },
  distance: number,
  obstacles: Obstacle[]
): { x: number; y: number } | null {
  const length = Math.hypot(toward.x - from.x, toward.y - from.y);
  if (length <= 0.001) return null;
  for (let d = distance; d > 0; d -= 4) {
    const x = Math.max(0, Math.min(WORLD_WIDTH, Math.round(from.x + (toward.x - from.x) / length * d)));
    const y = Math.max(0, Math.min(WORLD_HEIGHT, Math.round(from.y + (toward.y - from.y) / length * d)));
    if (!obstacles.some((o) => OverlapsObstacle(x, y, o))) return { x, y };
  }
  return null;
}
