import { CLOCK, ACTS, actIndexAt, smoothstep } from '../engine/TheatreClock';

export type Vec3 = [number, number, number];

export interface CameraPreset {
  readonly id: 'audience' | 'footlights' | 'mechanism' | 'moth';
  readonly label: string;
  readonly position: Vec3;
  readonly target: Vec3;
  readonly fov: number;
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'audience',
    label: 'Audience',
    position: [2.75, 2.5, 7.75],
    target: [0.0, 1.65, -0.02],
    fov: 34,
  },
  {
    id: 'footlights',
    label: 'Footlights',
    position: [-0.75, 1.42, 2.54],
    target: [0.02, 1.64, -0.18],
    fov: 38,
  },
  {
    id: 'mechanism',
    label: 'Mechanism',
    position: [1.65, 1.06, 2.25],
    target: [0.1, 0.82, 0.37],
    fov: 35,
  },
  {
    id: 'moth',
    label: 'Moth',
    position: [0.36, 1.94, 1.62],
    target: [0.08, 1.76, 0.08],
    fov: 36,
  },
] as const;

export function cameraPreset(id: CameraPreset['id']): CameraPreset {
  return CAMERA_PRESETS.find((preset) => preset.id === id) ?? CAMERA_PRESETS[0]!;
}

/** A hand-authored 3/4 music-box score: MIDI notes, -1 is a rest. */
export const MUSIC_BOX_MELODY: readonly number[] = [
  76, 79, 83, 81, 79, 76, 74, 76, 81, 79, 76, 74, 72, 74, 76, 79, 83, 86, 83, 81, 79, 76, 74, 72,
  76, 79, 81, 83, 86, 88, 86, 83, 81, 79, 76, 74, 71, 74, 76, 79, 81, 79, 76, 74, 72, 71, 74, 76,
] as const;

export const MUSIC_BOX_BASS: readonly number[] = [52, 59, 57, 52, 55, 59, 54, 50, 52, 59, 57, 52, 57, 55, 52, 50] as const;

/**
 * Moth flight in world space. It hovers near the right wing, circles the lamps
 * during The Capture, then ascends toward the Moon in The Release.
 */
export function mothPosition(time: number, energyRatio: number): Vec3 {
  const energy = Math.max(0, Math.min(1, energyRatio));
  const flutter = 0.025 + 0.035 * energy;
  if (time < ACTS[1]!.start) {
    return [
      0.28 + Math.sin(time * 1.15) * 0.09,
      1.79 + Math.sin(time * 1.8) * flutter,
      0.11 + Math.cos(time * 1.05) * 0.045,
    ];
  }
  if (time < ACTS[2]!.start) {
    const local = time - ACTS[1]!.start;
    const angle = local * 0.92 + 0.5;
    const radius = 1 - Math.exp(-local * 0.55);
    return [
      0.16 + Math.sin(angle) * 0.36 * radius + Math.sin(local * 3.7) * 0.012,
      1.52 + Math.sin(angle * 1.45) * 0.22 * radius + Math.sin(local * 4.4) * flutter,
      0.10 + Math.cos(angle) * 0.12 * radius,
    ];
  }
  const local = time - ACTS[2]!.start;
  const u = smoothstep(0, 23, local);
  const start: Vec3 = [0.08, 1.56, 0.12];
  const end: Vec3 = [0.38, 2.3, -0.31];
  return [
    start[0] + (end[0] - start[0]) * u + Math.sin(local * 1.7) * 0.05 * (1 - u * 0.55),
    start[1] + (end[1] - start[1]) * u + Math.sin(local * 2.6) * flutter,
    start[2] + (end[2] - start[2]) * u + Math.cos(local * 1.9) * 0.035,
  ];
}

export function moonRise(time: number): number {
  return smoothstep(ACTS[2]!.start + 1, ACTS[2]!.start + 20, time);
}

export function hatchOpen(time: number): number {
  return smoothstep(ACTS[2]!.start, ACTS[2]!.start + 9, time);
}

export interface AstronomerPose {
  turn: number;
  lean: number;
  telescopeTilt: number;
  reach: number;
}

export function astronomerPose(time: number): AstronomerPose {
  if (time < ACTS[1]!.start) {
    return {
      turn: Math.sin(time * 0.6) * 0.16,
      lean: Math.sin(time * 0.8) * 0.025,
      telescopeTilt: 0.06 + Math.sin(time * 0.9) * 0.08,
      reach: 0.0,
    };
  }
  if (time < ACTS[2]!.start) {
    const local = time - ACTS[1]!.start;
    return {
      turn: 0.18 + Math.sin(local * 0.7) * 0.09,
      lean: 0.03 + Math.sin(local * 0.9) * 0.025,
      telescopeTilt: -0.25 + Math.sin(local * 1.2) * 0.16,
      reach: 0.25 + Math.sin(local * 0.85) * 0.12,
    };
  }
  if (time < CLOCK.finaleStart) {
    const local = time - ACTS[2]!.start;
    const release = smoothstep(0, 18, local);
    return {
      turn: 0.08 + Math.sin(local * 0.6) * 0.1,
      lean: 0.035 + Math.sin(local * 0.8) * 0.02,
      telescopeTilt: 0.42 - release * 0.28,
      reach: Math.sin(local * 0.8) * 0.12,
    };
  }
  const local = Math.max(0, time - CLOCK.finaleStart);
  return {
    turn: Math.sin(local * 0.8) * 0.08,
    lean: 0.04 + Math.min(0.22, local * 0.035),
    telescopeTilt: 0.1,
    reach: 0.0,
  };
}

export function currentAct(time: number) {
  return ACTS[actIndexAt(time)]!;
}

