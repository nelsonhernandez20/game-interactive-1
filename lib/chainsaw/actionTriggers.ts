import type { GameSettings } from './gameSettings';
import { SHELL_TIERS } from './gameSettings';

export type TriggerWhen = 'join' | 'comment' | 'like' | 'gift';

export type TriggerThen =
  | { action: 'spawn' }
  | { action: 'grow'; amount?: number }
  | { action: 'upgrade'; tiers?: number }
  | { action: 'heal'; hp?: number };

export interface ActionTrigger {
  id: string;
  when: TriggerWhen;
  keyword?: string;
  minCoins?: number;
  then: TriggerThen[];
  enabled: boolean;
}

export const DEFAULT_TRIGGERS: ActionTrigger[] = [
  { id: 'join-spawn', when: 'join', then: [{ action: 'spawn' }], enabled: true },
  {
    id: 'comment-join',
    when: 'comment',
    keyword: 'join',
    then: [{ action: 'spawn' }],
    enabled: true,
  },
  {
    id: 'any-comment',
    when: 'comment',
    then: [{ action: 'spawn' }],
    enabled: false,
  },
  {
    id: 'like-grow',
    when: 'like',
    then: [{ action: 'grow' }],
    enabled: true,
  },
  {
    id: 'gift-upgrade',
    when: 'gift',
    minCoins: 1,
    then: [{ action: 'grow' }, { action: 'upgrade' }],
    enabled: true,
  },
];

export interface ViewerAction {
  type: 'spawn' | 'grow' | 'upgrade' | 'heal';
  uniqueId: string;
  nickname: string;
  profilePictureUrl?: string;
  amount?: number;
  coins?: number;
}

export interface TriggerContext {
  uniqueId: string;
  nickname: string;
  profilePictureUrl?: string;
  comment?: string;
  likeCount?: number;
  coins?: number;
}

export function resolveTriggers(
  triggers: ActionTrigger[],
  when: TriggerWhen,
  ctx: TriggerContext,
  settings: GameSettings,
): ViewerAction[] {
  const out: ViewerAction[] = [];
  for (const t of triggers) {
    if (!t.enabled || t.when !== when) continue;
    if (when === 'comment' && t.keyword) {
      const kw = t.keyword.trim().toLowerCase();
      const text = (ctx.comment || '').trim().toLowerCase();
      if (kw && !text.includes(kw)) continue;
    }
    if (when === 'gift' && t.minCoins != null && (ctx.coins ?? 0) < t.minCoins) continue;

    for (const step of t.then) {
      if (step.action === 'spawn') {
        out.push({
          type: 'spawn',
          uniqueId: ctx.uniqueId,
          nickname: ctx.nickname,
          profilePictureUrl: ctx.profilePictureUrl,
        });
      }
      if (step.action === 'grow') {
        const likes = ctx.likeCount ?? settings.likesPerGrow;
        const stacks = Math.max(1, Math.floor(likes / settings.likesPerGrow));
        out.push({
          type: 'grow',
          uniqueId: ctx.uniqueId,
          nickname: ctx.nickname,
          profilePictureUrl: ctx.profilePictureUrl,
          amount: step.amount ?? stacks,
        });
      }
      if (step.action === 'upgrade') {
        const tiers = step.tiers ?? Math.min(SHELL_TIERS.length - 1, Math.floor((ctx.coins ?? 1) / 50) + 1);
        out.push({
          type: 'upgrade',
          uniqueId: ctx.uniqueId,
          nickname: ctx.nickname,
          profilePictureUrl: ctx.profilePictureUrl,
          amount: tiers,
          coins: ctx.coins,
        });
      }
      if (step.action === 'heal') {
        out.push({
          type: 'heal',
          uniqueId: ctx.uniqueId,
          nickname: ctx.nickname,
          amount: step.hp ?? 20,
        });
      }
    }
  }
  return out;
}