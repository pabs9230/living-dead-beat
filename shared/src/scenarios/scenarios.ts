import type { EnemyType } from './enemies';

export type Scenario = {
	name: string;
	subtitle: string;
	enemies: EnemyType[];
	boss: EnemyType;
};

export const SCENARIOS = {
	graveyard: {
		name: 'Graves of Nihilia',
		subtitle: 'Moonlit graves, violet hush, old hunger',
		enemies: ['skeleton', 'ghoul', 'gravekeeper'],
		boss: 'reaper',
	},
	satania: {
		name: 'Plains of Satania',
		subtitle: 'Burnt plains, violet pyres, infernal carrion',
		enemies: ['skitterfang', 'vilehowler', 'thornmaw'],
		boss: 'cinderdrake',
	},
	blood_temple: {
		name: 'The Blood Temple',
		subtitle: 'Black stone, blood moats, ceremonial heat',
		enemies: ['blood_acolyte', 'bloated_leech', 'flayed_templar'],
		boss: 'gargoyle',
	},
	cloister: {
		name: 'Cloister of Static',
		subtitle: 'Cold aisles, pale glass, static prayer',
		enemies: ['choir_wisp', 'shattered_nun', 'bell_warden'],
		boss: 'hollow_abbess',
	},
	mire: {
		name: 'Mire of Thorns',
		subtitle: 'Rot water, thorn paths, breathing fog',
		enemies: ['thorn_spitter', 'drowned_one', 'moss_hulk'],
		boss: 'mire_mother',
	},
} satisfies Record<string, Scenario>;

export type MapId = keyof typeof SCENARIOS;

export const MAP_IDS = Object.keys(SCENARIOS) as MapId[];
