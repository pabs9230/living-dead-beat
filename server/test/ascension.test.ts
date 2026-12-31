import assert from 'assert';
import {
	ENHANCEMENTS, ENHANCEMENT_IDS, Enhancement, EnhancementId, HIDDEN_ABILITIES, HiddenAbility, HiddenAbilityId,
} from '../../shared/src/ascension';
import { CREEP_KITS, createEmptyCooldowns } from '../../shared/src/combat';
import { CREEP_STATS } from '../../shared/src/creeps';
import { AbilitySlot, CreepDesign, Enemy, Player } from '../../shared/src/types';
import { GameStateManager } from '../src/gameState';

const CREEPS: CreepDesign[] = ['sphynx', 'cat', 'medusa', 'bat'];
const SLOTS: AbilitySlot[] = ['basic', 'hidden', 'special', 'dodge', 'ultimate'];
const realRandom = Math.random;

let clock = 1_000_000;
Date.now = () => clock;

function Advance(game: GameStateManager, durationMs: number): void {
	for (let elapsed = 0; elapsed < durationMs; elapsed += 50) {
		clock += 50;
		game.incrementTick();
	}
}

function CreatePlayer(design: CreepDesign, id = 'hero'): Player {
	const stats = CREEP_STATS[design];
	return {
		id, nickname: id, x: 1000, y: 1000, action: 'idle', spriteVariant: 0, design, colorIdx: 0,
		maxHealth: stats.maxHealth, health: stats.maxHealth, statDamage: stats.damage, statSpeed: stats.speed,
		statDodge: stats.dodge, lastActionTime: 0, role: CREEP_KITS[design].role, activeCooldowns: createEmptyCooldowns(),
		activeStatuses: [], castState: null, isDead: false, deathStartedAtMs: 0, deathDeadlineMs: 0, pvpEnabled: false,
		moveEpoch: 0, movementLocked: false, hiddenAbilityId: null, enhancements: {}, damageMultiplier: 1, pendingPicks: 0,
		ascensionOffer: null,
	};
}

function CreateDummy(id: string, x: number, y: number, changes: Partial<Enemy> = {}): Enemy {
	return {
		id, type: 'skeleton', isBoss: false, tier: 'normal', x, y, targetX: x, targetY: y, homeX: x, homeY: y, speed: 0,
		maxHealth: 100000, health: 100000, aggroRange: 0, attackRange: 0, damage: 0, attackCooldownMs: 1000, lastAttackTime: 0,
		activeStatuses: [], ...changes,
	};
}

function CreateGame(design: CreepDesign, enemies: Enemy[]): { game: GameStateManager; player: Player } {
	const game = new GameStateManager();
	const player = CreatePlayer(design);
	game.addPlayer(player);
	game.getState().obstacles = [];
	game.getState().enemies = Object.fromEntries(enemies.map((enemy) => [enemy.id, enemy]));
	return { game, player };
}

function GivePick(game: GameStateManager, player: Player, id: EnhancementId): void {
	player.pendingPicks = 2;
	player.ascensionOffer = [{ kind: 'enhancement', id }];
	assert.ok(game.PickAscension(player.id, 0), `${id} could not be picked`);
}

function StartBreak(game: GameStateManager): void {
	const hero = game.getPlayer('hero')!;
	Object.assign(hero, { isDead: false, health: hero.maxHealth });
	game.getState().enemies = {};
	Advance(game, 50);
	assert.notStrictEqual(game.getVisibleStateForPlayer('hero').session?.ascensionRemainingMs, null);
}

function CheckHiddenAbilities(): void {
	Math.random = () => 0.5;
	const totals: Record<string, number> = {};
	for (const id of Object.keys(HIDDEN_ABILITIES) as HiddenAbilityId[]) {
		const ability: HiddenAbility = HIDDEN_ABILITIES[id];
		const dummy = CreateDummy('dummy', 1060, 1000);
		const { game, player } = CreateGame(ability.design, [dummy]);
		player.hiddenAbilityId = id;
		assert.ok(game.tryCastAbility('hero', 'hidden', 1060, 1000), `${id} did not cast`);
		assert.ok(!game.tryCastAbility('hero', 'hidden', 1060, 1000), `${id} ignored its cooldown`);
		assert.ok(JSON.stringify(game.getVisibleStateForPlayer('hero')).length > 0);
		Advance(game, 6000);
		totals[id] = Math.round((dummy.maxHealth - dummy.health) / player.statDamage * 100);
		assert.ok(totals[id] >= 60, `${id} dealt only ${totals[id]}%`);
	}
	if (process.env.SHOW_DAMAGE) console.log(totals);
}

function CheckEnhancements(): void {
	Math.random = realRandom;
	for (const id of ENHANCEMENT_IDS) {
		const enhancement: Enhancement = ENHANCEMENTS[id];
		for (const design of enhancement.design ? [enhancement.design] : CREEPS) {
			const crowd = Array.from({ length: 6 }, (_, i) => CreateDummy(`weak${i}`, 1040 + i * 12, 1000, { health: 30, maxHealth: 100 }));
			const attacker = CreateDummy('attacker', 1030, 1010, { damage: 5, attackRange: 60, aggroRange: 600 });
			const { game, player } = CreateGame(design, [...crowd, attacker]);
			StartBreak(game);
			game.getState().enemies = Object.fromEntries([...crowd, attacker].map((enemy) => [enemy.id, enemy]));
			GivePick(game, player, id);
			for (const slot of SLOTS) {
				if (slot === 'dodge') player.castState = null;
				assert.ok(game.tryCastAbility('hero', slot, 1060, 1000), `${id}: ${design} could not cast ${slot}`);
				Advance(game, 1200);
			}
			Advance(game, 3000);
			for (const value of [player.health, player.maxHealth, player.x, player.y, player.statSpeed, player.damageMultiplier, attacker.health]) {
				assert.ok(Number.isFinite(value), `${id} broke a value on ${design}`);
			}
		}
	}
}

