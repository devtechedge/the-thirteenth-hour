import { describe, expect, it } from 'vitest';
import {
  CAMERA_PRESETS,
  MUSIC_BOX_BASS,
  MUSIC_BOX_MELODY,
  astronomerPose,
  cameraPreset,
  hatchOpen,
  moonRise,
  mothPosition,
} from '../src/content/masque';

describe('masque content', () => {
  it('defines four unique camera vantages', () => {
    expect(CAMERA_PRESETS).toHaveLength(4);
    expect(new Set(CAMERA_PRESETS.map((p) => p.id)).size).toBe(4);
    expect(CAMERA_PRESETS.map((p) => p.label)).toEqual(['Audience', 'Footlights', 'Mechanism', 'Moth']);
    expect(cameraPreset('mechanism').id).toBe('mechanism');
  });

  it('keeps the Moth within the stage envelope for the whole masque', () => {
    for (let t = 0; t <= 80; t += 0.25) {
      const p = mothPosition(t, 1);
      expect([p[0], p[1], p[2]].every((value) => Number.isFinite(value))).toBe(true);
      expect(p[0]).toBeGreaterThan(-0.72);
      expect(p[0]).toBeLessThan(0.72);
      expect(p[1]).toBeGreaterThan(1.2);
      expect(p[1]).toBeLessThan(2.5);
      expect(p[2]).toBeGreaterThan(-0.52);
      expect(p[2]).toBeLessThan(0.3);
    }
  });

  it('raises the Moon and opens the hatch only in Act III', () => {
    expect(moonRise(47.9)).toBe(0);
    expect(moonRise(69)).toBe(1);
    expect(hatchOpen(47.9)).toBe(0);
    expect(hatchOpen(57)).toBe(1);
    let previous = 0;
    for (let t = 48; t <= 69; t += 0.5) {
      const current = moonRise(t);
      expect(current).toBeGreaterThanOrEqual(previous);
      previous = current;
    }
  });

  it('produces bounded Astronomer poses throughout the masque', () => {
    for (let t = 0; t <= 80; t += 0.25) {
      const pose = astronomerPose(t);
      expect(Math.abs(pose.turn)).toBeLessThan(0.5);
      expect(Math.abs(pose.lean)).toBeLessThan(0.3);
      expect(Math.abs(pose.telescopeTilt)).toBeLessThan(0.6);
    }
  });

  it('ships a complete original score', () => {
    expect(MUSIC_BOX_MELODY.length).toBeGreaterThanOrEqual(48);
    expect(MUSIC_BOX_BASS.length).toBeGreaterThanOrEqual(16);
    expect(MUSIC_BOX_MELODY.every((n) => n > 0 && n < 108)).toBe(true);
  });
});
