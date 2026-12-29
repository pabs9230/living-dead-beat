import { Obstacle, WORLD_HEIGHT, WORLD_WIDTH } from '../../../../shared/src/types';
import { Context, DrawGlow, ForEachCell, View } from '../draw_helpers';
import { ScenarioTheme } from './theme';

function DrawGround(ctx: Context, { x: camX, y: camY, width: vw, height: vh }: View, time: number): void {
	ctx.fillStyle = '#2a0911';
	ctx.fillRect(camX, camY, vw, vh);

	const patchSpacingX = WORLD_WIDTH / 8;
	const patchSpacingY = WORLD_HEIGHT / 7;
	for (let gx = 0; gx < 8; gx++) {
		for (let gy = 0; gy < 7; gy++) {
			const x = patchSpacingX * (gx + 0.5) + (((gx * 17 + gy * 13) % 120) - 60);
			const y = patchSpacingY * (gy + 0.5) + (((gx * 11 + gy * 7) % 90) - 45);
			const rx = 118 + ((gx * 9 + gy * 5) % 54);
			const ry = 60 + ((gx * 5 + gy * 3) % 24);
			const rotation = ((gx + gy) % 5) * 0.22;
			const stain = ctx.createRadialGradient(x - rx * 0.16, y - ry * 0.12, 0, x, y, rx * 1.04);
			stain.addColorStop(0, 'rgba(18, 16, 20, 0.86)');
			stain.addColorStop(0.55, 'rgba(32, 24, 30, 0.66)');
			stain.addColorStop(1, 'rgba(42, 18, 22, 0)');
			ctx.fillStyle = stain;
			ctx.beginPath();
			ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
			ctx.fill();

			ctx.fillStyle = 'rgba(8, 6, 10, 0.52)';
			ctx.beginPath();
			ctx.ellipse(x - rx * 0.18, y + ry * 0.08, rx * 0.46, ry * 0.28, rotation - 0.3, 0, Math.PI * 2);
			ctx.ellipse(x + rx * 0.24, y - ry * 0.04, rx * 0.34, ry * 0.22, rotation + 0.26, 0, Math.PI * 2);
			ctx.fill();

			ctx.strokeStyle = 'rgba(86, 34, 42, 0.28)';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.ellipse(x, y, rx * 0.82, ry * 0.7, rotation, 0.15, Math.PI * 1.78);
			ctx.stroke();
		}
	}

	for (let i = 0; i < 18; i++) {
		const x = 180 + ((i * 197) % (WORLD_WIDTH - 360));
		const y = 160 + ((i * 127) % (WORLD_HEIGHT - 320));
		ctx.fillStyle = i % 2 === 0 ? 'rgba(12, 10, 14, 0.64)' : 'rgba(28, 20, 26, 0.54)';
		ctx.beginPath();
		ctx.moveTo(x, y + 30);
		ctx.lineTo(x + 36, y - 6);
		ctx.lineTo(x + 92, y + 10);
		ctx.lineTo(x + 144, y - 12);
		ctx.lineTo(x + 176, y + 34);
		ctx.lineTo(x + 148, y + 96);
		ctx.lineTo(x + 88, y + 114);
		ctx.lineTo(x + 20, y + 90);
		ctx.closePath();
		ctx.fill();
		ctx.strokeStyle = 'rgba(82, 30, 38, 0.28)';
		ctx.lineWidth = 2;
		ctx.stroke();
	}

	ctx.strokeStyle = 'rgba(68, 24, 30, 0.34)';
	ctx.lineWidth = 3;
	for (let i = 0; i < 12; i++) {
		const x = 140 + ((i * 251) % (WORLD_WIDTH - 280));
		const y = 120 + ((i * 163) % (WORLD_HEIGHT - 240));
		ctx.beginPath();
		ctx.moveTo(x, y + 12);
		ctx.lineTo(x + 48, y - 18);
		ctx.lineTo(x + 112, y + 6);
		ctx.lineTo(x + 150, y + 58);
		ctx.stroke();
	}

	ctx.strokeStyle = 'rgba(255, 224, 72, 0.22)';
	ctx.lineWidth = 2;
	for (let i = 0; i < 28; i++) {
		const x = 70 + ((i * 139) % (WORLD_WIDTH - 140));
		const y = 70 + ((i * 179) % (WORLD_HEIGHT - 140));
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x + 14, y + 6);
		ctx.lineTo(x + 8, y + 16);
		ctx.stroke();
	}

	ctx.save();
	ctx.globalCompositeOperation = 'screen';
	const glowMargin = 60;
	const glowView = { x: camX - glowMargin, y: camY - glowMargin, width: vw + glowMargin * 2, height: vh + glowMargin * 2 };
	ForEachCell(glowView, 360, (x, y, hash) => {
		const flicker = 0.85 + Math.sin(time * 0.004 + hash) * 0.15;
		DrawGlow(ctx, x + 60 + hash % 240, y + 60 + (hash >> 5) % 240, 54, '255,84,232', 0.3 * flicker);
	});
	ctx.restore();
}

