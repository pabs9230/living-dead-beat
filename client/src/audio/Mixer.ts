import { SOUNDS, type SoundId, type SoundLayer } from './sounds';

const MASTER_GAIN = 0.55;
const SILENCE = 0.0001;
const TAIL_LEVEL = 0.01;
const MAX_VOICES = 24;
const MIN_REPEAT_MS = 55;
const PITCH_VARIATION = 0.06;
const MUTED_KEY = 'sound_muted';

export type PlayOptions = { volume?: number; pan?: number };

// The only owner of the audio context. Everything the game plays goes through `output`.
export class Mixer {
	readonly output: GainNode;
	readonly noise: AudioBuffer;
	private readonly lastPlayedAtMs = new Map<string, number>();
	private voices = 0;
	private isMuted = ReadMuted();

	constructor(readonly context: BaseAudioContext) {
		this.output = context.createGain();
		this.output.gain.value = this.isMuted ? 0 : MASTER_GAIN;
		// Keeps many sounds at once from distorting.
		const limiter = context.createDynamicsCompressor();
		this.output.connect(limiter).connect(context.destination);

		this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
		const samples = this.noise.getChannelData(0);
		for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
	}

	get IsMuted(): boolean {
		return this.isMuted;
	}

	SetMuted(isMuted: boolean): void {
		this.isMuted = isMuted;
		this.output.gain.setTargetAtTime(isMuted ? 0 : MASTER_GAIN, this.context.currentTime, 0.03);
		try {
			localStorage.setItem(MUTED_KEY, String(isMuted));
		} catch {
			// Without storage the choice only lasts for this visit.
		}
	}

	Play(id: SoundId, { volume = 1, pan = 0 }: PlayOptions = {}): void {
		const now = performance.now();
		if (now - (this.lastPlayedAtMs.get(id) ?? -MIN_REPEAT_MS) < MIN_REPEAT_MS) return;
		this.lastPlayedAtMs.set(id, now);
		this.PlayLayers(SOUNDS[id], volume, pan);
	}

	PlayLayers(layers: SoundLayer[], volume = 1, pan = 0): void {
		// A context that waits for the first touch would play everything at once later.
		if (this.isMuted || this.context.state === 'suspended' || volume <= 0.01 || this.voices >= MAX_VOICES) return;
		const bus = this.context.createGain();
		bus.gain.value = volume;
		if (pan !== 0 && this.context.createStereoPanner) {
			const panner = this.context.createStereoPanner();
			panner.pan.value = pan;
			bus.connect(panner).connect(this.output);
		} else {
			bus.connect(this.output);
		}
		const pitch = 1 + (Math.random() * 2 - 1) * PITCH_VARIATION;
		for (const layer of layers) this.PlayLayer(layer, bus, pitch);
	}

	private PlayLayer(layer: SoundLayer, bus: AudioNode, pitch: number): void {
		const start = this.context.currentTime + (layer.delay ?? 0) / 1000;
		const end = start + layer.ms / 1000;
		const envelope = this.context.createGain();
		envelope.gain.setValueAtTime(SILENCE, start);
		envelope.gain.exponentialRampToValueAtTime(layer.gain, start + (layer.attack ?? 5) / 1000);
		envelope.gain.exponentialRampToValueAtTime(layer.gain * TAIL_LEVEL, end);
		envelope.connect(bus);

		const source = 'wave' in layer ? this.context.createOscillator() : this.context.createBufferSource();
		const filter = this.context.createBiquadFilter();
		const slide = 'wave' in layer ? (source as OscillatorNode).frequency : filter.frequency;
		slide.setValueAtTime(layer.from * pitch, start);
		if (layer.to) slide.exponentialRampToValueAtTime(layer.to * pitch, end);
		if ('wave' in layer) {
			(source as OscillatorNode).type = layer.wave;
			filter.type = 'lowpass';
			filter.frequency.value = layer.cutoff ?? 8000;
			if (layer.vibrato) this.AddVibrato(slide, layer.vibrato, layer.from * 0.06, start, end);
		} else {
			(source as AudioBufferSourceNode).buffer = this.noise;
			(source as AudioBufferSourceNode).loop = true;
			filter.type = layer.filter;
			filter.Q.value = layer.q ?? 0.7;
		}
		source.connect(filter).connect(envelope);
		source.start(start);
		source.stop(end);
		this.voices++;
		source.onended = () => {
			this.voices--;
			envelope.disconnect();
		};
	}

	private AddVibrato(target: AudioParam, hz: number, depth: number, start: number, end: number): void {
		const wobble = this.context.createOscillator();
		const amount = this.context.createGain();
		wobble.frequency.value = hz;
		amount.gain.value = depth;
		wobble.connect(amount).connect(target);
		wobble.start(start);
		wobble.stop(end);
	}
}

function ReadMuted(): boolean {
	try {
		return localStorage.getItem(MUTED_KEY) === 'true';
	} catch {
		return false;
	}
}
