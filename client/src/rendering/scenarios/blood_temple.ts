import { WORLD_HEIGHT, WORLD_WIDTH } from '../../../../shared/src/types';
import {
	BONE, BONE_SHADE, Context, DrawGlow, DrawSkull, FillEllipse, FillShape, ForEachCell, StrokeLine, View,
} from '../draw_helpers';
import { ScenarioTheme } from './theme';

const TILE = 80;
const FLOOR = { left: 320, top: 160, right: WORLD_WIDTH - 320, bottom: WORLD_HEIGHT - 160 };
const CARPET = { left: 1440, right: 1760, top: 480 };
const DAIS = { left: 1280, top: 160, right: 1920, bottom: 480 };
const CENTER = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };
const RITUAL_RADIUS = 250;
const CHANNEL_HALF_WIDTH = 20;

const STONE_COLORS = ['#231d22', '#282126', '#2c2429', '#211b20'];

function DrawBloodPool(ctx: Context, view: View, time: number): void {
	ctx.fillStyle = '#4a070d';
	ctx.fillRect(view.x, view.y, view.width, view.height);
	ctx.lineCap = 'round';
	ForEachCell(view, TILE, (x, y, hash) => {
		if (x >= FLOOR.left && x < FLOOR.right && y >= FLOOR.top && y < FLOOR.bottom) return;
		ctx.fillStyle = 'rgba(20,2,6,0.34)';
		ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);

		const phase = time * 0.0009 + hash;
		const drift = Math.sin(phase) * 10;
		const waveY = y + 20 + (hash % 40);
		ctx.strokeStyle = `rgba(226,58,62,${(0.2 + Math.sin(phase * 1.4) * 0.1).toFixed(3)})`;
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(x + 14 + drift, waveY);
		ctx.quadraticCurveTo(x + 34 + drift, waveY - 7, x + 58 + drift, waveY);
		ctx.stroke();
		if (hash % 5 === 0) {
			const pop = (time * 0.0004 + (hash % 97) / 97) % 1;
			ctx.strokeStyle = `rgba(255,128,120,${(0.4 * (1 - pop)).toFixed(3)})`;
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.ellipse(x + (hash % 60) + 10, y + 56, 3 + pop * 12, 1.5 + pop * 6, 0, 0, Math.PI * 2);
			ctx.stroke();
		}
	});
	ctx.lineCap = 'butt';
}

function DrawStoneTile(ctx: Context, x: number, y: number, hash: number): void {
	ctx.fillStyle = STONE_COLORS[hash % STONE_COLORS.length];
	ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
	ctx.fillStyle = 'rgba(255,214,196,0.05)';
	ctx.fillRect(x + 1, y + 1, TILE - 2, 2);
	ctx.fillRect(x + 1, y + 1, 2, TILE - 2);
	ctx.fillStyle = 'rgba(0,0,0,0.28)';
	ctx.fillRect(x + 1, y + TILE - 4, TILE - 2, 3);
	ctx.fillRect(x + TILE - 4, y + 1, 3, TILE - 2);

	const detail = hash % 16;
	if (detail < 3) {
		const startX = x + 12 + (hash % 40);
		StrokeLine(ctx, [[startX, y + 3], [startX + 9, y + 24], [startX - 2, y + 38], [startX + 7, y + 57]], 1.4, 'rgba(0,0,0,0.5)');
	} else if (detail === 5) {
		FillEllipse(ctx, x + 36, y + 44, 21, 11, 'rgba(98,10,18,0.36)');
		FillEllipse(ctx, x + 60, y + 30, 5, 3, 'rgba(98,10,18,0.36)');
	} else if (detail === 9) {
		ctx.strokeStyle = 'rgba(176,60,58,0.2)';
		ctx.lineWidth = 2;
		ctx.strokeRect(x + 16, y + 16, TILE - 32, TILE - 32);
		StrokeLine(ctx, [[x + 40, y + 22], [x + 58, y + 40], [x + 40, y + 58], [x + 22, y + 40], [x + 40, y + 22]], 2, 'rgba(176,60,58,0.2)');
	}
}

