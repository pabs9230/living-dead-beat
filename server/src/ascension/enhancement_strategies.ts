import { EnhancementId } from '../../../shared/src/ascension';
import { AbilitySlot, Enemy, Player } from '../../../shared/src/types';
import {
	CombatApi, CombatTarget, DamageSource, FindStatus, GetAngle, GetDistance, IsEnemy, PlayerMemory, Point, ResolvedCast,
} from './combat_api';

export type TuneKey =
	| 'damage' | 'maxHealth' | 'speed' | 'cooldown' | 'range' | 'avoid' | 'taken' | 'revive' | 'overflowShield'
	| 'healPack' | 'healPackChance'
	| `${AbilitySlot}.${'damage' | 'range' | 'cooldown'}`
	| 'basic.arc' | 'basic.lifeSteal'
	| 'dodge.castMs' | 'dodge.flatDamage' | 'dodge.radius'
	| 'special.strikes' | 'special.petrifyMs'
	| 'ultimate.arc' | 'ultimate.petrifyMs' | 'ultimate.rage' | 'ultimate.bleed' | 'ultimate.missileDamage'
	| 'ultimate.missileIntervalMs' | 'ultimate.lifeMs' | 'ultimate.unbroken' | 'ultimate.allyShare';

type TuneFunction = (value: number, stacks: number, player: Player, memory: PlayerMemory) => number;

export interface EnhancementStrategy {
	tune?: Partial<Record<TuneKey, TuneFunction>>;
	GetDamageFactor?(game: CombatApi, player: Player, target: CombatTarget, source: DamageSource, stacks: number): number;
	OnResolve?(game: CombatApi, player: Player, cast: ResolvedCast): void;
	OnHit?(game: CombatApi, player: Player, target: CombatTarget, source: DamageSource, amount: number, stacks: number): void;
	OnKill?(game: CombatApi, player: Player, enemy: Enemy, source: DamageSource): void;
	OnHurt?(game: CombatApi, player: Player, attacker: CombatTarget): void;
	OnPyramidEnd?(game: CombatApi, player: Player, at: Point): void;
}

const DASH_WIDTH = 48;
const SPARE_DASH_DELAY_MS = 250;

const Times = (factor: number): TuneFunction => (value, stacks) => value * factor ** stacks;
const Add = (amount: number): TuneFunction => (value, stacks) => value + amount * stacks;
const Fixed = (value: number): TuneFunction => () => value;
const Percent = (player: Player, percent: number): number => player.statDamage * percent / 100;

function BurstAround(game: CombatApi, player: Player, center: Point, radius: number, percent: number, theme: 'stone' | 'blood' | 'gorgon' | 'echo'): void {
	game.AddEffect({ shape: 'circle', theme, x: center.x, y: center.y, radius, durationMs: 320 });
	for (const target of game.TargetsInCircle(player, center, radius)) game.DealDamage(player, target, Percent(player, percent), 'proc');
}

function LeavePool(game: CombatApi, player: Player, center: Point, radius: number, durationMs: number, percent: number, slows: boolean): void {
	const ticks = 4;
	game.AddEffect({ shape: 'zone', theme: 'venom', x: center.x, y: center.y, radius, durationMs });
	for (let tick = 1; tick <= ticks; tick++) {
		game.Later(player, tick * durationMs / ticks, () => {
			for (const target of game.TargetsInCircle(player, center, radius)) {
				game.DealDamage(player, target, Percent(player, percent / ticks), 'proc');
				if (slows) game.Slow(target, durationMs / ticks + 100);
			}
		});
	}
}

function GetCrossedTargets(game: CombatApi, player: Player, cast: ResolvedCast): CombatTarget[] {
	return game.TargetsInLine(player, cast.from, GetAngle(cast.from, player), GetDistance(cast.from, player), DASH_WIDTH);
}

