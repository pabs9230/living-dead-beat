import type { HiddenPath } from '../ascension';
import type { EnemyTier, EnemyTriggerEffectKind } from '../types';

export type EnemyAttack = {
	shape: 'circle' | 'cone' | 'line';
	damageRatio: number;
	windupMs: number;
	castRange?: number;
	length?: number;
	width?: number;
	radius?: number;
	arc?: number;
	slowPct?: number;
	// A circle normally surrounds the caster; this one lands on the target.
	landsOnTarget?: boolean;
	// The line strikes a second time on its way back.
	returns?: boolean;
	// The circle leaves a pool that keeps hurting.
	lingers?: boolean;
	effect?: EnemyTriggerEffectKind;
	theme?: HiddenPath;
};

export type EnemyProfile = {
	name: string;
	tier: EnemyTier;
	count: number;
	speed: number;
	maxHealth: number;
	aggroRange: number;
	attackRange: number;
	damage: number;
	attackCooldownMs: number;
	specialCooldownMs: number;
	special: EnemyAttack;
	ultimateCooldownMs?: number;
	ultimate?: EnemyAttack;
	// Flies over obstacles
	flies?: boolean;
};

const BONE_LINE = { shape: 'line', castRange: 140, length: 160, width: 50, damageRatio: 1.25, windupMs: 520, returns: true } as const;
const PUTRID_BURST = { shape: 'circle', castRange: 360, radius: 80, damageRatio: 1.45, slowPct: 0.22, windupMs: 720, landsOnTarget: true, lingers: true } as const;
const HEAVY_CHARGE = { shape: 'line', castRange: 140, length: 220, width: 64, damageRatio: 1.5, windupMs: 660 } as const;
const WING_BURST = { shape: 'circle', castRange: 280, radius: 140, damageRatio: 1.55, slowPct: 0.2, windupMs: 880 } as const;
const WING_DEVASTATION = { shape: 'circle', radius: 190, damageRatio: 1.8, slowPct: 0.28, windupMs: 920 } as const;

