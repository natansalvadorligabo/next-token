/** Every tone passes through this lowpass, so no tone ever gets bright or harsh. */
const LOWPASS_HZ = 2_800;
/** Overall loudness; cues stay quiet so they sit under a presenter's voice. */
const MASTER_GAIN = 0.8;
/** Fade-in time for a tone: long enough to never click, short enough to feel instant. */
const TONE_ATTACK_SECONDS = 0.008;
/** Fade-in time for a noise tick: a soft "tk", still rounded enough not to pop. */
const TICK_ATTACK_SECONDS = 0.002;
/** Eight time constants of an exponential decay leave ~0.03% of the level: stopping then is inaudible. */
const DECAY_TIME_CONSTANTS = 8;
/** Beyond this many sounding voices new ones are dropped, so a flurry of cues can't pile up. */
const MAX_VOICES = 24;
/** How much of the room's echo comes back; with each voice's own send, the room stays a hint. */
const ROOM_RETURN = 0.5;
/** Length of the synthetic room's echo. */
const ROOM_SECONDS = 1.2;
/** Length of the shared white noise every tick reads a random slice of. */
const NOISE_SECONDS = 1;

/** One short note. Times are in seconds; `delay` counts from now. */
export interface ToneSpec {
  readonly frequency: number;
  readonly peak: number;
  /** Time constant of the exponential fade after the attack. */
  readonly decay: number;
  readonly shape?: OscillatorType;
  readonly attack?: number;
  readonly delay?: number;
  /** -1 left to 1 right. */
  readonly pan?: number;
  /** Share sent to the room, 0 to 1. */
  readonly wet?: number;
  /** A sine modulator at `frequency * 2` this deep (in multiples of `frequency`), fading with the note: a glassy blip. */
  readonly shimmer?: number;
}

/** A short burst of band-passed noise: a tick, or with `glideTo` a breath that sweeps. */
export interface TickSpec {
  /** Centre of the band, in hertz. */
  readonly frequency: number;
  readonly peak: number;
  readonly decay: number;
  /** Sweeps the band's centre to this, exponentially, over the attack plus three decay constants. */
  readonly glideTo?: number;
  /** Narrower bands sound more like a pitch, wider ones more like air. Default 3. */
  readonly q?: number;
  readonly attack?: number;
  readonly delay?: number;
  readonly pan?: number;
  readonly wet?: number;
}

/**
 * The building blocks every cue is made of, on the Web Audio API: short tones and noise ticks
 * under click-free envelopes (linear attack, exponential fade), placed in stereo, with a send
 * to a small dark room, all through a gentle limiter. At most 24 voices sound at once.
 *
 * @example new Instrument(context).tone({ frequency: 440, peak: 0.05, decay: 0.1, pan: -0.3 });
 */
export class Instrument {
  /** Where held tones connect: through the lowpass, then the master. */
  readonly tones: AudioNode;
  private readonly master: AudioNode;
  private readonly room: AudioNode;
  private readonly noise: AudioBuffer;
  private sounding = 0;

  constructor(private readonly context: AudioContext) {
    this.master = masterChain(context);
    const lowpass = new BiquadFilterNode(context, { type: "lowpass", frequency: LOWPASS_HZ, Q: 0.5 });
    lowpass.connect(this.master);
    this.tones = lowpass;
    const room = new ConvolverNode(context, { buffer: darkRoom(context, ROOM_SECONDS) });
    room.connect(new GainNode(context, { gain: ROOM_RETURN })).connect(lowpass);
    this.room = room;
    this.noise = whiteNoise(context, NOISE_SECONDS);
  }

  tone(spec: ToneSpec): void {
    if (this.sounding >= MAX_VOICES) return;
    const { start, end } = this.timesOf(spec.delay, spec.attack ?? TONE_ATTACK_SECONDS, spec.decay);
    const oscillator = new OscillatorNode(this.context, { type: spec.shape ?? "sine", frequency: spec.frequency });
    const sources: AudioScheduledSourceNode[] = [oscillator];
    if (spec.shimmer) sources.push(this.shimmer(oscillator, spec.frequency, spec.shimmer, start, end));
    const level = this.envelope(spec.peak, start, spec.attack ?? TONE_ATTACK_SECONDS, spec.decay);
    oscillator.connect(level);
    this.place(level, this.tones, spec.pan, spec.wet);
    this.run(sources, start, end);
  }

