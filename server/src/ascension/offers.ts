import {
	ENHANCEMENTS, ENHANCEMENT_IDS, Enhancement, EnhancementId, GetHiddenChanges, GetHiddenUpgrade,
} from '../../../shared/src/ascension';
import { AscensionCard, Player } from '../../../shared/src/types';

const OFFER_SIZE = 3;
const HIDDEN_CARD_CHANCE = 0.6;
const HIDDEN_UPGRADE_CHANCE = 0.7;

export function GetMaxHiddenTier(ascensionCount: number): number {
	if (ascensionCount >= 7) return 4;
	return ascensionCount >= 4 ? 3 : 2;
}

function PickRandom<T>(items: T[]): T | undefined {
	return items[Math.floor(Math.random() * items.length)];
}

function PickHidden(player: Player, maxTier: number): AscensionCard | undefined {
	if (!player.hiddenAbilityId) return undefined;
	const upgrade = GetHiddenUpgrade(player.hiddenAbilityId, maxTier);
	const id = upgrade && Math.random() < HIDDEN_UPGRADE_CHANCE ? upgrade : PickRandom(GetHiddenChanges(player.hiddenAbilityId));
	return id && { kind: 'hidden', id };
}

function GetAvailable(player: Player, isGeneral: boolean): EnhancementId[] {
	return ENHANCEMENT_IDS.filter((id) => {
		const enhancement: Enhancement = ENHANCEMENTS[id];
		const belongs = isGeneral ? !enhancement.design : enhancement.design === player.design;
		return belongs && (player.enhancements[id] ?? 0) < enhancement.maxStacks;
	});
}

// The first card always belongs to the creep; the other two mix its pool with the general one.
export function BuildOffer(player: Player, maxTier: number): AscensionCard[] {
	const own = GetAvailable(player, false);
	const general = GetAvailable(player, true);
	const offer: AscensionCard[] = [];

	const hidden = Math.random() < HIDDEN_CARD_CHANCE ? PickHidden(player, maxTier) : undefined;
	if (hidden) offer.push(hidden);

	while (offer.length < OFFER_SIZE) {
		const wantsOwn = offer.length === 0 || Math.random() < 0.5;
		const pool = (wantsOwn && own.length > 0) || general.length === 0 ? own : general;
		const id = PickRandom(pool);
		if (!id) break;
		pool.splice(pool.indexOf(id), 1);
		offer.push({ kind: 'enhancement', id });
	}
	return offer;
}
