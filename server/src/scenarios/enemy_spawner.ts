import { EnemyType, GetEnemyProfile } from '../../../shared/src/scenarios';
import { Enemy, Obstacle, WORLD_HEIGHT, WORLD_WIDTH } from '../../../shared/src/types';
import { OverlapsObstacle } from '../../../shared/src/world';
import { GetRandomPoint, IsPlaceable } from './placement';

const SEPARATION = 72;
const MAX_ATTEMPTS = 420;

// Ids are never reused: clients animate enemies by id.
let spawnedEnemies = 0;

type HordeScaling = {
	count: number;
	health: number;
	damage: number;
	speed: number;
	aggroBonus: number;
	attackRangeBonus: number;
	cooldown: number;
};

const HORDE_SCALING: HordeScaling[] = [
	{ count: 1, health: 1, damage: 1, speed: 1, aggroBonus: 0, attackRangeBonus: 0, cooldown: 1 },
	{ count: 1.3, health: 1.35, damage: 1.25, speed: 1.08, aggroBonus: 45, attackRangeBonus: 4, cooldown: 0.93 },
	{ count: 1.65, health: 1.8, damage: 1.6, speed: 1.16, aggroBonus: 95, attackRangeBonus: 8, cooldown: 0.86 },
];

export const HORDES_PER_MAP = HORDE_SCALING.length;

function CreateEnemy(id: string, type: EnemyType, x: number, y: number, scaling: HordeScaling, difficultyTier: number): Enemy {
	const profile = GetEnemyProfile(type);
	const isBoss = profile.tier === 'boss';
	const difficulty = 1 + difficultyTier * 0.18;
	const maxHealth = Math.round(profile.maxHealth * scaling.health * difficulty);
	return {
		id, type, isBoss, tier: profile.tier,
		x, y, targetX: x, targetY: y, homeX: x, homeY: y,
		speed: profile.speed * scaling.speed * (isBoss ? 1.02 : 1),
		maxHealth,
		health: maxHealth,
		aggroRange: profile.aggroRange + scaling.aggroBonus,
		attackRange: profile.attackRange + scaling.attackRangeBonus,
		damage: Math.round(profile.damage * scaling.damage * difficulty),
		attackCooldownMs: Math.round(profile.attackCooldownMs * scaling.cooldown * Math.max(0.82, 1 - difficultyTier * 0.04)),
		lastAttackTime: 0,
		activeStatuses: [],
		specialCooldownMs: profile.specialCooldownMs,
		ultimateCooldownMs: profile.ultimateCooldownMs,
		lastSpecialTime: 0,
		lastUltimateTime: 0,
	};
}

function GetBossPoint(): { x: number; y: number } {
	return {
		x: Math.round(WORLD_WIDTH * 0.5 + (Math.random() - 0.5) * 260),
		y: Math.round(WORLD_HEIGHT * 0.22 + (Math.random() - 0.5) * 160),
	};
}

export function SpawnEnemies(types: EnemyType[], obstacles: Obstacle[], hordeLevel: number, difficultyTier: number): Record<string, Enemy> {
	const scaling = HORDE_SCALING[hordeLevel - 1];
	const enemies: Enemy[] = [];

	for (const type of types) {
		const { count, tier } = GetEnemyProfile(type);
		const isBoss = tier === 'boss';
		const total = isBoss ? 1 : Math.round(count * scaling.count * (1 + difficultyTier * 0.12));
		const IsFree = (point: { x: number; y: number }) => IsPlaceable(point)
			&& (isBoss || !obstacles.some((obstacle) => OverlapsObstacle(point.x, point.y, obstacle)))
			&& !enemies.some((other) => Math.hypot(point.x - other.x, point.y - other.y) < SEPARATION);

		for (let i = 0; i < total; i++) {
			const GetPoint = isBoss ? GetBossPoint : GetRandomPoint;
			let point = GetPoint();
			for (let attempt = 0; attempt < MAX_ATTEMPTS && !IsFree(point); attempt++) point = GetPoint();
			enemies.push(CreateEnemy(`enemy_${spawnedEnemies++}`, type, point.x, point.y, scaling, difficultyTier));
		}
	}
	return Object.fromEntries(enemies.map((enemy) => [enemy.id, enemy]));
}
