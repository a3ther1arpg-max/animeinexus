// Sem Phaser: lido pela interface React e pelo jogo (input.ts).
import type { Action } from "./touch";

/** Ações que têm tecla (o soco é o clique esquerdo do mouse). */
export type KeyAction = Exclude<Action, "punch">;

/** Cada ação aceita até 2 teclas (código numérico do teclado, como o Phaser usa). */
export type KeyBindings = Record<KeyAction, number[]>;

export const KEY_ACTIONS: { action: KeyAction; label: string }[] = [
  { action: "left", label: "Esquerda" },
  { action: "right", label: "Direita" },
  { action: "jump", label: "Pular" },
  { action: "drop", label: "Descer da plataforma" },
  { action: "run", label: "Correr" },
  { action: "shoot", label: "Especial" },
  { action: "charge", label: "Carregar energia" },
  { action: "ssj", label: "Transformação" },
  { action: "kaioken", label: "Transformação 2" },
  { action: "block", label: "Defender (segurar)" },
  { action: "dodge", label: "Esquivar" },
  { action: "restore", label: "Recuperar (treino)" },
];

export const DEFAULT_KEYS: KeyBindings = {
  left: [37, 65], // ← A
  right: [39, 68], // → D
  jump: [32, 87], // Espaço W (↑ continua valendo, ver EXTRA_KEYS)
  drop: [83, 40], // S ↓
  run: [16],
  shoot: [81],
  charge: [67],
  ssj: [71],
  kaioken: [75],
  block: [70],
  dodge: [69],
  restore: [72],
};

/** Teclas fixas a mais: a seta ↑ sempre pula, como antes. */
export const EXTRA_KEYS: Partial<Record<KeyAction, number[]>> = { jump: [38] };

const NAMED: Record<number, string> = {
  8: "Backspace", 9: "Tab", 13: "Enter", 16: "Shift", 17: "Ctrl", 18: "Alt", 20: "Caps", 32: "Espaço",
  37: "←", 38: "↑", 39: "→", 40: "↓", 45: "Insert", 46: "Delete", 36: "Home", 35: "End", 33: "PgUp", 34: "PgDn",
  186: "Ç", 187: "=", 188: ",", 189: "-", 190: ".", 191: ";", 192: "'", 219: "´", 220: "]", 221: "[", 222: "~", 226: "\\",
};

export function keyLabel(code: number): string {
  if (NAMED[code]) return NAMED[code];
  if ((code >= 65 && code <= 90) || (code >= 48 && code <= 57)) return String.fromCharCode(code);
  if (code >= 96 && code <= 105) return `Num ${code - 96}`;
  if (code >= 112 && code <= 123) return `F${code - 111}`;
  return `#${code}`;
}

/**
 * Põe `code` no espaço `slot` da ação. Se outra ação já usava essa tecla, ela perde a tecla
 * (uma tecla faz uma coisa só). `code` null limpa o espaço.
 */
export function bindKey(keys: KeyBindings, action: KeyAction, slot: number, code: number | null): KeyBindings {
  const next = Object.fromEntries(
    Object.entries(keys).map(([a, list]) => [a, code === null ? [...list] : list.filter((k) => k !== code)]),
  ) as KeyBindings;
  const list = [...next[action]];
  if (code === null) list.splice(slot, 1);
  else if (slot < list.length) list[slot] = code;
  else list.push(code);
  next[action] = list.slice(0, 2);
  return next;
}

export interface AudioSettings {
  muted: boolean;
  /** 0–100 */
  music: number;
  /** 0–100 */
  sfx: number;
}
export const DEFAULT_AUDIO: AudioSettings = { muted: false, music: 70, sfx: 80 };

/** Volume final de 0 a 1 (já com o mudo). */
export const volumeOf = (a: AudioSettings, kind: "music" | "sfx") => (a.muted ? 0 : a[kind] / 100);

const KEYS_STORE = "nexus:keys";
const AUDIO_STORE = "nexus:audio";

function read<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* armazenamento cheio ou bloqueado: vale só nesta sessão */
  }
}

/** Teclas salvas, sempre com todas as ações (ação nova ganha a tecla padrão). */
export function loadKeys(): KeyBindings {
  const saved = read<Partial<KeyBindings>>(KEYS_STORE, {});
  const out = { ...DEFAULT_KEYS };
  for (const { action } of KEY_ACTIONS) {
    const list = saved[action];
    if (Array.isArray(list) && list.every((k) => typeof k === "number")) out[action] = list.slice(0, 2);
  }
  return out;
}
export const saveKeys = (k: KeyBindings) => write(KEYS_STORE, k);

export const loadAudio = (): AudioSettings => read(AUDIO_STORE, DEFAULT_AUDIO);
export function saveAudio(a: AudioSettings) {
  write(AUDIO_STORE, a);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("nexus:audio", { detail: a }));
}
