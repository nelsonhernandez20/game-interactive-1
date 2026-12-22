export type GameMode = 'timed' | 'survival';

export interface GameSettings {
  language: 'es' | 'en';
  mode: GameMode;
  roundDurationSec: number;
  baseBlobRadius: number;
  maxBlobs: number;
  hpPerCoin: number;
  sizePerLike: number;
  likesPerGrow: number;
  idleBotTimeoutSec: number;
  leaderboardCount: number;
  showGrid: boolean;
  floorColor: string;
  backgroundColor: string;
  frenzyEnabled: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  language: 'es',
  mode: 'timed',
  roundDurationSec: 300,
  baseBlobRadius: 22,
  maxBlobs: 24,
  hpPerCoin: 4,
  sizePerLike: 0.35,
  likesPerGrow: 10,
  idleBotTimeoutSec: 12,
  leaderboardCount: 5,
  showGrid: true,
  floorColor: '#1a2433',
  backgroundColor: '#0a0e14',
  frenzyEnabled: true,
};

export const SHELL_TIERS = [
  { name: 'Rust', color: '#8b7355', sawColor: '#c0c0c0', dmgMult: 1 },
  { name: 'Steel', color: '#6b7b8c', sawColor: '#e8e8e8', dmgMult: 1.15 },
  { name: 'Titanium', color: '#4a6fa5', sawColor: '#aaf0ff', dmgMult: 1.3 },
  { name: 'Plasma', color: '#7b2cbf', sawColor: '#ff6bff', dmgMult: 1.5 },
  { name: 'Inferno', color: '#c41e3a', sawColor: '#ffaa00', dmgMult: 1.8 },
] as const;