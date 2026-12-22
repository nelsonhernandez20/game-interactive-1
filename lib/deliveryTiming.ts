import type { MenuItemId } from './cartMenu';

export type DeliveryTiming = {
  total: number;
  poof: number;
  /** Segundos quietos en el mostrador tras el «fum» antes de subir. */
  holdAfterPoof: number;
  floatEndY: number;
  /** Menor = subida más lenta y suave. */
  risePower: number;
};

const DEFAULT_TIMING: DeliveryTiming = {
  total: 4.2,
  poof: 0.42,
  holdAfterPoof: 0.35,
  floatEndY: 1.48,
  risePower: 2.0,
};

const OVERRIDES: Partial<Record<MenuItemId, Partial<DeliveryTiming>>> = {
  'soda-free': {
    total: 6.4,
    holdAfterPoof: 1.5,
    floatEndY: 1.26,
    risePower: 1.15,
  },
  'hotdog-loaded': {
    total: 4.6,
    holdAfterPoof: 0.45,
  },
  ramen: {
    total: 5.4,
    holdAfterPoof: 0.9,
    floatEndY: 1.32,
    risePower: 1.25,
  },
};

export function deliveryTiming(itemId: MenuItemId): DeliveryTiming {
  return { ...DEFAULT_TIMING, ...OVERRIDES[itemId] };
}