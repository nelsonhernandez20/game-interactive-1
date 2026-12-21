export type GameKey = 'Space' | 'ArrowLeft' | 'ArrowRight';

const KEYS: Record<GameKey, { key: string; code: string; keyCode: number }> = {
  Space: { key: ' ', code: 'Space', keyCode: 32 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
};

/** Teclas que mueven el juego. Solo se aplican si hay un turno de rosa activo. */
export function physicalToGameKey(event: KeyboardEvent): GameKey | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.code === 'Space' || event.code === 'KeyV') return 'Space';
  if (event.code === 'ArrowLeft' || event.code === 'KeyA') return 'ArrowLeft';
  if (event.code === 'ArrowRight' || event.code === 'KeyD') return 'ArrowRight';
  return null;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

/** Un mensaje del chat es un toque solo si es exactamente una letra de control. */
export function letterToKey(comment: string): GameKey | null {
  const text = comment.trim().toLowerCase();
  if (text === 'v') return 'Space';
  if (text === 'a') return 'ArrowLeft';
  if (text === 'd') return 'ArrowRight';
  return null;
}

function keyEvent(type: 'keydown' | 'keyup', spec: { key: string; code: string; keyCode: number }) {
  const event = new KeyboardEvent(type, {
    key: spec.key,
    code: spec.code,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  for (const name of ['keyCode', 'which'] as const) {
    try {
      Object.defineProperty(event, name, { get: () => spec.keyCode });
    } catch {
      // El navegador deja keyCode en 0 en eventos sintéticos. Ruffle lee `key` y `code`.
    }
  }
  return event;
}

/**
 * Ruffle no lee teclas hasta que el contenedor interno cree que tiene el puntero.
 * El primer toque arma ese foco; los siguientes solo mandan la tecla.
 */
function armRuffleFocus(player: HTMLElement) {
  const canvas = player.shadowRoot?.querySelector('canvas');
  const target = canvas instanceof HTMLElement ? canvas : player;
  target.tabIndex = 0;
  target.focus({ preventScroll: true });
  if (player.dataset.ruffleArmed === '1') return;
  player.dataset.ruffleArmed = '1';
  const rect = target.getBoundingClientRect();
  target.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'mouse',
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + Math.min(24, rect.height / 2),
    }),
  );
}

/** Un clic de tecla: keydown y, poco después, keyup. No deja la tecla pulsada. */
export function tapKey(player: HTMLElement | null, gameKey: GameKey) {
  if (!player) return;
  const spec = KEYS[gameKey];
  armRuffleFocus(player);
  const down = keyEvent('keydown', spec);
  player.dispatchEvent(down);
  // Ruffle escucha el teclado en window. El evento del player burbujea, y este
  // segundo envío cubre el caso en que alguien detiene la propagación.
  if (down.target !== window) window.dispatchEvent(keyEvent('keydown', spec));
  window.setTimeout(() => {
    const up = keyEvent('keyup', spec);
    player.dispatchEvent(up);
    window.dispatchEvent(keyEvent('keyup', spec));
  }, 80);
}

const ROSE_IDS = new Set(['5655']);

export function isRoseGift(giftName: string, giftId: number | string): boolean {
  const name = giftName.trim().toLowerCase();
  if (name === 'rose' || name === 'rosa' || name.includes('rose') || name.includes('rosa')) return true;
  return ROSE_IDS.has(String(giftId));
}

/** El mini corazón (Finger Heart) recorre el mapa. No es la rosa. */
export function isLevelGift(giftName: string, giftId: number | string): boolean {
  if (isRoseGift(giftName, giftId)) return false;
  const name = giftName.trim().toLowerCase();
  return (
    name.includes('finger heart')
    || name.includes('fingerheart')
    || name.includes('mini coraz')
    || name.includes('corazon con los dedos')
    || name.includes('corazón con los dedos')
  );
}

/** Escenario original del SWF. Los clics se escalan al tamaño real del canvas. */
const STAGE_WIDTH = 750;
const STAGE_HEIGHT = 600;

/** La X de salir, arriba a la derecha, medida sobre el nivel. */
export const LEVEL_EXIT = { x: 734, y: 39 };

/**
 * Huecos del mapa, de izquierda a derecha y de arriba a abajo.
 * El juego solo abre los que ya están desbloqueados.
 */
export const LEVEL_SLOTS = [
  { x: 99, y: 417 },
  { x: 209, y: 417 },
  { x: 319, y: 417 },
  { x: 429, y: 417 },
  { x: 537, y: 417 },
  { x: 647, y: 417 },
  { x: 99, y: 505 },
  { x: 209, y: 505 },
  { x: 319, y: 505 },
  { x: 429, y: 505 },
  { x: 537, y: 505 },
  { x: 647, y: 505 },
];

/** Un clic dentro del escenario, en coordenadas del juego (750×600). */
export function clickStage(player: HTMLElement | null, stageX: number, stageY: number) {
  if (!player) return;
  const canvas = player.shadowRoot?.querySelector('canvas');
  const target = canvas instanceof HTMLElement ? canvas : player;
  const rect = target.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const scale = Math.min(rect.width / STAGE_WIDTH, rect.height / STAGE_HEIGHT);
  const padX = (rect.width - STAGE_WIDTH * scale) / 2;
  const padY = (rect.height - STAGE_HEIGHT * scale) / 2;
  const clientX = rect.left + padX + stageX * scale;
  const clientY = rect.top + padY + stageY * scale;
  target.focus({ preventScroll: true });
  const offsetX = clientX - rect.left;
  const offsetY = clientY - rect.top;
  const dispatch = (type: 'pointerdown' | 'pointerup') => {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX,
      clientY,
      button: 0,
      buttons: type === 'pointerdown' ? 1 : 0,
      pointerId: 1,
      pointerType: 'mouse',
    });
    // Ruffle lee offsetX/offsetY. En un evento creado a mano quedan en 0.
    for (const [name, value] of [['offsetX', offsetX], ['offsetY', offsetY]] as const) {
      try {
        Object.defineProperty(event, name, { get: () => value });
      } catch {
        // Si el navegador no deja redefinirlos, el clic cae en la esquina.
      }
    }
    target.dispatchEvent(event);
  };
  dispatch('pointerdown');
  dispatch('pointerup');
}