function CheckSpecificEnhancements(): void {
	Math.random = () => 0.5;
	const dummy = CreateDummy('dummy', 1050, 1000);
	const { game, player } = CreateGame('sphynx', [dummy]);
	player.enhancements = { heavier_stone: 1 };
	game.tryCastAbility('hero', 'basic', 1050, 1000);
	assert.strictEqual(dummy.maxHealth - dummy.health, 21);

	player.enhancements = { second_heartbeat: 1 };
	const killer = CreateDummy('killer', 1030, 1000, { damage: 500, attackRange: 80, aggroRange: 600 });
	game.getState().enemies = { killer };
	Advance(game, 400);
	assert.strictEqual(player.isDead, false);
	assert.strictEqual(player.health, 24);
	Advance(game, 3000);
	assert.strictEqual(player.isDead, true);

	const { game: catGame, player: cat } = CreateGame('cat', [CreateDummy('far', 3000, 2000)]);
	cat.enhancements = { double_pounce: 1 };
	assert.ok(catGame.tryCastAbility('hero', 'dodge', 1400, 1000));
	Advance(catGame, 300);
	assert.ok(catGame.tryCastAbility('hero', 'dodge', 1800, 1000));
	Advance(catGame, 300);
	assert.ok(!catGame.tryCastAbility('hero', 'dodge', 2200, 1000));

	const boss = CreateDummy('boss', 1060, 1000, { isBoss: true });
	const { game: bossGame, player: caster } = CreateGame('sphynx', [boss]);
	caster.hiddenAbilityId = 'colossus_fist';
	bossGame.tryCastAbility('hero', 'hidden', 1060, 1000);
	assert.deepStrictEqual(boss.activeStatuses?.map((status) => status.kind), ['slow']);
}

function CheckLineShots(): void {
	Math.random = () => 0.5;
	const GetHits = (id: HiddenAbilityId): string[] => {
		const enemies = [CreateDummy('far', 1180, 1000), CreateDummy('near', 1060, 1000), CreateDummy('middle', 1120, 1000)];
		const { game, player } = CreateGame(HIDDEN_ABILITIES[id].design, enemies);
		player.hiddenAbilityId = id;
		assert.ok(game.tryCastAbility('hero', 'hidden', 1300, 1000));
		const [line] = game.getState().abilityEffects!;
		const isCutShort = line.length! < 200;
		assert.strictEqual(isCutShort, (HIDDEN_ABILITIES[id] as HiddenAbility).maxHits !== undefined, `${id} is drawn with the wrong length`);
		return enemies.filter((enemy) => enemy.health < enemy.maxHealth).map((enemy) => enemy.id).sort();
	};
	assert.deepStrictEqual(GetHits('venom_spit'), ['far', 'middle', 'near']);
	assert.deepStrictEqual(GetHits('sun_dart'), ['middle', 'near']);
	assert.deepStrictEqual(GetHits('shadow_claw'), ['near']);
}

function CheckBreak(): void {
	Math.random = realRandom;
	const { game, player } = CreateGame('cat', []);
	const GetSession = () => game.getVisibleStateForPlayer('hero').session!;
	assert.strictEqual(game.PickAscension('hero', 0), false);

	// Three hordes and a boss per map: tier 4 opens at the seventh break.
	for (let ascension = 1; ascension <= 9; ascension++) {
		const { mapId, hordeIndex, bossPhase } = GetSession();
		StartBreak(game);
		assert.strictEqual(player.ascensionOffer?.length, 3);
		const maxTier = ascension >= 7 ? 4 : ascension >= 4 ? 3 : 2;
		for (const card of player.ascensionOffer!) {
			if (card.kind === 'hidden') assert.ok(HIDDEN_ABILITIES[card.id].tier <= maxTier);
		}
		for (const badIndex of [-1, 3, 0.5, NaN, '0', undefined]) {
			assert.strictEqual(game.PickAscension('hero', badIndex as number), false);
		}
		const isWaiting = ascension % 2 === 0;
		if (!isWaiting) assert.ok(game.PickAscension('hero', 1));
		if (!isWaiting) assert.strictEqual(game.PickAscension('hero', 1), false);
		Advance(game, 1700);
		assert.strictEqual(GetSession().ascensionRemainingMs === null, !isWaiting);
		Advance(game, 13500);
		assert.strictEqual(player.ascensionOffer, null);
		assert.strictEqual(player.pendingPicks, 0);

		const next = GetSession();
		assert.ok(Object.keys(game.getState().enemies).length > 0);
		if (bossPhase) assert.ok(next.mapId !== mapId && next.hordeIndex === 1 && !next.bossPhase);
		else if (hordeIndex === 3) assert.ok(next.bossPhase);
		else assert.strictEqual(next.hordeIndex, hordeIndex + 1);
	}

	const late = CreatePlayer('bat', 'late');
	game.addPlayer(late);
	assert.strictEqual(late.pendingPicks, 0);
	StartBreak(game);
	assert.ok(game.PickAscension('late', 0));
	assert.strictEqual(game.PickAscension('late', 0), false);
}

CheckHiddenAbilities();
CheckEnhancements();
CheckSpecificEnhancements();
CheckLineShots();
CheckBreak();
console.log('ascension checks passed');
