'use client';

import { useEffect, useRef, useState } from 'react';
import ArenaCanvas, { type ArenaHandle } from '../../components/chainsaw/ArenaCanvas';
import { DEFAULT_GAME_SETTINGS } from '../../lib/chainsaw/gameSettings';
import { listenSync, type SyncMessage } from '../../lib/chainsaw/syncChannel';

export default function OverlayPage() {
  const arenaRef = useRef<ArenaHandle>(null);
  const [settings, setSettings] = useState(DEFAULT_GAME_SETTINGS);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
  }, []);

  useEffect(() => {
    return listenSync((msg: SyncMessage) => {
      if (msg.type === 'actions') arenaRef.current?.apply(msg.actions);
      if (msg.type === 'settings') setSettings(msg.settings);
      if (msg.type === 'pause') setPaused(msg.paused);
      if (msg.type === 'reset') arenaRef.current?.reset();
    });
  }, []);

  return (
    <div className="chainsaw-overlay-wrap">
      <div className="chainsaw-phone chainsaw-phone--bare">
        <ArenaCanvas ref={arenaRef} settings={settings} paused={paused} overlayMode />
      </div>
    </div>
  );
}