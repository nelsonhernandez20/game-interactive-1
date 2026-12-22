import type { GameSettings } from './gameSettings';

export interface PlayGuideLine {
  icon: string;
  text: string;
}

/** Texto compacto para overlay móvil (/play), sin scroll. */
export function buildPlayGuide(settings: GameSettings): PlayGuideLine[] {
  const likes = settings.likesPerGrow;
  return [
    { icon: '👋', text: 'Entras al live o escribes join → tu trompo con motosierra' },
    { icon: '❤️', text: `Cada ${likes} likes → creces y ganas vida` },
    { icon: '🌹', text: 'Regalo pequeño → crece + blindaje al instante' },
    { icon: '🎁', text: '50+ monedas → motosierra mejor · 100+ = nivel élite' },
    { icon: '⚔️', text: 'Golpea a otros → TOP kills y corona de líder' },
  ];
}

export const PLAY_GIFT_CHIPS = [
  { icon: '🌹', label: '1💎 crece' },
  { icon: '💕', label: '5💎 blindaje' },
  { icon: '🐼', label: '20💎 fuerte' },
  { icon: '🌌', label: '100💎 élite' },
] as const;