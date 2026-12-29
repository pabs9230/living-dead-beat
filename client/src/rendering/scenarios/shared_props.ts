import { Obstacle } from '../../../../shared/src/types';
import { Context } from '../draw_helpers';

type LakePalette = { water: [string, string, string]; ripple: string; shore: string };
type BushPalette = { base: string; lobe: string; flower: string };

export function DrawLake(ctx: Context, obstacle: Obstacle, time: number, palette: LakePalette): void {
	// Dynamic lake drawing using obstacle rx/ry and renderer time for motion
	const rx = (obstacle.rx && obstacle.rx > 10) ? obstacle.rx : 160;
	const ry = (obstacle.ry && obstacle.ry > 6) ? obstacle.ry : Math.round(rx * 0.5);

	// Animated wobble factor based on time and position seed
	const seed = ((obstacle.x * 73856093) ^ (obstacle.y * 19349663)) >>> 0;
	const t = (time * 0.001) + (seed % 100) * 0.01;
	const wobble = 1 + Math.sin(t) * 0.02;

	// Water body gradient (shift slightly with time)
	const grad = ctx.createLinearGradient(-rx * wobble, -ry * wobble, rx * wobble, ry * wobble);
	palette.water.forEach((color, i) => grad.addColorStop(i / 2, color));
	ctx.fillStyle = grad;
	ctx.beginPath(); ctx.ellipse(0, 0, rx * wobble, ry * wobble, 0, 0, Math.PI * 2); ctx.fill();

	// Animated ripples: several ellipses with time-based scaling
	ctx.strokeStyle = palette.ripple; ctx.lineWidth = 1;
	for (let i = 0; i < 5; i++) {
		const phase = t * (0.6 + i * 0.12) + i * 0.7;
		const s = 0.9 - i * 0.06 + Math.sin(phase) * 0.015;
		ctx.beginPath();
		ctx.ellipse(0, Math.sin(phase) * (i - 2) * 1.5, rx * s * wobble, ry * s * wobble, Math.sin(phase) * 0.05, 0, Math.PI * 2);
		ctx.stroke();
	}

	// Shore outline
	ctx.strokeStyle = palette.shore; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 0, rx * wobble, ry * wobble, 0, 0, Math.PI * 2); ctx.stroke();
}

export function DrawBush(ctx: Context, obstacle: Obstacle, time: number, palette: BushPalette): void {
	// Animated purple bush: subtle wind sway using a deterministic per-bush seed
	ctx.save();

	// Deterministic seed based on obstacle properties so each bush has a different motion
	const seed = (((obstacle.x | 0) * 73856093) ^ ((obstacle.y | 0) * 19349663) ^ ((obstacle.id || 0) * 83492791)) >>> 0;
	const t = (time * 0.001) + (seed % 100) * 0.017;

	// Per-bush parameters (vary amplitude and frequency slightly)
	const amp = 0.04 + (seed % 37) / 1000; // radians
	const freq = 0.8 + (seed % 13) / 20;
	const sway = Math.sin(t * freq) * amp;
	const bobx = Math.sin(t * (freq * 1.2) + (seed % 97) * 0.01) * 2;
	const boby = Math.cos(t * (freq * 0.95) + (seed % 61) * 0.013) * 1;


	// Apply tiny rotation so the bush 'leans' with the wind
	ctx.rotate(sway);

	// Base foliage
	ctx.fillStyle = palette.base;
	ctx.beginPath(); ctx.ellipse(bobx, boby, 18, 12, 0, 0, Math.PI * 2); ctx.fill();

	// Secondary lobe for silhouette variety (offset again deterministically)
	const offX = -6 + ((seed % 9) - 4) * 0.5;
	const offY = -4 + ((seed % 7) - 3) * 0.35;
	ctx.fillStyle = palette.lobe; ctx.beginPath(); ctx.ellipse(offX + bobx * 0.4, offY + boby * 0.4, 6, 4, 0, 0, Math.PI * 2); ctx.fill();

	// Tiny flowers/dots with slight flicker (not synchronized)
	ctx.fillStyle = palette.flower;
	const dotSeed = seed % 5;
	ctx.fillRect(-4 + (dotSeed % 3), -2 + (dotSeed % 2), 2, 2);
	ctx.fillRect(3 - (dotSeed % 2), 0 + ((dotSeed + 1) % 2), 2, 2);
	ctx.fillRect(6 - ((dotSeed + 2) % 3), -3 + ((dotSeed + 2) % 2), 2, 2);

	ctx.restore();
}
