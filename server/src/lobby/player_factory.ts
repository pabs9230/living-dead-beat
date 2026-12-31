import { CREEP_KITS, createEmptyCooldowns } from '../../../shared/src/combat';
import { CREEP_STATS } from '../../../shared/src/creeps';
import { CreepDesign, Player } from '../../../shared/src/types';

const SPRITE_VARIANTS = 4;

export type PlayerProfile = { id: string; nickname: string; design: CreepDesign };

// The epoch must grow between games, so moves sent for the previous one are dropped.
export function CreatePlayer({ id, nickname, design }: PlayerProfile, moveEpoch: number): Player {
	const stats = CREEP_STATS[design];
	return {
		id,
		nickname,
		x: 0,
		y: 0,
		action: 'idle',
		spriteVariant: Math.floor(Math.random() * SPRITE_VARIANTS),
		design,
		colorIdx: Math.floor(Math.random() * SPRITE_VARIANTS),
		maxHealth: stats.maxHealth,
		health: stats.maxHealth,
		statDamage: stats.damage,
		statSpeed: stats.speed,
		statDodge: stats.dodge,
		lastActionTime: 0,
		role: CREEP_KITS[design].role,
		activeCooldowns: createEmptyCooldowns(),
		activeStatuses: [],
		castState: null,
		isDead: false,
		deathStartedAtMs: 0,
		deathDeadlineMs: 0,
		pvpEnabled: false,
		moveEpoch,
		movementLocked: false,
		hiddenAbilityId: null,
		enhancements: {},
		damageMultiplier: 1,
		pendingPicks: 0,
		ascensionOffer: null,
	};
}
