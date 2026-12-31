import type { AbilitySlot } from '../../../shared/src/combat';
import type { Player } from '../../../shared/src/types';
import { CreateButton, CreateElement } from './elements';

type ControlMode = 'keyboard' | 'touch';
type Step = { id: 'move' | AbilitySlot } & Record<ControlMode, string>;

const STEPS: Step[] = [
	{ id: 'move', keyboard: 'Move with WASD or the arrow keys', touch: 'Drag on the left side to move' },
	{ id: 'basic', keyboard: 'Left click to attack', touch: 'Tap the right side to attack, or hold to keep attacking' },
	{ id: 'dodge', keyboard: 'Press Space to dash', touch: 'Swipe on the right side to dash' },
	{ id: 'hidden', keyboard: 'Right click to use your hidden ability', touch: 'Tap Hidden, or drag it to aim' },
	{ id: 'special', keyboard: 'Press Q to use your special', touch: 'Tap Special, or drag it to aim' },
	{ id: 'ultimate', keyboard: 'Press E to use your ultimate', touch: 'Tap Ultimate, or drag it to aim' },
];
// The bat channels its ultimate instead of casting it once.
const BAT_ULTIMATE: Record<ControlMode, string> = { keyboard: 'Hold E to use your ultimate', touch: 'Hold Ultimate' };
const MOVE_DISTANCE = 80;
const FAREWELL_MS = 1800;

// Each step ends when the server confirms the action, not when a key is pressed.
export class Tutorial {
	private readonly root = CreateElement('section', 'tutorial');
	private readonly progress = CreateElement('span', 'tutorial-progress');
	private readonly text = CreateElement('p', 'tutorial-text');
	private mode: ControlMode = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
	private stepIndex = 0;
	private stepStart: Player | null = null;
	private player: Player | null = null;

	constructor(private readonly parent: HTMLElement, private readonly onFinish: () => void) {
		this.root.setAttribute('aria-label', 'Tutorial');
		this.text.setAttribute('role', 'status');
		this.root.append(this.progress, this.text, CreateButton('lobby-button', 'Skip', onFinish));
		parent.append(this.root);
		for (const type of ['pointerdown', 'pointermove'] as const) {
			window.addEventListener(type, (e) => this.SetMode(e.pointerType === 'mouse' ? 'keyboard' : 'touch'), true);
		}
		window.addEventListener('keydown', (e) => {
			if (!(e.target instanceof HTMLInputElement)) this.SetMode('keyboard');
		}, true);
		this.ShowStep(0);
	}

	Update(player: Player): void {
		this.player = player;
		if (this.stepIndex >= STEPS.length) return;
		this.stepStart ??= player;
		if (this.IsStepDone(STEPS[this.stepIndex], player, this.stepStart)) this.ShowStep(this.stepIndex + 1);
	}

	private IsStepDone({ id }: Step, player: Player, start: Player): boolean {
		if (id === 'move') return Math.hypot(player.x - start.x, player.y - start.y) >= MOVE_DISTANCE;
		const cooldown = player.activeCooldowns[id];
		return cooldown !== null && cooldown.expiresAtMs !== start.activeCooldowns[id]?.expiresAtMs;
	}

	private ShowStep(index: number): void {
		this.stepIndex = index;
		this.stepStart = this.player;
		this.parent.dataset.tutorial = STEPS[index]?.id ?? 'done';
		this.Render();
		if (index >= STEPS.length) window.setTimeout(this.onFinish, FAREWELL_MS);
	}

	private SetMode(mode: ControlMode): void {
		if (mode === this.mode) return;
		this.mode = mode;
		this.Render();
	}

	private Render(): void {
		const step = STEPS[this.stepIndex];
		this.progress.textContent = step ? `${this.stepIndex + 1}/${STEPS.length}` : '';
		const texts = step?.id === 'ultimate' && this.player?.design === 'bat' ? BAT_ULTIMATE : step;
		this.text.textContent = texts?.[this.mode] ?? 'You are ready for Nihilia!';
	}
}
