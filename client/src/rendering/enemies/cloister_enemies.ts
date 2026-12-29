import { Context, DrawGlow, FillEllipse, FillShape, StrokeLine } from '../draw_helpers';
import { DrawEyes, DrawLegs, DrawShadow, DrawSwing, EnemyPose, EnemySprite, GetStride } from './sprite';

const STATIC = '160,206,255';

function DrawSpark(ctx: Context, x: number, y: number, size: number, time: number): void {
	const step = Math.floor(time / 90);
	const Jump = (seed: number) => (((step * 31 + seed * 17) % 11) / 11 - 0.5) * size;
	StrokeLine(ctx, [[x - size, y + Jump(1)], [x - size * 0.3, y + Jump(2)], [x + size * 0.3, y + Jump(3)], [x + size, y + Jump(4)]], 1.2, `rgba(${STATIC},0.85)`);
}

function DrawWisp(ctx: Context, pose: EnemyPose): void {
	const float = Math.sin(pose.time * 0.004) * 3 - 4;
	const wave = Math.sin(pose.time * 0.006) * 3;
	DrawShadow(ctx, 17, 8);
	DrawGlow(ctx, 0, float - 5, 26, STATIC, 0.35 + pose.attackPulse * 0.25);
	FillShape(ctx, [[-7, float - 5], [7, float - 5], [6 + wave, float + 9], [2 + wave, float + 5], [wave, float + 14], [-3 + wave, float + 6], [-6 + wave, float + 10]], 'rgba(132,176,226,0.72)');
	FillEllipse(ctx, 0, float - 8, 7.5, 8, '#cfe3f8');
	DrawEyes(ctx, 0, float - 11, 4.6, 2, '#1b2a44');
	FillEllipse(ctx, 2.4, float - 4, 1.8 + pose.attackPulse, 2.2 + pose.attackPulse * 2.4, '#1b2a44');
	ctx.strokeStyle = 'rgba(214,236,255,0.6)';
	ctx.lineWidth = 1.3;
	ctx.beginPath();
	ctx.ellipse(0, float - 19, 6, 2, 0, 0, Math.PI * 2);
	ctx.stroke();
	DrawSpark(ctx, 0, float + 3, 10, pose.time);
}

function DrawNun(ctx: Context, pose: EnemyPose): void {
	const sway = GetStride(pose) * 1.5;
	DrawShadow(ctx, 16, 12);
	FillShape(ctx, [[-7, -6], [7, -6], [11 + sway, 16], [-11 + sway, 16]], '#1b2436');
	FillShape(ctx, [[-3, -6], [5, -6], [3, 5], [0, 7]], '#c9d9ea');
	const shards: [number[][], string][] = [
		[[[-9 + sway, 15], [-4, 3], [0 + sway, 15]], 'rgba(122,190,240,0.75)'],
		[[[0 + sway, 15], [3, 5], [9 + sway, 15]], 'rgba(196,132,236,0.62)'],
		[[[-6, 2], [-2, -5], [0, 6]], 'rgba(236,196,120,0.55)'],
	];
	for (const [points, color] of shards) FillShape(ctx, points, color);
	StrokeLine(ctx, [[-4, 3], [1, 9], [3, 5]], 1, 'rgba(232,246,255,0.8)');
	FillShape(ctx, [[-8, -4], [-7, -17], [0, -22], [8, -17], [8, -8], [5, -5]], '#121a29');
	FillEllipse(ctx, 2, -12, 5, 6, '#dce8f2');
	StrokeLine(ctx, [[3, -18], [1, -13], [5, -10], [3, -6]], 1.2, '#39506e');
	DrawEyes(ctx, 1, -13, 4, 1.8, '#4ea8ff');

	const reach = pose.attackPulse * 8;
	StrokeLine(ctx, [[5, -3], [12 + reach, 0]], 3, '#1b2436');
	FillShape(ctx, [[11 + reach, -3], [21 + reach, -1], [11 + reach, 3]], 'rgba(190,230,255,0.9)');
	for (let i = 0; i < 3; i++) {
		const angle = pose.time * 0.002 + i * 2.1;
		const x = Math.cos(angle) * 17;
		const y = -8 + Math.sin(angle) * 7;
		FillShape(ctx, [[x, y - 3], [x + 2, y], [x, y + 3], [x - 2, y]], 'rgba(176,220,255,0.8)');
	}
}

function DrawBell(ctx: Context, swing: number): void {
	ctx.save();
	ctx.rotate(swing);
	StrokeLine(ctx, [[0, -4], [0, 2]], 2, '#5b6676');
	FillShape(ctx, [[-4, 2], [4, 2], [7, 13], [9, 16], [-9, 16], [-7, 13]], '#a98a4a');
	FillShape(ctx, [[-3, 3], [-1, 3], [-3, 15], [-6, 15]], 'rgba(255,240,190,0.4)');
	FillEllipse(ctx, 0, 17, 2.4, 2.4, '#5d4920');
	ctx.restore();
}

