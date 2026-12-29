import { WORLD_HEIGHT, WORLD_WIDTH } from '../../../../shared/src/types';
import { Context, FillEllipse, ForEachCell, View } from '../draw_helpers';
import { DrawBush, DrawLake } from './shared_props';
import { ScenarioTheme } from './theme';

function DrawGround(ctx: Context, view: View, time: number): void {
	const { x: camX, y: camY, width: vw, height: vh } = view;
	ctx.fillStyle = '#090216';
	ctx.fillRect(camX, camY, vw, vh);

	// Purple grass patches (base color)
	ctx.fillStyle = '#140a2a';
	const patchSpacingX = WORLD_WIDTH / 10;
	const patchSpacingY = WORLD_HEIGHT / 8;
	for (let gi = 0; gi < 10; gi++) {
		for (let gj = 0; gj < 8; gj++) {
			const jx = ((gi * 7 + gj * 13) % 60) - 30;
			const jy = ((gi * 11 + gj * 5) % 40) - 20;
			const px = patchSpacingX * (gi + 0.5) + jx;
			const py = patchSpacingY * (gj + 0.5) + jy;
			const rx = 40 + ((gi * 3 + gj * 7) % 30);
			const ry = 20 + ((gi * 5 + gj * 11) % 16);
			ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0.3, 0, Math.PI * 2); ctx.fill();
		}
	}

	ctx.strokeStyle = 'rgba(180,120,200,0.08)';
	ctx.lineWidth = 1;
	ForEachCell(view, 50, (x, y, hash) => {
		const bladeX = x + hash % 50;
		const bladeY = y + (hash >> 6) % 50;
		const bladeHeight = 4 + hash % 3;
		ctx.beginPath();
		ctx.moveTo(bladeX, bladeY);
		ctx.quadraticCurveTo(bladeX + 1.5, bladeY - bladeHeight / 2, bladeX + 0.5, bladeY - bladeHeight);
		ctx.stroke();
	});

	ForEachCell(view, 88, (x, y, hash) => {
		const moteX = x + hash % 88 + Math.sin(time * 0.001 + hash) * 6;
		const moteY = y + (hash >> 6) % 88 + Math.cos(time * 0.0015 + hash) * 4;
		FillEllipse(ctx, moteX, moteY, 0.8, 0.5, 'rgba(220,200,255,0.05)');
	});

	// Moonlight radial lighting
	const moonX = WORLD_WIDTH / 2;
	const moonY = WORLD_HEIGHT / 4;
	const grad = ctx.createRadialGradient(moonX, moonY, 30, moonX, moonY, Math.max(vw, vh));
	grad.addColorStop(0, 'rgba(210,200,255,0.14)');
	grad.addColorStop(0.4, 'rgba(150,130,200,0.05)');
	grad.addColorStop(1, 'rgba(0,0,0,0)');
	ctx.fillStyle = grad; ctx.fillRect(camX, camY, vw, vh);

	// Volumetric moonlight rays distributed across the whole visible map area.
	const t = time * 0.001;
	const beamSpacing = 260;
	const beamStart = Math.floor((camX - 280) / beamSpacing) * beamSpacing;
	const beamLimit = camX + vw + 280;
	ctx.save();
	ctx.globalCompositeOperation = 'screen';
	for (let bx = beamStart; bx <= beamLimit; bx += beamSpacing) {
		const seed = (bx / beamSpacing) * 0.91;
		const sway = Math.sin(t * 0.34 + seed) * 34;
		const beamStartX = bx + sway;
		const beamStartY = camY - 160 + Math.cos(t * 0.23 + seed) * 18;
		const beamEndY = camY + vh + 180;
		const beamEndX = beamStartX + Math.sin(t * 0.29 + seed * 1.7) * 120;
		const beamWidth = 72 + (Math.abs(bx / beamSpacing) % 3) * 14 + Math.sin(t * 0.85 + seed) * 8;

		const beamGrad = ctx.createLinearGradient(beamStartX, beamStartY, beamEndX, beamEndY);
		beamGrad.addColorStop(0, 'rgba(222,214,255,0.13)');
		beamGrad.addColorStop(0.35, 'rgba(196,178,255,0.08)');
		beamGrad.addColorStop(1, 'rgba(160,130,220,0)');

		ctx.fillStyle = beamGrad;
		ctx.beginPath();
		ctx.moveTo(beamStartX - beamWidth * 0.2, beamStartY);
		ctx.lineTo(beamStartX + beamWidth * 0.2, beamStartY);
		ctx.lineTo(beamEndX + beamWidth * 0.75, beamEndY);
		ctx.lineTo(beamEndX - beamWidth * 0.75, beamEndY);
		ctx.closePath();
		ctx.fill();
	}
	ctx.restore();

	// Moon subtle circle
	ctx.beginPath(); ctx.fillStyle = 'rgba(230,230,255,0.85)'; ctx.arc(moonX + 60, moonY - 40, 12, 0, Math.PI * 2); ctx.fill();
}

