import { DEFAULT_GAME_SETTINGS, SHELL_TIERS, type GameSettings } from './gameSettings';
import type { ViewerAction } from './actionTriggers';

export interface ArenaBlob {
  id: string;
  uniqueId: string;
  name: string;
  avatarUrl?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  tier: number;
  kills: number;
  sawAngle: number;
  isBot: boolean;
  invulnUntil: number;
  likeBuffer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

export interface KillBanner {
  text: string;
  sub?: string;
  until: number;
  kind: 'kill' | 'streak' | 'event';
}

export interface ChatRow {
  id: string;
  kind: 'join' | 'chat' | 'like' | 'gift';
  who: string;
  text: string;
  avatar?: string;
  ts: number;
}

let nextBot = 0;

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function dist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export class ArenaEngine {
  width = 400;
  height = 700;
  settings: GameSettings = { ...DEFAULT_GAME_SETTINGS };
  blobs: ArenaBlob[] = [];
  particles: Particle[] = [];
  banners: KillBanner[] = [];
  feed: ChatRow[] = [];
  paused = false;
  frenzy = false;
  frenzyUntil = 0;
  roundEndsAt = 0;
  leaderId: string | null = null;
  private lastIdleSpawn = 0;
  private avatarCache = new Map<string, HTMLImageElement | 'loading' | 'fail'>();

  constructor() {
    this.resetRound();
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
  }

  setSettings(s: GameSettings) {
    this.settings = s;
  }

  resetRound() {
    this.blobs = [];
    this.particles = [];
    this.banners = [];
    this.roundEndsAt = Date.now() + this.settings.roundDurationSec * 1000;
    for (let i = 0; i < 4; i++) this.spawnBot();
  }

  pushFeed(row: Omit<ChatRow, 'id' | 'ts'> & { id?: string }) {
    const entry: ChatRow = {
      id: row.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      kind: row.kind,
      who: row.who,
      text: row.text,
      avatar: row.avatar,
    };
    this.feed.unshift(entry);
    if (this.feed.length > 80) this.feed.length = 80;
  }

  applyActions(actions: ViewerAction[]) {
    for (const a of actions) {
      if (a.type === 'spawn') this.spawnViewer(a.uniqueId, a.nickname, a.profilePictureUrl);
      if (a.type === 'grow') this.growViewer(a.uniqueId, a.amount ?? 1);
      if (a.type === 'upgrade') this.upgradeViewer(a.uniqueId, a.amount ?? 1, a.coins);
      if (a.type === 'heal') this.healViewer(a.uniqueId, a.amount ?? 20);
    }
  }

  spawnViewer(uniqueId: string, nickname: string, avatarUrl?: string) {
    const existing = this.blobs.find((b) => b.uniqueId === uniqueId && !b.isBot);
    if (existing) {
      existing.maxHp += 8;
      existing.hp = Math.min(existing.maxHp, existing.hp + 12);
      return existing;
    }
    if (this.blobs.filter((b) => !b.isBot).length >= this.settings.maxBlobs) {
      const bot = this.blobs.find((b) => b.isBot);
      if (bot) this.removeBlob(bot.id);
      else return null;
    }
    const r = this.settings.baseBlobRadius;
    const blob: ArenaBlob = {
      id: `p-${uniqueId}-${Date.now()}`,
      uniqueId,
      name: nickname,
      avatarUrl,
      x: rand(r + 8, this.width - r - 8),
      y: rand(r + 40, this.height - r - 8),
      vx: rand(-2.2, 2.2),
      vy: rand(-2.2, 2.2),
      radius: r,
      hp: 100,
      maxHp: 100,
      tier: 0,
      kills: 0,
      sawAngle: rand(0, Math.PI * 2),
      isBot: false,
      invulnUntil: Date.now() + 800,
      likeBuffer: 0,
    };
    this.blobs.push(blob);
    this.pushFeed({ kind: 'join', who: nickname, text: 'entró a la arena', avatar: avatarUrl });
    if (avatarUrl) this.loadAvatar(avatarUrl);
    return blob;
  }

  spawnBot() {
    nextBot += 1;
    const r = this.settings.baseBlobRadius * 0.92;
    const blob: ArenaBlob = {
      id: `bot-${nextBot}`,
      uniqueId: `bot-${nextBot}`,
      name: `Bot ${nextBot}`,
      x: rand(r, this.width - r),
      y: rand(r + 30, this.height - r),
      vx: rand(-1.8, 1.8),
      vy: rand(-1.8, 1.8),
      radius: r,
      hp: 80,
      maxHp: 80,
      tier: Math.floor(rand(0, 2)),
      kills: 0,
      sawAngle: rand(0, Math.PI * 2),
      isBot: true,
      invulnUntil: 0,
      likeBuffer: 0,
    };
    this.blobs.push(blob);
    return blob;
  }

  growViewer(uniqueId: string, stacks: number) {
    const b = this.blobs.find((x) => x.uniqueId === uniqueId);
    if (!b) return;
    const grow = this.settings.sizePerLike * stacks * 3;
    b.radius = clamp(b.radius + grow, this.settings.baseBlobRadius * 0.8, this.settings.baseBlobRadius * 2.4);
    b.maxHp += 5 * stacks;
    b.hp = Math.min(b.maxHp, b.hp + 8 * stacks);
  }

  upgradeViewer(uniqueId: string, tierJump: number, coins?: number) {
    const b = this.blobs.find((x) => x.uniqueId === uniqueId);
    if (!b) return;
    const coinBoost = coins ? Math.floor(coins / this.settings.hpPerCoin) : 0;
    b.maxHp += coinBoost * 2 + tierJump * 15;
    b.hp = b.maxHp;
    b.tier = clamp(b.tier + tierJump, 0, SHELL_TIERS.length - 1);
    b.radius = clamp(b.radius + tierJump * 2, 16, this.settings.baseBlobRadius * 2.6);
  }

  healViewer(uniqueId: string, hp: number) {
    const b = this.blobs.find((x) => x.uniqueId === uniqueId);
    if (!b) return;
    b.hp = clamp(b.hp + hp, 0, b.maxHp);
  }

  removeBlob(id: string) {
    this.blobs = this.blobs.filter((b) => b.id !== id);
  }

  killRandom() {
    if (!this.blobs.length) return;
    const target = this.blobs[Math.floor(Math.random() * this.blobs.length)];
    this.damageBlob(target, target.hp + 1, null);
  }

  spawnCrowd(n: number) {
    for (let i = 0; i < n; i++) {
      this.spawnViewer(`sim-${Date.now()}-${i}`, `Fan${Math.floor(rand(100, 999))}`);
    }
  }

  startFrenzy(sec = 25) {
    this.frenzy = true;
    this.frenzyUntil = Date.now() + sec * 1000;
    this.banners.push({ text: 'FRENZY', sub: 'Daño x2', until: this.frenzyUntil, kind: 'event' });
  }

  getAvatarImage(url?: string): HTMLImageElement | null {
    if (!url) return null;
    const v = this.avatarCache.get(url);
    if (v && v !== 'loading' && v !== 'fail') return v;
    return null;
  }

  loadAvatar(url: string) {
    if (this.avatarCache.has(url)) return;
    this.avatarCache.set(url, 'loading');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => this.avatarCache.set(url, img);
    img.onerror = () => this.avatarCache.set(url, 'fail');
    const proxied = url.startsWith('/') ? url : `/api/avatar?url=${encodeURIComponent(url)}`;
    img.src = proxied;
  }

  tick(dt: number) {
    if (this.paused) return;
    const now = Date.now();
    if (this.frenzy && now > this.frenzyUntil) this.frenzy = false;

    if (this.blobs.length < 3 && now - this.lastIdleSpawn > this.settings.idleBotTimeoutSec * 1000) {
      this.spawnBot();
      this.lastIdleSpawn = now;
    }

    const leader = [...this.blobs].sort((a, b) => b.kills - a.kills || b.radius - a.radius)[0];
    this.leaderId = leader?.id ?? null;

    for (const b of this.blobs) {
      b.sawAngle += dt * (this.frenzy ? 0.012 : 0.008) * (1 + b.tier * 0.15);
      b.x += b.vx * dt * 0.06;
      b.y += b.vy * dt * 0.06;
      if (b.x < b.radius) {
        b.x = b.radius;
        b.vx = Math.abs(b.vx) * 0.9;
      }
      if (b.x > this.width - b.radius) {
        b.x = this.width - b.radius;
        b.vx = -Math.abs(b.vx) * 0.9;
      }
      if (b.y < b.radius + 24) {
        b.y = b.radius + 24;
        b.vy = Math.abs(b.vy) * 0.9;
      }
      if (b.y > this.height - b.radius) {
        b.y = this.height - b.radius;
        b.vy = -Math.abs(b.vy) * 0.9;
      }
      if (b.isBot) {
        b.vx += rand(-0.08, 0.08);
        b.vy += rand(-0.08, 0.08);
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 2.8) {
          b.vx *= 0.92;
          b.vy *= 0.92;
        }
      }
    }

    const pairSnap = [...this.blobs];
    for (let i = 0; i < pairSnap.length; i++) {
      for (let j = i + 1; j < pairSnap.length; j++) {
        const a = this.blobs.find((b) => b.id === pairSnap[i].id);
        const b = this.blobs.find((b) => b.id === pairSnap[j].id);
        if (!a || !b) continue;
        this.resolveBlobCollision(a, b);
        this.resolveSawDamage(a, b, dt);
        this.resolveSawDamage(b, a, dt);
      }
    }

    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt * 0.06;
      p.y += p.vy * dt * 0.06;
      return p.life > 0;
    });

    this.banners = this.banners.filter((b) => b.until > now);
  }

  private resolveBlobCollision(a: ArenaBlob | undefined, b: ArenaBlob | undefined) {
    if (!a || !b || a.id === b.id) return;
    const d = dist(a.x, a.y, b.x, b.y);
    const min = a.radius + b.radius;
    if (d >= min || d < 0.001) return;
    const nx = (b.x - a.x) / d;
    const ny = (b.y - a.y) / d;
    const overlap = (min - d) / 2;
    a.x -= nx * overlap;
    a.y -= ny * overlap;
    b.x += nx * overlap;
    b.y += ny * overlap;
    const dvn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (dvn > 0) return;
    const rest = 0.85;
    a.vx -= dvn * nx * rest;
    a.vy -= dvn * ny * rest;
    b.vx += dvn * nx * rest;
    b.vy += dvn * ny * rest;
  }

  private sawTip(blob: ArenaBlob, index: number, total: number) {
    const arm = blob.radius + 14 + blob.tier * 3;
    const ang = blob.sawAngle + (Math.PI * 2 * index) / total;
    return { x: blob.x + Math.cos(ang) * arm, y: blob.y + Math.sin(ang) * arm };
  }

  private resolveSawDamage(attacker: ArenaBlob | undefined, victim: ArenaBlob | undefined, dt: number) {
    if (!attacker || !victim || attacker.id === victim.id) return;
    const sawCount = 1 + Math.min(2, attacker.tier);
    const now = Date.now();
    if (victim.invulnUntil > now) return;
    const tier = SHELL_TIERS[attacker.tier] ?? SHELL_TIERS[0];
    for (let i = 0; i < sawCount; i++) {
      const tip = this.sawTip(attacker, i, sawCount);
      const d = dist(tip.x, tip.y, victim.x, victim.y);
      if (d < victim.radius + 6) {
        const base = (8 + attacker.tier * 2) * (dt / 16) * tier.dmgMult * (this.frenzy ? 2 : 1);
        this.damageBlob(victim, base, attacker);
        break;
      }
    }
  }

  private damageBlob(victim: ArenaBlob, amount: number, killer: ArenaBlob | null) {
    victim.hp -= amount;
    if (amount > 2) {
      for (let i = 0; i < 4; i++) {
        this.particles.push({
          x: victim.x + rand(-8, 8),
          y: victim.y + rand(-8, 8),
          vx: rand(-3, 3),
          vy: rand(-3, 3),
          life: rand(200, 500),
          color: this.frenzy ? '#ff6644' : '#cc2222',
          size: rand(2, 4),
        });
      }
    }
    if (victim.hp <= 0) {
      if (killer) {
        killer.kills += 1;
        killer.maxHp += 10;
        killer.hp = Math.min(killer.maxHp, killer.hp + 15);
        killer.radius = clamp(killer.radius + 1.2, 14, this.settings.baseBlobRadius * 2.8);
        const streak = killer.kills;
        let sub = `${killer.name} eliminó a ${victim.name}`;
        let kind: KillBanner['kind'] = 'kill';
        if (streak === 2) {
          sub = 'DOUBLE KILL';
          kind = 'streak';
        } else if (streak >= 5) {
          sub = 'RAMPAGE';
          kind = 'streak';
        }
        this.banners.push({ text: killer.name, sub, until: Date.now() + 2200, kind });
        if (this.settings.frenzyEnabled && streak % 7 === 0) this.startFrenzy(18);
      }
      this.removeBlob(victim.id);
      if (this.blobs.length < 2) this.spawnBot();
    }
  }

  remainingSec(): number {
    return Math.max(0, Math.ceil((this.roundEndsAt - Date.now()) / 1000));
  }
}