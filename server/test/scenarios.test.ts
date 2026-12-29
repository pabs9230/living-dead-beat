import assert from 'assert';
import { ENEMIES, EnemyType, GetEnemyProfile, MAP_IDS, MapId, SCENARIOS } from '../../shared/src/scenarios';
import { CREEP_KITS, createEmptyCooldowns } from '../../shared/src/combat';
import { CREEP_STATS } from '../../shared/src/creeps';
import { Enemy, Player, WORLD_HEIGHT, WORLD_WIDTH } from '../../shared/src/types';
import { OverlapsObstacle } from '../../shared/src/world';
import { GameStateManager } from '../src/gameState';
import { SpawnEnemies } from '../src/scenarios/enemy_spawner';
import { SCENARIO_LAYOUTS } from '../src/scenarios/layouts';
import { ScenarioManager } from '../src/scenarios/ScenarioManager';

const CELL = 20;

let clock = 1_000_000;
Date.now = () => clock;

function Advance(game: GameStateManager, durationMs: number): void {
	for (let elapsed = 0; elapsed < durationMs; elapsed += 50) {
		clock += 50;
		game.incrementTick();
	}
}

function CreateHero(): Player {
	const stats = CREEP_STATS.sphynx;
	return {
		id: 'hero', nickname: 'hero', x: 1000, y: 1000, action: 'idle', spriteVariant: 0, design: 'sphynx', colorIdx: 0,
		maxHealth: stats.maxHealth, health: stats.maxHealth, statDamage: stats.damage, statSpeed: stats.speed,
		statDodge: stats.dodge, lastActionTime: 0, role: CREEP_KITS.sphynx.role, activeCooldowns: createEmptyCooldowns(),
		activeStatuses: [], castState: null, isDead: false, deathStartedAtMs: 0, deathDeadlineMs: 0, pvpEnabled: false,
		moveEpoch: 0, movementLocked: false, hiddenAbilityId: null, enhancements: {}, damageMultiplier: 1, pendingPicks: 0,
		ascensionOffer: null,
	};
}

function CheckCatalog(): void {
	const used = MAP_IDS.flatMap((id) => [...SCENARIOS[id].enemies, SCENARIOS[id].boss]);
	assert.deepStrictEqual([...used].sort(), Object.keys(ENEMIES).sort());
	for (const id of MAP_IDS) {
		assert.deepStrictEqual(SCENARIOS[id].enemies.map((type) => GetEnemyProfile(type).tier), ['normal', 'medium', 'high']);
		assert.strictEqual(GetEnemyProfile(SCENARIOS[id].boss).tier, 'boss');
	}
}

// Every enemy has to stand on ground that a player can walk to, or the wave could never be cleared.
function CheckLayout(id: MapId): void {
	const obstacles = SCENARIO_LAYOUTS[id]();
	assert.strictEqual(new Set(obstacles.map((obstacle) => obstacle.id)).size, obstacles.length);
	const columns = WORLD_WIDTH / CELL;
	const rows = WORLD_HEIGHT / CELL;
	const isFree = Array.from({ length: columns * rows }, (_, cell) =>
		!obstacles.some((obstacle) => OverlapsObstacle((cell % columns) * CELL, Math.floor(cell / columns) * CELL, obstacle)));

	const start = isFree.indexOf(true);
	const reached = new Set([start]);
	const queue = [start];
	for (let cell = queue.pop(); cell !== undefined; cell = queue.pop()) {
		const column = cell % columns;
		const neighbours = [cell - columns, cell + columns, column > 0 ? cell - 1 : -1, column < columns - 1 ? cell + 1 : -1];
		for (const next of neighbours) {
			if (!isFree[next] || reached.has(next)) continue;
			reached.add(next);
			queue.push(next);
		}
	}
	// The random graveyard can leave gaps of a few cells between props; weapons reach across those.
	assert.ok(isFree.filter(Boolean).length - reached.size <= 6, `${id} has a sealed area`);

	const ids = new Set<string>();
	let spawned = 0;
	for (const horde of [1, 2, 3]) {
		const enemies = Object.values(SpawnEnemies(SCENARIOS[id].enemies, obstacles, horde, 3));
		assert.ok(enemies.length >= 21 && enemies.length <= 60, `${id} spawned ${enemies.length}`);
		spawned += enemies.length;
		for (const enemy of enemies) {
			ids.add(enemy.id);
			assert.ok(!obstacles.some((obstacle) => OverlapsObstacle(enemy.x, enemy.y, obstacle)), `${enemy.type} is stuck in ${id}`);
		}
	}
	assert.strictEqual(ids.size, spawned, 'enemy ids repeat between waves');
}

function CheckRotation(): void {
	const scenarios = new ScenarioManager();
	const seen = new Set<MapId>();
	for (let cleared = 0; cleared < 60; cleared++) {
		const { mapId, cycleCount, difficultyTier } = scenarios.GetMeta();
		seen.add(mapId);
		assert.strictEqual(cycleCount, cleared);
		assert.strictEqual(difficultyTier, Math.floor(cleared / 3));
		for (let wave = 0; wave < 3; wave++) assert.strictEqual(scenarios.Advance(), false);
		assert.ok(scenarios.GetMeta().bossPhase);
		assert.deepStrictEqual(Object.values(scenarios.SpawnEnemies([])).map((enemy) => enemy.type), [SCENARIOS[mapId].boss]);
		assert.strictEqual(scenarios.Advance(), true);
		assert.notStrictEqual(scenarios.GetMeta().mapId, mapId);
	}
	assert.strictEqual(seen.size, MAP_IDS.length);
	scenarios.Reset();
	assert.strictEqual(scenarios.GetMeta().cycleCount, 0);
}

function CheckAttacks(type: EnemyType): void {
	const profile = GetEnemyProfile(type);
	for (const kind of ['special', 'ultimate'] as const) {
		const attack = profile[kind];
		if (!attack) continue;
		const game = new GameStateManager();
		const hero = CreateHero();
		hero.maxHealth = hero.health = 10000;
		game.addPlayer(hero);
		const enemy: Enemy = Object.values(SpawnEnemies([type], [], 1, 0))[0];
		Object.assign(enemy, { x: 1000, y: 1080, attackCooldownMs: Infinity });
		if (kind === 'special') enemy.ultimateCooldownMs = undefined;
		else enemy.specialCooldownMs = undefined;
		const state = game.getState();
		state.obstacles = [];
		state.enemies = { [enemy.id]: enemy };

		Advance(game, 50);
		const [telegraph] = state.telegraphs!;
		assert.strictEqual(telegraph.shape, attack.shape, `${type} gave no warning for its ${kind}`);
		if (attack.shape !== 'circle') assert.deepStrictEqual([telegraph.x, telegraph.y], [enemy.x, enemy.y]);
		Advance(game, attack.windupMs);
		const firstHit = 10000 - hero.health;
		assert.strictEqual(firstHit, Math.round(enemy.damage * attack.damageRatio), `${type} missed its ${kind}`);
		assert.ok((state.enemyEffects!.length + state.abilityEffects!.length) > 0, `${type} shows nothing for its ${kind}`);
		Advance(game, 1500);
		const laterHits = 10000 - hero.health - firstHit;
		assert.strictEqual(laterHits > 0, Boolean(attack.returns || attack.lingers), `${type} ${kind} follow-up`);
	}
}

CheckCatalog();
MAP_IDS.forEach(CheckLayout);
CheckRotation();
(Object.keys(ENEMIES) as EnemyType[]).forEach(CheckAttacks);
console.log('scenario checks passed');
