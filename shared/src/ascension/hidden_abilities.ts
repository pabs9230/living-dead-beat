import { CreepDesign } from '../types';

export type HiddenTier = 1 | 2 | 3 | 4;

export interface HiddenAbility {
	design: CreepDesign;
	path: HiddenPath;
	tier: HiddenTier;
	name: string;
	description: string;
	cooldownMs: number;
	// Line shots only: how many targets a shot hits before it stops. Without it, the shot pierces everyone.
	maxHits?: number;
}

export type HiddenPath =
	| 'stone' | 'sand' | 'sun'
	| 'claw' | 'shadow' | 'blood'
	| 'venom' | 'gorgon' | 'serpent'
	| 'echo' | 'swarm';

export const HIDDEN_ABILITIES = {
	// Sphynx
	falling_block: { design: 'sphynx', path: 'stone', tier: 1, name: 'Falling Block', description: 'A block drops on the cursor, up to 160 away. 150% in a 60 radius.', cooldownMs: 4000 },
	twin_obelisks: { design: 'sphynx', path: 'stone', tier: 2, name: 'Twin Obelisks', description: 'Two pillars fall one after the other. 110% each in a 65 radius.', cooldownMs: 4000 },
	sarcophagus: { design: 'sphynx', path: 'stone', tier: 3, name: 'Sarcophagus', description: 'A coffin slams shut on a 75 radius. 240% and petrifies for 0.8s.', cooldownMs: 5000 },
	colossus_fist: { design: 'sphynx', path: 'stone', tier: 4, name: 'Colossus Fist', description: 'A giant fist lands in a 130 radius. 380% and petrifies for 1s.', cooldownMs: 5000 },
	sand_fan: { design: 'sphynx', path: 'sand', tier: 1, name: 'Sand Fan', description: 'A 130 long cone of sand. 110% and slows for 1s.', cooldownMs: 3500 },
	dune_wave: { design: 'sphynx', path: 'sand', tier: 2, name: 'Dune Wave', description: 'A wave travels 190 and pushes enemies back. 160%.', cooldownMs: 4000 },
	quicksand: { design: 'sphynx', path: 'sand', tier: 3, name: 'Quicksand', description: 'A 100 radius pool for 3s. 270% in total and slows everyone inside.', cooldownMs: 5000 },
	sandstorm: { design: 'sphynx', path: 'sand', tier: 4, name: 'Sandstorm', description: 'A 140 radius storm follows you for 4s. 400% in total and slows.', cooldownMs: 6000 },
	sun_dart: { design: 'sphynx', path: 'sun', tier: 1, name: 'Sun Dart', description: 'A 300 long bolt that pierces two enemies. 120%.', cooldownMs: 3000, maxHits: 2 },
	scarab_volley: { design: 'sphynx', path: 'sun', tier: 2, name: 'Scarab Volley', description: 'Three scarabs chase enemies within 320. 75% each.', cooldownMs: 3500 },
	ray_of_ra: { design: 'sphynx', path: 'sun', tier: 3, name: 'Ray of Ra', description: 'A 380 long beam burns everything in its line. 270%.', cooldownMs: 4500 },
	second_sun: { design: 'sphynx', path: 'sun', tier: 4, name: 'Second Sun', description: 'A small sun burns for 3s in a 120 radius, then explodes. 400% in total.', cooldownMs: 6000 },
	// Cat
	rending_swipe: { design: 'cat', path: 'claw', tier: 1, name: 'Rending Swipe', description: 'A full spin in a 90 radius. 90%.', cooldownMs: 3000 },
	triple_whirl: { design: 'cat', path: 'claw', tier: 2, name: 'Triple Whirl', description: 'Three quick spins in a 95 radius. 50% each.', cooldownMs: 3500 },
	thousand_cuts: { design: 'cat', path: 'claw', tier: 3, name: 'Thousand Cuts', description: 'Six cuts in a 110 long cone. 210% in total.', cooldownMs: 4000 },
	nine_lives_frenzy: { design: 'cat', path: 'claw', tier: 4, name: 'Nine Lives Frenzy', description: 'Nine strikes jump between enemies within 200. 45% each, and you cannot be hit meanwhile.', cooldownMs: 5000 },
	shadow_claw: { design: 'cat', path: 'shadow', tier: 1, name: 'Shadow Claw', description: 'A claw of shadow flies 260 and hits the first enemy. 100%.', cooldownMs: 2500, maxHits: 1 },
	afterimage: { design: 'cat', path: 'shadow', tier: 2, name: 'Afterimage', description: 'A decoy draws enemies for 1.5s, then bursts. 140% in a 90 radius.', cooldownMs: 4000 },
	night_hop: { design: 'cat', path: 'shadow', tier: 3, name: 'Night Hop', description: 'Appear behind an enemy within 240. 200%, then hidden for 0.6s.', cooldownMs: 4000 },
	eclipse_prowl: { design: 'cat', path: 'shadow', tier: 4, name: 'Eclipse Prowl', description: 'Three shadow cats run through a 320 long path. 120% each.', cooldownMs: 4500 },
	needle_paw: { design: 'cat', path: 'blood', tier: 1, name: 'Needle Paw', description: 'One enemy takes 70%, then bleeds for 60% over 3s.', cooldownMs: 3000 },
	open_vein: { design: 'cat', path: 'blood', tier: 2, name: 'Open Vein', description: 'A 140 long slash. 80%, then bleeds for 100% over 3s.', cooldownMs: 3000 },
	hemorrhage: { design: 'cat', path: 'blood', tier: 3, name: 'Hemorrhage', description: '100% in a 130 radius. Bleeding enemies take 120% more.', cooldownMs: 3500 },
	crimson_harvest: { design: 'cat', path: 'blood', tier: 4, name: 'Crimson Harvest', description: '180% in a 160 radius. Each bleeding enemy bursts for 120% around it.', cooldownMs: 4500 },
	// Medusa
	venom_spit: { design: 'medusa', path: 'venom', tier: 1, name: 'Venom Spit', description: 'A 280 long shot that pierces every enemy. 110%, then 40% poison over 2s.', cooldownMs: 3500 },
	acid_pool: { design: 'medusa', path: 'venom', tier: 2, name: 'Acid Pool', description: 'An 80 radius pool for 3s. 210% in total.', cooldownMs: 4500 },
	toxic_bloom: { design: 'medusa', path: 'venom', tier: 3, name: 'Toxic Bloom', description: 'Poisons a 110 radius for 200% over 4s. Victims that die spread half of it.', cooldownMs: 4500 },
	plague_basin: { design: 'medusa', path: 'venom', tier: 4, name: 'Plague Basin', description: 'A 150 radius swamp for 4s. 400% in total, and enemies inside deal 20% less damage.', cooldownMs: 6000 },
	stone_glance: { design: 'medusa', path: 'gorgon', tier: 1, name: 'Stone Glance', description: 'A narrow 140 long cone. 110% and slows for 1s.', cooldownMs: 4000 },
	stone_shards: { design: 'medusa', path: 'gorgon', tier: 2, name: 'Stone Shards', description: 'Five shards fan out 240. 60% each, up to three on one enemy.', cooldownMs: 4000, maxHits: 1 },
	cracked_idol: { design: 'medusa', path: 'gorgon', tier: 3, name: 'Cracked Idol', description: 'A 170 long cone. 200%, and petrified enemies take 50% more.', cooldownMs: 4500 },
	statue_garden: { design: 'medusa', path: 'gorgon', tier: 4, name: 'Statue Garden', description: '220% and petrify for 1s in a 140 radius. The statues then shatter for 160%.', cooldownMs: 6000 },
	viper_lash: { design: 'medusa', path: 'serpent', tier: 1, name: 'Viper Lash', description: 'A snake whips a 150 long line. 130%.', cooldownMs: 3000 },
	twin_vipers: { design: 'medusa', path: 'serpent', tier: 2, name: 'Twin Vipers', description: 'Two snakes chase enemies within 300. 110% each.', cooldownMs: 4000 },
	hydra_bite: { design: 'medusa', path: 'serpent', tier: 3, name: 'Hydra Bite', description: 'Three heads bite in front of you and pull enemies in. 80% each.', cooldownMs: 4000 },
	world_serpent: { design: 'medusa', path: 'serpent', tier: 4, name: 'World Serpent', description: 'A giant snake sweeps a 420 long path and throws enemies aside. 380%.', cooldownMs: 5500 },
	// Bat
	echo_pulse: { design: 'bat', path: 'echo', tier: 1, name: 'Echo Pulse', description: 'A wave around you in a 120 radius. 120% and a small push.', cooldownMs: 3000 },
	ricochet_screech: { design: 'bat', path: 'echo', tier: 2, name: 'Ricochet Screech', description: 'A sound bolt bounces between four enemies. 130% each.', cooldownMs: 3500 },
	resonance: { design: 'bat', path: 'echo', tier: 3, name: 'Resonance', description: 'A ring goes out 180 and comes back. 130% each way.', cooldownMs: 4000 },
	cathedral_scream: { design: 'bat', path: 'echo', tier: 4, name: 'Cathedral Scream', description: 'A 300 long cone. 360% and petrifies for 0.8s.', cooldownMs: 5000 },
	blood_sip: { design: 'bat', path: 'blood', tier: 1, name: 'Blood Sip', description: 'Drains one enemy within 200. 140%, healing a quarter of it.', cooldownMs: 3500 },
	red_mist: { design: 'bat', path: 'blood', tier: 2, name: 'Red Mist', description: 'A 90 radius cloud for 3s. 210% in total, healing 15% of it.', cooldownMs: 4500 },
	hemo_lance: { design: 'bat', path: 'blood', tier: 3, name: 'Hemo Lance', description: 'A 340 long lance. 240%, healing up to 12 HP.', cooldownMs: 4000 },
	blood_moon: { design: 'bat', path: 'blood', tier: 4, name: 'Blood Moon', description: 'A 160 radius zone for 4s. 400% in total, and allies inside recover 16 HP.', cooldownMs: 6000 },
	fledgling: { design: 'bat', path: 'swarm', tier: 1, name: 'Fledgling', description: 'One bat chases an enemy within 300. 140%.', cooldownMs: 2500 },
	hungry_trio: { design: 'bat', path: 'swarm', tier: 2, name: 'Hungry Trio', description: 'Three bats hunt within 300. 80% each.', cooldownMs: 3000 },
	orbiting_colony: { design: 'bat', path: 'swarm', tier: 3, name: 'Orbiting Colony', description: 'Five bats circle you at 110 for 4s. 280% in total.', cooldownMs: 5000 },
	endless_night: { design: 'bat', path: 'swarm', tier: 4, name: 'Endless Night', description: 'Eight bats hunt and change target on a kill. 55% each.', cooldownMs: 5000 },
} satisfies Record<string, HiddenAbility>;

