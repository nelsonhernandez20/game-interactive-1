export {};

declare global {
  interface Window {
    RufflePlayer?: {
      config?: Record<string, unknown>;
      newest: () => {
        createPlayer: () => RufflePlayerElement;
      };
    };
  }
}

export interface RufflePlayerElement extends HTMLElement {
  load: (options: Record<string, unknown>) => Promise<unknown>;
}
