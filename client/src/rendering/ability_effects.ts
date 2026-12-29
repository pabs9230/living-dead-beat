import { HiddenPath } from '../../../shared/src/ascension';
import { AbilityEffect } from '../../../shared/src/types';

export interface ActiveAbilityEffect {
	effect: AbilityEffect;
	startedAtMs: number;
}

type Theme = { core: string; edge: string };

const THEMES: Record<HiddenPath, Theme> = {
	stone: { core: '214,196,160', edge: '122,104,78' },
	sand: { core: '240,206,128', edge: '184,138,60' },
	sun: { core: '255,232,140', edge: '255,140,40' },
	claw: { core: '255,236,226', edge: '236,72,72' },
	shadow: { core: '176,130,236', edge: '58,24,98' },
	blood: { core: '255,86,96', edge: '132,8,26' },
	venom: { core: '182,240,92', edge: '66,134,30' },
	gorgon: { core: '206,222,212', edge: '104,134,122' },
	serpent: { core: '126,240,122', edge: '32,112,52' },
	echo: { core: '222,190,255', edge: '134,84,214' },
	swarm: { core: '214,96,130', edge: '62,14,36' },
};

const Paint = (color: string, alpha: number) => `rgba(${color},${Math.max(0, alpha).toFixed(3)})`;

function DrawRing(ctx: CanvasRenderingContext2D, radius: number, width: number, color: string): void {
	ctx.strokeStyle = color;
	ctx.lineWidth = width;
	ctx.beginPath();
	ctx.arc(0, 0, Math.max(0.1, radius), 0, Math.PI * 2);
	ctx.stroke();
}

function DrawCircle(ctx: CanvasRenderingContext2D, radius: number, progress: number, theme: Theme): void {
	const fade = 1 - progress;
	const reach = radius * (0.45 + 0.55 * Math.sqrt(progress));
	ctx.fillStyle = Paint(theme.edge, 0.42 * fade);
	ctx.beginPath();
	ctx.arc(0, 0, reach, 0, Math.PI * 2);
	ctx.fill();
	DrawRing(ctx, reach, 2 + 6 * fade, Paint(theme.core, 0.95 * fade));
	ctx.strokeStyle = Paint(theme.core, 0.7 * fade);
	ctx.lineWidth = 3;
	for (let i = 0; i < 8; i++) {
		const angle = i * Math.PI / 4 + 0.3;
		ctx.beginPath();
		ctx.moveTo(Math.cos(angle) * reach * 0.55, Math.sin(angle) * reach * 0.55);
		ctx.lineTo(Math.cos(angle) * reach * 0.9, Math.sin(angle) * reach * 0.9);
		ctx.stroke();
	}
}

function DrawZone(ctx: CanvasRenderingContext2D, radius: number, progress: number, time: number, theme: Theme): void {
	const fade = Math.min(1, progress * 10, (1 - progress) * 6);
	ctx.fillStyle = Paint(theme.edge, 0.28 * fade);
	ctx.beginPath();
	ctx.arc(0, 0, radius, 0, Math.PI * 2);
	ctx.fill();
	DrawRing(ctx, radius, 2, Paint(theme.core, 0.7 * fade));
	ctx.fillStyle = Paint(theme.core, 0.85 * fade);
	for (let i = 0; i < 12; i++) {
		const angle = time * (0.0018 + (i % 3) * 0.0006) + i * 2.4;
		const orbit = radius * (0.3 + (i % 4) * 0.21);
		ctx.beginPath();
		ctx.arc(Math.cos(angle) * orbit, Math.sin(angle) * orbit, 2.5 + (i % 3), 0, Math.PI * 2);
		ctx.fill();
	}
}

function DrawCone(ctx: CanvasRenderingContext2D, length: number, arcDegrees: number, progress: number, theme: Theme): void {
	const fade = 1 - progress;
	const halfArc = arcDegrees * Math.PI / 360;
	ctx.fillStyle = Paint(theme.edge, 0.4 * fade);
	ctx.beginPath();
	ctx.moveTo(0, 0);
	ctx.arc(0, 0, length, -halfArc, halfArc);
	ctx.closePath();
	ctx.fill();
	ctx.strokeStyle = Paint(theme.core, 0.95 * fade);
	for (let wave = 0; wave < 3; wave++) {
		ctx.lineWidth = 5 - wave;
		ctx.beginPath();
		ctx.arc(0, 0, length * Math.min(1, 0.3 + progress * 0.9) * (1 - wave * 0.2), -halfArc, halfArc);
		ctx.stroke();
	}
}

function DrawLine(ctx: CanvasRenderingContext2D, length: number, width: number, progress: number, theme: Theme): void {
	const fade = 1 - progress;
	const reach = length * Math.min(1, 0.35 + progress * 2.2);
	ctx.lineCap = 'round';
	for (const [scale, color, alpha] of [[1, theme.edge, 0.45], [0.45, theme.core, 0.85]] as const) {
		ctx.strokeStyle = Paint(color, alpha * fade);
		ctx.lineWidth = Math.max(2, width * scale);
		ctx.beginPath();
		ctx.moveTo(14, 0);
		ctx.lineTo(Math.max(15, reach), 0);
		ctx.stroke();
	}
}

function DrawBolt(ctx: CanvasRenderingContext2D, effect: AbilityEffect, progress: number, time: number, theme: Theme): void {
	const dx = (effect.targetX ?? effect.x) - effect.x;
	const dy = (effect.targetY ?? effect.y) - effect.y;
	ctx.translate(dx * progress, dy * progress - Math.sin(progress * Math.PI) * 14);
	ctx.rotate(Math.atan2(dy, dx));
	ctx.fillStyle = Paint(theme.edge, 0.6);
	ctx.beginPath();
	ctx.ellipse(-12, 0, 18, 4, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = Paint(theme.core, 1);
	if (effect.theme === 'swarm') {
		const flap = Math.sin(time * 0.04) * 7;
		ctx.beginPath();
		ctx.moveTo(6, 0);
		ctx.lineTo(-6, -9 - flap);
		ctx.lineTo(-3, 0);
		ctx.lineTo(-6, 9 + flap);
		ctx.closePath();
		ctx.fill();
		return;
	}
	ctx.beginPath();
	ctx.ellipse(0, 0, 8, 5, 0, 0, Math.PI * 2);
	ctx.fill();
}

export function DrawAbilityEffect(
	ctx: CanvasRenderingContext2D, effect: AbilityEffect, position: { x: number; y: number }, progress: number, time: number,
): void {
	const theme = THEMES[effect.theme];
	ctx.save();
	ctx.translate(position.x, position.y);
	if (effect.shape === 'bolt') {
		DrawBolt(ctx, effect, progress, time, theme);
	} else {
		ctx.rotate(effect.angle ?? 0);
		if (effect.shape === 'circle') DrawCircle(ctx, effect.radius ?? 0, progress, theme);
		else if (effect.shape === 'zone') DrawZone(ctx, effect.radius ?? 0, progress, time, theme);
		else if (effect.shape === 'cone') DrawCone(ctx, effect.length ?? 0, effect.arc ?? 0, progress, theme);
		else DrawLine(ctx, effect.length ?? 0, effect.width ?? 0, progress, theme);
	}
	ctx.restore();
}
