/** Cola simple con Web Speech API del navegador. */

let speaking = false;
const queue: string[] = [];
let enabled = true;

function pickVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined') return undefined;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.startsWith('es') && /google|sabina|paulina|helena|mónica|monica/i.test(v.name)) ||
    voices.find((v) => v.lang.startsWith('es')) ||
    voices[0]
  );
}

function drain() {
  if (!enabled || speaking || queue.length === 0) return;
  if (typeof window === 'undefined' || !window.speechSynthesis) return;

  const text = queue.shift();
  if (!text?.trim()) {
    drain();
    return;
  }

  speaking = true;
  const utter = new SpeechSynthesisUtterance(text.trim());
  utter.lang = 'es-MX';
  utter.rate = 1.02;
  utter.pitch = 1;
  const voice = pickVoice();
  if (voice) utter.voice = voice;

  utter.onend = () => {
    speaking = false;
    drain();
  };
  utter.onerror = () => {
    speaking = false;
    drain();
  };

  window.speechSynthesis.speak(utter);
}

export function setSpeechEnabled(on: boolean) {
  enabled = on;
  if (!on && typeof window !== 'undefined') {
    window.speechSynthesis?.cancel();
    speaking = false;
    queue.length = 0;
  }
}

export function isSpeechEnabled() {
  return enabled;
}

export function speakLine(text: string) {
  if (!enabled || !text.trim()) return;
  queue.push(text);
  drain();
}

export function speakChatLine(nickname: string, comment: string) {
  const clean = comment.trim().replace(/\s+/g, ' ');
  if (!clean || clean.length > 180) return;
  speakLine(`${nickname} dice: ${clean}`);
}

/** Precarga voces en Chromium (a veces llegan tarde). */
export function primeSpeechVoices() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}