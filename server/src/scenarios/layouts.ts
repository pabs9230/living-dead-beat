import { MapId } from '../../../shared/src/scenarios';
import { Obstacle } from '../../../shared/src/types';
import { BuildBloodTemple } from './blood_temple';
import { BuildCloister } from './cloister';
import { BuildGraveyard } from './graveyard';
import { BuildMire } from './mire';
import { BuildSatania } from './satania';

export const SCENARIO_LAYOUTS: Record<MapId, () => Obstacle[]> = {
	graveyard: BuildGraveyard,
	satania: BuildSatania,
	blood_temple: BuildBloodTemple,
	cloister: BuildCloister,
	mire: BuildMire,
};
