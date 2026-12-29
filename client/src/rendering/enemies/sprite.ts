import { Context, FillEllipse, StrokeLine } from '../draw_helpers';

export type EnemyPose = {
	time: number;
	isMoving: boolean;
	// Rises to 1 in the middle of a basic attack
	attackPulse: number;
};

export type EnemySprite = {
	accent: string;
	// Drawn around the feet of the enemy, looking right
	Draw(ctx: Context, pose: EnemyPose): void;
};

export const GetStride = (pose: EnemyPose) => (pose.isMoving ? Math.sin(pose.time * 0.016) : 0);

export function DrawShadow(ctx: Context, y: number, width: number): void {
	FillEllipse(ctx, 0, y, width, width * 0.3, 'rgba(0,0,0,0.36)');
}

export function DrawEyes(ctx: Context, x: number, y: number, gap: number, size: number, color: string): void {
	ctx.fillStyle = color;
	ctx.fillRect(x - size / 2, y, size, size);
	ctx.fillRect(x + gap - size / 2, y, size, size);
}

export function DrawSwing(ctx: Context, x: number, y: number, radius: number, pulse: number, color: string): void {
	if (pulse <= 0) return;
	ctx.strokeStyle = `rgba(${color},${(pulse * 0.85).toFixed(3)})`;
	ctx.lineWidth = 2.4;
	ctx.beginPath();
	ctx.arc(x, y, radius * (0.7 + pulse * 0.4), -1.1, 0.95);
	ctx.stroke();
}

export function DrawLegs(ctx: Context, y: number, spread: number, stride: number, width: number, color: string): void {
	StrokeLine(ctx, [[-spread, y], [-spread - stride * 3, y + 8]], width, color);
	StrokeLine(ctx, [[spread, y], [spread + stride * 3, y + 8]], width, color);
}
