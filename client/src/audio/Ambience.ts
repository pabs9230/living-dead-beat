import type { MapId } from '../../../shared/src/scenarios';
import { AMBIENCES, type AmbienceSpec } from './ambiences';
import type { Mixer } from './Mixer';

const FADE_SECONDS = 1.5;
const LOOP_OVERLAP_SECONDS = 2;
const DETAIL_VOLUME = 0.45;
const RECORDING_PAUSE_MS = 30000;

// The background of one map. Create another to change maps.
export class Ambience {
	private readonly bus: GainNode;
	private readonly sources: AudioScheduledSourceNode[] = [];
	private readonly timers = new Set<number>();
	private isStopped = false;

	constructor(private readonly mixer: Mixer, mapId: MapId) {
		const spec = AMBIENCES[mapId];
		const { context } = mixer;
		this.bus = context.createGain();
		this.bus.gain.setValueAtTime(0, context.currentTime);
		this.bus.gain.linearRampToValueAtTime(1, context.currentTime + FADE_SECONDS);
		this.bus.connect(mixer.output);

		this.StartBed(spec);
		this.StartDrone(spec);
		if (spec.recording) void this.StartRecording(spec.recording);
		this.ScheduleDetail(spec);
	}

	Stop(): void {
		this.isStopped = true;
		for (const timer of this.timers) window.clearTimeout(timer);
		const end = this.mixer.context.currentTime + FADE_SECONDS;
		this.bus.gain.setTargetAtTime(0, this.mixer.context.currentTime, FADE_SECONDS / 4);
		for (const source of this.sources) source.stop(end);
	}

	private Wait(delayMs: number, run: () => void): void {
		const timer = window.setTimeout(() => {
			this.timers.delete(timer);
			run();
		}, delayMs);
		this.timers.add(timer);
	}

	private Start(source: AudioScheduledSourceNode): void {
		source.start();
		this.sources.push(source);
	}

	private StartBed({ bed }: AmbienceSpec): void {
		const { context, noise } = this.mixer;
		const source = context.createBufferSource();
		source.buffer = noise;
		source.loop = true;
		const filter = context.createBiquadFilter();
		filter.type = bed.filter;
		filter.frequency.value = bed.hz;
		filter.Q.value = bed.q;
		const gain = context.createGain();
		gain.gain.value = bed.gain;
		source.connect(filter).connect(gain).connect(this.bus);
		this.Start(source);

		const gust = context.createOscillator();
		const amount = context.createGain();
		gust.frequency.value = 0.09;
		amount.gain.value = bed.sway;
		gust.connect(amount).connect(filter.frequency);
		this.Start(gust);
	}

	private StartDrone({ drone }: AmbienceSpec): void {
		for (const note of drone?.notes ?? []) {
			const voice = this.mixer.context.createOscillator();
			const gain = this.mixer.context.createGain();
			voice.type = 'triangle';
			voice.frequency.value = note;
			voice.detune.value = Math.random() * 10 - 5;
			gain.gain.value = drone!.gain;
			voice.connect(gain).connect(this.bus);
			this.Start(voice);
		}
	}

	private async StartRecording({ url, gain, isLoop }: NonNullable<AmbienceSpec['recording']>): Promise<void> {
		try {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const buffer = await this.mixer.context.decodeAudioData(await response.arrayBuffer());
			const playable = isLoop ? this.MakeSeamless(buffer) : buffer;
			this.PlayRecording(playable, gain, isLoop);
		} catch (err) {
			console.warn('Ambience recording unavailable, the map keeps its generated sounds:', err);
		}
	}

	private PlayRecording(buffer: AudioBuffer, volume: number, isLoop: boolean): void {
		if (this.isStopped) return;
		const { context } = this.mixer;
		const source = context.createBufferSource();
		const gain = context.createGain();
		source.buffer = buffer;
		source.loop = isLoop;
		gain.gain.value = volume;
		source.connect(gain).connect(this.bus);
		if (!isLoop) {
			const end = context.currentTime + buffer.duration;
			gain.gain.setValueAtTime(0, context.currentTime);
			gain.gain.linearRampToValueAtTime(volume, context.currentTime + 2);
			gain.gain.setValueAtTime(volume, end - 5);
			gain.gain.linearRampToValueAtTime(0, end);
			this.Wait(buffer.duration * 1000 + RECORDING_PAUSE_MS, () => this.PlayRecording(buffer, volume, isLoop));
		}
		this.Start(source);
	}

	// Fades the end of the recording into its beginning, so the loop has no audible cut.
	private MakeSeamless(buffer: AudioBuffer): AudioBuffer {
		const overlap = Math.floor(LOOP_OVERLAP_SECONDS * buffer.sampleRate);
		const length = buffer.length - overlap;
		const seamless = this.mixer.context.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
		for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
			const from = buffer.getChannelData(channel);
			const to = seamless.getChannelData(channel);
			to.set(from.subarray(0, length));
			for (let i = 0; i < overlap; i++) {
				const progress = i / overlap;
				to[i] = from[i] * Math.sqrt(progress) + from[length + i] * Math.sqrt(1 - progress);
			}
		}
		return seamless;
	}

	private ScheduleDetail(spec: AmbienceSpec): void {
		const [min, max] = spec.everyMs;
		this.Wait(min + Math.random() * (max - min), () => {
			const id = spec.details[Math.floor(Math.random() * spec.details.length)];
			this.mixer.Play(id, { volume: DETAIL_VOLUME * (0.5 + Math.random() * 0.5), pan: Math.random() * 1.6 - 0.8 });
			this.ScheduleDetail(spec);
		});
	}
}
