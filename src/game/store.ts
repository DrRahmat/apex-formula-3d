import { TrackId } from './track';

export type GamePhase = 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';
export type MenuTab = 'race' | 'garage' | 'career' | 'store';
export type RaceMode = 'quick' | 'timetrial' | 'practice' | 'qualifying' | 'championship' | 'endurance';
export type CameraMode = 'chase' | 'cockpit' | 'wing' | 'helmet' | 'tv';
export type WeatherMode = 'dry' | 'wet';
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';
export type TireCompound = 'soft' | 'medium' | 'hard';
export type GraphicsQuality = 'low' | 'medium' | 'ultra';

export interface Livery {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  helmet: string;
}

export const LIVERIES: Livery[] = [
  { id: 'crimson', name: 'Scuderia', primary: '#dc2626', secondary: '#f8fafc', helmet: '#facc15' },
  { id: 'papaya', name: 'Papaya', primary: '#f97316', secondary: '#0f172a', helmet: '#38bdf8' },
  { id: 'teal', name: 'Silver Arrow', primary: '#06b6d4', secondary: '#e2e8f0', helmet: '#a3e635' },
  { id: 'cobalt', name: 'Apex Blue', primary: '#2563eb', secondary: '#facc15', helmet: '#f43f5e' },
  { id: 'emerald', name: 'Racing Green', primary: '#16a34a', secondary: '#fde047', helmet: '#f8fafc' },
  { id: 'plum', name: 'Hyper Pink', primary: '#db2777', secondary: '#1e293b', helmet: '#38bdf8' },
];

export const TIRE_SPECS: Record<
  TireCompound,
  { name: string; color: string; grip: number; wearRate: number }
> = {
  soft: { name: 'Soft', color: '#ef4444', grip: 1.12, wearRate: 1.55 },
  medium: { name: 'Medium', color: '#facc15', grip: 1.0, wearRate: 0.95 },
  hard: { name: 'Hard', color: '#f8fafc', grip: 0.92, wearRate: 0.55 },
};

export interface InputState {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
  boost: boolean;
  gyroSteer: number; // -1 (left) to +1 (right) analog tilt
}

export interface CarState {
  id: string;
  name: string;
  isPlayer: boolean;
  livery: Livery;
  x: number;
  z: number;
  heading: number;
  speed: number;
  vx: number;
  vz: number;
  steerAngle: number;
  roll: number;
  pitch: number; // weight transfer squat/dive
  wheelSpin: number;
  trackIndex: number;
  lateral: number;
  lap: number;
  maxProgressInLap: number;
  totalProgress: number;
  lapStartTime: number;
  bestLapMs: number;
  finished: boolean;
  finishTimeMs: number;
  boost: number;
  boosting: boolean;
  slipstreaming: boolean;
  offTrack: boolean;
  onKerb: boolean;
  inPitZone: boolean;
  braking: boolean;
  slipAmount: number;
  tireWear: number;
  tireTemp: number; // °C (optimal ~85-105)
  damage: number; // 0 (mint) .. 100 (heavy aero/engine damage)
  tireCompound: TireCompound;
  currentSector: number;
  sectorStartTime: number;
  lastSectorColor: 'none' | 'purple' | 'green' | 'yellow';
  lastSectorMs: number;
  sectorBestMs: [number, number, number];
  aiLaneOffset: number;
  aiPace: number;
}

export interface StandingEntry {
  id: string;
  name: string;
  isPlayer: boolean;
  color: string;
  pos: number;
  finishTimeMs: number;
  finished: boolean;
  tireWear: number;
  tireCompound: TireCompound;
  gapSec: number;
}

export interface MinimapDot {
  x: number;
  y: number;
  color: string;
  isPlayer: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  countdown: number;
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  boost: number;
  boosting: boolean;
  slipstreaming: boolean;
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  raceTimeMs: number;
  currentLapMs: number;
  bestLapMs: number;
  gapToLeaderSec: number;
  tireWear: number;
  tireTemp: number;
  damage: number;
  tireCompound: TireCompound;
  onKerb: boolean;
  inPitZone: boolean;
  offTrack: boolean;
  wrongWay: boolean;
  gyroEnabled: boolean;
  lastSectorColor: 'none' | 'purple' | 'green' | 'yellow';
  lastSectorMs: number;
  cameraMode: CameraMode;
  muted: boolean;
  selectedLiveryId: string;
  selectedTrackId: TrackId;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
  difficulty: Difficulty;
  quality: GraphicsQuality;
  customGlbName: string | null;
  minimapDots: MinimapDot[];
  standings: StandingEntry[];
}

export const inputState: InputState = {
  left: false,
  right: false,
  throttle: false,
  brake: false,
  boost: false,
  gyroSteer: 0,
};