export const ENHANCEMENT_STRATEGIES: Record<EnhancementId, EnhancementStrategy> = {
	// Sphynx
	heavier_stone: { tune: { 'basic.damage': Times(1.3) } },
	long_reach: { tune: { 'basic.range': Times(96 / 74) } },
	aftershock: {
		OnResolve(game, player, { slot, aim }) {
			if (slot !== 'basic') return;
			game.Later(player, 400, () => {
				const reach = game.Tune(player, 'basic.range', 74);
				const angle = GetAngle(player, aim);
				game.AddEffect({ shape: 'cone', theme: 'stone', x: player.x, y: player.y, angle, length: reach, arc: 110, durationMs: 260 });
				for (const target of game.TargetsInCone(player, angle, reach, 110)) {
					game.DealDamage(player, target, game.Tune(player, 'basic.damage', Percent(player, 82 * 0.4)), 'proc');
				}
			});
		},
	},
	cracked_ground: { OnHit(game, _player, target, source) { if (source === 'basic') game.Slow(target, 1000); } },
	royal_leap: { tune: { 'dodge.range': Times(130 / 88) } },
	crushing_landing: { OnResolve(game, player, { slot }) { if (slot === 'dodge') BurstAround(game, player, player, 80, 100, 'stone'); } },
	sand_veil: { OnResolve(game, player, { slot }) { if (slot === 'dodge') game.AddStatus(player, 'guard', 1500, { value: 0.3 }); } },
	restless_paws: { tune: { 'dodge.cooldown': Times(4 / 5.5) } },
	thorned_gold: {
		OnHurt(game, player, attacker) {
			if (FindStatus(player, 'golden_armor')) game.DealDamage(player, attacker, Percent(player, 60), 'proc');
		},
	},
	shared_blessing: {
		OnResolve(game, player, { slot }) {
			if (slot !== 'special') return;
			for (const ally of game.GetAllies(player, 200)) {
				if (ally.id !== player.id) game.AddStatus(ally, 'guard', 6000, { value: 1 / 3 });
			}
		},
	},
	gilded_fury: { GetDamageFactor: (_game, player) => FindStatus(player, 'golden_armor') ? 1.2 : 1 },
	golden_mending: {
		OnResolve(game, player, { slot }) {
			if (slot === 'special') game.AddStatus(player, 'regen', 15001, { value: player.maxHealth * 0.01, tickIntervalMs: 1000 });
		},
	},
	burning_capstone: { tune: { 'ultimate.missileDamage': Fixed(16) } },
	rapid_fire: { tune: { 'ultimate.missileIntervalMs': Fixed(1200) } },
	eternal_monument: { tune: { 'ultimate.lifeMs': Fixed(30000) } },
	collapse: { OnPyramidEnd: (game, player, at) => BurstAround(game, player, at, 180, 350, 'stone') },

	// Cat
	honed_claws: { tune: { 'basic.damage': Times(1.2) } },
	long_claws: { tune: { 'basic.range': Times(104 / 84) } },
	open_wounds: {
		OnHit(game, player, target, source) {
			if (source !== 'basic') return;
			const memory = game.GetMemory(player);
			memory.clawHits = (memory.clawHits ?? 0) + 1;
			if (memory.clawHits % 4 === 0) game.ApplyDamageOverTime(player, target, 'bleed', Percent(player, 60), 3000);
		},
	},
	feline_rhythm: {
		tune: { 'basic.cooldown': (value, _stacks, player) => value / (1 + (FindStatus(player, 'haste')?.value ?? 0)) },
		OnHit(game, player, _target, source) {
			if (source !== 'basic') return;
			const haste = FindStatus(player, 'haste')?.value ?? 0;
			game.AddStatus(player, 'haste', 2000, { value: Math.min(0.2, haste + 0.04) });
		},
	},
	razor_passage: { tune: { 'dodge.flatDamage': Fixed(34) } },
	double_pounce: {
		tune: {
			'dodge.cooldown': (value, _stacks, _player, memory) => {
				const now = Date.now();
				if (now < (memory.spareDashReadyAtMs ?? 0)) return value;
				memory.spareDashReadyAtMs = now + value;
				return SPARE_DASH_DELAY_MS;
			},
		},
	},
	marked_prey: {
		OnHit(game, player, target, source) {
			if (source === 'dodge') game.AddStatus(target, 'marked', 2000, { sourcePlayerId: player.id });
		},
		GetDamageFactor: (_game, player, target) => FindStatus(target, 'marked', player.id) ? 1.2 : 1,
	},
	soft_landing: { OnResolve(game, player, { slot, hits }) { if (slot === 'dodge') game.Heal(player, Math.min(6, hits * 2)); } },
	third_claw: { tune: { 'special.strikes': Fixed(3) } },
	wide_swipe: { tune: { 'special.range': Times(115 / 92) } },
	finisher: { GetDamageFactor: (_game, _player, target, source) => source === 'special' && target.health < target.maxHealth * 0.35 ? 1.5 : 1 },
	blood_scent: { OnKill(game, player, _enemy, source) { if (source === 'special') game.ReduceCooldown(player, 'special', 1500); } },
	deep_rage: { tune: { 'ultimate.rage': Fixed(1.35) } },
	endless_hunt: {
		OnResolve(game, player, { slot }) { if (slot === 'ultimate') game.GetMemory(player).huntKills = 0; },
		OnKill(game, player) {
			const rage = FindStatus(player, 'cat_rage');
			const memory = game.GetMemory(player);
			if (!rage || (memory.huntKills ?? 0) >= 8) return;
			memory.huntKills = (memory.huntKills ?? 0) + 1;
			rage.remainingMs += 1000;
		},
	},
	quick_blood: { tune: { speed: (value, _stacks, player) => FindStatus(player, 'cat_rage') ? value * 1.2 : value } },
	savage_bleed: { tune: { 'ultimate.bleed': Fixed(6) } },

	// Medusa
	fanged_locks: { tune: { 'basic.damage': Times(1.3) } },
	grown_serpents: { tune: { 'basic.range': Times(108 / 84) } },
	venomous_bite: {
		OnHit(game, player, target, source) {
			if (source === 'basic') game.ApplyDamageOverTime(player, target, 'poison', Percent(player, 60), 3000);
		},
	},
	hungry_heads: {
		tune: {
			'basic.arc': (value, _stacks, _player, memory) => {
				memory.bites = (memory.bites ?? 0) + 1;
				return memory.bites % 3 === 0 ? 360 : value;
			},
		},
	},
	violent_emerge: { tune: { 'dodge.flatDamage': Fixed(30), 'dodge.radius': Fixed(100) } },
	quick_burrow: { tune: { 'dodge.castMs': Fixed(600) } },
	shed_skin: { OnResolve(game, player, { slot, from }) { if (slot === 'dodge') LeavePool(game, player, from, 70, 2000, 80, false); } },
	hardened_scales: { OnResolve(game, player, { slot }) { if (slot === 'dodge') game.AddStatus(player, 'guard', 2000, { value: 0.4 }); } },
	great_serpent: { tune: { 'special.range': Times(160 / 105) } },
	nest_burst: { tune: { 'special.damage': Times(1.4) } },
	snake_pit: {
		OnResolve(game, player, { slot, from, aim }) {
			if (slot !== 'special') return;
			const angle = GetAngle(from, aim);
			const reach = game.Tune(player, 'special.range', 105) / 2;
			LeavePool(game, player, { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach }, reach, 3000, 90, true);
		},
	},
	swift_summon: { tune: { 'special.cooldown': Times(9 / 12) } },
	wide_gaze: { tune: { 'ultimate.arc': Fixed(80) } },
	long_stare: { tune: { 'ultimate.petrifyMs': Fixed(3000) } },
	shatter: { OnKill(game, player, enemy) { if (FindStatus(enemy, 'petrify')) BurstAround(game, player, enemy, 90, 120, 'gorgon'); } },
	deep_gaze: { tune: { 'ultimate.range': Times(290 / 220) } },

	// Bat
	sharp_fangs: { tune: { 'basic.damage': Times(1.4) } },
	greedy_drain: { tune: { 'basic.lifeSteal': Fixed(0.55) } },
	frenzied_bite: { tune: { 'basic.cooldown': Times(0.7 / 0.9) } },
	blood_overflow: { tune: { overflowShield: Fixed(12) } },
	blood_trail: {
		OnResolve(game, player, cast) {
			if (cast.slot !== 'dodge') return;
			for (const target of GetCrossedTargets(game, player, cast)) game.DealDamage(player, target, Percent(player, 100), 'proc');
		},
	},
	far_flight: { tune: { 'dodge.range': Times(230 / 170) } },
	echo_wake: {
		OnResolve(game, player, cast) {
			if (cast.slot !== 'dodge') return;
			for (const target of GetCrossedTargets(game, player, cast)) game.Slow(target, 1500);
		},
	},
	night_rush: { tune: { 'dodge.cooldown': Times(4 / 5.8) } },
	piercing_shriek: { OnResolve(game, player, { slot }) { if (slot === 'special') BurstAround(game, player, player, 400, 150, 'echo'); } },
	lingering_ring: { tune: { 'special.petrifyMs': Fixed(2750) } },
	tender_ears: {
		OnResolve(game, player, { slot }) {
			if (slot !== 'special') return;
			for (const target of game.GetTargets(player)) {
				const paralysis = FindStatus(target, 'petrify', player.id);
				if (paralysis) game.AddStatus(target, 'exposed', paralysis.remainingMs, { value: 0.2 });
			}
		},
	},
	quick_echo: { tune: { 'special.cooldown': Times(0.8) } },
	crimson_tide: { tune: { 'ultimate.range': Times(290 / 220) } },
	thick_blood: { tune: { 'ultimate.damage': Times(1.4) } },
	unbroken_trance: { tune: { 'ultimate.unbroken': Fixed(1) } },
	shared_feast: { tune: { 'ultimate.allyShare': Fixed(0.5) } },

	// General
	grave_vigor: { tune: { maxHealth: Times(1.12) } },
	crimson_edge: { tune: { damage: Times(1.08) } },
	restless_feet: { tune: { speed: Times(1.06) } },
	long_shadow: { tune: { 'basic.range': Times(1.08), 'hidden.range': Times(1.08) } },
	quickened_pulse: { tune: { cooldown: Times(0.94) } },
	hidden_mastery: { tune: { 'hidden.cooldown': Times(0.9) } },
	blood_thirst: {
		OnHit(game, player, _target, _source, amount, stacks) {
			const memory = game.GetMemory(player);
			const now = Date.now();
			if (now - (memory.thirstWindowMs ?? 0) >= 1000) {
				memory.thirstWindowMs = now;
				memory.thirstHealed = 0;
			}
			const healing = Math.min(4 - memory.thirstHealed, amount * 0.03 * stacks);
			memory.thirstHealed += healing;
			game.Heal(player, healing);
		},
	},
	cruel_strike: { GetDamageFactor: (_game, _player, _target, _source, stacks) => Math.random() < 0.08 * stacks ? 2 : 1 },
	phantom_reflexes: { tune: { avoid: Add(0.06) } },
	bone_shell: { tune: { taken: Times(0.94) } },
	scavenger: { tune: { healPack: Times(1.4) } },
	grave_robber: { tune: { healPackChance: Add(0.1) } },
	second_heartbeat: { tune: { revive: Fixed(0.25) } },
	executioner: { GetDamageFactor: (_game, _player, target) => target.health < target.maxHealth * 0.25 ? 1.25 : 1 },
	giant_slayer: { GetDamageFactor: (_game, _player, target, _source, stacks) => IsEnemy(target) && target.isBoss ? 1 + 0.15 * stacks : 1 },
	first_blood: { GetDamageFactor: (_game, _player, target) => target.health >= target.maxHealth ? 1.3 : 1 },
	cornered_beast: { GetDamageFactor: (_game, player) => player.health < player.maxHealth * 0.35 ? 1.2 : 1 },
	corpse_bloom: { OnKill(game, player, enemy) { if (Math.random() < 0.15) BurstAround(game, player, enemy, 80, 80, 'blood'); } },
	pack_bond: {
		GetDamageFactor(game, player) {
			const allies = game.GetAllies(player, 300).length - 1;
			return allies > 0 ? 1 + Math.min(0.15, allies * 0.05) : 1.06;
		},
	},
	blood_pact: { tune: { damage: Times(1.25), maxHealth: Times(0.8) } },
};
