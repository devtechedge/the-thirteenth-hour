export const CLOCK = {
  energyMax: 100,
  energyPerTurn: 10,
  drainPerSecond: 1.1,
  windingDegreesPerSecond: 420,
  gearTeeth: { mainspring: 48, pinionA: 12, wheelB: 36, pinionB: 10 },
  gearRatio: 14.4,
  escapementHz: 4,
  camshaftRpm: 3,
  masqueDuration: 80,
  finaleStart: 74,
  bowStart: 78,
  initialEnergy: 35,
} as const;

export interface ActDefinition {
  readonly id: 'meridian' | 'capture' | 'release';
  readonly numeral: 'I' | 'II' | 'III';
  readonly title: string;
  readonly start: number;
  readonly end: number;
  readonly epigraph: string;
}

export const ACTS: readonly ActDefinition[] = [
  {
    id: 'meridian',
    numeral: 'I',
    title: 'The Meridian',
    start: 0,
    end: 22,
    epigraph: 'He charts the heavens. A visitor arrives uninvited.',
  },
  {
    id: 'capture',
    numeral: 'II',
    title: 'The Capture',
    start: 22,
    end: 48,
    epigraph: 'He turns the glass toward her. She circles the light.',
  },
  {
    id: 'release',
    numeral: 'III',
    title: 'The Release',
    start: 48,
    end: 74,
    epigraph: 'He dims the gas, opens the heavens, and lets the Moon answer.',
  },
] as const;

export const GEAR_RATIO_FROM_TEETH =
  (CLOCK.gearTeeth.mainspring / CLOCK.gearTeeth.pinionA) *
  (CLOCK.gearTeeth.wheelB / CLOCK.gearTeeth.pinionB);

export type ActorState = 'dormant' | 'alert' | 'perform' | 'freeze' | 'finale' | 'bow';

export interface ClockInput {
  winding: boolean;
}

export interface TheatricalSnapshot {
  energy: number;
  energyRatio: number;
  windingAngleDeg: number;
  windingTurnFraction: number;
  camshaftAngle: number;
  tick: number;
  playing: boolean;
  paused: boolean;
  frozen: boolean;
  completed: boolean;
  performanceTime: number;
  actIndex: number;
  actTitle: string;
  inFinale: boolean;
  actorState: ActorState;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function actIndexAt(time: number): number {
  if (time < ACTS[1]!.start) return 0;
  if (time < ACTS[2]!.start) return 1;
  return 2;
}

export function actorStateAt(time: number, playing: boolean, frozen: boolean, completed: boolean): ActorState {
  if (frozen) return 'freeze';
  if (completed) return 'dormant';
  if (!playing) return time > 0 ? 'alert' : 'dormant';
  if (time < 1) return 'alert';
  if (time < CLOCK.finaleStart) return 'perform';
  if (time < CLOCK.bowStart) return 'finale';
  return 'bow';
}

export function visualGearAngles(camshaftAngle: number): { great: number; second: number; pinion: number } {
  const great = -camshaftAngle;
  const second = camshaftAngle * (28 / 20);
  const pinion = -camshaftAngle * (28 / 20) * (20 / 14);
  return { great, second, pinion };
}

/**
 * The mechanism's single source of truth. Time is advanced in fixed steps by
 * the stage engine; all values here are deterministic functions of inputs.
 */
export class TheatreClock {
  private _energy: number;
  private _windingAngleDeg = 0;
  private _camAngle = 0;
  private _performanceTime = 0;
  private _playing = false;
  private _frozen = false;
  private _completed = false;

  constructor(initialEnergy: number = CLOCK.initialEnergy) {
    this._energy = clamp(initialEnergy, 0, CLOCK.energyMax);
    this._frozen = this._energy <= 0;
  }

  get energy(): number {
    return this._energy;
  }

  get energyRatio(): number {
    return this._energy / CLOCK.energyMax;
  }

  get windingAngleDeg(): number {
    return this._windingAngleDeg;
  }

  get windingTurnFraction(): number {
    return (((this._windingAngleDeg % 360) + 360) % 360) / 360;
  }

  get camshaftAngle(): number {
    return this._camAngle;
  }

  get tick(): number {
    return Math.floor(this._performanceTime * CLOCK.escapementHz);
  }

  get playing(): boolean {
    return this._playing;
  }

