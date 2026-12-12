// Posição e tamanho dos botões de toque (celular), editáveis em Configurações > HUD CELULAR.
// Sem Phaser: usado pela interface React (jogo e editor).
import type { Action } from "./touch";

export type TouchId = "left" | "right" | "drop" | "block" | "dodge" | "kaioken" | "ssj" | "charge" | "jump" | "run" | "shoot" | "punch";

/** Centro do botão em % da tela (x da esquerda, y de cima) e lado em vmin. */
export interface TouchButton {
  x: number;
  y: number;
  size: number;
}

export type TouchLayout = Record<TouchId, TouchButton>;

export const TOUCH_BUTTONS: { id: TouchId; action: Action; label: string; art: string }[] = [
  { id: "left", action: "left", label: "Esquerda", art: "left" },
  { id: "right", action: "right", label: "Direita", art: "right" },
  { id: "drop", action: "drop", label: "Descer", art: "drop" },
  { id: "block", action: "block", label: "Defender (segurar)", art: "block" },
  { id: "dodge", action: "dodge", label: "Esquivar", art: "dodge" },
  { id: "kaioken", action: "kaioken", label: "Transformar I", art: "k" },
  { id: "ssj", action: "ssj", label: "Transformar II", art: "g" },
  { id: "charge", action: "charge", label: "Carregar energia (segurar)", art: "charge" },
  { id: "jump", action: "jump", label: "Pular", art: "jump" },
  { id: "run", action: "run", label: "Correr (segurar)", art: "run" },
  { id: "shoot", action: "shoot", label: "Ataque especial", art: "special" },
  { id: "punch", action: "punch", label: "Ataque", art: "punch" },
];

export const touchArt = (art: string) => `/touch/${art}.webp`;

export const SIZE_MIN = 8;
export const SIZE_MAX = 28;

/** Celular deitado: andar/descer/defender/esquivar à esquerda; golpes, pulo e formas à direita. */
export const DEFAULT_TOUCH_LAYOUT: TouchLayout = {
  left: { x: 7, y: 76, size: 15 },
  right: { x: 19, y: 76, size: 15 },
  drop: { x: 13, y: 92, size: 11 },
  block: { x: 30, y: 88, size: 12 },
  dodge: { x: 41, y: 88, size: 12 },
  kaioken: { x: 57, y: 90, size: 11 },
  ssj: { x: 57, y: 73, size: 11 },
  charge: { x: 67, y: 90, size: 12 },
  jump: { x: 91, y: 54, size: 14 },
  run: { x: 78, y: 63, size: 13 },
  shoot: { x: 78, y: 87, size: 14 },
  punch: { x: 91, y: 80, size: 19 },
};

const KEY = "nexus:touch";
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

export function clampButton(b: TouchButton): TouchButton {
  return {
    x: Math.round(clamp(b.x, 0, 100) * 10) / 10,
    y: Math.round(clamp(b.y, 0, 100) * 10) / 10,
    size: Math.round(clamp(b.size, SIZE_MIN, SIZE_MAX) * 10) / 10,
  };
}

/** Lê um layout salvo; botões que faltam (ou inválidos) voltam ao padrão. */
export function parseTouchLayout(raw: unknown): TouchLayout {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, Partial<TouchButton> | undefined>;
  const out = {} as TouchLayout;
  for (const { id } of TOUCH_BUTTONS) {
    const d = DEFAULT_TOUCH_LAYOUT[id];
    const b = o[id];
    out[id] = clampButton({ x: num(b?.x, d.x), y: num(b?.y, d.y), size: num(b?.size, d.size) });
  }
  return out;
}

export function loadTouchLayout(): TouchLayout {
  try {
    return parseTouchLayout(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return parseTouchLayout(null);
  }
}

export function saveTouchLayout(l: TouchLayout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* armazenamento bloqueado: vale só nesta sessão */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(KEY));
}

/** Estilo de posição: centro em %, lado em vmin, sempre inteiro dentro da área segura. */
export function buttonStyle(b: TouchButton): { left: string; top: string; width: string; height: string } {
  const s = `${b.size}vmin`;
  const half = `${b.size / 2}vmin`;
  return {
    left: `clamp(env(safe-area-inset-left, 0px), calc(${b.x}% - ${half}), calc(100% - ${s} - env(safe-area-inset-right, 0px)))`,
    top: `clamp(env(safe-area-inset-top, 0px), calc(${b.y}% - ${half}), calc(100% - ${s} - env(safe-area-inset-bottom, 0px)))`,
    width: s,
    height: s,
  };
}