function DrawFloorEdge(ctx: Context): void {
	const width = FLOOR.right - FLOOR.left;
	const height = FLOOR.bottom - FLOOR.top;
	ctx.strokeStyle = 'rgba(0,0,0,0.4)';
	ctx.lineWidth = 34;
	ctx.strokeRect(FLOOR.left - 8, FLOOR.top - 8, width + 16, height + 16);
	ctx.strokeStyle = '#3b3036';
	ctx.lineWidth = 16;
	ctx.strokeRect(FLOOR.left, FLOOR.top, width, height);
	ctx.strokeStyle = 'rgba(214,178,158,0.32)';
	ctx.lineWidth = 2;
	ctx.strokeRect(FLOOR.left - 7, FLOOR.top - 7, width + 14, height + 14);
}

function DrawCarpet(ctx: Context, view: View): void {
	const top = Math.max(CARPET.top, view.y);
	const bottom = Math.min(FLOOR.bottom - 8, view.y + view.height);
	if (bottom <= top) return;
	ctx.fillStyle = '#350a12';
	ctx.fillRect(CARPET.left, top, CARPET.right - CARPET.left, bottom - top);
	for (const [edge, side] of [[CARPET.left, 1], [CARPET.right, -1]]) {
		StrokeLine(ctx, [[edge + side * 10, top], [edge + side * 10, bottom]], 3, 'rgba(206,154,88,0.5)');
		StrokeLine(ctx, [[edge + side * 20, top], [edge + side * 20, bottom]], 1.5, 'rgba(206,154,88,0.28)');
	}
	for (let y = Math.floor(top / 160) * 160 + 80; y < bottom + 40; y += 160) {
		if (y < CARPET.top + 40 || Math.abs(y - CENTER.y) < RITUAL_RADIUS) continue;
		StrokeLine(ctx, [[CENTER.x, y - 34], [CENTER.x + 46, y], [CENTER.x, y + 34], [CENTER.x - 46, y], [CENTER.x, y - 34]], 2, 'rgba(206,154,88,0.2)');
		FillEllipse(ctx, CENTER.x, y, 7, 7, 'rgba(206,154,88,0.22)');
	}
}

function DrawChannels(ctx: Context, time: number): void {
	for (const [from, to] of [[CENTER.x - RITUAL_RADIUS, FLOOR.left], [CENTER.x + RITUAL_RADIUS, FLOOR.right]]) {
		const left = Math.min(from, to);
		const length = Math.abs(to - from);
		ctx.fillStyle = '#120a0d';
		ctx.fillRect(left, CENTER.y - CHANNEL_HALF_WIDTH - 6, length, CHANNEL_HALF_WIDTH * 2 + 12);
		ctx.fillStyle = '#6d0c14';
		ctx.fillRect(left, CENTER.y - CHANNEL_HALF_WIDTH, length, CHANNEL_HALF_WIDTH * 2);
		ctx.strokeStyle = 'rgba(255,96,84,0.34)';
		ctx.lineWidth = 3;
		ctx.setLineDash([34, 58]);
		for (const lane of [-9, 7]) {
			ctx.lineDashOffset = -time * 0.045 + lane * 11;
			ctx.beginPath();
			ctx.moveTo(from, CENTER.y + lane);
			ctx.lineTo(to, CENTER.y + lane);
			ctx.stroke();
		}
		ctx.setLineDash([]);
	}
}

