import { isRoseGift } from './gameInput';
import { itemForGiftRose, menuItemById, type MenuItemId } from './cartMenu';
import type { GiftEvent } from '../types/tiktok';

export type DeliveryClip = {
  id: string;
  nickname: string;
  avatarUrl?: string;
  itemId: MenuItemId;
  itemLabel: string;
  requiresRose: boolean;
};

export function deliveryFromGift(event: GiftEvent): DeliveryClip {
  const nickname = event.nickname || event.uniqueId;
  const rose = isRoseGift(event.giftName, event.giftId);
  const item = itemForGiftRose(rose);
  return {
    id: event.id,
    nickname,
    avatarUrl: event.profilePictureUrl,
    itemId: item.id,
    itemLabel: item.label,
    requiresRose: item.requiresRose,
  };
}

export function clipModelUrl(itemId: MenuItemId): string {
  return menuItemById(itemId).modelUrl;
}