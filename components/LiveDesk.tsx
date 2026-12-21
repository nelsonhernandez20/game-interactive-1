'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import PuffleStage from './PuffleStage';
import {
  ControlState,
  EMPTY_CONTROL,
  expireIfNeeded,
  grantRoses,
  secondsLeft,
} from '../lib/controlQueue';
import {
  GameKey,
  LEVEL_EXIT,
  LEVEL_SLOTS,
  clickStage,
  isLevelGift,
  isRoseGift,
  isTypingTarget,
  letterToKey,
  physicalToGameKey,
  tapKey,
} from '../lib/gameInput';
import type { ChatEvent, GiftEvent, TikTokLiveEvent } from '../types/tiktok';

type LinkStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'ended';

const KEY_LABEL: Record<GameKey, string> = {
  Space: 'V',
  ArrowLeft: 'A',
  ArrowRight: 'D',
};

const LEVEL_PICK_MS = 20_000;
const FREE_HANDLES = new Set(['alek.45462']);

function handleOf(uniqueId: string): string {
  return uniqueId.replace(/^@/, '').trim().toLowerCase();
}

type LevelPick = {
  uniqueId: string;
  nickname: string;
  endsAt: number;
};

function levelNumber(comment: string): number | null {
  const text = comment.trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const value = Number(text);
  if (value < 1 || value > LEVEL_SLOTS.length) return null;
  return value;
}

function playerFrom(event: { uniqueId: string; nickname: string; profilePictureUrl?: string }) {
  return {
    uniqueId: event.uniqueId,
    nickname: event.nickname || event.uniqueId,
    profilePictureUrl: event.profilePictureUrl,
  };
}

