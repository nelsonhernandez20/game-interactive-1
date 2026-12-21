'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { isRoseGift } from '../lib/gameInput';
import {
  Board,
  aiMove,
  cellFromComment,
  boardWithAiOpening,
  isDraw,
  winnerOf,
} from '../lib/vieja';
import type { ChatEvent, GiftEvent, TikTokLiveEvent } from '../types/tiktok';

type LinkStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'ended';

type Hero = {
  nickname: string;
  profilePictureUrl?: string;
};

export default function LiveDesk() {
  const sourceRef = useRef<EventSource | null>(null);
  const aliveRef = useRef(false);
  const seenGifts = useRef(new Set<string>());
  const boardRef = useRef<Board>(boardWithAiOpening());
  const lockRef = useRef(false);
  const roundTimer = useRef<number | null>(null);

  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<LinkStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState('Desconectado del directo.');
  const [signerLine, setSignerLine] = useState('Revisando el servidor de firmas...');
  const [chatLine, setChatLine] = useState('');
  const [note, setNote] = useState('La IA abrió. Escribe el número de la casilla.');
  const [board, setBoard] = useState<Board>(boardWithAiOpening);
  const [score, setScore] = useState({ ia: 0, humanos: 0 });
  const [hero, setHero] = useState<Hero | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [tools, setTools] = useState(false);
  const [simName, setSimName] = useState('alek.45462');
  const [simLetter, setSimLetter] = useState('5');
  const [simNote, setSimNote] = useState('');

  const showBoard = useCallback((next: Board) => {
    boardRef.current = next;
    setBoard(next);
  }, []);

  const finishRound = useCallback((next: Board, result: 'O' | 'X' | 'draw', heroNext: Hero | null) => {
    showBoard(next);
    lockRef.current = true;
    if (result === 'O') {
      setScore((current) => ({ ...current, humanos: current.humanos + 1 }));
      setHero(heroNext);
      setNote(`${heroNext?.nickname || 'Humanos'} ganó esta partida.`);
    } else if (result === 'X') {
      setScore((current) => ({ ...current, ia: current.ia + 1 }));
      setHero(null);
      setNote('Ganó la IA.');
    } else {
      setHero(null);
      setNote('Empate. El marcador sigue igual.');
    }
    if (roundTimer.current) window.clearTimeout(roundTimer.current);
    roundTimer.current = window.setTimeout(() => {
      showBoard(boardWithAiOpening());
      setHero(null);
      lockRef.current = false;
      setNote('La IA abrió. Escribe el número de la casilla.');
    }, 3200);
  }, [showBoard]);

  const resetMarcador = useCallback((who: string) => {
    if (roundTimer.current) window.clearTimeout(roundTimer.current);
    lockRef.current = false;
    setHero(null);
    setScore({ ia: 0, humanos: 0 });
    showBoard(boardWithAiOpening());
    setNote(`${who} reinició el marcador. La IA abrió de nuevo.`);
  }, [showBoard]);

  const onChat = useCallback((event: ChatEvent) => {
    const who = event.nickname || event.uniqueId;
    setChatLine(`${who}: ${event.comment}`);
    const cell = cellFromComment(event.comment);
    if (cell === null || lockRef.current) return;
    const next = boardRef.current.slice();
    if (next[cell]) {
      setNote('Esa casilla está ocupada.');
      return;
    }
    next[cell] = 'O';
    if (winnerOf(next) === 'O') {
      finishRound(next, 'O', {
        nickname: who,
        profilePictureUrl: event.profilePictureUrl,
      });
      return;
    }
    if (isDraw(next)) {
      finishRound(next, 'draw', null);
      return;
    }
    const answer = aiMove(next);
    if (answer !== null) next[answer] = 'X';
    if (winnerOf(next) === 'X') {
      finishRound(next, 'X', null);
      return;
    }
    if (isDraw(next)) {
      finishRound(next, 'draw', null);
      return;
    }
    showBoard(next);
    setNote(`${who} jugó en ${cell + 1}.`);
  }, [finishRound, showBoard]);

  const onGift = useCallback((event: GiftEvent) => {
    if (!event.repeatEnd) return;
    if (seenGifts.current.has(event.id)) return;
    if (isRoseGift(event.giftName, event.giftId)) {
      seenGifts.current.add(event.id);
      resetMarcador(event.nickname || event.uniqueId);
    }
  }, [resetMarcador]);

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
    return () => {
      aliveRef.current = false;
      sourceRef.current?.close();
      if (roundTimer.current) window.clearTimeout(roundTimer.current);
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

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (status === 'connecting' || status === 'connected') disconnect(username);
    else connect(username);
  }

  function simulateRose() {
    const nickname = simName.trim() || 'Prueba';
    resetMarcador(nickname);
    setSimNote(`${nickname} reinició el marcador.`);
  }

  function simulateChat(raw: string) {
    const nickname = simName.trim() || 'Prueba';
    onChat({
      type: 'chat',
      id: `sim-${Date.now()}`,
      uniqueId: nickname.toLowerCase(),
      nickname,
      comment: raw,
      timestamp: Date.now(),
    });
    setSimNote(cellFromComment(raw) !== null ? `${nickname} marcó la casilla ${raw.trim()}.` : 'Solo vale un número del 1 al 9.');
  }

  const linked = status === 'connecting' || status === 'connected';

  return (
    <div className={tools ? 'app tools' : 'app'}>
      <div className="vieja">
        <div className="scoreboard" aria-label="Marcador del directo">
          <div>
            <b>{score.ia}</b>
            <span>IA · ✕</span>
          </div>
          <div>
            <b>{score.humanos}</b>
            <span>Humanos · ○</span>
          </div>
        </div>
        <div className="board" aria-label="Tablero de la vieja">
          {board.map((cell, index) => (
            <div className="cell" key={index}>
              {cell === 'O' ? <span className="mark o">○</span> : null}
              {cell === 'X' ? <span className="mark x">✕</span> : null}
            </div>
          ))}
        </div>
        <p className="who-plays">La IA abre con la X. Ustedes juegan el círculo ○.</p>
        <div className="keypad" aria-hidden>
          {Array.from({ length: 9 }, (_, index) => (
            <span key={index}>{index + 1}</span>
          ))}
        </div>
        <p className="band-copy">
          <span className="gift" aria-hidden>🌹</span>
          Cualquiera escribe el número de la casilla. Una rosa reinicia el marcador.
        </p>
        <p className="band-note">{note}</p>
        {chatLine ? <p className="band-live">{chatLine}</p> : null}
        {hero ? (
          <div className="hero" role="status">
            {hero.profilePictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="" src={hero.profilePictureUrl} />
            ) : (
              <div className="avatar-fallback">{hero.nickname.slice(0, 1).toUpperCase()}</div>
            )}
            <p>{hero.nickname}</p>
            <span>sumó un punto a los humanos</span>
          </div>
        ) : null}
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
        <button className="primary" type="button" onClick={simulateRose}>Simular rosa</button>
        <input aria-label="Casilla de prueba" value={simLetter} onChange={(event) => setSimLetter(event.target.value)} maxLength={2} />
        <button className="ghost" type="button" onClick={() => simulateChat(simLetter)}>Enviar número</button>
        <div className="sim-note">{simNote || 'Todos juegan con un número del 1 al 9. La rosa reinicia el marcador.'}</div>
      </section> : null}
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
