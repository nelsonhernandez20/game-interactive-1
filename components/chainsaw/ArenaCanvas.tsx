'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { ArenaEngine } from '../../lib/chainsaw/arenaEngine';
import { SHELL_TIERS, type GameSettings } from '../../lib/chainsaw/gameSettings';
import type { ViewerAction } from '../../lib/chainsaw/actionTriggers';

export interface ArenaHandle {
  engine: ArenaEngine;
  apply: (actions: ViewerAction[]) => void;
  reset: () => void;
}

interface Props {
  settings: GameSettings;
  paused?: boolean;
  overlayMode?: boolean;
  className?: string;
}

const ArenaCanvas = forwardRef<ArenaHandle, Props>(function ArenaCanvas(
  { settings, paused = false, overlayMode = false, className },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<ArenaEngine | null>(null);
  const rafRef = useRef(0);
  const lastTs = useRef(0);

  useEffect(() => {
    engineRef.current = new ArenaEngine();
    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useImperativeHandle(ref, () => ({
    engine: engineRef.current!,
    apply(actions: ViewerAction[]) {
      engineRef.current?.applyActions(actions);
    },
    reset() {
      engineRef.current?.resetRound();
    },
  }));

  useEffect(() => {
    engineRef.current?.setSettings(settings);
  }, [settings]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.paused = paused;
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth ?? 360;
      const h = parent?.clientHeight ?? 640;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      engine.resize(w, h);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement ?? canvas);

    const frame = (ts: number) => {
      const dt = lastTs.current ? ts - lastTs.current : 16;
      lastTs.current = ts;
      engine.tick(dt);
      draw(ctx, engine, settings, overlayMode);
      rafRef.current = requestAnimationFrame(frame);
    };
    rafRef.current = requestAnimationFrame(frame);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(rafRef.current);
    };
  }, [settings, overlayMode]);

  return <canvas ref={canvasRef} className={className} aria-label="Arena Chainsaw Clash" />;
});

export default ArenaCanvas;

function draw(
  ctx: CanvasRenderingContext2D,
  engine: ArenaEngine,
  settings: GameSettings,
  overlayMode: boolean,
) {
  const { width, height } = engine;
  ctx.clearRect(0, 0, width, height);

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, settings.backgroundColor);
  grad.addColorStop(1, '#05070a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = settings.floorColor;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, height * 0.12, width, height * 0.88);
  ctx.globalAlpha = 1;

  if (settings.showGrid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let x = 0; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 28);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 28; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  if (!overlayMode) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, width, 28);
    ctx.fillStyle = '#e8f4ff';
    ctx.font = 'bold 11px system-ui,sans-serif';
    ctx.fillText('CHAINSAW CLASH', 10, 18);
    const t = engine.remainingSec();
    const mins = String(Math.floor(t / 60)).padStart(2, '0');
    const secs = String(t % 60).padStart(2, '0');
    ctx.textAlign = 'right';
    ctx.fillText(`${mins}:${secs}`, width - 10, 18);
    ctx.textAlign = 'left';
  }

  for (const p of engine.particles) {
    ctx.globalAlpha = clamp(p.life / 400, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const sorted = [...engine.blobs].sort((a, b) => a.radius - b.radius);
  for (const b of sorted) {
    drawBlob(ctx, engine, b);
  }

  drawHud(ctx, engine, settings, overlayMode);
}

function drawBlob(ctx: CanvasRenderingContext2D, engine: ArenaEngine, b: import('../../lib/chainsaw/arenaEngine').ArenaBlob) {
  const tier = SHELL_TIERS[b.tier] ?? SHELL_TIERS[0];
  const isLeader = engine.leaderId === b.id;

  ctx.save();
  ctx.translate(b.x, b.y);

  ctx.beginPath();
  ctx.arc(0, 0, b.radius + 5, 0, Math.PI * 2);
  ctx.strokeStyle = tier.color;
  ctx.lineWidth = 4;
  ctx.stroke();

  const img = engine.getAvatarImage(b.avatarUrl);
  ctx.beginPath();
  ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    ctx.drawImage(img, -b.radius, -b.radius, b.radius * 2, b.radius * 2);
  } else {
    const hue = hashHue(b.uniqueId);
    ctx.fillStyle = `hsl(${hue} 55% 45%)`;
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.floor(b.radius * 0.7)}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.name.slice(0, 1).toUpperCase(), 0, 1);
  }
  ctx.restore();

  const sawCount = 1 + Math.min(2, b.tier);
  for (let i = 0; i < sawCount; i++) {
    const ang = b.sawAngle + (Math.PI * 2 * i) / sawCount;
    const arm = b.radius + 14 + b.tier * 3;
    const sx = b.x + Math.cos(ang) * arm;
    const sy = b.y + Math.sin(ang) * arm;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ang + Math.PI * 0.25);
    ctx.fillStyle = tier.sawColor;
    ctx.beginPath();
    const teeth = 8;
    for (let t = 0; t < teeth; t++) {
      const a = (Math.PI * 2 * t) / teeth;
      const r = t % 2 === 0 ? 10 : 6;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (t === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const barW = b.radius * 2;
  const hpPct = clamp(b.hp / b.maxHp, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(b.x - barW / 2, b.y - b.radius - 10, barW, 4);
  ctx.fillStyle = hpPct > 0.35 ? '#5dff7a' : '#ff5555';
  ctx.fillRect(b.x - barW / 2, b.y - b.radius - 10, barW * hpPct, 4);

  ctx.fillStyle = '#fff';
  ctx.font = '10px system-ui,sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(b.name.length > 12 ? `${b.name.slice(0, 11)}…` : b.name, b.x, b.y + b.radius + 14);

  if (isLeader) {
    ctx.font = '14px system-ui';
    ctx.fillText('👑', b.x, b.y - b.radius - 18);
  }
}

function drawHud(
  ctx: CanvasRenderingContext2D,
  engine: ArenaEngine,
  settings: GameSettings,
  overlayMode: boolean,
) {
  const pad = 8;
  const leaders = [...engine.blobs].sort((a, b) => b.kills - a.kills).slice(0, settings.leaderboardCount);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(pad, 34, 120, 12 + leaders.length * 16);
  ctx.fillStyle = '#aaf0ff';
  ctx.font = 'bold 10px system-ui';
  ctx.fillText('TOP KILLS', pad + 6, 46);
  ctx.font = '10px system-ui';
  ctx.fillStyle = '#fff';
  leaders.forEach((b, i) => {
    ctx.fillText(`${i + 1}. ${b.name} (${b.kills})`, pad + 6, 58 + i * 16);
  });

  const banner = engine.banners[0];
  if (banner) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 18px system-ui';
    ctx.fillStyle = banner.kind === 'streak' ? '#ffcc00' : '#ff8866';
    ctx.fillText(banner.sub ?? banner.text, engine.width / 2, engine.height * 0.22);
    if (banner.sub && banner.sub !== banner.text) {
      ctx.font = '12px system-ui';
      ctx.fillStyle = '#fff';
      ctx.fillText(banner.text, engine.width / 2, engine.height * 0.22 + 18);
    }
    ctx.textAlign = 'left';
  }

  if (engine.frenzy) {
    ctx.fillStyle = 'rgba(255,40,40,0.25)';
    ctx.fillRect(0, 0, engine.width, engine.height);
    if (!overlayMode) {
      ctx.font = 'bold 14px system-ui';
      ctx.fillStyle = '#ff4444';
      ctx.textAlign = 'center';
      ctx.fillText('FRENZY', engine.width / 2, 80);
      ctx.textAlign = 'left';
    }
  }
}

function hashHue(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}