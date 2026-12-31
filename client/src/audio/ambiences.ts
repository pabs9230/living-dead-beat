import type { MapId } from '../../../shared/src/scenarios';
import type { SoundId } from './sounds';

// Noise that never stops. `sway` moves the filter up and down, like gusts of wind.
export type NoiseBed = { filter: BiquadFilterType; hz: number; q: number; gain: number; sway: number };

export type AmbienceSpec = {
	bed: NoiseBed;
	drone?: { notes: number[]; gain: number };
	recording?: { url: string; gain: number; isLoop: boolean };
	// One of these plays every so often, somewhere around the player.
	details: SoundId[];
	everyMs: [number, number];
};

export const AMBIENCES: Record<MapId, AmbienceSpec> = {
	graveyard: {
		bed: { filter: 'bandpass', hz: 420, q: 1.6, gain: 0.2, sway: 220 },
		recording: { url: new URL('./recordings/night.mp3', import.meta.url).href, gain: 2.4, isLoop: true },
		details: ['owl', 'owl', 'whisper'],
		everyMs: [7000, 16000],
	},
	satania: {
		bed: { filter: 'lowpass', hz: 190, q: 0.8, gain: 0.32, sway: 90 },
		details: ['ember', 'ember', 'ember', 'ember', 'ember', 'eruption'],
		everyMs: [350, 1600],
	},
	blood_temple: {
		bed: { filter: 'lowpass', hz: 150, q: 0.7, gain: 0.2, sway: 40 },
		drone: { notes: [73.4, 110, 116.5], gain: 0.018 },
		details: ['heartbeat', 'heartbeat', 'drip', 'whisper'],
		everyMs: [2500, 6000],
	},
	cloister: {
		bed: { filter: 'bandpass', hz: 780, q: 3, gain: 0.08, sway: 380 },
		drone: { notes: [146.8, 220, 293.7], gain: 0.018 },
		recording: { url: new URL('./recordings/bells.mp3', import.meta.url).href, gain: 0.16, isLoop: false },
		details: ['whisper', 'drip'],
		everyMs: [6000, 13000],
	},
	mire: {
		bed: { filter: 'lowpass', hz: 320, q: 0.6, gain: 0.16, sway: 80 },
		recording: { url: new URL('./recordings/storm.mp3', import.meta.url).href, gain: 2.6, isLoop: true },
		details: ['frog', 'frog', 'frog', 'drip'],
		everyMs: [1800, 5500],
	},
};
