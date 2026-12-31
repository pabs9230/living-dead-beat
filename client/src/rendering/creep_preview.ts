import type { CreepDesign } from '../../../shared/src/creeps';
import { CREEP_PRESENTATION_ORDER, SPRITE_COLORS } from '../domains/creeps/presentation';
import { drawBat, drawCat, drawGhost, drawMedusa, drawSphynx, drawVampire, drawZombie } from './sprites';

const MINIATURE_SIZE = 52;
const MINIATURE_SCALE = 0.62;

const DRAWERS: Record<CreepDesign, typeof drawGhost> = {
	ghost: drawGhost,
	bat: drawBat,
	cat: drawCat,
	vampire: drawVampire,
	zombie: drawZombie,
	medusa: drawMedusa,
	sphynx: drawSphynx,
};

export function DrawCreep(ctx: CanvasRenderingContext2D, design: CreepDesign, bob: number, time: number): void {
	const index = CREEP_PRESENTATION_ORDER.indexOf(design);
	DRAWERS[design](ctx, bob, SPRITE_COLORS[index % SPRITE_COLORS.length], time, false, index);
}

export function CreateCreepMiniature(design: CreepDesign): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
	canvas.width = canvas.height = Math.round(MINIATURE_SIZE * pixelRatio);
	canvas.style.width = canvas.style.height = `${MINIATURE_SIZE}px`;
	const ctx = canvas.getContext('2d')!;
	ctx.scale(pixelRatio, pixelRatio);
	ctx.translate(MINIATURE_SIZE / 2, MINIATURE_SIZE * 0.62);
	ctx.scale(MINIATURE_SCALE, MINIATURE_SCALE);
	DrawCreep(ctx, design, 0, 0);
	return canvas;
}
