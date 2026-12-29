import { ExtendedObstacleType, Obstacle, WORLD_HEIGHT, WORLD_WIDTH } from '../../../shared/src/types';
import { SERVER_OBSTACLE_HALF_HEIGHTS, SERVER_OBSTACLE_HALF_WIDTHS } from '../../../shared/src/world';

const PLACEMENT_MARGIN = 60;
const CENTER_CLEAR_RADIUS = 80;

type Point = { x: number; y: number };

export function GetRandomPoint(): Point {
	return {
		x: Math.round(PLACEMENT_MARGIN + Math.random() * (WORLD_WIDTH - PLACEMENT_MARGIN * 2)),
		y: Math.round(PLACEMENT_MARGIN + Math.random() * (WORLD_HEIGHT - PLACEMENT_MARGIN * 2)),
	};
}

// Inside the world margins and outside the clear area at the center of the map.
export function IsPlaceable({ x, y }: Point): boolean {
	if (x < PLACEMENT_MARGIN || x > WORLD_WIDTH - PLACEMENT_MARGIN) return false;
	if (y < PLACEMENT_MARGIN || y > WORLD_HEIGHT - PLACEMENT_MARGIN) return false;
	return Math.abs(x - WORLD_WIDTH / 2) >= CENTER_CLEAR_RADIUS || Math.abs(y - WORLD_HEIGHT / 2) >= CENTER_CLEAR_RADIUS;
}

export function GetObstacleHalfExtents(obstacle: Omit<Obstacle, 'id'>): { rx: number; ry: number } {
	return {
		rx: obstacle.rx ?? SERVER_OBSTACLE_HALF_WIDTHS[obstacle.type],
		ry: obstacle.ry ?? SERVER_OBSTACLE_HALF_HEIGHTS[obstacle.type],
	};
}

export function PlaceObstacles(groups: Partial<Record<ExtendedObstacleType, number[][]>>): Obstacle[] {
	return Object.entries(groups)
		.flatMap(([type, points]) => points.map(([x, y]) => ({ type: type as ExtendedObstacleType, x: Math.round(x), y: Math.round(y) })))
		.map((obstacle, id) => ({ id, ...obstacle }));
}
