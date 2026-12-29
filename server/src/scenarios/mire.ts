import { Obstacle } from '../../../shared/src/types';
import { PlaceObstacles } from './placement';

const LAKES = [
	{ x: 760, y: 700, rx: 110, ry: 50 },
	{ x: 2330, y: 760, rx: 148, ry: 70 },
	{ x: 1500, y: 1760, rx: 178, ry: 82 },
	{ x: 2740, y: 1820, rx: 94, ry: 44 },
];

export function BuildMire(): Obstacle[] {
	const shoreTrees: number[][] = [];
	const shoreBushes: number[][] = [];
	for (const lake of LAKES) {
		const plants = lake.rx > 140 ? 8 : 6;
		const reach = lake.rx + 34;
		for (let i = 0; i < plants; i++) {
			const angle = (Math.PI * 2 * i) / plants;
			const point = [lake.x + Math.cos(angle) * reach, lake.y + Math.sin(angle) * reach * 0.72];
			(i % 3 === 0 ? shoreTrees : shoreBushes).push(point);
		}
	}

	const plants = PlaceObstacles({
		dead_tree: [
			...shoreTrees,
			[420, 480], [540, 1220], [410, 1940], [980, 2140], [2220, 2140], [2790, 1580], [2740, 420], [1680, 320],
		],
		bush: shoreBushes,
		dry_branch: [
			[980, 1180], [1180, 1140], [1380, 1100], [1580, 1080], [1780, 1120], [1980, 1160],
			[1120, 1500], [1320, 1530], [1520, 1570], [1720, 1610], [1920, 1650],
		],
	});
	const lakes: Obstacle[] = LAKES.map((lake, i) => ({ ...lake, id: plants.length + i, type: 'lake', shape: 'ellipse' }));
	return [...plants, ...lakes];
}
