import { EnemyType } from '../../../../shared/src/scenarios';
import { BLOOD_TEMPLE_ENEMIES } from './blood_temple_enemies';
import { CLOISTER_ENEMIES } from './cloister_enemies';
import { MIRE_ENEMIES } from './mire_enemies';
import { REAPER } from './reaper';
import { EnemySprite } from './sprite';

// The remaining enemies are still drawn inside renderer.ts.
export const ENEMY_SPRITES: Partial<Record<EnemyType, EnemySprite>> = {
	reaper: REAPER,
	...BLOOD_TEMPLE_ENEMIES,
	...CLOISTER_ENEMIES,
	...MIRE_ENEMIES,
};
