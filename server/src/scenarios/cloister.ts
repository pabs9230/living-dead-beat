import { Obstacle, WORLD_HEIGHT, WORLD_WIDTH } from '../../../shared/src/types';
import { PlaceObstacles } from './placement';

const ROW_XS = [620, 840, 1060, 1280, 1920, 2140, 2360, 2580];
const COLUMN_YS = [560, 790, 1020, 1380, 1610, 1840];

const MirrorCorners = (points: number[][]) => points.flatMap(([x, y]) => [
	[x, y], [WORLD_WIDTH - x, y], [x, WORLD_HEIGHT - y], [WORLD_WIDTH - x, WORLD_HEIGHT - y],
]);

export function BuildCloister(): Obstacle[] {
	return PlaceObstacles({
		tomb: [
			...ROW_XS.flatMap((x) => [[x, 420], [x, WORLD_HEIGHT - 420]]),
			...COLUMN_YS.flatMap((y) => [[520, y], [WORLD_WIDTH - 520, y]]),
		],
		dead_tree: MirrorCorners([[430, 330], [980, 820]]),
		bush: MirrorCorners([[720, 330], [1180, 660]]),
		dry_branch: [
			[WORLD_WIDTH / 2, 440], [WORLD_WIDTH / 2, WORLD_HEIGHT - 440],
			[760, WORLD_HEIGHT / 2], [WORLD_WIDTH - 760, WORLD_HEIGHT / 2],
			[WORLD_WIDTH / 2 - 180, WORLD_HEIGHT / 2 - 320], [WORLD_WIDTH / 2 + 180, WORLD_HEIGHT / 2 + 320],
		],
	});
}