function DrawMutantTree(ctx: Context, _obstacle: Obstacle, time: number): void {
	const t = time * 0.003;
	const pulse = Math.sin(t) * 0.08;
	ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.beginPath(); ctx.ellipse(4, 34, 30, 10, 0, 0, Math.PI * 2); ctx.fill();
	const puddle = ctx.createRadialGradient(0, 26, 4, 0, 28, 30);
	puddle.addColorStop(0, 'rgba(22, 18, 28, 0.92)');
	puddle.addColorStop(0.58, 'rgba(12, 10, 16, 0.86)');
	puddle.addColorStop(1, 'rgba(0,0,0,0)');
	ctx.fillStyle = puddle;
	ctx.beginPath(); ctx.ellipse(0, 28, 24 + Math.sin(t * 0.9) * 2.2, 9 + Math.cos(t * 1.1) * 1.2, 0, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = 'rgba(86, 74, 104, 0.34)';
	for (let i = 0; i < 5; i++) {
		const phase = t * 1.8 + i * 0.95;
		ctx.beginPath();
		ctx.arc(-12 + i * 6 + Math.sin(phase) * 1.5, 28 + Math.cos(phase * 1.2) * 2, 1.6 + (i % 2) * 0.8, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.strokeStyle = '#2f1729'; ctx.lineCap = 'round'; ctx.lineWidth = 11;
	ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(-2, -24); ctx.stroke();
	ctx.lineWidth = 8;
	ctx.beginPath(); ctx.moveTo(-1, -6); ctx.lineTo(-30, -34); ctx.stroke();
	ctx.beginPath(); ctx.moveTo(1, -12); ctx.lineTo(30, -42); ctx.stroke();
	ctx.beginPath(); ctx.moveTo(-2, -20); ctx.lineTo(-18, -54); ctx.stroke();
	ctx.beginPath(); ctx.moveTo(3, -24); ctx.lineTo(18, -60); ctx.stroke();
	ctx.fillStyle = '#6c2a82';
	ctx.beginPath(); ctx.ellipse(-26, -42, 18 + pulse * 10, 16 + pulse * 6, -0.2, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(22, -48, 20 - pulse * 8, 18 + pulse * 5, 0.18, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(-6, -58, 24 + pulse * 11, 19 + pulse * 5, 0, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(8, -28, 18 + pulse * 7, 14 + pulse * 4, 0.14, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = '#b44cff';
	ctx.beginPath(); ctx.ellipse(-22, -46, 9, 7, -0.2, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(26, -50, 10, 8, 0.2, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(-2, -60, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = '#ff5ca8';
	ctx.beginPath(); ctx.ellipse(-12, -32, 5, 11, -0.4, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(14, -38, 5, 12, 0.35, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = 'rgba(235,176,255,0.5)'; ctx.lineWidth = 1.4;
	ctx.beginPath(); ctx.moveTo(-30, -42); ctx.lineTo(-40, -50); ctx.moveTo(24, -48); ctx.lineTo(36, -56); ctx.moveTo(-6, -58); ctx.lineTo(-4, -72); ctx.stroke();
	ctx.lineCap = 'butt';
}

function DrawPlanter(ctx: Context, obstacle: Obstacle, time: number): void {
	const seed = (((obstacle.x | 0) * 92821) ^ ((obstacle.y | 0) * 68917) ^ ((obstacle.id || 0) * 1237)) >>> 0;
	const t = time * 0.0026 + (seed % 13) * 0.15;
	const drift = Math.sin(t * 0.9) * 1.6;
	ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(0, 20, 34, 9, 0, 0, Math.PI * 2); ctx.fill();

	const slabs = [
		{ ox: -12, oy: 2, w: 34, h: 18 },
		{ ox: 16, oy: -3, w: 40, h: 20 },
		{ ox: -2, oy: -12, w: 32, h: 18 },
	];
	for (let i = 0; i < slabs.length; i++) {
		const slab = slabs[i];
		ctx.save();
		ctx.translate(slab.ox, slab.oy);
		ctx.fillStyle = i === 1 ? '#716d67' : '#5e5a57';
		ctx.beginPath();
		ctx.moveTo(-slab.w, 2);
		ctx.lineTo(-slab.w + 10, -slab.h + 2);
		ctx.lineTo(slab.w - 8, -slab.h - 2);
		ctx.lineTo(slab.w + 8, -4);
		ctx.lineTo(slab.w - 4, slab.h - 4);
		ctx.lineTo(-slab.w + 6, slab.h);
		ctx.closePath();
		ctx.fill();
		ctx.strokeStyle = '#312d30'; ctx.lineWidth = 1.6; ctx.stroke();

		ctx.fillStyle = i === 1 ? '#648787' : '#557776';
		ctx.beginPath();
		ctx.moveTo(-slab.w + 6, -2);
		ctx.lineTo(-slab.w + 14, -slab.h + 4);
		ctx.lineTo(slab.w - 12, -slab.h + 1);
		ctx.lineTo(slab.w - 2, -6);
		ctx.lineTo(slab.w - 10, slab.h - 9);
		ctx.lineTo(-slab.w + 10, slab.h - 7);
		ctx.closePath();
		ctx.fill();

		ctx.strokeStyle = 'rgba(132, 209, 191, 0.45)'; ctx.lineWidth = 1;
		for (let line = 0; line < 4; line++) {
			const y = -slab.h + 7 + line * 6;
			ctx.beginPath();
			ctx.moveTo(-slab.w + 16, y);
			ctx.lineTo(slab.w - 14, y + Math.sin(t + i + line * 0.6) * 1.4);
			ctx.stroke();
		}
		ctx.restore();
	}

	const clusters = [
		{ x: -24, y: -8, stems: 5 },
		{ x: -8, y: -14, stems: 6 },
		{ x: 12, y: -10, stems: 5 },
		{ x: 28, y: -18, stems: 4 },
	];
	for (let i = 0; i < clusters.length; i++) {
		const cluster = clusters[i];
		for (let stem = 0; stem < cluster.stems; stem++) {
			const phase = t * (1 + stem * 0.06) + i * 0.8 + stem * 0.4;
			const sx = cluster.x + stem * 3 - cluster.stems * 1.2;
			const sy = cluster.y + (stem % 2) * 2;
			const height = 14 + ((seed + i * 17 + stem * 13) % 10);
			const bend = Math.sin(phase) * (2.2 + stem * 0.1) + drift * 0.35;
			ctx.strokeStyle = stem % 2 === 0 ? '#8e4d12' : '#b66716';
			ctx.lineWidth = stem % 3 === 0 ? 2.2 : 1.7;
			ctx.beginPath();
			ctx.moveTo(sx, sy);
			ctx.quadraticCurveTo(sx + bend * 0.4, sy - height * 0.55, sx + bend, sy - height);
			ctx.stroke();

			ctx.strokeStyle = '#5a982f';
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.moveTo(sx, sy - 5);
			ctx.lineTo(sx - 4, sy - 10 - Math.sin(phase) * 1.2);
			ctx.moveTo(sx + 1, sy - 8);
			ctx.lineTo(sx + 5, sy - 13 + Math.cos(phase) * 1.2);
			ctx.stroke();
		}
	}

	ctx.fillStyle = 'rgba(161, 255, 231, 0.16)';
	ctx.beginPath(); ctx.ellipse(0, -8, 38, 12, -0.1, 0, Math.PI * 2); ctx.fill();
}

function DrawThornCoral(ctx: Context, obstacle: Obstacle, time: number): void {
	const seed = (((obstacle.x | 0) * 37199) ^ ((obstacle.y | 0) * 18493) ^ ((obstacle.id || 0) * 2707)) >>> 0;
	const t = time * 0.0027 + (seed % 17) * 0.1;
	ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(0, 10, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
	for (let i = 0; i < 6; i++) {
		const baseX = -11 + i * 4;
		const h = 16 + ((seed + i * 19) % 12);
		const bend = Math.sin(t + i * 0.7) * 3.5;
		ctx.strokeStyle = i % 2 === 0 ? '#8b4020' : '#c7681b';
		ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.8;
		ctx.beginPath();
		ctx.moveTo(baseX, 8);
		ctx.quadraticCurveTo(baseX + bend * 0.4, 0, baseX + bend, -h);
		ctx.stroke();
		ctx.strokeStyle = '#d48b32';
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(baseX + bend * 0.2, -h * 0.55);
		ctx.lineTo(baseX + bend - 4, -h * 0.62);
		ctx.moveTo(baseX + bend * 0.1, -h * 0.7);
		ctx.lineTo(baseX + bend + 5, -h * 0.77);
		ctx.stroke();
	}
}

function DrawVoidDisc(ctx: Context, obstacle: Obstacle, time: number): void {
	const t = time * 0.0024 + (obstacle.id % 11) * 0.2;
	ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.beginPath(); ctx.ellipse(0, 14, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
	const outer = ctx.createRadialGradient(0, -1, 2, 0, -1, 18);
	outer.addColorStop(0, '#5e6a70');
	outer.addColorStop(0.52, '#2f3941');
	outer.addColorStop(1, '#14161a');
	ctx.fillStyle = outer;
	ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = 'rgba(132, 156, 170, 0.45)'; ctx.lineWidth = 1.1;
	for (let i = 0; i < 3; i++) {
		const r = 5 + i * 4 + Math.sin(t + i) * 0.4;
		ctx.beginPath(); ctx.arc(0, -1, r, 0, Math.PI * 2); ctx.stroke();
	}
	ctx.strokeStyle = 'rgba(72, 92, 101, 0.6)'; ctx.lineWidth = 1.5;
	ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(0, 11); ctx.moveTo(-13, -1); ctx.lineTo(13, -1); ctx.stroke();
}

function DrawTomb(ctx: Context, _obstacle: Obstacle, time: number): void {
	const t = time * 0.0026;
	const ooze = Math.sin(t) * 1.2;
	ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.beginPath(); ctx.ellipse(0, 20, 24, 7, 0, 0, Math.PI * 2); ctx.fill();

	const slabs = [
		{ ox: -10, oy: 1, w: 22, h: 12 },
		{ ox: 10, oy: -3, w: 24, h: 14 },
		{ ox: -2, oy: -12, w: 20, h: 13 },
	];
	for (let i = 0; i < slabs.length; i++) {
		const slab = slabs[i];
		ctx.save();
		ctx.translate(slab.ox, slab.oy);
		ctx.rotate((i - 1) * 0.1 + Math.sin(t + i) * 0.03);
		ctx.fillStyle = i === 1 ? '#4b434f' : '#393541';
		ctx.beginPath();
		ctx.moveTo(-slab.w, 2);
		ctx.lineTo(-slab.w + 7, -slab.h + 2);
		ctx.lineTo(slab.w - 5, -slab.h - 1);
		ctx.lineTo(slab.w + 6, -3);
		ctx.lineTo(slab.w - 2, slab.h - 2);
		ctx.lineTo(-slab.w + 5, slab.h);
		ctx.closePath();
		ctx.fill();
		ctx.strokeStyle = '#18141d'; ctx.lineWidth = 1.4; ctx.stroke();
		ctx.restore();
	}

	ctx.fillStyle = 'rgba(96, 70, 118, 0.18)';
	ctx.beginPath(); ctx.ellipse(0, -6, 28, 10, -0.08, 0, Math.PI * 2); ctx.fill();

	const stalks = [-18, -9, 1, 11, 20];
	for (let i = 0; i < stalks.length; i++) {
		const sx = stalks[i];
		const bend = Math.sin(t * 1.3 + i * 0.8) * 2.4;
		const height = 18 + (i % 3) * 4;
		ctx.strokeStyle = i % 2 === 0 ? '#543864' : '#7a4d91';
		ctx.lineWidth = 1.8;
		ctx.beginPath();
		ctx.moveTo(sx, 2);
		ctx.quadraticCurveTo(sx + bend * 0.4, -height * 0.45, sx + bend, -height);
		ctx.stroke();

		ctx.fillStyle = i % 2 === 0 ? '#9f59d1' : '#c57dff';
		ctx.beginPath(); ctx.ellipse(sx + bend, -height, 3.2, 6.5, bend * 0.08, 0, Math.PI * 2); ctx.fill();
		ctx.fillStyle = 'rgba(245, 210, 255, 0.25)';
		ctx.beginPath(); ctx.ellipse(sx + bend - 1, -height - 1, 1.1, 2.2, 0, 0, Math.PI * 2); ctx.fill();
	}

	ctx.fillStyle = '#120b14';
	ctx.beginPath(); ctx.ellipse(-6, 15, 11, 4.8, 0.12, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.ellipse(10, 13 + ooze * 0.2, 9, 4.2, -0.1, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = 'rgba(182, 44, 62, 0.82)';
	ctx.beginPath(); ctx.arc(-10, 14, 2.3, 0, Math.PI * 2); ctx.fill();
	ctx.beginPath(); ctx.arc(8, 12 + ooze * 0.15, 2.6, 0, Math.PI * 2); ctx.fill();
}

function DrawDeadTree(ctx: Context, obstacle: Obstacle): void {
	const variant = (obstacle?.id ?? 0) % 4;
	const canopyTilt = [-0.18, 0.24, -0.05, 0.16][variant];
	const trunkPaths = [
		{ start: [0, 10], c1: [-6, -6], c2: [2, -18], end: [-4, -32] },
		{ start: [1, 10], c1: [7, -2], c2: [-1, -16], end: [4, -34] },
		{ start: [-1, 10], c1: [-2, -4], c2: [-8, -18], end: [-1, -33] },
		{ start: [0, 10], c1: [4, -2], c2: [-6, -20], end: [2, -35] },
	] as const;
	const branchSets = [
		[[-3, -15, -24, -30], [-4, -22, 14, -38], [-5, -26, -16, -46]],
		[[3, -14, 24, -28], [2, -21, -13, -39], [4, -25, 16, -49]],
		[[-2, -17, -19, -31], [-1, -23, 21, -33], [-3, -27, -8, -50]],
		[[2, -13, 20, -24], [1, -20, -22, -37], [3, -26, 18, -43]],
	] as const;
	const thornSets = [
		[[-22, -31, -29, -39], [12, -36, 20, -44], [-14, -44, -20, -53]],
		[[24, -28, 32, -35], [-12, -39, -20, -47], [15, -49, 22, -58]],
		[[-18, -31, -27, -39], [21, -33, 28, -40], [-8, -50, -3, -59]],
		[[20, -24, 28, -31], [-22, -37, -31, -46], [18, -43, 27, -52]],
	] as const;

	ctx.fillStyle = 'rgba(0,0,0,0.32)';
	ctx.beginPath(); ctx.ellipse(4, 10, 14 + (variant % 2), 4.5, 0, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = '#130b16'; ctx.lineCap = 'round'; ctx.lineWidth = 6.6;
	ctx.beginPath();
	ctx.moveTo(trunkPaths[variant].start[0], trunkPaths[variant].start[1]);
	ctx.bezierCurveTo(trunkPaths[variant].c1[0], trunkPaths[variant].c1[1], trunkPaths[variant].c2[0], trunkPaths[variant].c2[1], trunkPaths[variant].end[0], trunkPaths[variant].end[1]);
	ctx.stroke();
	ctx.strokeStyle = '#5d2a72'; ctx.lineWidth = 4.2;
	ctx.beginPath();
	ctx.moveTo(trunkPaths[variant].start[0], trunkPaths[variant].start[1]);
	ctx.bezierCurveTo(trunkPaths[variant].c1[0], trunkPaths[variant].c1[1], trunkPaths[variant].c2[0], trunkPaths[variant].c2[1], trunkPaths[variant].end[0], trunkPaths[variant].end[1]);
	ctx.stroke();

	ctx.strokeStyle = '#130b16'; ctx.lineWidth = 4.8;
	ctx.beginPath();
	for (const [sx, sy, ex, ey] of branchSets[variant]) {
		ctx.moveTo(sx, sy);
		ctx.lineTo(ex, ey);
	}
	ctx.stroke();
	ctx.strokeStyle = '#7b4194'; ctx.lineWidth = 2.8;
	ctx.beginPath();
	for (const [sx, sy, ex, ey] of branchSets[variant]) {
		ctx.moveTo(sx, sy);
		ctx.lineTo(ex, ey);
	}
	ctx.stroke();

	ctx.strokeStyle = '#f2dc58'; ctx.lineWidth = 1.6;
	ctx.beginPath();
	for (const [sx, sy, ex, ey] of thornSets[variant]) {
		ctx.moveTo(sx, sy);
		ctx.lineTo(ex, ey);
	}
	ctx.stroke();

	ctx.strokeStyle = 'rgba(224, 195, 92, 0.32)'; ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(trunkPaths[variant].end[0], trunkPaths[variant].end[1]);
	ctx.lineTo(trunkPaths[variant].end[0] + canopyTilt * 22, trunkPaths[variant].end[1] - 8);
	ctx.stroke();
	ctx.lineCap = 'butt';
}

function DrawDryBranch(ctx: Context, obstacle: Obstacle): void {
	const variant = (obstacle?.id ?? 0) % 4;
	const mainCurves = [
		{ start: [-30, 6], c1: [-18, -4], c2: [-6, 1], end1: [4, -8], c3: [12, -15], c4: [22, -10], end2: [30, -2] },
		{ start: [-28, -1], c1: [-16, -10], c2: [-2, -6], end1: [8, 4], c3: [16, 10], c4: [22, 2], end2: [30, 8] },
		{ start: [-30, 2], c1: [-20, 8], c2: [-7, -10], end1: [2, -12], c3: [10, -16], c4: [18, -4], end2: [28, -8] },
		{ start: [-32, 8], c1: [-18, 3], c2: [-10, 9], end1: [0, 0], c3: [10, -9], c4: [20, -15], end2: [32, -10] },
	] as const;
	const spurs = [
		[[-18, 0, -28, -14], [-4, -4, -10, -18], [8, -10, 20, -24], [18, -8, 29, 8]],
		[[-16, -5, -25, -18], [-2, 0, 8, -14], [11, 5, 23, -3], [20, 7, 28, 17]],
		[[-17, 6, -26, 17], [-6, -2, -15, -17], [6, -11, 16, -24], [16, -7, 26, 2]],
		[[-20, 6, -30, -2], [-8, 8, -12, 21], [4, -1, 14, -15], [17, -12, 26, -24]],
	] as const;
	const thorns = [
		[[-21, -8, -27, -16], [-7, -11, -12, -19], [10, -16, 15, -24], [20, 0, 28, 5], [2, 2, -1, 12]],
		[[-19, -13, -26, -21], [4, -9, 10, -18], [15, 2, 24, -2], [22, 11, 29, 16], [-4, 3, -8, 14]],
		[[-22, 10, -30, 18], [-10, -10, -15, -20], [8, -18, 13, -27], [18, -1, 28, 3], [0, -4, 4, 8]],
		[[-23, 3, -31, -4], [-11, 14, -16, 23], [8, -7, 14, -17], [19, -18, 27, -28], [2, 4, 0, 15]],
	] as const;

	ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(0, 8, 22 + (variant % 2), 5, 0, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = '#180d18'; ctx.lineCap = 'round'; ctx.lineWidth = 6.2;
	ctx.beginPath();
	ctx.moveTo(mainCurves[variant].start[0], mainCurves[variant].start[1]);
	ctx.bezierCurveTo(mainCurves[variant].c1[0], mainCurves[variant].c1[1], mainCurves[variant].c2[0], mainCurves[variant].c2[1], mainCurves[variant].end1[0], mainCurves[variant].end1[1]);
	ctx.bezierCurveTo(mainCurves[variant].c3[0], mainCurves[variant].c3[1], mainCurves[variant].c4[0], mainCurves[variant].c4[1], mainCurves[variant].end2[0], mainCurves[variant].end2[1]);
	ctx.stroke();
	ctx.strokeStyle = '#5d2a72'; ctx.lineWidth = 3.8;
	ctx.beginPath();
	ctx.moveTo(mainCurves[variant].start[0], mainCurves[variant].start[1]);
	ctx.bezierCurveTo(mainCurves[variant].c1[0], mainCurves[variant].c1[1], mainCurves[variant].c2[0], mainCurves[variant].c2[1], mainCurves[variant].end1[0], mainCurves[variant].end1[1]);
	ctx.bezierCurveTo(mainCurves[variant].c3[0], mainCurves[variant].c3[1], mainCurves[variant].c4[0], mainCurves[variant].c4[1], mainCurves[variant].end2[0], mainCurves[variant].end2[1]);
	ctx.stroke();

	ctx.strokeStyle = '#160b17'; ctx.lineWidth = 4;
	ctx.beginPath();
	for (const [sx, sy, tx, ty] of spurs[variant]) {
		ctx.moveTo(sx, sy);
		ctx.lineTo(tx, ty);
	}
	ctx.stroke();
	ctx.strokeStyle = '#6f3b88'; ctx.lineWidth = 2.4;
	ctx.beginPath();
	for (const [sx, sy, tx, ty] of spurs[variant]) {
		ctx.moveTo(sx, sy);
		ctx.lineTo(tx, ty);
	}
	ctx.stroke();
	ctx.strokeStyle = '#f2dc58'; ctx.lineWidth = 1.8;
	ctx.beginPath();
	for (const [sx, sy, tx, ty] of thorns[variant]) {
		ctx.moveTo(sx, sy);
		ctx.lineTo(tx, ty);
	}
	ctx.stroke();
	ctx.lineCap = 'butt';
}

function DrawBush(ctx: Context, obstacle: Obstacle, time: number): void {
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
	ctx.rotate(sway * 0.5);
	ctx.fillStyle = 'rgba(0,0,0,0.28)';
	ctx.beginPath(); ctx.ellipse(1, 12, 18, 6, 0, 0, Math.PI * 2); ctx.fill();

	const blocks = [
		{ x: -13 + bobx * 0.2, y: -3 + boby * 0.2, w: 14, h: 12 },
		{ x: -1 + bobx * 0.28, y: -8 + boby * 0.18, w: 15, h: 13 },
		{ x: 10 + bobx * 0.18, y: -1 + boby * 0.24, w: 12, h: 11 },
		{ x: 1 + bobx * 0.16, y: 4 + boby * 0.16, w: 16, h: 10 },
	];
	for (let i = 0; i < blocks.length; i++) {
		const block = blocks[i];
		ctx.save();
		ctx.translate(block.x, block.y);
		ctx.rotate((((seed >> (i + 1)) % 11) - 5) * 0.012 + sway * 0.3);
		ctx.fillStyle = i % 2 === 0 ? '#111217' : '#1d2027';
		ctx.fillRect(-block.w / 2, -block.h / 2, block.w, block.h);
		ctx.strokeStyle = '#4f5661';
		ctx.lineWidth = 1.2;
		ctx.strokeRect(-block.w / 2, -block.h / 2, block.w, block.h);
		ctx.fillStyle = 'rgba(212, 220, 228, 0.14)';
		ctx.fillRect(-block.w / 2 + 1.5, -block.h / 2 + 1.5, block.w - 3, 2.5);
		ctx.restore();
	}

	const berryColor = '#a20f17';
	const berryGlow = 'rgba(255, 98, 98, 0.25)';
	const berries = [
		[-10, -5, 2.7], [-2, -9, 3.1], [8, -3, 2.5], [2, 5, 2.9], [14, 2, 2.4],
	];
	for (const [bx, by, radius] of berries) {
		ctx.fillStyle = berryGlow;
		ctx.beginPath(); ctx.arc(bx + bobx * 0.14, by + boby * 0.1, radius + 1.5, 0, Math.PI * 2); ctx.fill();
		ctx.fillStyle = berryColor;
		ctx.beginPath(); ctx.arc(bx + bobx * 0.16, by + boby * 0.12, radius, 0, Math.PI * 2); ctx.fill();
	}

	ctx.strokeStyle = 'rgba(90, 96, 104, 0.82)';
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(-12, 7); ctx.lineTo(-5, -2);
	ctx.moveTo(0, 8); ctx.lineTo(2, -4);
	ctx.moveTo(9, 6); ctx.lineTo(11, -1);
	ctx.stroke();
	ctx.restore();
}

export const SATANIA: ScenarioTheme = {
	fog: { edgeColor: '56,18,28', edgeAlpha: 0.88, clarityTint: '255,92,202', clarityAlpha: 0.07 },
	accent: '255,88,214',
	chime: { notes: [130.81, 174.61, 246.94], wave: 'sawtooth', filterHz: 1250 },
	DrawGround,
	props: {
		mutant_tree: DrawMutantTree,
		planter: DrawPlanter,
		thorn_coral: DrawThornCoral,
		void_disc: DrawVoidDisc,
		tomb: DrawTomb,
		dead_tree: DrawDeadTree,
		dry_branch: DrawDryBranch,
		bush: DrawBush,
	},
};
