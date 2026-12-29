import { AbilityEffect, AbilitySlot, ActiveStatus, Enemy, Player, StatusKind } from '../../../shared/src/types';
import type { TuneKey } from './enhancement_strategies';

export type Point = { x: number; y: number };
export type CombatTarget = Enemy | Player;

// 'dot' and 'proc' damage never triggers on-hit effects, so enhancements cannot chain forever.
export type DamageSource = AbilitySlot | 'dot' | 'proc';
export type PlayerMemory = Record<string, number>;

export interface ResolvedCast {
	slot: AbilitySlot;
	from: Point;
	aim: Point;
	hits: number;
}

export interface CombatApi {
	GetTargets(caster: Player): CombatTarget[];
	TargetsInCircle(caster: Player, center: Point, radius: number): CombatTarget[];
	TargetsInCone(caster: Player, angle: number, length: number, arcDegrees: number): CombatTarget[];
	TargetsInLine(caster: Player, from: Point, angle: number, length: number, width: number): CombatTarget[];
	GetAllies(center: Point, radius: number): Player[];
	DealDamage(caster: Player, target: CombatTarget, baseDamage: number, source: DamageSource): number;
	ApplyDamageOverTime(caster: Player, target: CombatTarget, kind: 'bleed' | 'poison' | 'toxic', totalDamage: number, durationMs: number): void;
	AddStatus(target: CombatTarget, kind: StatusKind, remainingMs: number, extra?: Partial<ActiveStatus>): void;
	Petrify(caster: Player, target: CombatTarget, durationMs: number): void;
	Slow(target: CombatTarget, durationMs: number): void;
	Push(target: CombatTarget, from: Point, distance: number): void;
	Heal(player: Player, amount: number): void;
	Blink(player: Player, to: Point): void;
	AddDecoy(at: Point, durationMs: number): void;
	Later(owner: Player, delayMs: number, run: () => void): void;
	AddEffect(effect: Omit<AbilityEffect, 'id' | 'expiresAtMs'>): void;
	ReduceCooldown(player: Player, slot: AbilitySlot, amountMs: number): void;
	GetMemory(player: Player): PlayerMemory;
	Tune(player: Player, key: TuneKey, baseValue: number): number;
}

export function IsEnemy(target: CombatTarget): target is Enemy {
	return 'isBoss' in target;
}

export function IsAlive(target: CombatTarget): boolean {
	return target.health > 0;
}

export function FindStatus(target: { activeStatuses?: ActiveStatus[] }, kind: StatusKind, sourcePlayerId?: string): ActiveStatus | undefined {
	return target.activeStatuses?.find((status) =>
		status.kind === kind && status.remainingMs > 0 && (!sourcePlayerId || status.sourcePlayerId === sourcePlayerId));
}

export function GetDistance(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

export function GetAngle(from: Point, to: Point): number {
	return Math.atan2(to.y - from.y, to.x - from.x);
}
