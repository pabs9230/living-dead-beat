import { BONE, Context, DrawGlow, FillEllipse, FillShape, StrokeLine } from '../draw_helpers';
import { DrawEyes, DrawLegs, DrawShadow, DrawSwing, EnemyPose, EnemySprite, GetStride } from './sprite';

const VENOM = '186,236,104';

function DrawSpitter(ctx: Context, pose: EnemyPose): void {
	const sway = Math.sin(pose.time * 0.004) * 2 + GetStride(pose) * 2;
	const lunge = pose.attackPulse * 8;
	DrawShadow(ctx, 15, 13);
	for (const [x, y] of [[-14, 14], [-8, 18], [8, 18], [14, 14]]) StrokeLine(ctx, [[0, 8], [x * 0.6, 9], [x + GetStride(pose) * 2, y]], 3, '#2c3f1e');
	StrokeLine(ctx, [[0, 11], [-5 + sway * 0.4, 0], [sway, -9]], 6, '#3f5c2a');
	StrokeLine(ctx, [[-4, 3], [-10, 0]], 1.8, '#d8c98c');
	StrokeLine(ctx, [[-2, -3], [4, -6]], 1.8, '#d8c98c');

	ctx.save();
	ctx.translate(sway + 2 + lunge, -12);
	for (const angle of [-2.5, -1.7, 1.7, 2.5]) {
		FillShape(ctx, [[0, 0], [Math.cos(angle - 0.3) * 11, Math.sin(angle - 0.3) * 11], [Math.cos(angle) * 16, Math.sin(angle) * 16], [Math.cos(angle + 0.3) * 11, Math.sin(angle + 0.3) * 11]], '#8a2f5c');
	}
	FillEllipse(ctx, 0, 0, 9, 8, '#5c7d38');
	const jaw = 2 + pose.attackPulse * 4;
	FillShape(ctx, [[1, 0], [14, -jaw], [14, jaw]], '#2a0f1c');
	for (const x of [6, 10]) {
		StrokeLine(ctx, [[x, -jaw * x / 14], [x + 1, -jaw * x / 14 + 2.4]], 1.4, BONE);
		StrokeLine(ctx, [[x, jaw * x / 14], [x + 1, jaw * x / 14 - 2.4]], 1.4, BONE);
	}
	DrawEyes(ctx, -1, -6, 4, 2, '#f4ff9a');
	ctx.restore();
}

function DrawDrowned(ctx: Context, pose: EnemyPose): void {
	const stride = GetStride(pose);
	const lunge = pose.attackPulse * 8;
	DrawShadow(ctx, 17, 13);
	DrawLegs(ctx, 9, 4, stride, 3.6, '#3a5650');
	ctx.save();
	ctx.translate(lunge * 0.5, 0);
	ctx.rotate(0.12 + stride * 0.05);
	FillEllipse(ctx, 0, 2, 10, 12, '#5a7f76');
	FillEllipse(ctx, 2, 5, 7.5, 7.5, '#7fa298');
	for (const x of [-8, -3, 5]) StrokeLine(ctx, [[x, -6], [x - 2, 3], [x + 1, 10 + (x % 2) * 2]], 2, '#2f4d28');
	StrokeLine(ctx, [[7, -3], [16 + lunge, -1 + stride * 2]], 3.4, '#6c9188');
	StrokeLine(ctx, [[6, 1], [14 + lunge, 5 - stride * 2]], 3.4, '#5a7f76');
	FillEllipse(ctx, 3, -13, 7.5, 7.5, '#86aba0');
	FillEllipse(ctx, 6, -9, 3, 1.6 + pose.attackPulse * 2.4, '#15231f');
	FillShape(ctx, [[-5, -11], [-4, -20], [4, -22], [10, -17], [3, -17], [-1, -7]], '#2f4d28');
	StrokeLine(ctx, [[-3, -13], [-6, -3]], 2.4, '#2f4d28');
	DrawEyes(ctx, 3, -15, 4.4, 2.2, '#d9fff2');
	ctx.restore();
	for (let i = 0; i < 3; i++) {
		const fall = (pose.time * 0.0012 + i / 3) % 1;
		FillEllipse(ctx, -7 + i * 6, 2 + fall * 14, 1.2, 1.9, `rgba(150,214,200,${(0.8 * (1 - fall)).toFixed(3)})`);
	}
}

