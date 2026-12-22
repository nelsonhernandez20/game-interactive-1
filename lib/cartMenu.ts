export type MenuItemId =
  | 'hotdog-classic'
  | 'hotdog-loaded'
  | 'soda-free'
  | 'burger'
  | 'ramen';

export type MenuItem = {
  id: MenuItemId;
  label: string;
  sub: string;
  emoji: string;
  /** Comando corto en el chat (ej. pc; ! opcional). */
  chatCmd: string;
  requiresRose: boolean;
  modelUrl: string;
};

export const CART_MENU: MenuItem[] = [
  {
    id: 'hotdog-classic',
    label: 'Perro clásico',
    sub: 'Pan + salchicha',
    emoji: '🌭',
    chatCmd: 'pc',
    requiresRose: false,
    modelUrl: '/models/cart/hotdog-classic.glb',
  },
  {
    id: 'hotdog-loaded',
    label: 'Perro completo',
    sub: 'Con todo',
    emoji: '🌭',
    chatCmd: 'px',
    requiresRose: true,
    modelUrl: '/models/cart/hotdog-loaded.glb',
  },
  {
    id: 'soda-free',
    label: 'Soda clásica',
    sub: 'Lata del pack',
    emoji: '🥤',
    chatCmd: 'sc',
    requiresRose: false,
    modelUrl: '/models/cart/soda-pack.glb',
  },
  {
    id: 'burger',
    label: 'Hamburguesa',
    sub: 'Doble queso',
    emoji: '🍔',
    chatCmd: 'burg',
    requiresRose: true,
    modelUrl: '/models/cart/burger.glb',
  },
  {
    id: 'ramen',
    label: 'Ramen',
    sub: 'Caldo + noodles',
    emoji: '🍜',
    chatCmd: 'ram',
    requiresRose: true,
    modelUrl: '/models/cart/ramen.glb',
  },
];

export function menuItemById(id: MenuItemId): MenuItem {
  return CART_MENU.find((m) => m.id === id) ?? CART_MENU[0];
}

/** Próximo ítem a entregar según tipo de regalo. */
export function itemForGiftRose(isRose: boolean): MenuItem {
  const pool = CART_MENU.filter((m) => m.requiresRose === isRose);
  if (pool.length === 0) return CART_MENU[0];
  return pool[Math.floor(Math.random() * pool.length)];
}