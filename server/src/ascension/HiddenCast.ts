import { AbilityEffect, Player, WORLD_HEIGHT, WORLD_WIDTH } from '../../../shared/src/types';
import { HiddenAbility } from '../../../shared/src/ascension';
import { CombatApi, CombatTarget, GetAngle, GetDistance, IsAlive, Point } from './combat_api';

const BOLT_UNITS_PER_MS = 1.2;
const FLASH_MS = 320;

export interface HitOptions {
	slowMs?: number;
	petrifyMs?: number;
	push?: number;
	bleed?: number;
	poison?: number;
	toxic?: number;
	healRatio?: number;
	healCap?: number;
	GetExtraPercent?: (target: CombatTarget) => number;
}

export interface ZoneOptions extends HitOptions {
	center?: Point;
	radius: number;
	durationMs: number;
	ticks: number;
	percent: number;
	OnTick?: (center: Point, targets: CombatTarget[]) => void;
}

// One use of a hidden ability. Distances are scaled by the caster's range enhancements.
export class HiddenCast {
	readonly angle: number;

	constructor(
		readonly game: CombatApi,
		readonly caster: Player,
		private readonly aim: Point,
		private readonly scale: number,
		private readonly ability: HiddenAbility,
	) {
		this.angle = GetAngle(caster, aim);
	}

	AimWithin(reach: number): Point {
		const distance = Math.min(reach * this.scale, GetDistance(this.caster, this.aim));
		return {
			x: Math.max(0, Math.min(WORLD_WIDTH, this.caster.x + Math.cos(this.angle) * distance)),
			y: Math.max(0, Math.min(WORLD_HEIGHT, this.caster.y + Math.sin(this.angle) * distance)),
		};
	}

	Hit(targets: CombatTarget[], percent: number, options: HitOptions = {}): void {
		const { game, caster } = this;
		const stat = caster.statDamage / 100;
		let dealt = 0;
		for (const target of targets) {
			if (percent > 0) dealt += game.DealDamage(caster, target, stat * (percent + (options.GetExtraPercent?.(target) ?? 0)), 'hidden');
			if (!IsAlive(target)) continue;
			if (options.slowMs) game.Slow(target, options.slowMs);
			if (options.petrifyMs) game.Petrify(caster, target, options.petrifyMs);
			if (options.push) game.Push(target, caster, options.push);
			if (options.bleed) game.ApplyDamageOverTime(caster, target, 'bleed', stat * options.bleed, 3000);
			if (options.poison) game.ApplyDamageOverTime(caster, target, 'poison', stat * options.poison, 2000);
			if (options.toxic) game.ApplyDamageOverTime(caster, target, 'toxic', stat * options.toxic, 4000);
		}
		if (options.healRatio && dealt > 0) {
			game.Heal(caster, Math.min(options.healCap ?? Infinity, dealt * options.healRatio));
		}
	}

	Circle(center: Point, radius: number, percent: number, options?: HitOptions): void {
		const reach = radius * this.scale;
		this.Show({ shape: 'circle', x: center.x, y: center.y, radius: reach, durationMs: FLASH_MS });
		this.Hit(this.game.TargetsInCircle(this.caster, center, reach), percent, options);
	}

	Cone(length: number, arc: number, percent: number, options?: HitOptions): void {
		const { x, y } = this.caster;
		const reach = length * this.scale;
		this.Show({ shape: 'cone', x, y, angle: this.angle, length: reach, arc, durationMs: FLASH_MS });
		this.Hit(this.game.TargetsInCone(this.caster, this.angle, reach, arc), percent, options);
	}

	Line(length: number, width: number, percent: number, options?: HitOptions): void {
		const targets = this.GetLineTargets(length, width);
		this.ShowLine(length, width, this.angle, targets);
		this.Hit(targets, percent, options);
	}

	// The closest targets first, up to the maxHits of the ability.
	GetLineTargets(length: number, width: number, angle = this.angle): CombatTarget[] {
		const inLine = this.game.TargetsInLine(this.caster, this.caster, angle, length * this.scale, width);
		return this.SortByDistance(inLine, this.caster).slice(0, this.ability.maxHits);
	}

