import { Obstacle, WORLD_HEIGHT, WORLD_WIDTH } from '../../../shared/src/types';
import { GetObstacleHalfExtents, GetRandomPoint, IsPlaceable } from './placement';

type Candidate = Omit<Obstacle, 'id'>;

const LAKE_SPACING = 64;
const LAKE_SIZES = [{ rx: 80, ry: 30 }, { rx: 60, ry: 60 }, { rx: 70, ry: 36 }];
const OUTER_LAKES = [
	{ x: WORLD_WIDTH / 2, y: WORLD_HEIGHT * 0.85, rx: 64, ry: 28 },
	{ x: WORLD_WIDTH * 0.85, y: WORLD_HEIGHT * 0.15, rx: 56, ry: 24 },
];

const Jitter = (range: number) => Math.round((Math.random() - 0.5) * range);

export function BuildGraveyard(): Obstacle[] {
	const obstacles: Obstacle[] = [
		{ id: 0, type: 'lake', x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, rx: 96, ry: 52, shape: 'ellipse' },
	];

	const TryPlace = (candidate: Candidate, spacing = 12): boolean => {
		if (!IsPlaceable(candidate)) return false;
		const size = GetObstacleHalfExtents(candidate);
		const isBlocked = obstacles.some((other) => {
			const otherSize = GetObstacleHalfExtents(other);
			return Math.abs(candidate.x - other.x) < size.rx + otherSize.rx + spacing
				&& Math.abs(candidate.y - other.y) < size.ry + otherSize.ry + spacing;
		});
		if (isBlocked) return false;
		obstacles.push({ id: obstacles.length, ...candidate });
		return true;
	};
	const Scatter = (type: Obstacle['type'], count: number) => {
		for (let placed = 0, attempts = 0; placed < count && attempts < count * 40; attempts++) {
			if (TryPlace({ type, ...GetRandomPoint() })) placed++;
		}
	};

	Scatter('tomb', 18);
	Scatter('dead_tree', 14);
	Scatter('dry_branch', 24);

	for (const size of LAKE_SIZES) {
		for (let attempt = 0; attempt < 400; attempt++) {
			const isPlaced = TryPlace({
				type: 'lake',
				x: WORLD_WIDTH / 2 + Jitter(360),
				y: WORLD_HEIGHT / 4 + Jitter(220),
				rx: size.rx + Jitter(24),
				ry: size.ry + Jitter(16),
				shape: Math.random() < 0.6 ? 'ellipse' : 'irregular',
			}, LAKE_SPACING);
			if (isPlaced) break;
		}
	}
	for (const lake of OUTER_LAKES) {
		for (let attempt = 0; attempt < 24; attempt++) {
			if (TryPlace({ ...lake, type: 'lake', x: lake.x + Jitter(80), y: lake.y + Jitter(60), shape: 'ellipse' }, LAKE_SPACING)) break;
		}
	}

	for (const lake of obstacles.filter((obstacle) => obstacle.type === 'lake')) {
		const { rx, ry } = GetObstacleHalfExtents(lake);
		for (let i = 0; i < 6; i++) {
			const angle = (i / 6) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
			const reach = Math.max(rx, ry) + 28 + Math.random() * 36;
			TryPlace({
				type: Math.random() < 0.18 ? 'dead_tree' : 'bush',
				x: Math.round(lake.x + Math.cos(angle) * reach),
				y: Math.round(lake.y + Math.sin(angle) * reach),
			});
		}
	}
	Scatter('bush', 28);
	return obstacles;
}
