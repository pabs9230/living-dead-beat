import type { GameState, Player } from '../../../shared/src/types';
import { SCENARIO_THEMES } from '../rendering/scenarios';
import { Ambience } from './Ambience';
import { Mixer } from './Mixer';
import { BASIC_ATTACK_SOUNDS, HIDDEN_ABILITY_SOUNDS, type SoundId } from './sounds';

type Point = { x: number; y: number };

const HEARING_DISTANCE = 900;
const PAN_DISTANCE = 700;
const CHIME_GAIN = 0.12;

// Compares each server snapshot with the last one and plays what changed.
export class GameSounds {
	private readonly mixer: Mixer | null;
	private ambience: Ambience | null = null;
	private previous: GameState | null = null;
	private listener: Point = { x: 0, y: 0 };
	private countdownSeconds: number | null = null;

	constructor(private readonly playerId: string) {
		const context = CreateContext();
		this.mixer = context && new Mixer(context);
		if (!context) return;
		// Browsers keep the sound off until the player touches the page.
		const Wake = () => {
			if (!document.hidden && context.state !== 'running') void context.resume().catch(() => undefined);
		};
		Wake();
		for (const type of ['pointerup', 'keydown', 'click']) window.addEventListener(type, Wake, true);
		document.addEventListener('visibilitychange', () => {
			if (document.hidden) void context.suspend().catch(() => undefined);
			else Wake();
		});
	}

	get IsMuted(): boolean {
		return this.mixer?.IsMuted ?? true;
	}

	SetMuted(isMuted: boolean): void {
		this.mixer?.SetMuted(isMuted);
	}

	Play(id: SoundId): void {
		this.mixer?.Play(id);
	}

	UpdateCountdown(remainingMs: number | null): void {
		const seconds = remainingMs === null ? null : Math.ceil(remainingMs / 1000);
		if (seconds !== null && seconds !== this.countdownSeconds) this.Play('countdown');
		this.countdownSeconds = seconds;
	}

	Update(state: GameState): void {
		const previous = this.previous;
		this.previous = state;
		this.listener = state.players[this.playerId] ?? this.listener;
		if (!previous || previous.session?.mapName !== state.session?.mapName) {
			this.EnterMap(state);
			return;
		}
		this.UpdateSession(previous, state);
		for (const player of Object.values(state.players)) {
			const before = previous.players[player.id];
			if (before) this.UpdatePlayer(before, player);
		}
		this.UpdateEnemies(previous, state);
		this.UpdateEffects(previous, state);
	}

	private EnterMap({ session }: GameState): void {
		if (!this.mixer || !session) return;
		this.ambience?.Stop();
		this.ambience = new Ambience(this.mixer, session.mapId);
		const { notes, wave, filterHz } = SCENARIO_THEMES[session.mapId].chime;
		this.mixer.PlayLayers(notes.map((from, index) => ({ wave, from, cutoff: filterHz, gain: CHIME_GAIN, ms: 420 + index * 50, delay: index * 80, attack: 40 })));
	}

	private UpdateSession({ session: before }: GameState, { session: now }: GameState): void {
		const wasBreak = before?.ascensionRemainingMs != null;
		const isBreak = now?.ascensionRemainingMs != null;
		if (isBreak && !wasBreak) this.Play('wave_cleared');
		if (wasBreak && !isBreak) this.Play(now?.bossPhase ? 'boss' : 'horde');
	}

	private UpdatePlayer(before: Player, now: Player): void {
		if (now.isDead !== before.isDead) {
			this.PlayAt(now.isDead ? 'death' : 'revive', now);
			return;
		}
		const cast = now.castState;
		if (cast && cast.startedAtMs !== before.castState?.startedAtMs) this.PlayCast(now, cast.slot);
		if (now.id !== this.playerId) return;
		if (now.health < before.health) this.Play('hurt');
		if (now.health > before.health && now.maxHealth === before.maxHealth) this.Play('heal');
		if (now.pendingPicks < before.pendingPicks) this.Play('card');
	}

	private PlayCast(player: Player, slot: NonNullable<Player['castState']>['slot']): void {
		// Hidden abilities sound when their effect appears.
		if (slot === 'hidden') return;
		if (slot === 'basic') this.PlayAt(BASIC_ATTACK_SOUNDS[player.design], player);
		else this.PlayAt(slot === 'dodge' ? 'dash' : slot, player);
	}

	private UpdateEnemies(previous: GameState, state: GameState): void {
		for (const before of Object.values(previous.enemies)) {
			const now = state.enemies[before.id];
			if (now) {
				if (now.health < before.health) this.PlayAt('enemy_hit', now);
				continue;
			}
			// Enemies also leave the snapshot when they walk out of sight.
			const distance = Math.hypot(before.x - this.listener.x, before.y - this.listener.y);
			if (distance < state.visibilityRadius * 0.85) this.PlayAt(before.isBoss ? 'boss_death' : 'enemy_death', before);
		}
	}

	private UpdateEffects(previous: GameState, state: GameState): void {
		for (const effect of FindNew(previous.abilityEffects, state.abilityEffects)) this.PlayAt(HIDDEN_ABILITY_SOUNDS[effect.theme], effect);
		for (const telegraph of FindNew(previous.telegraphs, state.telegraphs)) this.PlayAt('warning', telegraph);
		for (const effect of FindNew(previous.enemyEffects, state.enemyEffects)) this.PlayAt('enemy_strike', effect);
	}

	private PlayAt(id: SoundId, { x, y }: Point): void {
		const distance = Math.hypot(x - this.listener.x, y - this.listener.y);
		this.mixer?.Play(id, {
			volume: Math.max(0, 1 - distance / HEARING_DISTANCE),
			pan: Math.max(-0.8, Math.min(0.8, (x - this.listener.x) / PAN_DISTANCE)),
		});
	}
}

function FindNew<T extends { id: string }>(before: T[] = [], now: T[] = []): T[] {
	const known = new Set(before.map(({ id }) => id));
	return now.filter(({ id }) => !known.has(id));
}

function CreateContext(): AudioContext | null {
	const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	return Context ? new Context() : null;
}
