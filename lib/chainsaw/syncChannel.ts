import type { GameSettings } from './gameSettings';
import type { ViewerAction } from './actionTriggers';

export const SYNC_CHANNEL = 'chainsaw-clash-v1';

export type SyncMessage =
  | { type: 'actions'; actions: ViewerAction[] }
  | { type: 'settings'; settings: GameSettings }
  | { type: 'pause'; paused: boolean }
  | { type: 'reset' };

export function postSync(msg: SyncMessage) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL);
    ch.postMessage(msg);
    ch.close();
  } catch {
    // ignore
  }
}

export function listenSync(handler: (msg: SyncMessage) => void) {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const ch = new BroadcastChannel(SYNC_CHANNEL);
  ch.onmessage = (ev) => handler(ev.data as SyncMessage);
  return () => ch.close();
}