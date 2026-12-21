export type QualityTier = 'low' | 'medium' | 'high';

export interface QualitySettings {
  readonly tier: QualityTier;
  readonly maxDpr: number;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  readonly post: boolean;
  readonly bloom: boolean;
  readonly dustCount: number;
  readonly anisotropy: number;
  readonly detail: number;
}

export const QUALITY: Record<QualityTier, QualitySettings> = {
  high: {
    tier: 'high',
    maxDpr: 2,
    shadows: true,
    shadowMapSize: 2048,
    post: true,
    bloom: true,
    dustCount: 240,
    anisotropy: 8,
    detail: 1,
  },
  medium: {
    tier: 'medium',
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    post: true,
    bloom: true,
    dustCount: 150,
    anisotropy: 4,
    detail: 0.75,
  },
  low: {
    tier: 'low',
    maxDpr: 1,
    shadows: false,
    shadowMapSize: 512,
    post: false,
    bloom: false,
    dustCount: 80,
    anisotropy: 1,
    detail: 0.5,
  },
};

export function initialTierFor(width: number, deviceMemory?: number, override?: string | null): QualityTier {
  if (override === 'high' || override === 'medium' || override === 'low') return override;
  if (width < 720) return 'medium';
  if (typeof deviceMemory === 'number' && deviceMemory <= 4) return 'medium';
  return 'high';
}

/**
 * Hysteresis prevents quality thrashing: step down after 2 s below 40 fps,
 * step up only after 12 s above 55 fps.
 */
export class QualityGovernor {
  private _tier: QualityTier;
  private lowElapsed = 0;
  private highElapsed = 0;
  private enabled: boolean;

  constructor(initial: QualityTier = 'high', enabled: boolean = true) {
    this._tier = initial;
    this.enabled = enabled;
  }

  get tier(): QualityTier {
    return this._tier;
  }

  sample(fps: number, dt: number): QualityTier | null {
    if (!this.enabled || !Number.isFinite(fps) || !Number.isFinite(dt) || dt <= 0) return null;
    if (fps < 40) {
      this.lowElapsed += dt;
      this.highElapsed = 0;
    } else if (fps > 55) {
      this.highElapsed += dt;
      this.lowElapsed = 0;
    } else {
      this.lowElapsed = 0;
      this.highElapsed = 0;
    }

    if (this.lowElapsed >= 2 && this._tier !== 'low') {
      this._tier = this._tier === 'high' ? 'medium' : 'low';
      this.lowElapsed = 0;
      this.highElapsed = 0;
      return this._tier;
    }
    if (this.highElapsed >= 12 && this._tier !== 'high') {
      this._tier = this._tier === 'low' ? 'medium' : 'high';
      this.highElapsed = 0;
      this.lowElapsed = 0;
      return this._tier;
    }
    return null;
  }
}

