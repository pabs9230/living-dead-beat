import { WORLD_HEIGHT, WORLD_WIDTH } from '../../../../shared/src/types';
import { Context, FillEllipse, ForEachCell, View } from '../draw_helpers';
import { DrawBush, DrawLake } from './shared_props';
import { ScenarioTheme } from './theme';

function DrawGround(ctx: Context, view: View, time: number): void {
	const { x: camX, y: camY, width: vw, height: vh } = view;
	ctx.fillStyle = '#09120d';
	ctx.fillRect(camX, camY, vw, vh);

	ctx.fillStyle = '#102018';
	const patchSpacingX = WORLD_WIDTH / 9;
	const patchSpacingY = WORLD_HEIGHT / 7;
	for (let gi = 0; gi < 9; gi++) {
		for (let gj = 0; gj < 7; gj++) {
			const jx = ((gi * 13 + gj * 17) % 84) - 42;
			const jy = ((gi * 7 + gj * 11) % 56) - 28;
			const px = patchSpacingX * (gi + 0.5) + jx;
			const py = patchSpacingY * (gj + 0.5) + jy;
			const rx = 80 + ((gi * 5 + gj * 9) % 54);
			const ry = 26 + ((gi * 3 + gj * 4) % 18);
			ctx.beginPath();
			ctx.ellipse(px, py, rx, ry, ((gi + gj) % 5) * 0.12, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	ctx.strokeStyle = 'rgba(52, 92, 64, 0.28)';
	ctx.lineWidth = 3;
	const rootSpacing = 130;
	for (let row = Math.floor(camY / rootSpacing) - 1; row * rootSpacing < camY + vh + rootSpacing; row++) {
		ctx.beginPath();
		for (let x = Math.floor(camX / 40) * 40; x < camX + vw + 40; x += 40) {
			const wave = Math.sin(x * 0.006 + row * 1.9) * 46 + Math.sin(x * 0.0021 + row * 0.7) * 34;
			ctx.lineTo(x, row * rootSpacing + wave + Math.sin(time * 0.0006 + x * 0.004 + row) * 6);
		}
		ctx.stroke();
	}

	ForEachCell(view, 80, (x, y, hash) => {
		const drift = Math.sin(time * 0.0012 + hash) * 3;
		FillEllipse(ctx, x + hash % 80, y + (hash >> 6) % 80 + drift, 1.8, 1.1, 'rgba(176, 222, 156, 0.14)');
	});

	ctx.save();
	ctx.globalCompositeOperation = 'screen';
	const haze = ctx.createRadialGradient(camX + vw * 0.5, camY + vh * 0.48, 30, camX + vw * 0.5, camY + vh * 0.48, Math.max(vw, vh) * 0.72);
	haze.addColorStop(0, 'rgba(92, 126, 88, 0.08)');
	haze.addColorStop(0.6, 'rgba(60, 94, 68, 0.04)');
	haze.addColorStop(1, 'rgba(0,0,0,0)');
	ctx.fillStyle = haze;
	ctx.fillRect(camX, camY, vw, vh);
	ctx.restore();
}

function DrawDeadTree(ctx: Context): void {
	ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.beginPath(); ctx.ellipse(4, 10, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = '#201c0f'; ctx.lineCap = 'round'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(-3, -28); ctx.stroke();
	ctx.strokeStyle = '#31492a'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-2, -16); ctx.lineTo(-24, -26); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-2, -21); ctx.lineTo(20, -34); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-2, -26); ctx.lineTo(-16, -44); ctx.stroke();
	ctx.strokeStyle = '#6a8d58'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-24, -26); ctx.lineTo(-31, -35); ctx.stroke();
	ctx.lineCap = 'butt';
}

function DrawDryBranch(ctx: Context): void {
	ctx.strokeStyle = '#324728'; ctx.lineCap = 'round'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(-28, 2); ctx.lineTo(28, -4); ctx.stroke();
	ctx.strokeStyle = '#6b9252'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-17, -11); ctx.stroke(); ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(16, -12); ctx.stroke(); ctx.beginPath(); ctx.moveTo(18, -3); ctx.lineTo(23, 8); ctx.stroke();
	ctx.lineCap = 'butt';
}

export const MIRE: ScenarioTheme = {
	fog: { edgeColor: '18,34,26', edgeAlpha: 0.84, clarityTint: '168,210,156', clarityAlpha: 0.05 },
	accent: '188,228,162',
	chime: { notes: [146.83, 185, 220], wave: 'triangle', filterHz: 900 },
	DrawGround,
	props: {
		bush: (ctx, obstacle, time) => DrawBush(ctx, obstacle, time, { base: '#2d4a2c', lobe: '#5f8b46', flower: '#d8f0a6' }),
		lake: (ctx, obstacle, time) => DrawLake(ctx, obstacle, time, { water: ['#0b1611', '#284a36', '#08100c'], ripple: 'rgba(214,255,196,0.035)', shore: 'rgba(0,0,0,0.6)' }),
		dead_tree: DrawDeadTree,
		dry_branch: DrawDryBranch,
	},
};
