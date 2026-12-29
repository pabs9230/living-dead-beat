import { MAP_IDS, MapId, SCENARIOS } from '../../../shared/src/scenarios';
import { Enemy, Obstacle, SessionStateMeta } from '../../../shared/src/types';
import { HORDES_PER_MAP, SpawnEnemies } from './enemy_spawner';
import { SCENARIO_LAYOUTS } from './layouts';

const MAPS_PER_CYCLE = 3;

function PickRotation(previousMap?: MapId): MapId[] {
	const maps = MAP_IDS.filter((id) => id !== previousMap);
	for (let i = maps.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[maps[i], maps[j]] = [maps[j], maps[i]];
	}
	return maps.slice(0, MAPS_PER_CYCLE);
}

export class ScenarioManager {
	private rotation = PickRotation();
	private hordeLevel = 1;
	private isBossPhase = false;
	private clearedMaps = 0;

	Reset(): void {
		this.rotation = PickRotation();
		this.hordeLevel = 1;
		this.isBossPhase = false;
		this.clearedMaps = 0;
	}

	// Moves on after a cleared wave. Returns true when that leads to another map.
	Advance(): boolean {
		if (this.isBossPhase) {
			this.clearedMaps += 1;
			this.hordeLevel = 1;
			this.isBossPhase = false;
			const clearedMap = this.rotation.shift();
			if (this.rotation.length === 0) this.rotation = PickRotation(clearedMap);
			return true;
		}
		if (this.hordeLevel < HORDES_PER_MAP) this.hordeLevel += 1;
		else this.isBossPhase = true;
		return false;
	}

	BuildObstacles(): Obstacle[] {
		return SCENARIO_LAYOUTS[this.mapId]();
	}

	SpawnEnemies(obstacles: Obstacle[]): Record<string, Enemy> {
		const { boss, enemies } = SCENARIOS[this.mapId];
		return SpawnEnemies(this.isBossPhase ? [boss] : enemies, obstacles, this.hordeLevel, this.difficultyTier);
	}

	GetMeta(): Omit<SessionStateMeta, 'ascensionRemainingMs'> {
		return {
			mapId: this.mapId,
			mapName: SCENARIOS[this.mapId].name,
			hordeIndex: this.hordeLevel,
			bossPhase: this.isBossPhase,
			cycleCount: this.clearedMaps,
			difficultyTier: this.difficultyTier,
		};
	}

	private get mapId(): MapId {
		return this.rotation[0];
	}

	private get difficultyTier(): number {
		return Math.floor(this.clearedMaps / MAPS_PER_CYCLE);
	}
}
