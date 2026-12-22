'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import CartScene from './CartScene';
import {
  deliveryFromChat,
  formatDeliverySpeech,
  parseChatOrder,
  CHAT_ORDER_HELP,
} from '../../lib/chatOrder';
import { menuItemById } from '../../lib/cartMenu';
import { deliveryFromGift, type DeliveryClip } from '../../lib/deliveryFromGift';
import { armAmbientMusicOnUserGesture, startAmbientMusic, stopAmbientMusic } from '../../lib/ambientMusic';
import { primeSpeechVoices, setSpeechEnabled, speakChatLine, speakLine } from '../../lib/speech';
import type { ChatEvent, GiftEvent, TikTokLiveEvent } from '../../types/tiktok';

type LinkStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'ended';

export default function CartLiveDesk() {
  const sourceRef = useRef<EventSource | null>(null);
  const aliveRef = useRef(false);
  const seenGifts = useRef(new Set<string>());
  const seenChatOrders = useRef(new Set<string>());
  const chatCooldown = useRef(new Map<string, number>());
  const deliveryQueue = useRef<DeliveryClip[]>([]);
  const deliveryPlaying = useRef(false);
  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<LinkStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState('Desconectado del directo.');
  const [signerLine, setSignerLine] = useState('Revisando el servidor de firmas...');
  const [chatLine, setChatLine] = useState('');
  const [note, setNote] = useState(CHAT_ORDER_HELP);
  const [served, setServed] = useState(0);
  const [delivery, setDelivery] = useState<DeliveryClip | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);

  const playNextDelivery = useCallback(() => {
    const next = deliveryQueue.current.shift() ?? null;
    if (!next) {
      deliveryPlaying.current = false;
      setDelivery(null);
      setNote(CHAT_ORDER_HELP);
      return;
    }
    deliveryPlaying.current = true;
    setDelivery(next);
    const line = formatDeliverySpeech(next);
    setNote(line);
    speakLine(line);
  }, []);

  const enqueueDelivery = useCallback(
    (clip: DeliveryClip) => {
      deliveryQueue.current.push(clip);
      if (!deliveryPlaying.current) playNextDelivery();
    },
    [playNextDelivery],
  );

  const onDeliveryDone = useCallback(() => {
    setServed((n) => n + 1);
    setDelivery(null);
    window.setTimeout(playNextDelivery, 350);
  }, [playNextDelivery]);

  const onChat = useCallback(
    (event: ChatEvent) => {
      const who = event.nickname || event.uniqueId;
      setChatLine(`${who}: ${event.comment}`);
      speakChatLine(who, event.comment);

      const itemId = parseChatOrder(event.comment);
      if (!itemId) return;

      const dedupeKey = `${event.uniqueId}-${event.id}-${itemId}`;
      if (seenChatOrders.current.has(dedupeKey)) return;

      const now = Date.now();
      const last = chatCooldown.current.get(event.uniqueId) ?? 0;
      if (now - last < 6000) return;
      chatCooldown.current.set(event.uniqueId, now);
      seenChatOrders.current.add(dedupeKey);

      const item = menuItemById(itemId);
      if (item.requiresRose) {
        const msg = `${who}: ${item.label} es premium. Manda una rosa o un regalo.`;
        setNote(msg);
        speakLine(msg);
        return;
      }

      enqueueDelivery(deliveryFromChat(event, itemId));
    },
    [enqueueDelivery],
  );

  const onGift = useCallback(
    (event: GiftEvent) => {
      if (!event.repeatEnd) return;
      if (seenGifts.current.has(event.id)) return;
      seenGifts.current.add(event.id);
      enqueueDelivery(deliveryFromGift(event));
    },
    [enqueueDelivery],
  );

  const onLiveEvent = useCallback(
    (event: TikTokLiveEvent) => {
      if (event.type === 'status') {
        setStatus(event.status);
        if (event.message) setStatusMessage(event.message);
        return;
      }
      if (event.type === 'chat') onChat(event);
      if (event.type === 'gift') onGift(event);
    },
    [onChat, onGift],
  );

  const generation = useRef(0);

  const closeSource = useCallback(() => {
    const source = sourceRef.current;
    sourceRef.current = null;
    if (!source) return;
    source.onmessage = null;
    source.onerror = null;
    source.close();
  }, []);

  const disconnect = useCallback(
    (user: string) => {
      generation.current += 1;
      aliveRef.current = false;
      closeSource();
      const clean = user.trim().replace(/^@/, '');
      if (clean) {
        fetch(`/api/tiktok/stream?username=${encodeURIComponent(clean)}`, { method: 'POST' }).catch(() => {});
      }
      setStatus('disconnected');
      setStatusMessage('Desconectado.');
    },
    [closeSource],
  );

  const connect = useCallback(
    async (user: string) => {
      const clean = user.trim().replace(/^@/, '');
      if (!clean) return;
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
    },
    [closeSource, onLiveEvent],
  );

  useEffect(() => {
    primeSpeechVoices();
    setSpeechEnabled(true);
    const disarm = armAmbientMusicOnUserGesture();
    return () => {
      disarm();
      stopAmbientMusic();
      aliveRef.current = false;
      sourceRef.current?.close();
    };
  }, []);

  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const params = new URLSearchParams(window.location.search);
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
        const data = (await res.json().catch(() => null)) as { ok?: boolean; url?: string } | null;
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

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    startAmbientMusic();
    if (status === 'connecting' || status === 'connected') disconnect(username);
    else connect(username);
  }

  function toggleVoice() {
    const next = !voiceOn;
    setVoiceOn(next);
    setSpeechEnabled(next);
    startAmbientMusic();
  }

  const linked = status === 'connecting' || status === 'connected';

  return (
    <div className="app hotdog-app cart-app">
      <CartScene delivery={delivery} onDeliveryDone={onDeliveryDone} />
      <p className="cart-stream-slogan" aria-live="polite">
        ¿Bajaste mucho? ¡Cómete algo!
      </p>
      <button
        type="button"
        className={`voice-toggle ${voiceOn ? 'on' : 'off'}`}
        onClick={toggleVoice}
        aria-pressed={voiceOn}
        aria-label={voiceOn ? 'Silenciar voz' : 'Activar voz'}
      >
        {voiceOn ? '🔊 Voz on' : '🔇 Voz off'}
      </button>
      <div className="hotdog-hud">
        <div className="hotdog-stats">
          <span>
            Entregas: <b>{served}</b>
          </span>
        </div>
        <p className="band-copy">
          Chat: <strong>pc</strong> perro · <strong>sc</strong> soda · <strong>px</strong> · <strong>burg</strong> ·{' '}
          <strong>ram</strong> · Regalo = entrega · <strong>🌹</strong> premium
        </p>
        <p className="band-note">{note}</p>
        {chatLine ? <p className="band-live">{chatLine}</p> : null}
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
            <button className="ghost" type="button" onClick={() => setSetupOpen(false)}>
              Ocultar
            </button>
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
    </div>
  );
}

function statusLabel(status: LinkStatus): string {
  if (status === 'connected') return 'En vivo';
  if (status === 'connecting') return 'Conectando';
  if (status === 'error') return 'Error';
  if (status === 'ended') return 'Directo cerrado';
  return 'Sin conectar';
}