export const ENEMIES = {
	// Graves of Nihilia
	skeleton: {
		name: 'Skeleton', tier: 'normal', count: 10, speed: 2.1, maxHealth: 85, aggroRange: 420, attackRange: 34, damage: 7,
		attackCooldownMs: 1680, specialCooldownMs: 5200, special: { ...BONE_LINE, effect: 'skeleton_rib' },
	},
	ghoul: {
		name: 'Ghoul', tier: 'medium', count: 7, speed: 2.6, maxHealth: 95, aggroRange: 460, attackRange: 40, damage: 9,
		attackCooldownMs: 1540, specialCooldownMs: 6200, special: { ...PUTRID_BURST, effect: 'ghoul_putrid_burst' },
	},
	gravekeeper: {
		name: 'Gravekeeper', tier: 'high', count: 4, speed: 1.7, maxHealth: 140, aggroRange: 500, attackRange: 48, damage: 12,
		attackCooldownMs: 1880, specialCooldownMs: 6800, special: { ...HEAVY_CHARGE, effect: 'gravekeeper_coffin' },
	},
	reaper: {
		name: 'Reaper', tier: 'boss', count: 1, speed: 2.05, maxHealth: 620, aggroRange: 760, attackRange: 82, damage: 26,
		attackCooldownMs: 2050, specialCooldownMs: 5200, ultimateCooldownMs: 11000,
		special: { shape: 'cone', castRange: 280, length: 210, arc: 110, damageRatio: 1.65, windupMs: 780, theme: 'shadow' },
		ultimate: { shape: 'line', length: 320, width: 92, damageRatio: 2.1, slowPct: 0.35, windupMs: 1050, theme: 'shadow' },
	},

	// Plains of Satania
	skitterfang: {
		name: 'Skitterfang', tier: 'normal', count: 11, speed: 2.35, maxHealth: 82, aggroRange: 435, attackRange: 36, damage: 8,
		attackCooldownMs: 1600, specialCooldownMs: 5000, special: { ...BONE_LINE, effect: 'skitterfang_quill' },
	},
	vilehowler: {
		name: 'Vilehowler', tier: 'medium', count: 7, speed: 2.72, maxHealth: 108, aggroRange: 480, attackRange: 42, damage: 10,
		attackCooldownMs: 1500, specialCooldownMs: 5900, special: { ...PUTRID_BURST, effect: 'vilehowler_miasma' },
	},
	thornmaw: {
		name: 'Thornmaw', tier: 'high', count: 4, speed: 1.9, maxHealth: 158, aggroRange: 525, attackRange: 54, damage: 13,
		attackCooldownMs: 1820, specialCooldownMs: 6600, special: { ...HEAVY_CHARGE, effect: 'thornmaw_gore' },
	},
	cinderdrake: {
		name: 'Cinderdrake', tier: 'boss', count: 1, speed: 2.1, maxHealth: 560, aggroRange: 740, attackRange: 74, damage: 24,
		attackCooldownMs: 2120, specialCooldownMs: 5100, ultimateCooldownMs: 9600, flies: true,
		special: { ...WING_BURST, theme: 'blood' }, ultimate: { ...WING_DEVASTATION, theme: 'blood' },
	},

	// The Blood Temple
	blood_acolyte: {
		name: 'Blood Acolyte', tier: 'normal', count: 10, speed: 2.2, maxHealth: 84, aggroRange: 430, attackRange: 36, damage: 8,
		attackCooldownMs: 1620, specialCooldownMs: 5000,
		special: { shape: 'line', castRange: 220, length: 250, width: 44, damageRatio: 1.25, windupMs: 620, theme: 'blood' },
	},
	bloated_leech: {
		name: 'Bloated Leech', tier: 'medium', count: 7, speed: 2.5, maxHealth: 112, aggroRange: 470, attackRange: 40, damage: 10,
		attackCooldownMs: 1520, specialCooldownMs: 6000,
		special: { ...PUTRID_BURST, radius: 88, theme: 'blood' },
	},
	flayed_templar: {
		name: 'Flayed Templar', tier: 'high', count: 4, speed: 1.8, maxHealth: 162, aggroRange: 520, attackRange: 52, damage: 13,
		attackCooldownMs: 1840, specialCooldownMs: 6600,
		special: { ...HEAVY_CHARGE, castRange: 150, length: 230, width: 70, theme: 'claw' },
	},
	gargoyle: {
		name: 'Gargoyle', tier: 'boss', count: 1, speed: 1.85, maxHealth: 520, aggroRange: 720, attackRange: 68, damage: 22,
		attackCooldownMs: 2140, specialCooldownMs: 5200, ultimateCooldownMs: 9800, flies: true,
		special: { ...WING_BURST, theme: 'stone' }, ultimate: { ...WING_DEVASTATION, theme: 'stone' },
	},

	// Cloister of Static
	choir_wisp: {
		name: 'Choir Wisp', tier: 'normal', count: 11, speed: 2.5, maxHealth: 72, aggroRange: 440, attackRange: 34, damage: 7,
		attackCooldownMs: 1580, specialCooldownMs: 5200, flies: true,
		special: { shape: 'line', castRange: 220, length: 240, width: 38, damageRatio: 1.2, windupMs: 560, returns: true, theme: 'echo' },
	},
	shattered_nun: {
		name: 'Shattered Nun', tier: 'medium', count: 7, speed: 2.35, maxHealth: 104, aggroRange: 480, attackRange: 40, damage: 10,
		attackCooldownMs: 1520, specialCooldownMs: 6000,
		special: { ...PUTRID_BURST, radius: 84, slowPct: 0.35, theme: 'gorgon' },
	},
	bell_warden: {
		name: 'Bell Warden', tier: 'high', count: 4, speed: 1.65, maxHealth: 172, aggroRange: 520, attackRange: 54, damage: 13,
		attackCooldownMs: 1900, specialCooldownMs: 6800,
		special: { shape: 'circle', castRange: 130, radius: 135, damageRatio: 1.4, slowPct: 0.3, windupMs: 800, theme: 'echo' },
	},
	hollow_abbess: {
		name: 'Hollow Abbess', tier: 'boss', count: 1, speed: 2, maxHealth: 590, aggroRange: 750, attackRange: 76, damage: 23,
		attackCooldownMs: 2080, specialCooldownMs: 5000, ultimateCooldownMs: 9400, flies: true,
		special: { shape: 'cone', castRange: 290, length: 250, arc: 84, damageRatio: 1.55, windupMs: 800, theme: 'echo' },
		ultimate: { shape: 'circle', radius: 150, damageRatio: 1.8, slowPct: 0.35, windupMs: 1000, landsOnTarget: true, theme: 'gorgon' },
	},

	// Mire of Thorns
	thorn_spitter: {
		name: 'Thorn Spitter', tier: 'normal', count: 11, speed: 2.05, maxHealth: 82, aggroRange: 450, attackRange: 34, damage: 8,
		attackCooldownMs: 1640, specialCooldownMs: 5200,
		special: { shape: 'line', castRange: 250, length: 280, width: 34, damageRatio: 1.25, windupMs: 640, theme: 'venom' },
	},
	drowned_one: {
		name: 'Drowned One', tier: 'medium', count: 7, speed: 2.25, maxHealth: 120, aggroRange: 470, attackRange: 42, damage: 10,
		attackCooldownMs: 1560, specialCooldownMs: 6200,
		special: { ...PUTRID_BURST, radius: 92, slowPct: 0.4, theme: 'serpent' },
	},
	moss_hulk: {
		name: 'Moss Hulk', tier: 'high', count: 4, speed: 1.55, maxHealth: 188, aggroRange: 510, attackRange: 56, damage: 14,
		attackCooldownMs: 1960, specialCooldownMs: 7000,
		special: { ...HEAVY_CHARGE, length: 200, width: 92, windupMs: 780, theme: 'venom' },
	},
	mire_mother: {
		name: 'Mire Mother', tier: 'boss', count: 1, speed: 1.7, maxHealth: 680, aggroRange: 760, attackRange: 84, damage: 21,
		attackCooldownMs: 2160, specialCooldownMs: 5600, ultimateCooldownMs: 10400,
		special: { ...PUTRID_BURST, radius: 116, damageRatio: 1.2, windupMs: 860, theme: 'venom' },
		ultimate: { shape: 'line', length: 380, width: 124, damageRatio: 1.9, slowPct: 0.4, windupMs: 1100, theme: 'serpent' },
	},
} satisfies Record<string, EnemyProfile>;

export type EnemyType = keyof typeof ENEMIES;

export const GetEnemyProfile = (type: EnemyType): EnemyProfile => ENEMIES[type];
