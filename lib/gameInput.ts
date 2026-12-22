const ROSE_IDS = new Set(['5655']);

export function isRoseGift(giftName: string, giftId: number | string): boolean {
  const name = giftName.trim().toLowerCase();
  if (name === 'rose' || name === 'rosa' || name.includes('rose') || name.includes('rosa')) return true;
  return ROSE_IDS.has(String(giftId));
}