function DrawTomb(ctx: Context): void {
	ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(2, 22, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = '#5c5c5c'; ctx.fillRect(-14, -10, 28, 30);
	ctx.beginPath(); ctx.arc(0, -10, 14, Math.PI, 0); ctx.fill();
	ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.5; ctx.strokeRect(-14, -10, 28, 30); ctx.beginPath(); ctx.arc(0, -10, 14, Math.PI, 0); ctx.stroke();
	ctx.strokeStyle = '#888'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 10); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-6, -1); ctx.lineTo(6, -1); ctx.stroke();
	ctx.fillStyle = 'rgba(50,120,30,0.5)'; ctx.fillRect(-14, 14, 8, 6); ctx.fillRect(6, 8, 8, 5);
}

function DrawDeadTree(ctx: Context): void {
	ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(4, 10, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = '#2d1f0a'; ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(-2, -30); ctx.stroke();
	ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-2, -15); ctx.lineTo(-22, -28); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-2, -20); ctx.lineTo(18, -35); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-2, -25); ctx.lineTo(-14, -42); ctx.stroke();
	ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-22, -28); ctx.lineTo(-30, -38); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-22, -28); ctx.lineTo(-18, -38); ctx.stroke(); ctx.beginPath(); ctx.moveTo(18, -35); ctx.lineTo(26, -42); ctx.stroke(); ctx.beginPath(); ctx.moveTo(18, -35); ctx.lineTo(14, -44); ctx.stroke();
	ctx.lineCap = 'butt';
}

function DrawDryBranch(ctx: Context): void {
	ctx.strokeStyle = '#3a2808'; ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-28, 2); ctx.lineTo(28, -4); ctx.stroke();
	ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-16, -10); ctx.stroke(); ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(14, -12); ctx.stroke(); ctx.beginPath(); ctx.moveTo(18, -3); ctx.lineTo(22, 6); ctx.stroke();
	ctx.lineCap = 'butt';
}

export const GRAVEYARD: ScenarioTheme = {
	fog: { edgeColor: '62,22,86', edgeAlpha: 0.86, clarityTint: '182,132,230', clarityAlpha: 0.065 },
	accent: '255,154,206',
	chime: { notes: [220, 261.63, 329.63], wave: 'triangle', filterHz: 1600 },
	DrawGround,
	props: {
		bush: (ctx, obstacle, time) => DrawBush(ctx, obstacle, time, { base: '#4b1a3a', lobe: '#6f2b5f', flower: '#d8a6ff' }),
		lake: (ctx, obstacle, time) => DrawLake(ctx, obstacle, time, { water: ['#16021a', '#4a1650', '#0b0610'], ripple: 'rgba(255,255,255,0.03)', shore: 'rgba(0,0,0,0.5)' }),
		tomb: DrawTomb,
		dead_tree: DrawDeadTree,
		dry_branch: DrawDryBranch,
	},
};
