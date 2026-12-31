import type { HiddenPath } from '../../../shared/src/ascension';
import type { CreepDesign } from '../../../shared/src/creeps';

type LayerTiming = { gain: number; ms: number; delay?: number; attack?: number };
export type ToneLayer = LayerTiming & { wave: OscillatorType; from: number; to?: number; cutoff?: number; vibrato?: number };
export type NoiseLayer = LayerTiming & { filter: BiquadFilterType; from: number; to?: number; q?: number };
export type SoundLayer = ToneLayer | NoiseLayer;

// Frequencies are in Hz. `from` slides to `to` during the sound.
export const SOUNDS = {
	// Creeps
	claw: [
		{ filter: 'bandpass', from: 2600, to: 900, q: 1.4, gain: 2.23, ms: 110 },
		{ filter: 'highpass', from: 4200, gain: 0.71, ms: 50, delay: 45 },
	],
	bite: [
		{ filter: 'bandpass', from: 1500, to: 500, q: 2, gain: 3.57, ms: 90 },
		{ wave: 'square', from: 900, to: 260, cutoff: 1800, gain: 0.71, ms: 70 },
	],
	bash: [
		{ wave: 'sine', from: 170, to: 60, gain: 0.62, ms: 150 },
		{ filter: 'lowpass', from: 900, to: 200, gain: 0.45, ms: 110 },
	],
	lash: [
		{ filter: 'bandpass', from: 900, to: 3400, q: 3, gain: 1.26, ms: 120 },
		{ filter: 'highpass', from: 5200, gain: 0.44, ms: 90, delay: 70 },
	],
	dash: [{ filter: 'bandpass', from: 400, to: 2200, q: 0.9, gain: 1.1, ms: 230, attack: 60 }],
	special: [
		{ wave: 'sawtooth', from: 130, to: 420, cutoff: 1200, gain: 0.45, ms: 260, attack: 30 },
		{ filter: 'bandpass', from: 700, to: 2600, q: 1.2, gain: 0.78, ms: 260, attack: 40 },
	],
	ultimate: [
		{ wave: 'sine', from: 95, to: 38, gain: 0.5, ms: 800 },
		{ wave: 'sawtooth', from: 220, to: 110, cutoff: 900, gain: 0.14, ms: 700, attack: 40 },
		{ filter: 'lowpass', from: 2400, to: 160, gain: 0.32, ms: 750 },
	],

	// Hidden abilities
	earth: [
		{ wave: 'sine', from: 120, to: 45, gain: 0.53, ms: 260 },
		{ filter: 'lowpass', from: 1400, to: 220, gain: 0.45, ms: 300 },
	],
	fire: [
		{ filter: 'bandpass', from: 500, to: 1900, q: 0.7, gain: 1, ms: 380, attack: 50 },
		{ wave: 'triangle', from: 520, to: 1040, gain: 0.24, ms: 260 },
	],
	slash: [
		{ filter: 'bandpass', from: 3800, to: 1100, q: 2, gain: 2.23, ms: 170 },
		{ wave: 'triangle', from: 1500, to: 700, gain: 0.36, ms: 120 },
	],
	ooze: [
		{ wave: 'sine', from: 320, to: 110, vibrato: 22, gain: 0.44, ms: 260 },
		{ filter: 'bandpass', from: 700, to: 1700, q: 5, gain: 0.5, ms: 220 },
	],
	hiss: [{ filter: 'highpass', from: 3600, to: 5200, gain: 0.24, ms: 380, attack: 50 }],
	echo: [
		{ wave: 'sine', from: 1300, to: 850, gain: 0.44, ms: 160 },
		{ wave: 'sine', from: 1300, to: 850, gain: 0.22, ms: 160, delay: 130 },
		{ wave: 'sine', from: 1300, to: 850, gain: 0.100, ms: 160, delay: 260 },
	],
	swarm: [
		{ wave: 'sawtooth', from: 210, to: 260, vibrato: 45, cutoff: 1600, gain: 0.28, ms: 420, attack: 40 },
		{ filter: 'bandpass', from: 2600, q: 3, gain: 0.25, ms: 420, attack: 60 },
	],

	// Combat
	enemy_hit: [
		{ filter: 'lowpass', from: 1800, to: 400, gain: 1.39, ms: 70 },
		{ wave: 'triangle', from: 240, to: 120, gain: 1, ms: 70 },
	],
	enemy_death: [
		{ wave: 'sawtooth', from: 190, to: 50, cutoff: 700, gain: 0.5, ms: 320 },
		{ filter: 'lowpass', from: 1600, to: 180, gain: 0.7, ms: 300 },
	],
	boss_death: [
		{ wave: 'sawtooth', from: 130, to: 28, cutoff: 600, vibrato: 9, gain: 0.5, ms: 1700 },
		{ filter: 'lowpass', from: 1800, to: 90, gain: 0.67, ms: 1600 },
	],
	enemy_strike: [
		{ filter: 'lowpass', from: 1100, to: 180, gain: 0.57, ms: 260 },
		{ wave: 'sine', from: 110, to: 48, gain: 0.5, ms: 240 },
	],
	warning: [{ wave: 'triangle', from: 210, to: 330, cutoff: 1100, gain: 0.2, ms: 280, attack: 120 }],
	hurt: [
		{ wave: 'square', from: 260, to: 110, cutoff: 900, gain: 0.62, ms: 160 },
		{ filter: 'lowpass', from: 900, to: 260, gain: 1.27, ms: 130 },
	],
	heal: [
		{ wave: 'sine', from: 523, gain: 0.16, ms: 200 },
		{ wave: 'sine', from: 784, gain: 0.16, ms: 280, delay: 90 },
	],
	death: [
		{ wave: 'triangle', from: 330, to: 70, vibrato: 7, gain: 0.39, ms: 1100 },
		{ filter: 'lowpass', from: 900, to: 90, gain: 0.39, ms: 900 },
	],
	revive: [
		{ wave: 'sine', from: 262, to: 524, gain: 0.18, ms: 600, attack: 120 },
		{ wave: 'sine', from: 392, to: 784, gain: 0.12, ms: 700, delay: 120, attack: 120 },
	],

	// Match
	countdown: [{ wave: 'triangle', from: 440, gain: 0.95, ms: 120 }],
	wave_cleared: [
		{ wave: 'triangle', from: 294, gain: 0.16, ms: 420 },
		{ wave: 'triangle', from: 370, gain: 0.16, ms: 420, delay: 110 },
		{ wave: 'triangle', from: 440, gain: 0.19, ms: 700, delay: 220 },
	],
	card: [
		{ wave: 'sine', from: 660, to: 990, gain: 0.45, ms: 180 },
		{ filter: 'highpass', from: 5000, gain: 0.18, ms: 220 },
	],
	horde: [
		{ wave: 'sawtooth', from: 98, to: 92, cutoff: 520, gain: 0.28, ms: 900, attack: 160 },
		{ wave: 'sawtooth', from: 147, to: 138, cutoff: 520, gain: 0.16, ms: 900, attack: 160 },
	],
	boss: [
		{ wave: 'sawtooth', from: 65, to: 55, cutoff: 420, vibrato: 5, gain: 0.35, ms: 1900, attack: 200 },
		{ wave: 'sawtooth', from: 69, to: 58, cutoff: 420, gain: 0.25, ms: 1900, attack: 200 },
		{ filter: 'lowpass', from: 300, to: 80, gain: 0.35, ms: 1700 },
	],
	game_over: [
		{ wave: 'triangle', from: 220, gain: 0.21, ms: 700 },
		{ wave: 'triangle', from: 185, gain: 0.21, ms: 700, delay: 420 },
		{ wave: 'triangle', from: 147, to: 138, gain: 0.25, ms: 1700, delay: 840 },
	],

	// Environment
	owl: [
		{ wave: 'sine', from: 390, to: 360, gain: 0.089, ms: 240, attack: 50 },
		{ wave: 'sine', from: 400, to: 340, vibrato: 14, gain: 0.11, ms: 700, delay: 420, attack: 80 },
	],
	ember: [
		{ filter: 'bandpass', from: 2400, q: 1.5, gain: 1.77, ms: 18 },
		{ filter: 'bandpass', from: 1300, q: 1.5, gain: 1.24, ms: 28, delay: 70 },
		{ filter: 'bandpass', from: 3100, q: 1.5, gain: 1.06, ms: 14, delay: 160 },
	],
	eruption: [{ filter: 'lowpass', from: 120, to: 420, gain: 0.79, ms: 1500, attack: 500 }],
	drip: [
		{ wave: 'sine', from: 760, to: 1500, gain: 0.56, ms: 60 },
		{ wave: 'sine', from: 760, to: 1500, gain: 0.17, ms: 60, delay: 210 },
	],
	heartbeat: [
		{ wave: 'sine', from: 72, to: 42, gain: 0.34, ms: 150 },
		{ wave: 'sine', from: 64, to: 38, gain: 0.25, ms: 170, delay: 230 },
	],
	whisper: [
		{ filter: 'bandpass', from: 1900, to: 2700, q: 5, gain: 0.48, ms: 340, attack: 120 },
		{ filter: 'bandpass', from: 2500, to: 1600, q: 5, gain: 0.48, ms: 460, delay: 300, attack: 140 },
	],
	frog: [
		{ wave: 'sawtooth', from: 150, to: 185, vibrato: 60, cutoff: 900, gain: 0.16, ms: 170 },
		{ wave: 'sawtooth', from: 150, to: 185, vibrato: 60, cutoff: 900, gain: 0.16, ms: 200, delay: 260 },
	],
} satisfies Record<string, SoundLayer[]>;

export type SoundId = keyof typeof SOUNDS;

export const BASIC_ATTACK_SOUNDS: Record<CreepDesign, SoundId> = {
	cat: 'claw',
	bat: 'bite',
	vampire: 'bite',
	zombie: 'bash',
	sphynx: 'bash',
	medusa: 'lash',
	ghost: 'lash',
};

export const HIDDEN_ABILITY_SOUNDS: Record<HiddenPath, SoundId> = {
	stone: 'earth',
	sand: 'earth',
	gorgon: 'earth',
	sun: 'fire',
	claw: 'slash',
	shadow: 'slash',
	blood: 'ooze',
	venom: 'ooze',
	serpent: 'hiss',
	echo: 'echo',
	swarm: 'swarm',
};