export type HiddenAbilityId = keyof typeof HIDDEN_ABILITIES;

const HIDDEN_IDS = Object.keys(HIDDEN_ABILITIES) as HiddenAbilityId[];

// Creeps in progress have no hidden abilities yet.
export function GetStartingHiddenAbility(design: CreepDesign): HiddenAbilityId | null {
	return HIDDEN_IDS.find((id) => HIDDEN_ABILITIES[id].design === design) ?? null;
}

export function GetHiddenUpgrade(currentId: HiddenAbilityId, maxTier: number): HiddenAbilityId | null {
	const current: HiddenAbility = HIDDEN_ABILITIES[currentId];
	if (current.tier >= maxTier) return null;
	return HIDDEN_IDS.find((id) => {
		const ability: HiddenAbility = HIDDEN_ABILITIES[id];
		return ability.design === current.design && ability.path === current.path && ability.tier === current.tier + 1;
	}) ?? null;
}

export function GetHiddenChanges(currentId: HiddenAbilityId): HiddenAbilityId[] {
	const current: HiddenAbility = HIDDEN_ABILITIES[currentId];
	return HIDDEN_IDS.filter((id) => {
		const ability: HiddenAbility = HIDDEN_ABILITIES[id];
		return ability.design === current.design && ability.path !== current.path && ability.tier === current.tier;
	});
}
