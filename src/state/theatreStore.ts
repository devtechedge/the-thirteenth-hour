import { create } from 'zustand';
import type { CameraPreset } from '../content/masque';
import type { InspectId } from '../content/placards';
import type { QualityTier } from '../engine/quality';
import type { ActorState } from '../engine/TheatreClock';

export interface HudState {
  phase: 'loading' | 'ready' | 'error';
  loadingProgress: number;
  error: string | null;
  energy: number;
  energyRatio: number;
  windingAngleDeg: number;
  windingTurnFraction: number;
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
  curtainOpen: boolean;
  curtainDraw: number;
  gas: number;
  muted: boolean;
  cameraPreset: CameraPreset['id'];
  quality: QualityTier;
  placard: InspectId | null;
  hint: string | null;
  rapier: boolean;
}

export interface TheatreStore extends HudState {
  setHud: (patch: Partial<HudState>) => void;
  setPlacard: (placard: InspectId | null) => void;
  setHint: (hint: string | null) => void;
}

export const useTheatreStore = create<TheatreStore>((set) => ({
  phase: 'loading',
  loadingProgress: 0,
  error: null,
  energy: 35,
  energyRatio: 0.35,
  windingAngleDeg: 0,
  windingTurnFraction: 0,
  tick: 0,
  playing: false,
  paused: false,
  frozen: false,
  completed: false,
  performanceTime: 0,
  actIndex: 0,
  actTitle: 'Dormant',
  inFinale: false,
  actorState: 'dormant',
  curtainOpen: false,
  curtainDraw: 0,
  gas: 78,
  muted: false,
  cameraPreset: 'audience',
  quality: 'high',
  placard: null,
  hint: null,
  rapier: false,
  setHud: (patch) => set(patch),
  setPlacard: (placard) => set({ placard }),
  setHint: (hint) => set({ hint }),
}));