  get paused(): boolean {
    return !this._playing && this._performanceTime > 0 && !this._completed;
  }

  get frozen(): boolean {
    return this._frozen;
  }

  get completed(): boolean {
    return this._completed;
  }

  get performanceTime(): number {
    return this._performanceTime;
  }

  get actIndex(): number {
    return actIndexAt(this._performanceTime);
  }

  get inFinale(): boolean {
    return this._performanceTime >= CLOCK.finaleStart;
  }

  get actTitle(): string {
    if (this._completed) return 'Fin';
    if (this._performanceTime >= CLOCK.finaleStart) return 'Finale';
    return ACTS[this.actIndex]!.title;
  }

  get actorState(): ActorState {
    return actorStateAt(this._performanceTime, this._playing, this._frozen, this._completed);
  }

  snapshot(): TheatricalSnapshot {
    return {
      energy: this._energy,
      energyRatio: this.energyRatio,
      windingAngleDeg: this._windingAngleDeg,
      windingTurnFraction: this.windingTurnFraction,
      camshaftAngle: this._camAngle,
      tick: this.tick,
      playing: this._playing,
      paused: this.paused,
      frozen: this._frozen,
      completed: this._completed,
      performanceTime: this._performanceTime,
      actIndex: this.actIndex,
      actTitle: this.actTitle,
      inFinale: this.inFinale,
      actorState: this.actorState,
    };
  }

  /** Rotate the key by degrees. Every crossed full revolution adds ten energy. */
  windByDegrees(degrees: number): void {
    if (!Number.isFinite(degrees) || degrees <= 0) return;
    const before = Math.floor(this._windingAngleDeg / 360);
    this._windingAngleDeg += degrees;
    const after = Math.floor(this._windingAngleDeg / 360);
    for (let i = before; i < after; i += 1) this.addEnergy(CLOCK.energyPerTurn);
  }

  addEnergy(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this._energy = clamp(this._energy + amount, 0, CLOCK.energyMax);
    if (this._energy > 0) this._frozen = false;
  }

  /** Set the reserve directly. Used by deterministic tests and the QA hook. */
  setEnergy(amount: number): void {
    if (!Number.isFinite(amount)) return;
    this._energy = clamp(amount, 0, CLOCK.energyMax);
    this._frozen = this._energy <= 0;
  }

  update(dt: number, input: ClockInput): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (input.winding) this.windByDegrees(dt * CLOCK.windingDegreesPerSecond);
    if (!this._playing || this._frozen || this._completed) return;

    const step = Math.min(dt, this._energy / CLOCK.drainPerSecond);
    this._performanceTime += step;
    this._camAngle += (2 * Math.PI * (CLOCK.camshaftRpm / 60)) * step;
    this._energy = Math.max(0, this._energy - CLOCK.drainPerSecond * step);
    if (this._energy < 1e-9) this._energy = 0;

    if (this._energy <= 0) {
      this._energy = 0;
      this._frozen = true;
    }
    if (this._performanceTime >= CLOCK.masqueDuration) {
      this._performanceTime = CLOCK.masqueDuration;
      this._completed = true;
      this._playing = false;
      this._frozen = false;
    }
  }

  strike(): boolean {
    if (this._energy <= 0) return false;
    this._performanceTime = 0;
    this._completed = false;
    this._frozen = false;
    this._playing = true;
    return true;
  }

  togglePause(): boolean {
    if (this._completed) return this.strike();
    if (this._playing) {
      this._playing = false;
      return false;
    }
    if (this._energy <= 0) return false;
    this._playing = true;
    this._frozen = false;
    return true;
  }

  pause(): void {
    if (this._playing) this._playing = false;
  }

  restart(): boolean {
    if (this._energy <= 0) return false;
    this._performanceTime = 0;
    this._completed = false;
    this._frozen = false;
    this._playing = true;
    return true;
  }

  jumpToAct(index: number): boolean {
    if (this._energy <= 0) return false;
    const act = ACTS[clamp(index, 0, ACTS.length - 1)]!;
    this._performanceTime = act.start;
    this._completed = false;
    this._frozen = false;
    this._playing = true;
    return true;
  }

  /** Test/debug hook: stop playback while preserving the pose. */
  freeze(): void {
    this._playing = false;
    this._frozen = true;
  }
}