function DrawRitualCircle(ctx: Context, time: number): void {
	const pulse = 0.5 + Math.sin(time * 0.0016) * 0.5;
	const line = `rgba(222,56,54,${(0.4 + pulse * 0.25).toFixed(3)})`;
	ctx.save();
	ctx.translate(CENTER.x, CENTER.y);
	FillEllipse(ctx, 0, 0, RITUAL_RADIUS + 16, RITUAL_RADIUS + 16, '#3b3036');
	FillEllipse(ctx, 0, 0, RITUAL_RADIUS, RITUAL_RADIUS, '#1b1418');
	DrawGlow(ctx, 0, 0, RITUAL_RADIUS, '190,24,30', 0.2 + pulse * 0.12);
	ctx.strokeStyle = line;
	ctx.lineWidth = 3;
	for (const radius of [RITUAL_RADIUS - 14, RITUAL_RADIUS - 48]) {
		ctx.beginPath();
		ctx.arc(0, 0, radius, 0, Math.PI * 2);
		ctx.stroke();
	}

	ctx.rotate(time * 0.00006);
	const reach = RITUAL_RADIUS - 48;
	const star = Array.from({ length: 8 }, (_, i) => {
		const angle = (i * 3 * Math.PI) / 4;
		return [Math.cos(angle) * reach, Math.sin(angle) * reach];
	});
	StrokeLine(ctx, [...star, star[0]], 2, line);
	for (let i = 0; i < 16; i++) {
		ctx.save();
		ctx.rotate((i * Math.PI) / 8);
		ctx.translate(RITUAL_RADIUS - 31, 0);
		StrokeLine(ctx, i % 2 ? [[-6, -6], [6, 0], [-6, 6]] : [[-6, -5], [6, -5], [0, 6], [-6, -5]], 2, line);
		ctx.restore();
	}
	ctx.restore();
}

function DrawDais(ctx: Context): void {
	for (let step = 0; step < 3; step++) {
		const inset = step * 18;
		const width = DAIS.right - DAIS.left - inset * 2;
		const height = DAIS.bottom - DAIS.top - inset;
		ctx.fillStyle = 'rgba(0,0,0,0.4)';
		ctx.fillRect(DAIS.left + inset, DAIS.top + 8, width, height);
		ctx.fillStyle = ['#2d2429', '#362b31', '#403339'][step];
		ctx.fillRect(DAIS.left + inset, DAIS.top + 8, width, height - 8);
		ctx.fillStyle = 'rgba(224,188,166,0.2)';
		ctx.fillRect(DAIS.left + inset, DAIS.top + height - 3, width, 2);
	}
	ctx.fillStyle = '#4a0d17';
	ctx.fillRect(CENTER.x - 90, DAIS.top + 8, 180, DAIS.bottom - DAIS.top - 8);
	for (const x of [CENTER.x - 82, CENTER.x + 82]) {
		StrokeLine(ctx, [[x, DAIS.top + 8], [x, DAIS.bottom]], 2, 'rgba(206,154,88,0.5)');
	}
}

function DrawGround(ctx: Context, view: View, time: number): void {
	DrawBloodPool(ctx, view, time);
	ctx.fillStyle = '#0f0a0d';
	ctx.fillRect(FLOOR.left, FLOOR.top, FLOOR.right - FLOOR.left, FLOOR.bottom - FLOOR.top);
	ForEachCell(view, TILE, (x, y, hash) => {
		if (x >= FLOOR.left && x < FLOOR.right && y >= FLOOR.top && y < FLOOR.bottom) DrawStoneTile(ctx, x, y, hash);
	});
	DrawCarpet(ctx, view);
	DrawChannels(ctx, time);
	DrawRitualCircle(ctx, time);
	DrawDais(ctx);
	DrawFloorEdge(ctx);
}

function DrawCandle(ctx: Context, x: number, y: number, height: number, time: number): void {
	const flicker = Math.sin(time * 0.011 + x * 3) * 0.6 + Math.sin(time * 0.017 + x) * 0.4;
	ctx.fillStyle = '#d9c9ae';
	ctx.fillRect(x - 2, y - height, 4, height);
	FillEllipse(ctx, x, y - height - 4, 2, 4 + flicker, '#ffb347');
	FillEllipse(ctx, x, y - height - 3, 1, 2, '#fff0c0');
	DrawGlow(ctx, x, y - height - 4, 26 + flicker * 2, '255,140,60', 0.28);
}