function DrawHulk(ctx: Context, pose: EnemyPose): void {
	const stride = GetStride(pose);
	DrawShadow(ctx, 18, 19);
	DrawLegs(ctx, 8, 7, stride, 8, '#3b3322');
	FillEllipse(ctx, -1, -1, 16, 14, '#4a4029');
	for (const [x, y, rx, ry] of [[-9, -11, 9, 6], [3, -13, 10, 6], [11, -7, 7, 5], [-13, -2, 5, 7]]) FillEllipse(ctx, x, y, rx, ry, '#557a35');
	for (const [x, y] of [[-10, -14], [2, -16], [9, -10]]) FillEllipse(ctx, x, y, 4, 2.4, '#7ea44c');
	StrokeLine(ctx, [[-6, 1], [-2, 6], [-5, 11]], 1.4, '#2a2416');
	StrokeLine(ctx, [[4, 3], [2, 9]], 1.4, '#2a2416');
	for (const [x, y, size] of [[-7, -17, 3], [-3, -20, 2.2]]) {
		StrokeLine(ctx, [[x, y + 5], [x, y]], 1.6, '#d6cba8');
		FillEllipse(ctx, x, y, size, size * 0.6, '#c25a48');
	}
	FillEllipse(ctx, 9, -5, 6, 5, '#2a2416');
	DrawEyes(ctx, 8, -7, 4.4, 2.2, '#e9ff8c');

	const lift = pose.attackPulse;
	StrokeLine(ctx, [[-13, -4], [-19, 5], [-17, 13 - stride * 2]], 7, '#4a4029');
	StrokeLine(ctx, [[12, -3], [20 + lift * 3, 3 - lift * 12], [21 + lift * 7, 12 - lift * 8]], 8, '#574b30');
	FillEllipse(ctx, 21 + lift * 7, 13 - lift * 8, 6, 5.5, '#3b3322');
	DrawSwing(ctx, 18, 4, 22, lift, VENOM);
}

function DrawMother(ctx: Context, pose: EnemyPose): void {
	const breath = Math.sin(pose.time * 0.0026);
	DrawShadow(ctx, 27, 32);
	DrawGlow(ctx, 0, 6, 56, '120,200,70', 0.16 + pose.attackPulse * 0.14);
	for (let i = 0; i < 6; i++) {
		const side = i < 3 ? -1 : 1;
		const step = i % 3;
		const curl = Math.sin(pose.time * 0.004 + i * 1.3) * (pose.isMoving ? 5 : 2);
		StrokeLine(ctx, [[side * 8, 14], [side * (18 + step * 3), 10 + step * 6], [side * (27 + step * 3) + curl, 18 + step * 5]], 6 - step, '#33421f');
		StrokeLine(ctx, [[side * (18 + step * 3), 10 + step * 6], [side * (20 + step * 3), 5 + step * 6]], 1.8, '#d8c98c');
	}
	FillEllipse(ctx, 0, 9, 21 + breath, 17 + breath, '#3c4f26');
	FillEllipse(ctx, 0, 12, 15 + breath, 12 + breath, '#5b7434');
	for (const [x, y, size] of [[-9, 8, 5], [1, 14, 6], [10, 7, 4.6], [-3, 4, 3.6]]) {
		const glow = 0.55 + Math.sin(pose.time * 0.004 + x) * 0.25;
		FillEllipse(ctx, x, y, size, size, '#27351a');
		FillEllipse(ctx, x, y, size * 0.74, size * 0.74, `rgba(${VENOM},${glow.toFixed(3)})`);
	}

	const reach = pose.attackPulse * 11;
	FillShape(ctx, [[-8, 0], [-9, -13], [9, -13], [8, 0]], '#6f8a58');
	StrokeLine(ctx, [[-8, -11], [-17, -3], [-21, -13 + breath * 2]], 4, '#5d7748');
	StrokeLine(ctx, [[8, -11], [17 + reach * 0.5, -5], [22 + reach, -14 + reach * 0.6]], 4, '#6f8a58');
	for (const offset of [-4, 0, 4]) {
		StrokeLine(ctx, [[-21, -13 + breath * 2], [-24, -19 + offset + breath * 2]], 1.6, '#d8c98c');
		StrokeLine(ctx, [[22 + reach, -14 + reach * 0.6], [29 + reach, -16 + offset + reach * 0.6]], 1.6, '#d8c98c');
	}
	FillShape(ctx, [[-9, -17], [-13, -4], [-6, -8], [0, -3], [6, -8], [12, -4], [9, -18]], '#26331a');
	FillEllipse(ctx, 0, -20, 8.5, 9.5, '#8fa877');
	FillShape(ctx, [[-10, -15], [-10, -26], [0, -32], [10, -26], [10, -19], [4, -25], [-4, -25]], '#26331a');
	for (const [x, tipX, tipY] of [[-7, -14, -42], [0, 1, -45], [7, 15, -41]]) {
		StrokeLine(ctx, [[x, -28], [(x + tipX) / 2 + 2, -35], [tipX, tipY]], 2.6, '#4b3a22');
		FillEllipse(ctx, tipX, tipY, 2.6, 2.6, '#8a2f5c');
	}
	DrawEyes(ctx, -2, -21, 6, 2.8, '#f0ff8c');
	FillEllipse(ctx, 1.5, -14.5, 3, 1.4 + pose.attackPulse * 2.6, '#121a0c');
	DrawSwing(ctx, 20, 0, 28, pose.attackPulse, VENOM);
}

export const MIRE_ENEMIES = {
	thorn_spitter: { accent: VENOM, Draw: DrawSpitter },
	drowned_one: { accent: '140,226,206', Draw: DrawDrowned },
	moss_hulk: { accent: VENOM, Draw: DrawHulk },
	mire_mother: { accent: VENOM, Draw: DrawMother },
} satisfies Record<string, EnemySprite>;
