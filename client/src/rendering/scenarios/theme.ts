import { ExtendedObstacleType, Obstacle } from '../../../../shared/src/types';
import { Context, View } from '../draw_helpers';

export type FogStyle = { edgeColor: string; edgeAlpha: number; clarityTint: string; clarityAlpha: number };

export interface ScenarioTheme {
	fog: FogStyle;
	accent: string;
	chime: { notes: number[]; wave: OscillatorType; filterHz: number };
	particleColor?: string;
	DrawGround(ctx: Context, view: View, time: number): void;
	props: Partial<Record<ExtendedObstacleType, (ctx: Context, obstacle: Obstacle, time: number) => void>>;
}
