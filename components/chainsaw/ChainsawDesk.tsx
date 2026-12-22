'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import ArenaCanvas, { type ArenaHandle } from './ArenaCanvas';
import PlayRulesOverlay from './PlayRulesOverlay';
import { DEFAULT_GAME_SETTINGS, type GameSettings } from '../../lib/chainsaw/gameSettings';
import {
  DEFAULT_TRIGGERS,
  resolveTriggers,
  type ActionTrigger,
  type ViewerAction,
} from '../../lib/chainsaw/actionTriggers';
import { mockViewers, randomSimEvent, simIntervalMs, type SimPreset } from '../../lib/chainsaw/simulator';
import { postSync } from '../../lib/chainsaw/syncChannel';
import type {
  ChatEvent,
  GiftEvent,
  JoinEvent,
  LikeEvent,
  TikTokLiveEvent,
} from '../../types/tiktok';

type LinkStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'ended';
type RightTab = 'sounds' | 'gifs' | 'music';
type GifterTab = 'live' | 'top';

interface FeedLine {
  id: string;
  kind: 'join' | 'chat' | 'like' | 'gift';
  who: string;
  text: string;
  avatar?: string;
}

export default function ChainsawDesk({
  overlayMode = false,
  playMode = false,
}: {
  overlayMode?: boolean;
  /** Solo arena + conexión TikTok, sin paneles (teléfono / pantalla compartida). */
  playMode?: boolean;
}) {
  const arenaRef = useRef<ArenaHandle>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const aliveRef = useRef(false);
  const generation = useRef(0);
  const simTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const likeAccum = useRef(new Map<string, number>());

  const [username, setUsername] = useState('');
  const [account, setAccount] = useState('default');
  const [status, setStatus] = useState<LinkStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState('Desconectado del directo.');
  const [signerLine, setSignerLine] = useState('Revisando firmas...');
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_GAME_SETTINGS);
  const [triggers, setTriggers] = useState<ActionTrigger[]>(DEFAULT_TRIGGERS);
  const [paused, setPaused] = useState(false);
  const [simOn, setSimOn] = useState(false);
  const [simPreset, setSimPreset] = useState<SimPreset>('active');
  const [feed, setFeed] = useState<FeedLine[]>([]);
  const [giftersLive, setGiftersLive] = useState<{ who: string; coins: number }[]>([]);
  const [rightTab, setRightTab] = useState<RightTab>('sounds');
  const [gifterTab, setGifterTab] = useState<GifterTab>('live');
  const [overlayUrlOpen, setOverlayUrlOpen] = useState(false);
  const [musicVol, setMusicVol] = useState(35);
  const [playSetupOpen, setPlaySetupOpen] = useState(false);

  const pushFeed = useCallback((row: Omit<FeedLine, 'id'>) => {
    setFeed((prev) => [{ ...row, id: `${Date.now()}-${Math.random().toString(36).slice(2, 5)}` }, ...prev].slice(0, 60));
  }, []);

  const dispatchActions = useCallback((actions: ViewerAction[]) => {
    if (!actions.length) return;
    arenaRef.current?.apply(actions);
    postSync({ type: 'actions', actions });
  }, []);

  const ctxFrom = useCallback(
    (uniqueId: string, nickname: string, profilePictureUrl?: string) => ({
      uniqueId,
      nickname,
      profilePictureUrl,
    }),
    [],
  );

  const onJoin = useCallback(
    (event: JoinEvent) => {
      pushFeed({ kind: 'join', who: event.nickname, text: 'se unió', avatar: event.profilePictureUrl });
      dispatchActions(resolveTriggers(triggers, 'join', ctxFrom(event.uniqueId, event.nickname, event.profilePictureUrl), settings));
    },
    [ctxFrom, dispatchActions, pushFeed, settings, triggers],
  );

  const onChat = useCallback(
    (event: ChatEvent) => {
      pushFeed({ kind: 'chat', who: event.nickname, text: event.comment, avatar: event.profilePictureUrl });
      dispatchActions(
        resolveTriggers(
          triggers,
          'comment',
          { ...ctxFrom(event.uniqueId, event.nickname, event.profilePictureUrl), comment: event.comment },
          settings,
        ),
      );
    },
    [ctxFrom, dispatchActions, pushFeed, settings, triggers],
  );

  const onLike = useCallback(
    (event: LikeEvent) => {
      const prev = likeAccum.current.get(event.uniqueId) ?? 0;
      const total = prev + event.likeCount;
      likeAccum.current.set(event.uniqueId, total);
      pushFeed({ kind: 'like', who: event.nickname, text: `+${event.likeCount} likes`, avatar: event.profilePictureUrl });
      const bursts = Math.floor(total / settings.likesPerGrow) - Math.floor(prev / settings.likesPerGrow);
      if (bursts > 0) {
        dispatchActions(
          resolveTriggers(
            triggers,
            'like',
            { ...ctxFrom(event.uniqueId, event.nickname, event.profilePictureUrl), likeCount: settings.likesPerGrow * bursts },
            settings,
          ),
        );
      }
    },
    [ctxFrom, dispatchActions, pushFeed, settings, triggers],
  );

  const onGift = useCallback(
    (event: GiftEvent) => {
      if (!event.repeatEnd) return;
      pushFeed({
        kind: 'gift',
        who: event.nickname,
        text: `${event.giftName} (${event.diamondCount})`,
        avatar: event.profilePictureUrl,
      });
      setGiftersLive((g) => {
        const next = [...g];
        const idx = next.findIndex((x) => x.who === event.nickname);
        if (idx >= 0) next[idx] = { who: event.nickname, coins: next[idx].coins + event.diamondCount };
        else next.push({ who: event.nickname, coins: event.diamondCount });
        return next.sort((a, b) => b.coins - a.coins).slice(0, 12);
      });
      dispatchActions(
        resolveTriggers(
          triggers,
          'gift',
          {
            ...ctxFrom(event.uniqueId, event.nickname, event.profilePictureUrl),
            coins: event.diamondCount,
          },
          settings,
        ),
      );
    },
    [ctxFrom, dispatchActions, pushFeed, settings, triggers],
  );

  const onLiveEvent = useCallback(
    (event: TikTokLiveEvent) => {
      if (event.type === 'status') {
        setStatus(event.status);
        if (event.message) setStatusMessage(event.message);
        return;
      }
      if (event.type === 'join') onJoin(event);
      if (event.type === 'chat') onChat(event);
      if (event.type === 'like') onLike(event);
      if (event.type === 'gift') onGift(event);
    },
    [onChat, onGift, onJoin, onLike],
  );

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
      setStatusMessage(`Conectando @${clean}...`);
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
          console.error(err);
        }
      };
      source.onerror = () => {
        if (!aliveRef.current || generation.current !== ticket) return;
        if (source.readyState === EventSource.CONNECTING) return;
        setStatus('error');
        setStatusMessage('Conexión perdida. Reconecta.');
      };
    },
    [closeSource, onLiveEvent],
  );

  useEffect(() => {
    return () => {
      aliveRef.current = false;
      sourceRef.current?.close();
      if (simTimer.current) clearInterval(simTimer.current);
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
    let gone = false;
    fetch('/api/tiktok/health')
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as { ok?: boolean; url?: string } | null;
        if (gone) return;
        if (res.ok && data?.ok) {
          const host = typeof data.url === 'string' ? data.url.replace(/^https?:\/\//, '') : '';
          setSignerLine(host && !host.includes('localhost') ? `Signer: ${host}` : 'Signer: local');
          return;
        }
        setSignerLine('Signer: sin respuesta');
      })
      .catch(() => {
        if (!gone) setSignerLine('Signer: error');
      });
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    if (!simOn) {
      if (simTimer.current) clearInterval(simTimer.current);
      simTimer.current = null;
      return;
    }
    simTimer.current = setInterval(() => {
      const tick = randomSimEvent(simPreset);
      if (!tick) return;
      if (tick.join) {
        onJoin({
          type: 'join',
          id: `sim-${Date.now()}`,
          uniqueId: tick.join.uniqueId,
          nickname: tick.join.nickname,
          timestamp: Date.now(),
        });
      }
      if (tick.chat) {
        onChat({
          type: 'chat',
          id: `sim-${Date.now()}`,
          uniqueId: tick.chat.uniqueId,
          nickname: tick.chat.nickname,
          comment: tick.chat.comment,
          timestamp: Date.now(),
        });
      }
      if (tick.like) {
        onLike({
          type: 'like',
          id: `sim-${Date.now()}`,
          uniqueId: tick.like.uniqueId,
          nickname: tick.like.nickname,
          likeCount: tick.like.count,
          timestamp: Date.now(),
        });
      }
      if (tick.gift) {
        onGift({
          type: 'gift',
          id: `sim-${Date.now()}`,
          uniqueId: tick.gift.uniqueId,
          nickname: tick.gift.nickname,
          giftId: 0,
          giftName: tick.gift.giftName,
          diamondCount: tick.gift.coins,
          repeatCount: 1,
          repeatEnd: true,
          timestamp: Date.now(),
        });
      }
    }, simIntervalMs(simPreset));
    return () => {
      if (simTimer.current) clearInterval(simTimer.current);
    };
  }, [onChat, onGift, onJoin, onLike, simOn, simPreset]);

  useEffect(() => {
    postSync({ type: 'settings', settings });
  }, [settings]);

  useEffect(() => {
    postSync({ type: 'pause', paused });
  }, [paused]);

  function onConnectSubmit(e: FormEvent) {
    e.preventDefault();
    if (status === 'connecting' || status === 'connected') disconnect(username);
    else connect(username);
  }

  function fireTest(kind: 'join' | 'grow' | 'upgrade' | 'crowd' | 'kill') {
    const mock = mockViewers()[Math.floor(Math.random() * mockViewers().length)];
    if (kind === 'join') {
      dispatchActions([{ type: 'spawn', uniqueId: mock.uniqueId, nickname: mock.nickname }]);
      pushFeed({ kind: 'join', who: mock.nickname, text: '(test)' });
    }
    if (kind === 'grow') {
      dispatchActions([{ type: 'spawn', uniqueId: mock.uniqueId, nickname: mock.nickname }]);
      dispatchActions([{ type: 'grow', uniqueId: mock.uniqueId, nickname: mock.nickname, amount: 2 }]);
    }
    if (kind === 'upgrade') {
      dispatchActions([{ type: 'spawn', uniqueId: mock.uniqueId, nickname: mock.nickname }]);
      dispatchActions([{ type: 'upgrade', uniqueId: mock.uniqueId, nickname: mock.nickname, amount: +2, coins: 100 }]);
    }
    if (kind === 'crowd') arenaRef.current?.engine.spawnCrowd(6);
    if (kind === 'kill') arenaRef.current?.engine.killRandom();
  }

  function restartSession() {
    arenaRef.current?.reset();
    postSync({ type: 'reset' });
    likeAccum.current.clear();
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const overlayPath = '/overlay';

  if (overlayMode) {
    return (
      <div className="chainsaw-overlay-wrap">
        <div className="chainsaw-phone chainsaw-phone--bare">
          <ArenaCanvas ref={arenaRef} settings={settings} paused={paused} overlayMode />
        </div>
      </div>
    );
  }

  if (playMode) {
    const linked = status === 'connecting' || status === 'connected';
    return (
      <div className="chainsaw-play">
        <ArenaCanvas ref={arenaRef} settings={settings} paused={paused} />
        <PlayRulesOverlay settings={settings} />
        <button
          type="button"
          className={`play-status ${status}`}
          onClick={() => setPlaySetupOpen(true)}
          aria-label="Estado y conexión del live"
        >
          {statusLabel(status)}
        </button>
        {playSetupOpen ? (
          <form
            className="play-sheet"
            onSubmit={(e) => {
              onConnectSubmit(e);
              if (status !== 'connecting') setPlaySetupOpen(false);
            }}
          >
            <p className="play-sheet-title">Chainsaw Clash</p>
            <p className="hint">Solo ves la arena. El público no necesita esta ventana si transmites pantalla.</p>
            <input
              placeholder="@tu usuario TikTok"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={linked}
            />
            <div className="btn-row">
              <button type="submit" className="btn primary">
                {linked ? 'Desconectar' : 'Conectar al live'}
              </button>
              <button type="button" className="btn ghost" onClick={() => setPlaySetupOpen(false)}>
                Cerrar
              </button>
            </div>
            <p className="hint">{statusMessage}</p>
            <p className="hint">{signerLine}</p>
            <a className="chainsaw-link play-desk-link" href="/">
              Abrir panel completo en PC
            </a>
          </form>
        ) : (
          <button type="button" className="play-fab" onClick={() => setPlaySetupOpen(true)} aria-label="Conexión">
            ⚙
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="chainsaw-app">
      <header className="chainsaw-topbar">
        <div>
          <strong>Chainsaw Clash</strong>
          <span className="chainsaw-sub">Livecade · arena interactiva</span>
        </div>
        <span className={`chainsaw-pill status-${status}`}>{statusLabel(status)}</span>
        <a className="chainsaw-link" href="/cart">
          Archivo: carrito 3D
        </a>
      </header>

      <div className="chainsaw-grid">
        <aside className="chainsaw-panel chainsaw-scroll">
          <section>
            <h3>Conexión</h3>
            <p className="hint">{statusMessage}</p>
            <p className="hint">{signerLine}</p>
            <label className="field">
              Cuenta
              <select value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value="default">Cuenta principal</option>
              </select>
            </label>
            <form className="stack" onSubmit={onConnectSubmit}>
              <input
                placeholder="@usuario TikTok"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={status === 'connecting' || status === 'connected'}
              />
              <button type="submit" className="btn primary">
                {status === 'connected' || status === 'connecting' ? 'Desconectar' : 'Conectar TikTok'}
              </button>
            </form>
          </section>

          <section>
            <h3>Live Simulator</h3>
            <div className="btn-row">
              {(['active', 'frenzy', 'chill'] as SimPreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`btn ghost ${simPreset === p ? 'on' : ''}`}
                  onClick={() => setSimPreset(p)}
                >
                  {p}
                </button>
              ))}
            </div>
            <button type="button" className={`btn ${simOn ? 'danger' : 'primary'}`} onClick={() => setSimOn((v) => !v)}>
              {simOn ? 'Detener simulador' : 'Iniciar simulador'}
            </button>
          </section>

          <section>
            <h3>Sesión</h3>
            <div className="btn-row">
              <button type="button" className="btn ghost" onClick={() => setPaused((p) => !p)}>
                {paused ? 'Reanudar' : 'Pausa'}
              </button>
              <button type="button" className="btn ghost" onClick={restartSession}>
                Reiniciar
              </button>
            </div>
          </section>

          <section>
            <h3>Probar acciones</h3>
            <div className="btn-row wrap">
              <button type="button" className="btn ghost" onClick={() => fireTest('join')}>
                Join
              </button>
              <button type="button" className="btn ghost" onClick={() => fireTest('grow')}>
                Grow
              </button>
              <button type="button" className="btn ghost" onClick={() => fireTest('upgrade')}>
                Upgrade
              </button>
              <button type="button" className="btn ghost" onClick={() => fireTest('crowd')}>
                Crowd
              </button>
              <button type="button" className="btn ghost" onClick={() => fireTest('kill')}>
                Kill
              </button>
            </div>
          </section>

          <section>
            <h3>Triggers</h3>
            <ul className="trigger-list">
              {triggers.map((t) => (
                <li key={t.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={t.enabled}
                      onChange={(e) =>
                        setTriggers((all) =>
                          all.map((x) => (x.id === t.id ? { ...x, enabled: e.target.checked } : x)),
                        )
                      }
                    />
                    {t.when}
                    {t.keyword ? ` "${t.keyword}"` : ''} → {t.then.map((s) => s.action).join(', ')}
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3>Juego</h3>
            <label className="field">
              Duración (s)
              <input
                type="number"
                min={60}
                max={3600}
                value={settings.roundDurationSec}
                onChange={(e) => setSettings((s) => ({ ...s, roundDurationSec: Number(e.target.value) || 300 }))}
              />
            </label>
            <label className="field">
              Máx. blobs
              <input
                type="number"
                min={6}
                max={40}
                value={settings.maxBlobs}
                onChange={(e) => setSettings((s) => ({ ...s, maxBlobs: Number(e.target.value) || 24 }))}
              />
            </label>
            <label className="field">
              Likes para crecer
              <input
                type="number"
                min={1}
                value={settings.likesPerGrow}
                onChange={(e) => setSettings((s) => ({ ...s, likesPerGrow: Number(e.target.value) || 10 }))}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.showGrid}
                onChange={(e) => setSettings((s) => ({ ...s, showGrid: e.target.checked }))}
              />
              Rejilla del suelo
            </label>
          </section>
        </aside>

        <main className="chainsaw-center">
          <div className="center-toolbar">
            <button type="button" className="btn ghost" onClick={() => setOverlayUrlOpen(true)}>
              URL overlay OBS
            </button>
          </div>
          <div className="chainsaw-phone">
            <ArenaCanvas ref={arenaRef} settings={settings} paused={paused} />
          </div>
        </main>

        <aside className="chainsaw-panel chainsaw-scroll">
          <h3>DJ Pad</h3>
          <div className="tab-row">
            {(['sounds', 'gifs', 'music'] as RightTab[]).map((tab) => (
              <button key={tab} type="button" className={`btn ghost ${rightTab === tab ? 'on' : ''}`} onClick={() => setRightTab(tab)}>
                {tab}
              </button>
            ))}
          </div>
          {rightTab === 'sounds' ? (
            <div className="pad-grid">
              {['Hit', 'Kill', 'Join', 'Airhorn', 'Boom', 'Coins'].map((s) => (
                <button key={s} type="button" className="pad">
                  {s}
                </button>
              ))}
            </div>
          ) : null}
          {rightTab === 'gifs' ? <p className="hint">Busca GIFs y dispara overlays (próximamente).</p> : null}
          {rightTab === 'music' ? (
            <label className="field">
              Volumen música
              <input type="range" min={0} max={100} value={musicVol} onChange={(e) => setMusicVol(Number(e.target.value))} />
            </label>
          ) : null}

          <h3>Chat en vivo</h3>
          <ul className="chat-feed">
            {feed.map((row) => (
              <li key={row.id}>
                <span className={`feed-tag ${row.kind}`}>{row.kind}</span>
                <strong>{row.who}</strong> {row.text}
              </li>
            ))}
            {!feed.length ? <li className="hint">Sin eventos aún.</li> : null}
          </ul>

          <h3>Regalos</h3>
          <div className="tab-row">
            <button type="button" className={`btn ghost ${gifterTab === 'live' ? 'on' : ''}`} onClick={() => setGifterTab('live')}>
              Live
            </button>
            <button type="button" className={`btn ghost ${gifterTab === 'top' ? 'on' : ''}`} onClick={() => setGifterTab('top')}>
              Top
            </button>
          </div>
          <ul className="gifter-list">
            {(gifterTab === 'live' ? giftersLive : [...giftersLive].sort((a, b) => b.coins - a.coins)).map((g) => (
              <li key={g.who}>
                <span>{g.who}</span>
                <b>{g.coins}</b>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {overlayUrlOpen ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <h3>Browser source (OBS / TikTok Live Studio)</h3>
            <p className="hint">URL transparente para capturar solo la arena:</p>
            <p className="hint">Solo teléfono (sin paneles):</p>
            <code className="overlay-url">{origin}/play?live=TU_USUARIO</code>
            <p className="hint">OBS / Live Studio (transparente, sincroniza con el panel en PC):</p>
            <code className="overlay-url">{origin}{overlayPath}</code>
            <div className="btn-row">
              <button
                type="button"
                className="btn primary"
                onClick={() => navigator.clipboard?.writeText(`${origin}${overlayPath}`)}
              >
                Copiar
              </button>
              <button type="button" className="btn ghost" onClick={() => setOverlayUrlOpen(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function statusLabel(status: LinkStatus) {
  if (status === 'connected') return 'En vivo';
  if (status === 'connecting') return 'Conectando';
  if (status === 'error') return 'Error';
  if (status === 'ended') return 'Cerrado';
  return 'Offline';
}