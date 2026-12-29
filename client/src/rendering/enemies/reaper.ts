import { BONE, Context, DrawGlow, DrawSkull, FillEllipse, FillShape, StrokeLine } from '../draw_helpers';
import { DrawShadow, DrawSwing, EnemyPose, EnemySprite } from './sprite';

const SOUL = '176,130,236';

function DrawReaper(ctx: Context, pose: EnemyPose): void {
	const float = Math.sin(pose.time * 0.003) * 2;
	const wave = Math.sin(pose.time * 0.005) * 4;
	DrawShadow(ctx, 27, 21);
	DrawGlow(ctx, 0, float, 48, SOUL, 0.2 + pose.attackPulse * 0.2);
	FillShape(ctx, [[-13, float - 12], [12, float - 12], [19 + wave, float + 26], [11 + wave, float + 18], [5 + wave, float + 29], [-3 + wave, float + 19], [-10 + wave, float + 28], [-19 + wave, float + 22]], '#17101f');
	FillShape(ctx, [[-4, float - 10], [6, float - 10], [8 + wave, float + 18], [-4 + wave, float + 18]], '#2a1c38');
	for (const y of [-6, -1, 4]) StrokeLine(ctx, [[-4, float + y], [1, float + y + 2], [6, float + y]], 1.8, BONE);
	FillShape(ctx, [[-13, float - 8], [-12, float - 26], [0, float - 37], [12, float - 25], [13, float - 8], [0, float - 3]], '#211730');
	FillEllipse(ctx, 2, float - 19, 8.5, 10, '#08050c');
	DrawSkull(ctx, 3, float - 20, 7);
	FillEllipse(ctx, 0.2, float - 19.6, 1.3, 1.3, `rgb(${SOUL})`);
	FillEllipse(ctx, 5.8, float - 19.6, 1.3, 1.3, `rgb(${SOUL})`);

	ctx.save();
	ctx.translate(15, float - 3);
	ctx.rotate(-0.35 + pose.attackPulse * 1.5);
	StrokeLine(ctx, [[0, 28], [0, -34]], 3, '#5b4330');
	FillShape(ctx, [[-2, -34], [14, -36], [27, -26], [32, -12], [22, -23], [10, -28], [-2, -28]], '#b9b4c6');
	StrokeLine(ctx, [[14, -35], [27, -25], [32, -12]], 1.4, `rgba(${SOUL},0.9)`);
	ctx.restore();
	StrokeLine(ctx, [[8, float - 7], [15, float - 1]], 4, '#17101f');
	StrokeLine(ctx, [[-8, float - 7], [4, float + 6], [14, float + 6]], 4, '#17101f');
	DrawSwing(ctx, 16, float, 34, pose.attackPulse, SOUL);
}

export const REAPER: EnemySprite = { accent: SOUL, Draw: DrawReaper };
