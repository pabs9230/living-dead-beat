import { BONE, Context, DrawGlow, FillEllipse, FillShape, StrokeLine } from '../draw_helpers';
import { DrawEyes, DrawLegs, DrawShadow, DrawSwing, EnemyPose, EnemySprite, GetStride } from './sprite';

const BLOOD = '226,44,52';

function DrawAcolyte(ctx: Context, pose: EnemyPose): void {
	const sway = GetStride(pose) * 1.6;
	DrawShadow(ctx, 16, 12);
	FillShape(ctx, [[-7, -6], [7, -6], [11 + sway, 15], [4, 13], [sway, 16], [-5, 13], [-11 + sway, 15]], '#5c0f1b');
	FillShape(ctx, [[-2, -5], [3, -5], [4 + sway, 14], [-2 + sway, 14]], '#8d1a29');
	StrokeLine(ctx, [[-7, 3], [7, 3]], 1.6, '#cf9a58');
	FillShape(ctx, [[-8, -5], [-7, -16], [0, -24], [8, -15], [8, -5]], '#74121f');
	FillEllipse(ctx, 2, -11, 5, 6, '#15060a');
	DrawEyes(ctx, 1, -13, 4, 2, '#ff6a5c');

	const reach = pose.attackPulse * 9;
	const orbY = -1 + Math.sin(pose.time * 0.005) * 1.5;
	StrokeLine(ctx, [[5, -2], [13 + reach, orbY + 2]], 3, '#5c0f1b');
	DrawGlow(ctx, 15 + reach, orbY, 13, BLOOD, 0.5);
	FillEllipse(ctx, 15 + reach, orbY, 3.6 + pose.attackPulse * 2, 3.6 + pose.attackPulse * 2, '#d3202c');
}

function DrawLeech(ctx: Context, pose: EnemyPose): void {
	const breath = Math.sin(pose.time * 0.004) * 1.2;
	const crawl = GetStride(pose);
	const lunge = pose.attackPulse * 9;
	DrawShadow(ctx, 14, 17);
	FillEllipse(ctx, -13 + crawl * 2, 9, 6, 4.5, '#4c0e1c');
	FillEllipse(ctx, -7 + crawl, 5, 9, 8 + breath * 0.4, '#631326');
	FillEllipse(ctx, 0, 1, 13 + breath, 12.5 + breath, '#7d1a2e');
	FillEllipse(ctx, 1, 4, 9 + breath, 8 + breath, 'rgba(224,62,70,0.55)');
	FillEllipse(ctx, -4, -5, 4, 2.6, 'rgba(255,176,170,0.4)');
	for (const y of [-7, -1, 5]) StrokeLine(ctx, [[-10, y], [-4, y + 2], [3, y + 1]], 1, 'rgba(60,6,16,0.6)');

	FillEllipse(ctx, 11 + lunge, -3, 7.5, 7, '#5a1022');
	FillEllipse(ctx, 14 + lunge, -3, 4.5 + pose.attackPulse, 5, '#1c0409');
	for (let i = 0; i < 6; i++) {
		const angle = (i * Math.PI) / 3;
		const x = 14 + lunge + Math.cos(angle) * 4;
		const y = -3 + Math.sin(angle) * 4.4;
		StrokeLine(ctx, [[x, y], [14 + lunge + Math.cos(angle) * 2, -3 + Math.sin(angle) * 2]], 1.5, BONE);
	}
	DrawEyes(ctx, 7 + lunge, -10, 4, 1.8, '#ffb46a');
}

function DrawTemplar(ctx: Context, pose: EnemyPose): void {
	const stride = GetStride(pose);
	DrawShadow(ctx, 18, 16);
	DrawLegs(ctx, 9, 5, stride, 5, '#3a3036');
	FillShape(ctx, [[-10, -8], [11, -8], [9, 11], [-8, 11]], '#8f2a30');
	for (const y of [-4, 0, 4]) StrokeLine(ctx, [[-7, y], [0, y + 2], [8, y]], 1.3, 'rgba(255,170,150,0.5)');
	FillShape(ctx, [[-4, -8], [6, -8], [4, 13], [-2, 13]], '#d8cbb4');
	StrokeLine(ctx, [[1, -5], [1, 8]], 2, '#8c121c');
	StrokeLine(ctx, [[-2, -1], [4, -1]], 2, '#8c121c');
	FillEllipse(ctx, -10, -6, 5.5, 5, '#5b5058');
	FillEllipse(ctx, 11, -6, 5.5, 5, '#6d6069');
	FillShape(ctx, [[-6, -9], [-6, -20], [0, -24], [7, -20], [7, -9]], '#6d6069');
	StrokeLine(ctx, [[-1, -16], [7, -16]], 2.4, '#1a0a0d');
	StrokeLine(ctx, [[3, -19], [3, -10]], 1.4, '#1a0a0d');
	DrawEyes(ctx, 2, -17, 3, 1.6, '#ff5a4c');

	ctx.save();
	ctx.translate(12, -2);
	ctx.rotate(-0.5 + pose.attackPulse * 1.7);
	StrokeLine(ctx, [[0, 7], [0, -5]], 3, '#3a2420');
	StrokeLine(ctx, [[-5, -5], [5, -5]], 3, '#cf9a58');
	FillShape(ctx, [[-3.4, -6], [-2.4, -27], [0, -32], [2.4, -27], [3.4, -6]], '#a7a0a8');
	StrokeLine(ctx, [[0, -8], [0, -28]], 1.6, '#a11823');
	ctx.restore();
	DrawSwing(ctx, 13, 0, 22, pose.attackPulse, '255,120,104');
}

export const BLOOD_TEMPLE_ENEMIES = {
	blood_acolyte: { accent: '236,60,64', Draw: DrawAcolyte },
	bloated_leech: { accent: '236,60,64', Draw: DrawLeech },
	flayed_templar: { accent: '255,120,104', Draw: DrawTemplar },
} satisfies Record<string, EnemySprite>;
