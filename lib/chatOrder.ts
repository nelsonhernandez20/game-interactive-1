import type { ChatEvent } from '../types/tiktok';
import { menuItemById, type MenuItemId } from './cartMenu';
import type { DeliveryClip } from './deliveryFromGift';

/** Comandos en chat (una palabra, con o sin ! al inicio). */
const ALIASES: Record<string, MenuItemId> = {
  pc: 'hotdog-classic',
  clasico: 'hotdog-classic',
  clásico: 'hotdog-classic',
  perro: 'hotdog-classic',
  px: 'hotdog-loaded',
  completo: 'hotdog-loaded',
  sc: 'soda-free',
  soda: 'soda-free',
  cola: 'soda-free',
  burg: 'burger',
  burger: 'burger',
  b: 'burger',
  ram: 'ramen',
  ramen: 'ramen',
  rm: 'ramen',
};

export const CHAT_ORDER_HELP =
  'Chat: pc perro · sc soda · px completo · burg burger · ram ramen (¡ o ! opcional)';

function normalizeCommandToken(raw: string): string {
  return raw
    .replace(/^[@!?¡¿]+/g, '')
    .replace(/[!?.…,;:]+$/g, '')
    .trim();
}

export function parseChatOrder(comment: string): MenuItemId | null {
  const cleaned = comment
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  for (const word of cleaned.split(/\s+/)) {
    const token = normalizeCommandToken(word);
    if (!token) continue;
    const hit = ALIASES[token];
    if (hit) return hit;
  }
  return null;
}

export function deliveryFromChat(event: ChatEvent, itemId: MenuItemId): DeliveryClip {
  const item = menuItemById(itemId);
  const nickname = event.nickname || event.uniqueId;
  return {
    id: `chat-${event.id}-${itemId}`,
    nickname,
    avatarUrl: event.profilePictureUrl,
    itemId: item.id,
    itemLabel: item.label,
    requiresRose: item.requiresRose,
  };
}

export function formatDeliverySpeech(clip: Pick<DeliveryClip, 'itemLabel' | 'nickname'>): string {
  return `Aquí tienes tu ${clip.itemLabel}, ${clip.nickname}.`;
}