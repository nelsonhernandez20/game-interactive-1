const AMBIENT_SRC = '/audio/ambient-loop.mp3';

/** Volumen base bajo para que la voz del live se entienda encima. */
const BASE_VOLUME = 0.14;

let audio: HTMLAudioElement | null = null;
let playing = false;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!audio) {
    audio = new Audio(AMBIENT_SRC);
    audio.loop = true;
    audio.volume = BASE_VOLUME;
    audio.preload = 'auto';
  }
  return audio;
}

export function startAmbientMusic(): void {
  const track = getAudio();
  if (!track || playing) return;
  track
    .play()
    .then(() => {
      playing = true;
    })
    .catch(() => {
      // El navegador bloquea autoplay hasta un gesto del usuario.
    });
}

export function stopAmbientMusic(): void {
  const track = getAudio();
  if (!track) return;
  track.pause();
  playing = false;
}

export function setAmbientVolume(level: number): void {
  const track = getAudio();
  if (!track) return;
  track.volume = Math.max(0, Math.min(1, level));
}

/** Chrome/Safari exigen un clic o tecla antes de reproducir audio. */
export function armAmbientMusicOnUserGesture(): () => void {
  if (typeof window === 'undefined') return () => {};

  const unlock = () => {
    startAmbientMusic();
  };

  window.addEventListener('pointerdown', unlock, { once: true, passive: true });
  window.addEventListener('keydown', unlock, { once: true });

  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}