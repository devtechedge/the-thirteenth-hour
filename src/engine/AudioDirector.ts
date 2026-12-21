import { MUSIC_BOX_BASS, MUSIC_BOX_MELODY } from '../content/masque';

export interface AudioFrame {
  playing: boolean;
  frozen: boolean;
  winding: boolean;
  energyRatio: number;
}

function midiToFreq(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

/**
 * All sound is synthesised after a user gesture. Before unlock() the browser
 * has no AudioContext and nothing is scheduled.
 */
export class AudioDirector {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private muted = false;
  private beatClock = 0;
  private beatIndex = 0;
  private tickClock = 0;

  get isUnlocked(): boolean {
    return this.ctx !== null;
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => undefined);
      return;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.86;
      master.connect(ctx.destination);
      this.master = master;

      const music = ctx.createGain();
      music.gain.value = 0.85;
      music.connect(master);
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.236;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.26;
      music.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(master);
      this.music = music;
      if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    } catch {
      this.ctx = null;
      this.master = null;
      this.music = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.86, this.ctx.currentTime, 0.035);
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  private pluck(freq: number, when: number, duration: number, gain: number, type: OscillatorType): void {
    if (!this.ctx || !this.music) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(env);
    env.connect(this.music);
    osc.start(when);
    osc.stop(when + duration + 0.04);
  }

  private playBeat(): void {
    if (!this.ctx || !this.music) return;
    const now = this.ctx.currentTime + 0.025;
    const melody = MUSIC_BOX_MELODY[this.beatIndex % MUSIC_BOX_MELODY.length]!;
    this.pluck(midiToFreq(melody), now, 1.35, 0.075, 'triangle');
    this.pluck(midiToFreq(melody + 12), now, 0.75, 0.021, 'sine');
    if (this.beatIndex % 3 === 0) {
      const bass = MUSIC_BOX_BASS[Math.floor(this.beatIndex / 3) % MUSIC_BOX_BASS.length]!;
      this.pluck(midiToFreq(bass), now, 2.3, 0.055, 'sine');
    }
    if (this.beatIndex % 6 === 5) this.pluck(midiToFreq(melody + 19), now + 0.10, 0.6, 0.014, 'sine');
    this.beatIndex += 1;
  }

  private playRatchet(): void {
    if (!this.ctx || !this.music) return;
    const now = this.ctx.currentTime;
    this.pluck(1820, now, 0.03, 0.014, 'square');
    this.pluck(910, now + 0.012, 0.025, 0.008, 'triangle');
  }

  playRustle(): void {
    if (!this.ctx || !this.master) return;
    try {
      const duration = 0.9;
      const sampleRate = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, Math.floor(sampleRate * duration), sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) {
        const t = i / data.length;
        data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * t) ** 1.7;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 820;
      filter.Q.value = 0.7;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.03;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start();
    } catch {
      // A missed sound must never break the stage.
    }
  }

  chime(): void {
    if (!this.ctx || !this.music) return;
    const now = this.ctx.currentTime + 0.01;
    this.pluck(1046.5, now, 0.55, 0.028, 'sine');
    this.pluck(1567.98, now + 0.07, 0.65, 0.018, 'sine');
  }

  update(dt: number, frame: AudioFrame): void {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') return;
    if (frame.winding) {
      this.tickClock -= dt;
      if (this.tickClock <= 0) {
        this.playRatchet();
        this.tickClock = 0.105;
      }
    } else {
      this.tickClock = 0;
    }
    if (frame.playing && !frame.frozen) {
      this.beatClock -= dt;
      if (this.beatClock <= 0) {
        this.playBeat();
        this.beatClock += 60 / 84;
      }
    } else if (this.beatClock < 0) {
      this.beatClock = 0;
    }
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.master = null;
      this.music = null;
    }
  }
}

