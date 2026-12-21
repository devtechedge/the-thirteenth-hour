import { describe, expect, it } from 'vitest';
import { QUALITY, QualityGovernor, initialTierFor } from '../src/engine/quality';

describe('quality tiers', () => {
  it('keeps lower tiers bounded below higher ones', () => {
    expect(QUALITY.high.maxDpr).toBe(2);
    expect(QUALITY.medium.maxDpr).toBe(1.5);
    expect(QUALITY.low.maxDpr).toBe(1);
    expect(QUALITY.high.shadowMapSize).toBe(2048);
    expect(QUALITY.medium.shadowMapSize).toBe(1024);
    expect(QUALITY.low.shadows).toBe(false);
    expect(QUALITY.low.post).toBe(false);
  });

  it('honours a URL override and uses a middle tier for narrow screens', () => {
    expect(initialTierFor(1440, 8, 'low')).toBe('low');
    expect(initialTierFor(1440, 8, 'high')).toBe('high');
    expect(initialTierFor(390, 8, null)).toBe('medium');
    expect(initialTierFor(1440, 16, null)).toBe('high');
  });
});

describe('QualityGovernor hysteresis', () => {
  it('steps down only after two seconds below 40 fps', () => {
    const governor = new QualityGovernor('high');
    expect(governor.sample(32, 0.5)).toBeNull();
    expect(governor.sample(32, 0.5)).toBeNull();
    expect(governor.sample(32, 0.5)).toBeNull();
    expect(governor.sample(32, 0.5)).toBe('medium');
    expect(governor.tier).toBe('medium');
  });

  it('does not step down when fps recovers before the window closes', () => {
    const governor = new QualityGovernor('high');
    governor.sample(30, 1.5);
    governor.sample(50, 0.5);
    expect(governor.sample(30, 1.0)).toBeNull();
    expect(governor.tier).toBe('high');
  });

  it('steps up only after twelve seconds above 55 fps', () => {
    const governor = new QualityGovernor('low');
    for (let i = 0; i < 5; i += 1) expect(governor.sample(60, 2)).toBeNull();
    expect(governor.sample(60, 2)).toBe('medium');
    for (let i = 0; i < 5; i += 1) expect(governor.sample(75, 2)).toBeNull();
    expect(governor.sample(75, 2)).toBe('high');
  });

  it('never leaves the low or high bounds', () => {
    const governor = new QualityGovernor('low');
    for (let i = 0; i < 20; i += 1) governor.sample(20, 0.5);
    expect(governor.tier).toBe('low');
    const up = new QualityGovernor('high');
    for (let i = 0; i < 20; i += 1) up.sample(90, 1);
    expect(up.tier).toBe('high');
  });

  it('can be disabled for deterministic visual captures', () => {
    const governor = new QualityGovernor('high', false);
    expect(governor.sample(10, 10)).toBeNull();
    expect(governor.tier).toBe('high');
  });
});
