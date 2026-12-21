export const SECONDS_PER_ROSE = 10;

export interface PlayerCard {
  uniqueId: string;
  nickname: string;
  profilePictureUrl?: string;
}

export interface ActiveTurn extends PlayerCard {
  endsAt: number;
}

export interface QueuedTurn extends PlayerCard {
  seconds: number;
}

export interface ControlState {
  active: ActiveTurn | null;
  queue: QueuedTurn[];
}

export const EMPTY_CONTROL: ControlState = { active: null, queue: [] };

export function grantRoses(state: ControlState, player: PlayerCard, roses: number, now: number): ControlState {
  const extraSeconds = Math.max(1, roses) * SECONDS_PER_ROSE;

  if (state.active?.uniqueId === player.uniqueId) {
    return {
      ...state,
      active: {
        ...state.active,
        nickname: player.nickname,
        profilePictureUrl: player.profilePictureUrl || state.active.profilePictureUrl,
        endsAt: state.active.endsAt + extraSeconds * 1000,
      },
    };
  }

  const queue = state.queue.slice();
  const existing = queue.findIndex((entry) => entry.uniqueId === player.uniqueId);
  if (existing >= 0) {
    const current = queue[existing];
    queue[existing] = {
      ...current,
      nickname: player.nickname,
      profilePictureUrl: player.profilePictureUrl || current.profilePictureUrl,
      seconds: current.seconds + extraSeconds,
    };
  } else {
    queue.push({ ...player, seconds: extraSeconds });
  }

  if (!state.active) {
    const [next, ...rest] = queue;
    return {
      active: { ...next, endsAt: now + next.seconds * 1000 },
      queue: rest,
    };
  }

  return { ...state, queue };
}

export function expireIfNeeded(state: ControlState, now: number): ControlState {
  if (!state.active || now < state.active.endsAt) return state;
  if (state.queue.length === 0) return EMPTY_CONTROL;
  const [next, ...rest] = state.queue;
  return {
    active: { ...next, endsAt: now + next.seconds * 1000 },
    queue: rest,
  };
}

export function secondsLeft(active: ActiveTurn | null, now: number): number {
  if (!active) return 0;
  return Math.max(0, Math.ceil((active.endsAt - now) / 1000));
}
