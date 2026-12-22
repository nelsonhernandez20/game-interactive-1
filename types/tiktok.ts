export interface ChatEvent {
  type: 'chat';
  id: string;
  uniqueId: string;
  nickname: string;
  comment: string;
  profilePictureUrl?: string;
  timestamp: number;
}

export interface GiftEvent {
  type: 'gift';
  id: string;
  uniqueId: string;
  nickname: string;
  profilePictureUrl?: string;
  giftId: number | string;
  giftName: string;
  diamondCount: number;
  repeatCount: number;
  repeatEnd: boolean;
  giftType?: number | null;
  timestamp: number;
}

export interface JoinEvent {
  type: 'join';
  id: string;
  uniqueId: string;
  nickname: string;
  profilePictureUrl?: string;
  timestamp: number;
}

export interface LikeEvent {
  type: 'like';
  id: string;
  uniqueId: string;
  nickname: string;
  profilePictureUrl?: string;
  likeCount: number;
  totalLikeCount?: number;
  timestamp: number;
}

export interface StatusEvent {
  type: 'status';
  status: 'disconnected' | 'connecting' | 'connected' | 'error' | 'ended';
  message?: string;
  roomId?: string;
  timestamp: number;
}

export type TikTokLiveEvent = ChatEvent | GiftEvent | JoinEvent | LikeEvent | StatusEvent;