function DrawPillar(ctx: Context, time: number): void {
	FillEllipse(ctx, 3, 24, 22, 8, 'rgba(0,0,0,0.5)');
	ctx.fillStyle = '#40343a';
	ctx.fillRect(-16, 14, 32, 10);
	ctx.fillStyle = '#524349';
	ctx.fillRect(-16, 12, 32, 4);
	ctx.fillStyle = '#4a3c42';
	ctx.fillRect(-11, -46, 22, 58);
	ctx.fillStyle = 'rgba(255,222,204,0.13)';
	ctx.fillRect(-11, -46, 5, 58);
	ctx.fillStyle = 'rgba(0,0,0,0.32)';
	ctx.fillRect(4, -46, 7, 58);

	const sway = Math.sin(time * 0.0018) * 1.6;
	FillShape(ctx, [[-8, -40], [8, -40], [8 + sway, -4], [sway, 5], [-8 + sway, -4]], '#7d101c');
	StrokeLine(ctx, [[-5, -40], [-5 + sway, -5]], 1, 'rgba(214,164,92,0.65)');
	StrokeLine(ctx, [[5, -40], [5 + sway, -5]], 1, 'rgba(214,164,92,0.65)');
	FillShape(ctx, [[sway * 0.5, -28], [5 + sway * 0.6, -20], [sway * 0.7, -12], [-5 + sway * 0.6, -20]], 'rgba(214,164,92,0.75)');

	ctx.fillStyle = '#5d4d54';
	ctx.fillRect(-15, -52, 30, 8);
	DrawSkull(ctx, 0, -58, 7);
}

function DrawThrone(ctx: Context): void {
	FillEllipse(ctx, 2, 20, 30, 8, 'rgba(0,0,0,0.5)');
	for (const [x, height] of [[-18, 44], [-9, 56], [0, 64], [9, 56], [18, 44]]) {
		FillShape(ctx, [[x - 4, 0], [x, -height], [x + 4, 0]], BONE_SHADE);
		FillShape(ctx, [[x - 3, 0], [x - 0.5, -height + 4], [x + 1, 0]], BONE);
	}
	ctx.fillStyle = '#352a2f';
	ctx.fillRect(-19, -32, 38, 40);
	ctx.fillStyle = '#7d101c';
	ctx.fillRect(-13, -28, 26, 30);
	ctx.fillStyle = 'rgba(0,0,0,0.3)';
	ctx.fillRect(-13, -4, 26, 6);
	ctx.fillStyle = '#95182a';
	ctx.fillRect(-14, 2, 28, 8);
	ctx.fillStyle = '#40343a';
	ctx.fillRect(-22, 10, 44, 10);
	for (const x of [-22, 22]) {
		ctx.fillStyle = BONE;
		ctx.fillRect(x - 4, -6, 8, 20);
		DrawSkull(ctx, x, -9, 6);
	}
	DrawSkull(ctx, 0, -36, 7);
}

function DrawFountain(ctx: Context, time: number): void {
	DrawGlow(ctx, 0, 6, 62, '200,26,30', 0.26);
	FillEllipse(ctx, 0, 14, 31, 16, 'rgba(0,0,0,0.5)');
	FillEllipse(ctx, 0, 10, 28, 15, '#40343a');
	FillEllipse(ctx, 0, 6, 28, 15, '#5d4d54');
	FillEllipse(ctx, 0, 6, 23, 11.5, '#5f0a12');
	ctx.lineWidth = 1.2;
	for (let i = 0; i < 2; i++) {
		const spread = (time * 0.0005 + i * 0.5) % 1;
		ctx.strokeStyle = `rgba(255,120,110,${(0.5 * (1 - spread)).toFixed(3)})`;
		ctx.beginPath();
		ctx.ellipse(0, 6, 6 + spread * 16, 3 + spread * 8, 0, 0, Math.PI * 2);
		ctx.stroke();
	}
	ctx.fillStyle = '#4a3c42';
	ctx.fillRect(-4, -18, 8, 24);
	FillEllipse(ctx, 0, -18, 13, 6, '#5d4d54');
	FillEllipse(ctx, 0, -19, 10, 4, '#8c121c');
	ctx.strokeStyle = '#a81824';
	ctx.lineWidth = 2.4;
	for (const side of [-1, 1]) {
		const sway = Math.sin(time * 0.006 + side) * 0.8;
		ctx.beginPath();
		ctx.moveTo(side * 10, -18);
		ctx.quadraticCurveTo(side * 16 + sway, -10, side * 14 + sway, 5);
		ctx.stroke();
	}
	DrawSkull(ctx, 0, -27, 7);
}

