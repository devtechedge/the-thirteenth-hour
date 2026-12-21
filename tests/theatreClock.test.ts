import { describe, expect, it } from 'vitest';
import {
  ACTS,
  CLOCK,
  GEAR_RATIO_FROM_TEETH,
  TheatreClock,
  actorStateAt,
  actIndexAt,
  visualGearAngles,
} from '../src/engine/TheatreClock';

describe('TheatreClock constants', () => {
  it('derives the specified 14.4:1 gear ratio from the tooth counts', () => {
    expect(GEAR_RATIO_FROM_TEETH).toBeCloseTo(14.4, 10);
    expect(GEAR_RATIO_FROM_TEETH).toBe(CLOCK.gearRatio);
  });

  it('defines three acts that cover the masque before the finale', () => {
    expect(ACTS).toHaveLength(3);
    expect(ACTS[0]!.start).toBe(0);
    expect(ACTS[2]!.end).toBe(CLOCK.finaleStart);
    expect(actIndexAt(0)).toBe(0);
    expect(actIndexAt(22)).toBe(1);
    expect(actIndexAt(48)).toBe(2);
    expect(actIndexAt(79)).toBe(2);
  });
});

describe('winding and energy', () => {
  it('starts at 35 reserve and adds 10 only for each full revolution', () => {
    const clock = new TheatreClock(35);
    clock.windByDegrees(359);
    expect(clock.energy).toBe(35);
    expect(clock.windingTurnFraction).toBeCloseTo(359 / 360, 6);
    clock.windByDegrees(1);
    expect(clock.energy).toBe(45);
    expect(clock.windingTurnFraction).toBeCloseTo(0, 6);
  });

  it('caps stored energy at 100', () => {
    const clock = new TheatreClock(95);
    clock.windByDegrees(3600);
    expect(clock.energy).toBe(100);
    expect(clock.energyRatio).toBe(1);
  });

  it('ignores non-positive rotations and non-finite values', () => {
    const clock = new TheatreClock(35);
    clock.windByDegrees(-360);
    clock.windByDegrees(Number.NaN);
    expect(clock.energy).toBe(35);
    expect(clock.windingAngleDeg).toBe(0);
  });

  it('drains 1.1 reserve per second, advances camshaft and ticking while playing', () => {
    const clock = new TheatreClock(50);
    expect(clock.strike()).toBe(true);
    for (let i = 0; i < 1200; i += 1) clock.update(1 / 120, { winding: false });
    expect(clock.performanceTime).toBeCloseTo(10, 3);
    expect(clock.energy).toBeCloseTo(39, 3);
    expect(clock.tick).toBe(40);
    expect(clock.camshaftAngle).toBeGreaterThan(0.05);
    expect(clock.playing).toBe(true);
  });

  it('freezes exactly at zero and resumes the same cue when wound', () => {
    const clock = new TheatreClock(1.1);
    clock.strike();
    for (let i = 0; i < 120; i += 1) clock.update(1 / 120, { winding: false });
    expect(clock.energy).toBe(0);
    expect(clock.frozen).toBe(true);
    expect(clock.actorState).toBe('freeze');
    const cue = clock.performanceTime;
    for (let i = 0; i < 120; i += 1) clock.update(1 / 120, { winding: false });
    expect(clock.performanceTime).toBe(cue);
    clock.windByDegrees(360);
    expect(clock.frozen).toBe(false);
    expect(clock.playing).toBe(true);
    clock.update(1 / 120, { winding: false });
    expect(clock.performanceTime).toBeGreaterThan(cue);
  });

  it('refuses to strike with an empty reserve', () => {
    const clock = new TheatreClock(0);
    expect(clock.strike()).toBe(false);
    expect(clock.playing).toBe(false);
    expect(clock.frozen).toBe(true);
  });
});

describe('acts, pause and completion', () => {
  it('jumps to act starts and pauses/resumes without losing time', () => {
    const clock = new TheatreClock(80);
    expect(clock.jumpToAct(1)).toBe(true);
    expect(clock.actIndex).toBe(1);
    expect(clock.performanceTime).toBeCloseTo(22, 3);
    expect(clock.playing).toBe(true);
    expect(clock.togglePause()).toBe(false);
    expect(clock.paused).toBe(true);
    const held = clock.performanceTime;
    clock.update(1, { winding: false });
    expect(clock.performanceTime).toBe(held);
    expect(clock.togglePause()).toBe(true);
    expect(clock.playing).toBe(true);
  });

  it('completes at eighty seconds and can be restarted as an encore', () => {
    const clock = new TheatreClock(100);
    clock.strike();
    clock.update(79.9, { winding: false });
    expect(clock.completed).toBe(false);
    expect(clock.inFinale).toBe(true);
    clock.update(0.5, { winding: false });
    expect(clock.performanceTime).toBe(80);
    expect(clock.completed).toBe(true);
    expect(clock.playing).toBe(false);
    expect(clock.togglePause()).toBe(true);
    expect(clock.performanceTime).toBe(0);
  });

  it('maps script time to the performer finite-state machine', () => {
    expect(actorStateAt(0, false, false, false)).toBe('dormant');
    expect(actorStateAt(0.5, true, false, false)).toBe('alert');
    expect(actorStateAt(10, true, false, false)).toBe('perform');
    expect(actorStateAt(10, true, true, false)).toBe('freeze');
    expect(actorStateAt(75, true, false, false)).toBe('finale');
    expect(actorStateAt(79, true, false, false)).toBe('bow');
    expect(actorStateAt(80, false, false, true)).toBe('dormant');
  });
});

describe('visual drive', () => {
  it('turns meshing gears in alternating directions at tooth-derived ratios', () => {
    const angles = visualGearAngles(1);
    expect(angles.great).toBe(-1);
    expect(angles.second).toBeCloseTo(1.4, 10);
    expect(angles.pinion).toBeCloseTo(-2, 10);
  });
});

