'use client';

import { useEffect, useState } from 'react';
import type { RufflePlayerElement } from '../types/ruffle';

const RUFFLE_CONFIG = {
  publicPath: '/ruffle/',
  autoplay: 'on',
  unmuteOverlay: 'hidden',
  letterbox: 'fullscreen',
  backgroundColor: '#000000',
  wmode: 'direct',
  scale: 'exactFit',
  quality: 'high',
  warnOnUnsupportedContent: false,
  splashScreen: false,
};

function loadRuffleScript(): Promise<void> {
  window.RufflePlayer = window.RufflePlayer || { newest: () => { throw new Error('Ruffle aún no está listo'); } };
  window.RufflePlayer.config = { ...RUFFLE_CONFIG, ...window.RufflePlayer.config };
  if (document.querySelector('script[data-ruffle-ready]')) {
    return Promise.resolve();
  }
  const existing = document.querySelector<HTMLScriptElement>('script[data-ruffle]');
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('No se pudo cargar Ruffle')), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/ruffle/ruffle.js';
    script.dataset.ruffle = '1';
    script.onload = () => {
      script.dataset.ruffleReady = '1';
      resolve();
    };
    script.onerror = () => reject(new Error('No se pudo cargar Ruffle'));
    document.body.appendChild(script);
  });
}

export default function PuffleStage({
  playerRef,
}: {
  playerRef: React.MutableRefObject<HTMLElement | null>;
}) {
  const [message, setMessage] = useState('Cargando Puffle Launch...');

  useEffect(() => {
    const host = document.getElementById('puffle-host');
    let cancelled = false;
    let player: RufflePlayerElement | null = null;

    async function boot() {
      await loadRuffleScript();
      if (cancelled || !host || !window.RufflePlayer) return;

      window.RufflePlayer.config = { ...RUFFLE_CONFIG, ...window.RufflePlayer.config, publicPath: '/ruffle/' };

      player = window.RufflePlayer.newest().createPlayer();
      player.style.width = '100%';
      player.style.height = '100%';
      host.replaceChildren(player);
      playerRef.current = player;

      const base = `${window.location.origin}/games/puffle-launch/`;
      await player.load({
        url: `${base}game.swf`,
        base,
        autoplay: 'on',
        unmuteOverlay: 'hidden',
        letterbox: 'fullscreen',
        scale: 'exactFit',
        wmode: 'direct',
        backgroundColor: '#000000',
        allowScriptAccess: false,
      });
      if (!cancelled) setMessage('');
    }

    boot().catch((err: unknown) => {
      if (!cancelled) {
        setMessage(err instanceof Error ? err.message : 'No se pudo abrir el juego');
      }
    });

    return () => {
      cancelled = true;
      playerRef.current = null;
      player?.remove();
    };
  }, [playerRef]);

  return (
    <div className="stage-wrap">
      <div id="puffle-host" className="stage-host" />
      {message ? <div className="stage-status">{message}</div> : null}
    </div>
  );
}
