import { AbilitySlot, CreepDesign } from '../types';

export interface Enhancement {
	design?: CreepDesign;
	slot?: AbilitySlot;
	name: string;
	description: string;
	maxStacks: number;
}

export const ENHANCEMENTS = {
	// Sphynx
	heavier_stone: { design: 'sphynx', slot: 'basic', name: 'Heavier Stone', description: '+30% damage.', maxStacks: 1 },
	long_reach: { design: 'sphynx', slot: 'basic', name: 'Long Reach', description: 'Range from 74 to 96.', maxStacks: 1 },
	aftershock: { design: 'sphynx', slot: 'basic', name: 'Aftershock', description: 'A second slam 0.4s later for 40% of the damage.', maxStacks: 1 },
	cracked_ground: { design: 'sphynx', slot: 'basic', name: 'Cracked Ground', description: 'Enemies hit are slowed for 1s.', maxStacks: 1 },
	royal_leap: { design: 'sphynx', slot: 'dodge', name: 'Royal Leap', description: 'Distance from 88 to 130.', maxStacks: 1 },
	crushing_landing: { design: 'sphynx', slot: 'dodge', name: 'Crushing Landing', description: 'Landing deals 100% in an 80 radius.', maxStacks: 1 },
	sand_veil: { design: 'sphynx', slot: 'dodge', name: 'Sand Veil', description: 'Take 30% less damage for 1.5s after the leap.', maxStacks: 1 },
	restless_paws: { design: 'sphynx', slot: 'dodge', name: 'Restless Paws', description: 'Cooldown from 5.5s to 4s.', maxStacks: 1 },
	thorned_gold: { design: 'sphynx', slot: 'special', name: 'Thorned Gold', description: 'Enemies that hit you take 60%.', maxStacks: 1 },
	shared_blessing: { design: 'sphynx', slot: 'special', name: 'Shared Blessing', description: 'Allies within 200 get half the protection for 6s.', maxStacks: 1 },
	gilded_fury: { design: 'sphynx', slot: 'special', name: 'Gilded Fury', description: '+20% damage while armored.', maxStacks: 1 },
	golden_mending: { design: 'sphynx', slot: 'special', name: 'Golden Mending', description: 'Recover 1% of max HP per second while armored.', maxStacks: 1 },
	burning_capstone: { design: 'sphynx', slot: 'ultimate', name: 'Burning Capstone', description: 'Missile damage from 9 to 16.', maxStacks: 1 },
	rapid_fire: { design: 'sphynx', slot: 'ultimate', name: 'Rapid Fire', description: 'A missile every 1.2s instead of every 2s.', maxStacks: 1 },
	eternal_monument: { design: 'sphynx', slot: 'ultimate', name: 'Eternal Monument', description: 'Lasts 30s instead of 18s, so two can stand at once.', maxStacks: 1 },
	collapse: { design: 'sphynx', slot: 'ultimate', name: 'Collapse', description: 'Explodes when it ends. 350% in a 180 radius.', maxStacks: 1 },
	// Cat
	honed_claws: { design: 'cat', slot: 'basic', name: 'Honed Claws', description: '+20% damage.', maxStacks: 1 },
	long_claws: { design: 'cat', slot: 'basic', name: 'Long Claws', description: 'Range from 84 to 104.', maxStacks: 1 },
	open_wounds: { design: 'cat', slot: 'basic', name: 'Open Wounds', description: 'Every fourth hit causes a 60% bleed over 3s.', maxStacks: 1 },
	feline_rhythm: { design: 'cat', slot: 'basic', name: 'Feline Rhythm', description: 'Each hit gives 4% attack speed for 2s, up to 20%.', maxStacks: 1 },
	razor_passage: { design: 'cat', slot: 'dodge', name: 'Razor Passage', description: 'Damage to crossed enemies from 16 to 34.', maxStacks: 1 },
	double_pounce: { design: 'cat', slot: 'dodge', name: 'Double Pounce', description: 'Stores two charges.', maxStacks: 1 },
	marked_prey: { design: 'cat', slot: 'dodge', name: 'Marked Prey', description: 'Crossed enemies take 20% more damage from you for 2s.', maxStacks: 1 },
	soft_landing: { design: 'cat', slot: 'dodge', name: 'Soft Landing', description: 'Recover 2 HP per enemy crossed, up to 6.', maxStacks: 1 },
	third_claw: { design: 'cat', slot: 'special', name: 'Third Claw', description: 'A third strike with the same damage.', maxStacks: 1 },
	wide_swipe: { design: 'cat', slot: 'special', name: 'Wide Swipe', description: 'Range from 92 to 115.', maxStacks: 1 },
	finisher: { design: 'cat', slot: 'special', name: 'Finisher', description: '+50% damage to enemies below 35% health.', maxStacks: 1 },
	blood_scent: { design: 'cat', slot: 'special', name: 'Blood Scent', description: 'A kill takes 1.5s off its cooldown.', maxStacks: 1 },
	deep_rage: { design: 'cat', slot: 'ultimate', name: 'Deep Rage', description: 'Damage bonus from 18% to 35%.', maxStacks: 1 },
	endless_hunt: { design: 'cat', slot: 'ultimate', name: 'Endless Hunt', description: 'Each kill adds 1s, up to 8s.', maxStacks: 1 },
	quick_blood: { design: 'cat', slot: 'ultimate', name: 'Quick Blood', description: 'Move 20% faster during rage.', maxStacks: 1 },
	savage_bleed: { design: 'cat', slot: 'ultimate', name: 'Savage Bleed', description: 'Rage bleed from 1 to 6 damage per tick.', maxStacks: 1 },
	// Medusa
	fanged_locks: { design: 'medusa', slot: 'basic', name: 'Fanged Locks', description: '+30% damage.', maxStacks: 1 },
	grown_serpents: { design: 'medusa', slot: 'basic', name: 'Grown Serpents', description: 'Range from 84 to 108.', maxStacks: 1 },
	venomous_bite: { design: 'medusa', slot: 'basic', name: 'Venomous Bite', description: 'Poisons for 60% over 3s.', maxStacks: 1 },
	hungry_heads: { design: 'medusa', slot: 'basic', name: 'Hungry Heads', description: 'Every third bite hits all around you.', maxStacks: 1 },
	violent_emerge: { design: 'medusa', slot: 'dodge', name: 'Violent Emerge', description: 'Surfacing deals 30 instead of 11, in a 100 radius instead of 72.', maxStacks: 1 },
	quick_burrow: { design: 'medusa', slot: 'dodge', name: 'Quick Burrow', description: 'Takes 0.6s instead of 0.9s.', maxStacks: 1 },
	shed_skin: { design: 'medusa', slot: 'dodge', name: 'Shed Skin', description: 'Leaves an acid pool where you dived. 80% over 2s.', maxStacks: 1 },
	hardened_scales: { design: 'medusa', slot: 'dodge', name: 'Hardened Scales', description: 'Take 40% less damage for 2s after surfacing.', maxStacks: 1 },
	great_serpent: { design: 'medusa', slot: 'special', name: 'Great Serpent', description: 'Length from 105 to 160.', maxStacks: 1 },
	nest_burst: { design: 'medusa', slot: 'special', name: 'Nest Burst', description: '+40% damage.', maxStacks: 1 },
	snake_pit: { design: 'medusa', slot: 'special', name: 'Snake Pit', description: 'The ground stays full of snakes for 3s. 90% in total and slows.', maxStacks: 1 },
	swift_summon: { design: 'medusa', slot: 'special', name: 'Swift Summon', description: 'Cooldown from 12s to 9s.', maxStacks: 1 },
	wide_gaze: { design: 'medusa', slot: 'ultimate', name: 'Wide Gaze', description: 'Cone from 54 to 80 degrees.', maxStacks: 1 },
	long_stare: { design: 'medusa', slot: 'ultimate', name: 'Long Stare', description: 'Petrify from 2s to 3s. Bosses stay at 2s.', maxStacks: 1 },
	shatter: { design: 'medusa', slot: 'ultimate', name: 'Shatter', description: 'Enemies killed while petrified burst for 120% in a 90 radius.', maxStacks: 1 },
	deep_gaze: { design: 'medusa', slot: 'ultimate', name: 'Deep Gaze', description: 'Range from 220 to 290.', maxStacks: 1 },
	// Bat
	sharp_fangs: { design: 'bat', slot: 'basic', name: 'Sharp Fangs', description: '+40% damage.', maxStacks: 1 },
	greedy_drain: { design: 'bat', slot: 'basic', name: 'Greedy Drain', description: 'Healing from 35% to 55% of the damage.', maxStacks: 1 },
	frenzied_bite: { design: 'bat', slot: 'basic', name: 'Frenzied Bite', description: 'An attack every 0.7s instead of every 0.9s.', maxStacks: 1 },
	blood_overflow: { design: 'bat', slot: 'basic', name: 'Blood Overflow', description: 'Extra healing becomes a shield, up to 12 HP.', maxStacks: 1 },
	blood_trail: { design: 'bat', slot: 'dodge', name: 'Blood Trail', description: 'Crossed enemies take 100%.', maxStacks: 1 },
	far_flight: { design: 'bat', slot: 'dodge', name: 'Far Flight', description: 'Distance from 170 to 230.', maxStacks: 1 },
	echo_wake: { design: 'bat', slot: 'dodge', name: 'Echo Wake', description: 'Crossed enemies are slowed for 1.5s.', maxStacks: 1 },
	night_rush: { design: 'bat', slot: 'dodge', name: 'Night Rush', description: 'Cooldown from 5.8s to 4s.', maxStacks: 1 },
	piercing_shriek: { design: 'bat', slot: 'special', name: 'Piercing Shriek', description: 'Also deals 150% to enemies within 400.', maxStacks: 1 },
	lingering_ring: { design: 'bat', slot: 'special', name: 'Lingering Ring', description: 'Paralysis from 2s to 2.75s. Bosses stay at 2s.', maxStacks: 1 },
	tender_ears: { design: 'bat', slot: 'special', name: 'Tender Ears', description: 'Paralyzed enemies take 20% more damage from everyone.', maxStacks: 1 },
	quick_echo: { design: 'bat', slot: 'special', name: 'Quick Echo', description: 'Cooldown from 10s to 8s.', maxStacks: 1 },
	crimson_tide: { design: 'bat', slot: 'ultimate', name: 'Crimson Tide', description: 'Radius from 220 to 290.', maxStacks: 1 },
	thick_blood: { design: 'bat', slot: 'ultimate', name: 'Thick Blood', description: '+40% damage per tick.', maxStacks: 1 },
	unbroken_trance: { design: 'bat', slot: 'ultimate', name: 'Unbroken Trance', description: 'Taking damage no longer interrupts it.', maxStacks: 1 },
	shared_feast: { design: 'bat', slot: 'ultimate', name: 'Shared Feast', description: 'Allies inside get half of your healing.', maxStacks: 1 },
	// General
	grave_vigor: { name: 'Grave Vigor', description: '+12% max HP, and heals that amount.', maxStacks: 3 },
	crimson_edge: { name: 'Crimson Edge', description: '+8% damage.', maxStacks: 4 },
	restless_feet: { name: 'Restless Feet', description: '+6% movement speed.', maxStacks: 3 },
	long_shadow: { name: 'Long Shadow', description: '+8% range on basic and hidden abilities.', maxStacks: 3 },
	quickened_pulse: { name: 'Quickened Pulse', description: 'Cooldowns are 6% shorter.', maxStacks: 4 },
	hidden_mastery: { name: 'Hidden Mastery', description: 'Hidden ability cooldown is 10% shorter.', maxStacks: 2 },
	blood_thirst: { name: 'Blood Thirst', description: 'Heal 3% of direct damage, up to 4 HP per second.', maxStacks: 2 },
	cruel_strike: { name: 'Cruel Strike', description: '8% chance to deal double damage.', maxStacks: 3 },
	phantom_reflexes: { name: 'Phantom Reflexes', description: '6% chance to avoid a hit.', maxStacks: 3 },
	bone_shell: { name: 'Bone Shell', description: 'Take 6% less damage.', maxStacks: 3 },
	scavenger: { name: 'Scavenger', description: 'Heal packs restore 40% more.', maxStacks: 2 },
	grave_robber: { name: 'Grave Robber', description: 'Heal packs drop 10% more often.', maxStacks: 2 },
	second_heartbeat: { name: 'Second Heartbeat', description: 'Once per map, survive a deadly hit with 25% HP.', maxStacks: 1 },
	executioner: { name: 'Executioner', description: '+25% damage to enemies below 25% health.', maxStacks: 1 },
	giant_slayer: { name: 'Giant Slayer', description: '+15% damage to bosses.', maxStacks: 2 },
	first_blood: { name: 'First Blood', description: '+30% damage to enemies at full health.', maxStacks: 1 },
	cornered_beast: { name: 'Cornered Beast', description: '+20% damage while you are below 35% HP.', maxStacks: 1 },
	corpse_bloom: { name: 'Corpse Bloom', description: 'Kills have a 15% chance to explode for 80%.', maxStacks: 1 },
	pack_bond: { name: 'Pack Bond', description: '+5% damage per ally within 300, up to 15%. Alone, a flat 6%.', maxStacks: 1 },
	blood_pact: { name: 'Blood Pact', description: '+25% damage, but 20% less max HP.', maxStacks: 1 },
} satisfies Record<string, Enhancement>;

export type EnhancementId = keyof typeof ENHANCEMENTS;

export const ENHANCEMENT_IDS = Object.keys(ENHANCEMENTS) as EnhancementId[];
