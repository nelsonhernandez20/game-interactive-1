'use client';

import { useState } from 'react';
import { buildPlayGuide, PLAY_GIFT_CHIPS } from '../../lib/chainsaw/playGuide';
import type { GameSettings } from '../../lib/chainsaw/gameSettings';

interface Props {
  settings: GameSettings;
}

export default function PlayRulesOverlay({ settings }: Props) {
  const [expanded, setExpanded] = useState(true);
  const lines = buildPlayGuide(settings);

  if (!expanded) {
    return (
      <button
        type="button"
        className="play-rules-mini"
        onClick={() => setExpanded(true)}
        aria-expanded={false}
      >
        <span>¿Cómo participar?</span>
        <span className="play-rules-mini-hint">❤️ crece · 🎁 poder · 💬 join</span>
      </button>
    );
  }

  return (
    <div className="play-rules" role="region" aria-label="Cómo jugar">
      <div className="play-rules-head">
        <strong>Participa</strong>
        <button type="button" className="play-rules-hide" onClick={() => setExpanded(false)} aria-label="Ocultar guía">
          −
        </button>
      </div>
      <ul className="play-rules-list">
        {lines.map((row) => (
          <li key={row.text}>
            <span className="play-rules-icon" aria-hidden>
              {row.icon}
            </span>
            <span className="play-rules-text">{row.text}</span>
          </li>
        ))}
      </ul>
      <div className="play-rules-chips" aria-label="Ejemplos de regalos">
        {PLAY_GIFT_CHIPS.map((g) => (
          <span key={g.label} className="play-rules-chip">
            {g.icon} {g.label}
          </span>
        ))}
      </div>
    </div>
  );
}