function DrawWarden(ctx: Context, pose: EnemyPose): void {
	const stride = GetStride(pose);
	DrawShadow(ctx, 18, 17);
	DrawLegs(ctx, 9, 6, stride, 6, '#28303f');
	FillShape(ctx, [[-13, -7], [11, -9], [10, 12], [-11, 12]], '#46536a');
	FillShape(ctx, [[-11, -6], [-2, -7], [-4, 11], [-9, 11]], 'rgba(210,228,255,0.14)');
	for (const y of [-2, 5]) StrokeLine(ctx, [[-12, y], [10, y - 1]], 1.8, '#28303f');
	FillEllipse(ctx, -12, -6, 6.5, 6, '#5f6e88');
	FillEllipse(ctx, 11, -7, 6.5, 6, '#6d7d98');
	FillShape(ctx, [[-5, -9], [-6, -19], [-1, -23], [6, -21], [7, -9]], '#5f6e88');
	StrokeLine(ctx, [[0, -16], [7, -16]], 2.2, '#0d1420');
	DrawEyes(ctx, 2, -17, 3, 1.6, '#9ad4ff');

	ctx.save();
	ctx.translate(16 + pose.attackPulse * 6, -4 - pose.attackPulse * 8);
	StrokeLine(ctx, [[-9, 2], [0, -4]], 4, '#46536a');
	DrawBell(ctx, stride * 0.2 + pose.attackPulse * 0.9 + Math.sin(pose.time * 0.003) * 0.08);
	ctx.restore();
	for (let ring = 1; ring <= 2; ring++) DrawSwing(ctx, 14, 4, 14 * ring, pose.attackPulse, STATIC);
}

function DrawAbbess(ctx: Context, pose: EnemyPose): void {
	const float = Math.sin(pose.time * 0.003) * 3 - 3;
	const wave = Math.sin(pose.time * 0.004) * 4;
	DrawShadow(ctx, 27, 20);
	DrawGlow(ctx, 0, float - 8, 52, STATIC, 0.26 + pose.attackPulse * 0.2);

	ctx.save();
	ctx.translate(0, float - 20);
	ctx.rotate(pose.time * 0.0004);
	for (let i = 0; i < 9; i++) {
		ctx.rotate((Math.PI * 2) / 9);
		FillShape(ctx, [[-3, -17], [0, -30], [3, -17]], i % 3 === 0 ? 'rgba(196,132,236,0.75)' : 'rgba(130,190,240,0.7)');
	}
	ctx.restore();

	FillShape(ctx, [[-9, float - 10], [9, float - 10], [18 + wave, float + 25], [9 + wave, float + 19], [3 + wave, float + 28], [-6 + wave, float + 19], [-17 + wave, float + 25]], '#141c2d');
	FillShape(ctx, [[-3, float - 10], [5, float - 10], [7 + wave, float + 21], [-3 + wave, float + 21]], '#2b3c5a');
	StrokeLine(ctx, [[1, float - 8], [2 + wave * 0.6, float + 18]], 1.6, '#bcd9f4');
	StrokeLine(ctx, [[-4, float + 1], [6, float + 1]], 1.6, '#bcd9f4');

	const reach = pose.attackPulse * 12;
	for (const side of [-1, 1]) {
		const handX = side * (17 + (side > 0 ? reach : 0));
		StrokeLine(ctx, [[side * 8, float - 7], [side * 14, float + 2], [handX, float - 5]], 4, '#1f2b42');
		StrokeLine(ctx, [[handX, float - 5], [handX + 5, float - 9]], 1.6, '#dce8f2');
		StrokeLine(ctx, [[handX, float - 5], [handX + 6, float - 4]], 1.6, '#dce8f2');
	}

	FillShape(ctx, [[-11, float - 6], [-10, float - 25], [0, float - 34], [10, float - 25], [11, float - 6]], '#0f1624');
	FillEllipse(ctx, 1, float - 18, 7, 9, '#dfeaf4');
	FillEllipse(ctx, 2, float - 18, 4.6, 6.6, '#05080f');
	DrawSpark(ctx, 2, float - 18, 4.5, pose.time);
	DrawSpark(ctx, 0, float + 10, 15, pose.time + 400);
	DrawSwing(ctx, 18, float, 26, pose.attackPulse, STATIC);
}

export const CLOISTER_ENEMIES = {
	choir_wisp: { accent: STATIC, Draw: DrawWisp },
	shattered_nun: { accent: '196,226,255', Draw: DrawNun },
	bell_warden: { accent: '232,206,140', Draw: DrawWarden },
	hollow_abbess: { accent: STATIC, Draw: DrawAbbess },
} satisfies Record<string, EnemySprite>;
