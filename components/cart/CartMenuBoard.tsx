'use client';

import { CART_MENU } from '../../lib/cartMenu';

export default function CartMenuBoard() {
  return (
    <div className="cart-menu-board" role="list" aria-label="Menú del carrito">
      <p className="cart-menu-title">Menú</p>
      <ul>
        {CART_MENU.map((item) => (
          <li key={item.id} role="listitem">
            <div className="cart-menu-row">
              <span className="cart-menu-emoji" aria-hidden>
                {item.emoji}
              </span>
              <span className="cart-menu-text">
                <strong>{item.label}</strong>
                <small>
                  {item.sub} · chat <code className="cart-menu-cmd">{item.chatCmd}</code>
                </small>
              </span>
            </div>
            <span className={`cart-menu-tag ${item.requiresRose ? 'rose' : 'free'}`}>
              {item.requiresRose ? '🌹 premium' : 'gratis'}
            </span>
          </li>
        ))}
      </ul>
      <p className="cart-menu-foot">Escribe el comando en chat · premium también con 🌹</p>
    </div>
  );
}