export default function LiveDesk() {
  const playerRef = useRef<HTMLElement | null>(null);
  const controlRef = useRef<ControlState>(EMPTY_CONTROL);
  const sourceRef = useRef<EventSource | null>(null);
  const aliveRef = useRef(false);
  const seenGifts = useRef(new Set<string>());

  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<LinkStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState('Desconectado del directo.');
  const [signerLine, setSignerLine] = useState('Revisando el servidor de firmas...');
  const hostRef = useRef('');
  const [control, setControl] = useState<ControlState>(EMPTY_CONTROL);
  const [now, setNow] = useState(() => Date.now());
  const [lastTap, setLastTap] = useState('');
  const [levelNote, setLevelNote] = useState('');
  const [levelPick, setLevelPick] = useState<LevelPick | null>(null);
  const [bands, setBands] = useState({ top: 120, bottom: 120 });
  const [setupOpen, setSetupOpen] = useState(false);
  const [tools, setTools] = useState(false);
  const [simName, setSimName] = useState('Prueba');
  const [simLetter, setSimLetter] = useState('v');
  const [simNote, setSimNote] = useState('');
  const levelPickRef = useRef<LevelPick | null>(null);
  const levelTimer = useRef<number | null>(null);
  const playfieldRef = useRef<HTMLDivElement>(null);

  const commit = useCallback((next: ControlState) => {
    controlRef.current = next;
    setControl(next);
  }, []);

  const turnIsOpen = useCallback(() => {
    const active = controlRef.current.active;
    return Boolean(active && Date.now() < active.endsAt);
  }, []);

  const press = useCallback((gameKey: GameKey, who?: string, free = false) => {
    if (!free && !turnIsOpen()) return;
    tapKey(playerRef.current, gameKey);
    setLastTap(who ? `${who} pulsó ${KEY_LABEL[gameKey]}` : `Tecla ${KEY_LABEL[gameKey]}`);
  }, [turnIsOpen]);

  const rememberPick = useCallback((pick: LevelPick | null) => {
    levelPickRef.current = pick;
    setLevelPick(pick);
  }, []);

  const openLevel = useCallback((nickname: string, level: number) => {
    const slot = LEVEL_SLOTS[level - 1];
    if (!slot) return;
    setLevelNote(`${nickname} → nivel ${level}`);
    clickStage(playerRef.current, LEVEL_EXIT.x, LEVEL_EXIT.y);
    if (levelTimer.current) window.clearTimeout(levelTimer.current);
    levelTimer.current = window.setTimeout(() => {
      clickStage(playerRef.current, slot.x, slot.y);
    }, 900);
  }, []);

  const onChat = useCallback((event: ChatEvent) => {
    const pick = levelPickRef.current;
    const chosen = levelNumber(event.comment);
    if (pick && event.uniqueId === pick.uniqueId && Date.now() < pick.endsAt && chosen) {
      rememberPick(null);
      openLevel(event.nickname || event.uniqueId, chosen);
      return;
    }
    const gameKey = letterToKey(event.comment);
    const handle = handleOf(event.uniqueId);
    const listedFree = FREE_HANDLES.has(handle);
    const playsFree = listedFree || (Boolean(hostRef.current) && handle === hostRef.current);
    if (listedFree && chosen) {
      openLevel(event.nickname || event.uniqueId, chosen);
      return;
    }
    if (playsFree && gameKey) {
      press(gameKey, event.nickname, true);
      return;
    }
    const active = controlRef.current.active;
    if (!active || event.uniqueId !== active.uniqueId) return;
    if (Date.now() >= active.endsAt) return;
    if (!gameKey) return;
    press(gameKey, event.nickname);
  }, [openLevel, press, rememberPick]);

  const onGift = useCallback((event: GiftEvent) => {
    if (!event.repeatEnd) return;
    if (seenGifts.current.has(event.id)) return;
    if (isRoseGift(event.giftName, event.giftId)) {
      seenGifts.current.add(event.id);
      commit(grantRoses(controlRef.current, playerFrom(event), event.repeatCount || 1, Date.now()));
      return;
    }
    if (isLevelGift(event.giftName, event.giftId)) {
      seenGifts.current.add(event.id);
      rememberPick({
        uniqueId: event.uniqueId,
        nickname: event.nickname || event.uniqueId,
        endsAt: Date.now() + LEVEL_PICK_MS,
      });
      setLevelNote('');
    }
  }, [commit, rememberPick]);

  const onLiveEvent = useCallback((event: TikTokLiveEvent) => {
    if (event.type === 'status') {
      setStatus(event.status);
      if (event.message) setStatusMessage(event.message);
      return;
    }
    if (event.type === 'chat') onChat(event);
    if (event.type === 'gift') onGift(event);
  }, [onChat, onGift]);

  const generation = useRef(0);

  const closeSource = useCallback(() => {
    const source = sourceRef.current;
    sourceRef.current = null;
    if (!source) return;
    source.onmessage = null;
    source.onerror = null;
    source.close();
  }, []);

  const disconnect = useCallback((user: string) => {
    generation.current += 1;
    aliveRef.current = false;
    closeSource();
    const clean = user.trim().replace(/^@/, '');
    if (clean) {
      fetch(`/api/tiktok/stream?username=${encodeURIComponent(clean)}`, { method: 'POST' }).catch(() => {});
    }
    setStatus('disconnected');
    setStatusMessage('Desconectado.');
  }, [closeSource]);

  const connect = useCallback(async (user: string) => {
    const clean = user.trim().replace(/^@/, '');
    if (!clean) return;
    hostRef.current = clean.toLowerCase();
    const ticket = generation.current + 1;
    generation.current = ticket;
    aliveRef.current = false;
    closeSource();
    setStatus('connecting');
    setStatusMessage(`Conectando con @${clean}...`);
    await fetch(`/api/tiktok/stream?username=${encodeURIComponent(clean)}`, { method: 'POST' }).catch(() => {});
    if (generation.current !== ticket) return;

    aliveRef.current = true;
    const source = new EventSource(`/api/tiktok/stream?username=${encodeURIComponent(clean)}`);
    sourceRef.current = source;
    source.onmessage = (message) => {
      if (!aliveRef.current || generation.current !== ticket) return;
      try {
        onLiveEvent(JSON.parse(message.data) as TikTokLiveEvent);
      } catch (err) {
        console.error('No se pudo leer el evento del live', err);
      }
    };
    source.onerror = () => {
      if (!aliveRef.current || generation.current !== ticket) return;
      if (source.readyState === EventSource.CONNECTING) return;
      setStatus('error');
      setStatusMessage('Se cortó la página del juego. Ábrela de nuevo y vuelve a conectar.');
      setSetupOpen(true);
    };
  }, [closeSource, onLiveEvent]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const clock = Date.now();
      setNow(clock);
      const next = expireIfNeeded(controlRef.current, clock);
      if (next !== controlRef.current) commit(next);
      const pick = levelPickRef.current;
      if (pick && clock >= pick.endsAt) rememberPick(null);
    }, 200);
    return () => window.clearInterval(timer);
  }, [commit, rememberPick]);

  useEffect(() => {
    return () => {
      aliveRef.current = false;
      sourceRef.current?.close();
      if (levelTimer.current) window.clearTimeout(levelTimer.current);
    };
  }, []);

  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const params = new URLSearchParams(window.location.search);
    setTools(params.get('prueba') === '1');
    const live = (params.get('live') || '').trim().replace(/^@/, '');
    if (live) {
      setUsername(live);
      connect(live);
    }
  }, [connect]);

  useEffect(() => {
    if (status === 'connected') setSetupOpen(false);
    if (status === 'error' || status === 'ended') setSetupOpen(true);
  }, [status]);

  useEffect(() => {
    let gone = false;
    fetch('/api/tiktok/health')
      .then(async (res) => {
        const data = await res.json().catch(() => null) as { ok?: boolean; url?: string } | null;
        if (gone) return;
        const host = typeof data?.url === 'string' ? data.url.replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
        if (res.ok && data?.ok && host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
          setSignerLine(`Firmas conectadas a ${host}.`);
          return;
        }
        if (res.ok && data?.ok) {
          setSignerLine('Firmas en modo local.');
          return;
        }
        setSignerLine('Firmas: el servidor no responde.');
      })
      .catch(() => {
        if (!gone) setSignerLine('Firmas: no se pudo comprobar.');
      });
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    const field = playfieldRef.current;
    if (!field) return;
    const measure = () => {
      const canvas = playerRef.current?.shadowRoot?.querySelector('canvas');
      const fieldRect = field.getBoundingClientRect();
      if (!canvas || fieldRect.height < 10) return;
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / 750, rect.height / 600);
      const contentH = 600 * scale;
      const contentTop = rect.top + (rect.height - contentH) / 2;
      const top = Math.max(0, Math.round(contentTop - fieldRect.top));
      const bottom = Math.max(0, Math.round(fieldRect.bottom - (contentTop + contentH)));
      setBands((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(field);
    const timer = window.setInterval(measure, 400);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.isTrusted || event.repeat || isTypingTarget(event.target)) return;
      const gameKey = physicalToGameKey(event);
      if (!gameKey) return;
      event.preventDefault();
      event.stopPropagation();
      press(gameKey);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [press]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (status === 'connecting' || status === 'connected') disconnect(username);
    else connect(username);
  }

  function simulateRose(count: number) {
    const nickname = simName.trim() || 'Prueba';
    const uniqueId = `sim:${nickname.toLowerCase()}`;
    commit(grantRoses(controlRef.current, { uniqueId, nickname }, count, Date.now()));
    setSimNote(`${nickname} recibió ${count * 10}s por ${count} rosa${count === 1 ? '' : 's'}.`);
  }

  function simulateChat(raw: string) {
    const nickname = simName.trim() || 'Prueba';
    const uniqueId = `sim:${nickname.toLowerCase()}`;
    const pick = levelPickRef.current;
    const hostName = username.trim().replace(/^@/, '').toLowerCase();
    const handle = nickname.toLowerCase();
    const asFree = FREE_HANDLES.has(handle) || (Boolean(hostName) && handle === hostName);
    const choosing = Boolean(pick && pick.uniqueId === uniqueId && Date.now() < pick.endsAt);
    const active = controlRef.current.active;
    const playing = Boolean(active && active.uniqueId === uniqueId && Date.now() < active.endsAt);
    if (!choosing && !playing && !asFree) {
      setSimNote('Sin rosa no se juega. Un mini corazón y después un número cambia el nivel.');
      return;
    }
    if (hostName && handle === hostName) hostRef.current = hostName;
    onChat({
      type: 'chat',
      id: `sim-${Date.now()}`,
      uniqueId: asFree ? handle : uniqueId,
      nickname,
      comment: raw,
      timestamp: Date.now(),
    });
    if (levelNumber(raw)) setSimNote(`${nickname} eligió el nivel ${raw.trim()}.`);
    else setSimNote(letterToKey(raw) ? `${nickname} envió “${raw.trim()}”.` : 'Durante la rosa solo valen a, d o v.');
  }

  function simulateLevel() {
    const nickname = simName.trim() || 'Prueba';
    const uniqueId = `sim:${nickname.toLowerCase()}`;
    rememberPick({ uniqueId, nickname, endsAt: Date.now() + LEVEL_PICK_MS });
    setLevelNote('');
    setSimNote(`${nickname} mandó un mini corazón. Ahora envía el número del nivel.`);
  }

  const remaining = secondsLeft(control.active, now);
  const linked = status === 'connecting' || status === 'connected';
  const pickLeft = levelPick
    ? Math.min(20, Math.max(0, Math.ceil((levelPick.endsAt - now) / 1000)))
    : 0;

  return (
    <div className={tools ? 'app tools' : 'app'}>
      <div className="playfield" ref={playfieldRef}>
      <PuffleStage playerRef={playerRef} />
      <div className={bands.top < 110 ? 'band band-top compact' : 'band band-top'} style={{ height: bands.top }}>
        <p className="band-copy">
          <span className="gift" aria-hidden>🌹</span>
          Una rosa te da 10 segundos para controlar el juego.
        </p>
        <div className="symbol-row keys-row">
          <span>A ⬅️ izquierda</span>
          <span>D ➡️ derecha</span>
          <span>V 💥 disparar</span>
        </div>
        {control.active ? (
          <div className="turn-card">
            {control.active.profilePictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="avatar" alt="" src={control.active.profilePictureUrl} />
            ) : (
              <div className="avatar-fallback">{control.active.nickname.slice(0, 1).toUpperCase()}</div>
            )}
            <div>
              <div className="who">{control.active.nickname}</div>
              {lastTap ? <div className="hint">{lastTap}</div> : null}
            </div>
            <div className="timer">{remaining}</div>
          </div>
        ) : null}
        {control.queue.length > 0 ? (
          <div className="queue-line">
            En espera: {control.queue.map((entry) => `${entry.nickname} ${entry.seconds}s`).join(' · ')}
          </div>
        ) : null}
      </div>
      <div className={bands.bottom < 110 ? 'band band-bottom compact' : 'band band-bottom'} style={{ height: bands.bottom }}>
        <p className="band-copy">
          <MiniHeartGift />
          Un mini corazón y luego un número abre ese nivel.
        </p>
        {pickLeft > 0 && levelPick ? (
          <p className="band-live">{levelPick.nickname}, escribe el número del nivel · {pickLeft}s</p>
        ) : (
          <p className="band-note">Solo si ese nivel está disponible.</p>
        )}
        {levelNote ? <p className="band-live">{levelNote}</p> : null}
      </div>
      </div>

      {setupOpen ? (
        <form className="connect-sheet" onSubmit={onSubmit}>
          <input
            aria-label="Usuario de TikTok"
            placeholder="@usuario del directo"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            disabled={linked}
          />
          <div className="connect-actions">
            <button className={linked ? 'ghost' : 'primary'} type="submit">
              {linked ? 'Desconectar' : 'Conectar al live'}
            </button>
            <button className="ghost" type="button" onClick={() => setSetupOpen(false)}>Ocultar</button>
          </div>
          <p className="status-line">{statusMessage}</p>
          <p className="status-line">{signerLine}</p>
        </form>
      ) : (
        <button
          type="button"
          className={`connect-fab ${status}`}
          onClick={() => setSetupOpen(true)}
          aria-label="Abrir la conexión del live"
        >
          {statusLabel(status)}
        </button>
      )}

      {tools ? <section className="sim" aria-label="Probar sin live">
        <input aria-label="Nombre de prueba" value={simName} onChange={(event) => setSimName(event.target.value)} />
        <button className="primary" type="button" onClick={() => simulateRose(1)}>Simular rosa</button>
        <button className="ghost" type="button" onClick={() => simulateRose(3)}>3 rosas</button>
        <button className="ghost" type="button" onClick={simulateLevel}>Mini corazón</button>
        <input aria-label="Letra de prueba" value={simLetter} onChange={(event) => setSimLetter(event.target.value)} maxLength={8} />
        <button className="ghost" type="button" onClick={() => simulateChat(simLetter)}>Enviar letra</button>
        <div className="keys">
          <button type="button" onClick={() => press('ArrowLeft')}>A</button>
          <button type="button" onClick={() => press('ArrowRight')}>D</button>
          <button type="button" onClick={() => press('Space')}>V</button>
        </div>
        <div className="sim-note">{simNote || 'Sin rosa no se juega. Mini corazón y luego un número, del 1 al 12.'}</div>
      </section> : null}
    </div>
  );
}

function MiniHeartGift() {
  return (
    <svg className="gift-icon" viewBox="0 0 64 64" aria-hidden>
      <ellipse cx="33" cy="48" rx="14" ry="12" fill="#f6c445" />
      <rect x="14" y="30" width="11" height="24" rx="5.5" fill="#f6c445" transform="rotate(-32 19.5 42)" />
      <rect x="36" y="22" width="11" height="28" rx="5.5" fill="#f6c445" transform="rotate(28 41.5 36)" />
      <path
        fill="#ff3b5c"
        d="M32 28c-3.2-5.2-11-3.6-11 2.6 0 4.6 11 10.2 11 10.2S43 35.2 43 30.6c0-6.2-7.8-7.8-11-2.6z"
      />
    </svg>
  );
}

function statusLabel(status: LinkStatus): string {
  if (status === 'connected') return 'En vivo';
  if (status === 'connecting') return 'Conectando';
  if (status === 'error') return 'Error';
  if (status === 'ended') return 'Directo cerrado';
  return 'Sin conectar';
}