	// A shot that ran out of hits is drawn only as far as the last target it reached.
	ShowLine(length: number, width: number, angle: number, targets: CombatTarget[]): void {
		const isStopped = targets.length === this.ability.maxHits;
		const reach = isStopped ? GetDistance(this.caster, targets[targets.length - 1]) : length * this.scale;
		this.Show({ shape: 'line', x: this.caster.x, y: this.caster.y, angle, length: reach, width, durationMs: FLASH_MS });
	}

	// Targets near the caster, the closest to the cursor first.
	GetNearby(range: number): CombatTarget[] {
		return this.SortByDistance(this.game.TargetsInCircle(this.caster, this.caster, range * this.scale), this.aim);
	}

	// Launches bolts that spread over nearby targets and pick a new one if theirs dies.
	Seek(count: number, range: number, percent: number, options?: HitOptions, intervalMs = 90): boolean {
		if (this.GetNearby(range).length === 0) return false;
		for (let i = 0; i < count; i++) {
			this.game.Later(this.caster, i * intervalMs, () => {
				const nearby = this.GetNearby(range);
				if (nearby.length > 0) this.LaunchBolt(this.caster, nearby[i % nearby.length], range, percent, options);
			});
		}
		return true;
	}

	Bounce(jumps: number, range: number, jumpRange: number, percent: number): boolean {
		const first = this.GetNearby(range)[0];
		if (!first) return false;
		const visited = new Set<CombatTarget>();
		const Jump = (from: Point, target: CombatTarget) => {
			visited.add(target);
			const travelMs = this.ShowBolt(from, target);
			this.game.Later(this.caster, travelMs, () => {
				const landing = { x: target.x, y: target.y };
				this.Hit([target], percent);
				if (visited.size >= jumps) return;
				const next = this.SortByDistance(this.game.TargetsInCircle(this.caster, landing, jumpRange * this.scale), landing)
					.find((candidate) => !visited.has(candidate));
				if (next) Jump(landing, next);
			});
		};
		Jump(this.caster, first);
		return true;
	}

	// Without a center, the zone follows the caster.
	Zone(options: ZoneOptions): void {
		const radius = options.radius * this.scale;
		const start = options.center ?? this.caster;
		this.Show({
			shape: 'zone', x: start.x, y: start.y, radius, durationMs: options.durationMs,
			followPlayerId: options.center ? undefined : this.caster.id,
		});
		for (let tick = 1; tick <= options.ticks; tick++) {
			this.game.Later(this.caster, tick * options.durationMs / options.ticks, () => {
				const center = options.center ?? { x: this.caster.x, y: this.caster.y };
				const targets = this.game.TargetsInCircle(this.caster, center, radius);
				options.OnTick?.(center, targets);
				this.Hit(targets, options.percent, options);
			});
		}
	}

	Later(delayMs: number, run: () => void): void {
		this.game.Later(this.caster, delayMs, run);
	}

	private LaunchBolt(from: Point, target: CombatTarget, range: number, percent: number, options?: HitOptions): void {
		this.game.Later(this.caster, this.ShowBolt(from, target), () => {
			const landed = IsAlive(target) ? target : this.GetNearby(range)[0];
			if (landed) this.Hit([landed], percent, options);
		});
	}

	private ShowBolt(from: Point, target: Point): number {
		const travelMs = GetDistance(from, target) / BOLT_UNITS_PER_MS;
		this.Show({ shape: 'bolt', x: from.x, y: from.y, targetX: target.x, targetY: target.y, durationMs: Math.max(120, travelMs) });
		return travelMs;
	}

	private SortByDistance<T extends Point>(targets: T[], origin: Point): T[] {
		return targets.sort((a, b) => GetDistance(a, origin) - GetDistance(b, origin));
	}

	private Show(effect: Omit<AbilityEffect, 'id' | 'expiresAtMs' | 'theme'>): void {
		this.game.AddEffect({ ...effect, theme: this.ability.path });
	}
}
