import { MapId } from '../../../../shared/src/scenarios';
import { BLOOD_TEMPLE } from './blood_temple';
import { CLOISTER } from './cloister';
import { GRAVEYARD } from './graveyard';
import { MIRE } from './mire';
import { SATANIA } from './satania';
import { ScenarioTheme } from './theme';

export type { FogStyle } from './theme';

export const SCENARIO_THEMES: Record<MapId, ScenarioTheme> = {
	graveyard: GRAVEYARD,
	satania: SATANIA,
	blood_temple: BLOOD_TEMPLE,
	cloister: CLOISTER,
	mire: MIRE,
};