  tick(spec: TickSpec): void {
    if (this.sounding >= MAX_VOICES) return;
    const attack = spec.attack ?? TICK_ATTACK_SECONDS;
    const { start, end } = this.timesOf(spec.delay, attack, spec.decay);
    // Looped, so a long breath never runs off the end of the noise.
    const source = new AudioBufferSourceNode(this.context, { buffer: this.noise, loop: true });
    const band = new BiquadFilterNode(this.context, { type: "bandpass", frequency: spec.frequency, Q: spec.q ?? 3 });
    if (spec.glideTo) {
      band.frequency.setValueAtTime(spec.frequency, start);
      band.frequency.exponentialRampToValueAtTime(spec.glideTo, start + attack + spec.decay * 3);
    }
    const level = this.envelope(spec.peak, start, attack, spec.decay);
    source.connect(band).connect(level);
    // Ticks skip the tone lowpass, which would dull them; the band already keeps them soft.
    this.place(level, this.master, spec.pan, spec.wet);
    // A random slice of the noise, so repeated ticks never sound identical.
    this.run([source], start, end, Math.random() * NOISE_SECONDS);
  }

  private timesOf(delay = 0, attack: number, decay: number): { start: number; end: number } {
    const start = this.context.currentTime + delay;
    return { start, end: start + attack + decay * DECAY_TIME_CONSTANTS };
  }

  private envelope(peak: number, start: number, attack: number, decay: number): GainNode {
    const level = new GainNode(this.context, { gain: 0 });
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(peak, start + attack);
    level.gain.setTargetAtTime(0, start + attack, decay);
    return level;
  }

  private shimmer(carrier: OscillatorNode, frequency: number, depth: number, start: number, end: number): OscillatorNode {
    const modulator = new OscillatorNode(this.context, { frequency: frequency * 2 });
    const deviation = new GainNode(this.context, { gain: 0 });
    deviation.gain.setValueAtTime(frequency * depth, start);
    deviation.gain.exponentialRampToValueAtTime(frequency * depth * 0.05, end);
    modulator.connect(deviation).connect(carrier.frequency);
    return modulator;
  }

  /** Pans `voice` (never hard, the caller keeps |pan| < 1) into `bus`, with a share to the room. */
  private place(voice: AudioNode, bus: AudioNode, pan = 0, wet = 0): void {
    const panner = new StereoPannerNode(this.context, { pan: Math.max(-1, Math.min(1, pan)) });
    voice.connect(panner).connect(bus);
    if (wet > 0) panner.connect(new GainNode(this.context, { gain: wet })).connect(this.room);
  }

  private run(sources: readonly AudioScheduledSourceNode[], start: number, end: number, offset = 0): void {
    this.sounding++;
    for (const source of sources) {
      if (source instanceof AudioBufferSourceNode) source.start(start, offset);
      else source.start(start);
      source.stop(end);
    }
    sources[0]!.onended = () => {
      this.sounding--;
    };
  }
}

/** Master gain, then a gentle limiter so overlapping cues never clip. */
function masterChain(context: AudioContext): AudioNode {
  const master = new GainNode(context, { gain: MASTER_GAIN });
  const limiter = new DynamicsCompressorNode(context, { threshold: -18, knee: 12, ratio: 6, attack: 0.005, release: 0.2 });
  master.connect(limiter).connect(context.destination);
  return master;
}

function whiteNoise(context: AudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * The echo of a small, soft-walled room: stereo noise that fades out and grows darker as it
 * fades (a one-pole smoother that closes over time), so the tail never hisses.
 */
function darkRoom(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let smoothed = 0;
    for (let i = 0; i < length; i++) {
      const elapsed = i / length;
      smoothed += (Math.random() * 2 - 1 - smoothed) * (0.6 - 0.5 * elapsed);
      samples[i] = smoothed * Math.exp(-5 * elapsed);
    }
  }
  return buffer;
}
