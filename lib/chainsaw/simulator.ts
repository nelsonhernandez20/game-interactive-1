export type SimPreset = 'active' | 'frenzy' | 'chill';

const MOCK_NAMES = [
  'LunaGames',
  'SawKing',
  'MaríaTT',
  'ElDani',
  'PixelFox',
  'ChaosClub',
  'RosaLive',
  'TurboChuy',
];

const MOCK_COMMENTS = ['join', '¡vamos!', '🔥', 'chainsaw', 'lol', 'gg', 'manda regalo'];

export interface SimTick {
  join?: { uniqueId: string; nickname: string };
  chat?: { uniqueId: string; nickname: string; comment: string };
  like?: { uniqueId: string; nickname: string; count: number };
  gift?: { uniqueId: string; nickname: string; coins: number; giftName: string };
}

export function simIntervalMs(preset: SimPreset): number {
  if (preset === 'frenzy') return 450;
  if (preset === 'chill') return 2200;
  return 1100;
}

export function randomSimEvent(preset: SimPreset): SimTick | null {
  const name = MOCK_NAMES[Math.floor(Math.random() * MOCK_NAMES.length)];
  const uniqueId = name.toLowerCase();
  const roll = Math.random();
  if (preset === 'frenzy') {
    if (roll < 0.2) return { join: { uniqueId, nickname: name } };
    if (roll < 0.45) return { like: { uniqueId, nickname: name, count: 10 + Math.floor(Math.random() * 30) } };
    if (roll < 0.7) return { gift: { uniqueId, nickname: name, coins: 20 + Math.floor(Math.random() * 200), giftName: 'Rose' } };
    return { chat: { uniqueId, nickname: name, comment: MOCK_COMMENTS[Math.floor(Math.random() * MOCK_COMMENTS.length)] } };
  }
  if (preset === 'chill') {
    if (roll < 0.15) return { join: { uniqueId, nickname: name } };
    if (roll < 0.5) return { chat: { uniqueId, nickname: name, comment: MOCK_COMMENTS[Math.floor(Math.random() * MOCK_COMMENTS.length)] } };
    if (roll < 0.7) return { like: { uniqueId, nickname: name, count: 5 } };
    return null;
  }
  if (roll < 0.25) return { join: { uniqueId, nickname: name } };
  if (roll < 0.5) return { like: { uniqueId, nickname: name, count: 10 } };
  if (roll < 0.65) return { gift: { uniqueId, nickname: name, coins: 50, giftName: 'Finger Heart' } };
  return { chat: { uniqueId, nickname: name, comment: MOCK_COMMENTS[Math.floor(Math.random() * MOCK_COMMENTS.length)] } };
}

export function mockViewers() {
  return MOCK_NAMES.map((nickname, i) => ({
    uniqueId: `mock-${i}`,
    nickname,
    avatar: undefined as string | undefined,
  }));
}