function DrawVeinTree(ctx: Context, time: number, seed: number): void {
	const beat = Math.max(0, Math.sin(time * 0.003 + seed)) ** 6;
	FillEllipse(ctx, 0, 34, 34, 11, 'rgba(12,0,4,0.5)');
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	const branches = [
		[[0, 34], [-3, 8], [2, -18], [-4, -44]],
		[[-2, 6], [-20, -12], [-26, -34], [-40, -46]],
		[[1, -8], [20, -22], [24, -44], [38, -58]],
		[[-1, -24], [-14, -44], [-12, -66]],
		[[0, -30], [12, -48], [10, -70]],
		[[-26, -34], [-24, -52]], [[24, -44], [16, -58]],
		[[0, 30], [-16, 37]], [[0, 30], [17, 38]],
	];
	branches.forEach((branch, i) => StrokeLine(ctx, branch, i === 0 ? 13 : i < 3 ? 8 : 5, '#1d0a10'));
	branches.forEach((branch, i) => StrokeLine(ctx, branch, i < 3 ? 2.4 : 1.4, `rgba(214,38,46,${(0.4 + beat * 0.6).toFixed(3)})`));
	ctx.lineCap = 'butt';
	for (const [x, y] of [[-40, -44], [38, -56], [-12, -64], [10, -68], [-24, -50], [16, -56]]) {
		const size = 6 + beat * 1.6;
		FillShape(ctx, [[x - 2, y], [x, y - 5], [x + 2, y]], '#1d0a10');
		FillEllipse(ctx, x, y + size, size * 0.8, size, '#a5131f');
		FillEllipse(ctx, x - 1.6, y + size - 2, 1.6, 2.4, 'rgba(255,170,160,0.7)');
	}
	DrawGlow(ctx, 0, -20, 66, '214,30,40', 0.1 + beat * 0.2);
}

function DrawBoneFence(ctx: Context, time: number): void {
	FillEllipse(ctx, 0, 9, 32, 5, 'rgba(0,0,0,0.45)');
	for (const x of [-20, -7, 7, 20]) {
		FillShape(ctx, [[x - 3, 8], [x - 2.4, -10], [x, -17], [x + 2.4, -10], [x + 3, 8]], BONE_SHADE);
		FillShape(ctx, [[x - 2, 8], [x - 1.6, -10], [x, -15], [x + 0.6, 8]], BONE);
	}
	ctx.lineCap = 'round';
	StrokeLine(ctx, [[-27, -3], [27, -3]], 5, BONE_SHADE);
	StrokeLine(ctx, [[-27, -4], [27, -4]], 2.6, BONE);
	ctx.lineCap = 'butt';
	for (const x of [-27, 27]) DrawCandle(ctx, x, 6, 14, time);
}

function DrawSkullPile(ctx: Context, time: number, seed: number): void {
	FillEllipse(ctx, 0, 10, 24, 7, 'rgba(0,0,0,0.45)');
	FillEllipse(ctx, 0, 9, 21, 6, 'rgba(110,12,20,0.55)');
	for (const [x, y, size] of [[-12, 3, 7], [12, 4, 6.5], [0, 5, 7.5], [-5, -6, 6.5], [6, -6, 6]]) DrawSkull(ctx, x, y, size);
	DrawCandle(ctx, seed % 2 ? 17 : -18, 10, 12, time);
	DrawCandle(ctx, 1, -10, 9, time);
}

export const BLOOD_TEMPLE: ScenarioTheme = {
	fog: { edgeColor: '72,16,12', edgeAlpha: 0.87, clarityTint: '255,186,148', clarityAlpha: 0.062 },
	accent: '255,174,116',
	chime: { notes: [155.56, 220, 277.18], wave: 'triangle', filterHz: 1050 },
	particleColor: '#ff6a3c',
	DrawGround,
	props: {
		bone_mast: (ctx, obstacle, time) => DrawPillar(ctx, time + obstacle.x * 7),
		bone_throne: DrawThrone,
		blood_fountain: (ctx, _obstacle, time) => DrawFountain(ctx, time),
		mutant_tree: (ctx, obstacle, time) => DrawVeinTree(ctx, time, obstacle.y),
		dry_branch: (ctx, _obstacle, time) => DrawBoneFence(ctx, time),
		bush: (ctx, obstacle, time) => DrawSkullPile(ctx, time, obstacle.x + obstacle.y),
	},
};
