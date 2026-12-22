'use client';

import { formatDeliverySpeech } from '../../lib/chatOrder';
import type { DeliveryClip } from '../../lib/deliveryFromGift';
import UserAvatar from './UserAvatar';

export default function DeliveryFloatCard({ clip }: { clip: DeliveryClip }) {
  return (
    <div className="cart-delivery-float-card">
      <UserAvatar url={clip.avatarUrl} name={clip.nickname} size={52} />
      <p className="cart-delivery-speech">{formatDeliverySpeech(clip)}</p>
    </div>
  );
}