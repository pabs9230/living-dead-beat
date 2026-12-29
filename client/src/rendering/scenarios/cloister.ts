import { WORLD_WIDTH } from '../../../../shared/src/types';
import { Context, FillEllipse, ForEachCell, View } from '../draw_helpers';
import { DrawBush } from './shared_props';
import { ScenarioTheme } from './theme';

function DrawGround(ctx: Context, view: View, time: number): void {
	const { x: camX, y: camY, width: vw, height: vh } = view;
	ctx.fillStyle = '#090f18';
	ctx.fillRect(camX, camY, vw, vh);

	const blockW = 160;
	const blockH = 128;
	for (let y = Math.floor(camY / blockH) * blockH; y < camY + vh + blockH; y += blockH) {
		for (let x = Math.floor(camX / blockW) * blockW; x < camX + vw + blockW; x += blockW) {
			const stripe = Math.abs((((x / blockW) | 0) + ((y / blockH) | 0)) % 2);
			ctx.fillStyle = stripe ? 'rgba(44,58,80,0.32)' : 'rgba(24,34,50,0.28)';
			ctx.fillRect(x, y, blockW - 4, blockH - 4);
		}
	}

	ctx.strokeStyle = 'rgba(142, 180, 214, 0.1)';
	ctx.lineWidth = 2;
	for (let x = Math.floor(camX / blockW) * blockW; x < camX + vw + blockW; x += blockW) {
		ctx.beginPath();
		ctx.moveTo(x, camY);
		ctx.lineTo(x, camY + vh);
		ctx.stroke();
	}
	for (let y = Math.floor(camY / blockH) * blockH; y < camY + vh + blockH; y += blockH) {
		ctx.beginPath();
		ctx.moveTo(camX, y);
		ctx.lineTo(camX + vw, y);
		ctx.stroke();
	}

	ctx.strokeStyle = 'rgba(210, 232, 255, 0.07)';
	ctx.lineWidth = 1.4;
	const aisleXs = [WORLD_WIDTH * 0.25, WORLD_WIDTH * 0.5, WORLD_WIDTH * 0.75];
	for (const aisleX of aisleXs) {
		ctx.beginPath();
		ctx.moveTo(aisleX, camY);
		ctx.lineTo(aisleX, camY + vh);
		ctx.stroke();
	}

	const windowBeamSpacing = 360;
	ctx.save();
	ctx.globalCompositeOperation = 'screen';
	for (let bx = Math.floor((camX - 200) / windowBeamSpacing) * windowBeamSpacing; bx < camX + vw + 220; bx += windowBeamSpacing) {
		const beamGrad = ctx.createLinearGradient(bx, camY, bx + 140, camY + vh);
		beamGrad.addColorStop(0, 'rgba(170,214,255,0.14)');
		beamGrad.addColorStop(0.35, 'rgba(120,172,226,0.08)');
		beamGrad.addColorStop(1, 'rgba(90,132,184,0)');
		ctx.fillStyle = beamGrad;
		ctx.beginPath();
		ctx.moveTo(bx, camY - 40);
		ctx.lineTo(bx + 52, camY - 40);
		ctx.lineTo(bx + 220, camY + vh + 60);
		ctx.lineTo(bx + 96, camY + vh + 60);
		ctx.closePath();
		ctx.fill();
	}
	ctx.restore();

	ForEachCell(view, 98, (x, y, hash) => {
		const drift = Math.sin(time * 0.001 + hash) * 4;
		FillEllipse(ctx, x + hash % 98 + drift, y + (hash >> 6) % 98, 1.2, 1.2, 'rgba(214,236,255,0.14)');
	});
}

function DrawTomb(ctx: Context): void {
	ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(2, 22, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = '#7e8b99'; ctx.fillRect(-14, -10, 28, 30);
	ctx.beginPath(); ctx.arc(0, -10, 14, Math.PI, 0); ctx.fill();
	ctx.strokeStyle = '#394655'; ctx.lineWidth = 1.5; ctx.strokeRect(-14, -10, 28, 30); ctx.beginPath(); ctx.arc(0, -10, 14, Math.PI, 0); ctx.stroke();
	ctx.strokeStyle = '#c1d8ee'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, 9); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-6, -1); ctx.lineTo(6, -1); ctx.stroke();
	ctx.fillStyle = 'rgba(118,146,174,0.35)'; ctx.fillRect(-14, 14, 8, 6); ctx.fillRect(6, 8, 8, 5);
}

function DrawDeadTree(ctx: Context): void {
	ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.beginPath(); ctx.ellipse(4, 10, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = '#34445a'; ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(-2, -30); ctx.stroke();
	ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-2, -15); ctx.lineTo(-22, -28); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-2, -20); ctx.lineTo(18, -35); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-2, -25); ctx.lineTo(-14, -42); ctx.stroke();
	ctx.strokeStyle = '#8bb0d4'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(18, -35); ctx.lineTo(27, -44); ctx.stroke();
	ctx.lineCap = 'butt';
}

function DrawDryBranch(ctx: Context): void {
	ctx.strokeStyle = '#51657e'; ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-28, 2); ctx.lineTo(28, -4); ctx.stroke();
	ctx.strokeStyle = '#a6c4df'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-16, -10); ctx.stroke(); ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(14, -12); ctx.stroke(); ctx.beginPath(); ctx.moveTo(18, -3); ctx.lineTo(22, 6); ctx.stroke();
	ctx.lineCap = 'butt';
}

export const CLOISTER: ScenarioTheme = {
	fog: { edgeColor: '26,40,64', edgeAlpha: 0.82, clarityTint: '182,222,255', clarityAlpha: 0.055 },
	accent: '188,226,255',
	chime: { notes: [293.66, 369.99, 440], wave: 'sine', filterHz: 1600 },
	DrawGround,
	props: {
		bush: (ctx, obstacle, time) => DrawBush(ctx, obstacle, time, { base: '#31435a', lobe: '#6f93b8', flower: '#d6ebff' }),
		tomb: DrawTomb,
		dead_tree: DrawDeadTree,
		dry_branch: DrawDryBranch,
	},
};
