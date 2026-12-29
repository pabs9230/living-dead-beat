export type Context = CanvasRenderingContext2D;
export type View = { x: number; y: number; width: number; height: number };

export const BONE = '#cfc0a6';
export const BONE_SHADE = '#8a7a66';

function Hash(x: number, y: number): number {
	const value = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
	return (Math.imul(value ^ (value >>> 13), 1274126177) >>> 8) & 0xffff;
}

export function FillEllipse(ctx: Context, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient): void {
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
	ctx.fill();
}

export function FillShape(ctx: Context, points: number[][], color: string): void {
	ctx.fillStyle = color;
	ctx.beginPath();
	for (const [x, y] of points) ctx.lineTo(x, y);
	ctx.closePath();
	ctx.fill();
}

export function StrokeLine(ctx: Context, points: number[][], width: number, color: string): void {
	ctx.strokeStyle = color;
	ctx.lineWidth = width;
	ctx.beginPath();
	for (const [x, y] of points) ctx.lineTo(x, y);
	ctx.stroke();
}

export function DrawGlow(ctx: Context, x: number, y: number, radius: number, color: string, alpha: number): void {
	const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
	glow.addColorStop(0, `rgba(${color},${alpha.toFixed(3)})`);
	glow.addColorStop(1, `rgba(${color},0)`);
	ctx.save();
	ctx.globalCompositeOperation = 'lighter';
	ctx.fillStyle = glow;
	ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
	ctx.restore();
}

export function ForEachCell(view: View, size: number, visit: (x: number, y: number, hash: number) => void): void {
	for (let row = Math.floor(view.y / size); row * size < view.y + view.height; row++) {
		for (let column = Math.floor(view.x / size); column * size < view.x + view.width; column++) {
			visit(column * size, row * size, Hash(column, row));
		}
	}
}

export function DrawSkull(ctx: Context, x: number, y: number, size: number): void {
	FillEllipse(ctx, x, y, size, size * 0.9, BONE);
	ctx.fillStyle = BONE;
	ctx.fillRect(x - size * 0.5, y + size * 0.5, size, size * 0.6);
	FillEllipse(ctx, x - size * 0.4, y + size * 0.05, size * 0.24, size * 0.28, '#1a0c0e');
	FillEllipse(ctx, x + size * 0.4, y + size * 0.05, size * 0.24, size * 0.28, '#1a0c0e');
	ctx.fillStyle = '#1a0c0e';
	ctx.fillRect(x - size * 0.08, y + size * 0.42, size * 0.16, size * 0.24);
}
