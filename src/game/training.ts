// Ajustes do modo treino (singleplayer). Sem Phaser: o painel React manda comandos e a cena aplica.
import { DUMMY_HP } from "./balance";

export interface TrainingSettings {
  /** Vida não desce: volta ao máximo todo quadro. */
  infiniteHp: boolean;
  /** Energia sempre cheia. */
  infiniteKi: boolean;
  /** Transformar com qualquer vida (sem precisar estar pela metade). */
  freeForms: boolean;
  /** Qualquer golpe derruba o boneco na hora. */
  oneHitKill: boolean;
  /** Vida máxima dos bonecos (novos e atuais). */
  dummyHp: number;
  /** Velocidade do jogo: 0.25 (câmera lenta) a 1 (normal). */
  speed: number;
}

export const TRAINING_DEFAULTS: TrainingSettings = {
  infiniteHp: false,
  infiniteKi: false,
  freeForms: false,
  oneHitKill: false,
  dummyHp: DUMMY_HP,
  speed: 1,
};

export const DUMMY_HP_RANGE = { min: 10, max: 2000, step: 10 } as const;
export const SPEED_STEPS = [0.25, 0.5, 0.75, 1] as const;

/** Comandos do painel para a cena (evento `training` no `game.events`). */
export type TrainingCommand =
  | { t: "settings"; patch: Partial<TrainingSettings> }
  | { t: "set-hp"; pct: number }
  | { t: "set-ki"; pct: number }
  | { t: "restore" }
  | { t: "kill-self" }
  | { t: "kill-dummies" }
  | { t: "clear-dummies" };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Junta um ajuste novo sem deixar valores fora da faixa. */
export function applyPatch(s: TrainingSettings, patch: Partial<TrainingSettings>): TrainingSettings {
  const next = { ...s, ...patch };
  next.dummyHp = Math.round(clamp(Number(next.dummyHp) || DUMMY_HP, DUMMY_HP_RANGE.min, DUMMY_HP_RANGE.max));
  next.speed = clamp(Number(next.speed) || 1, SPEED_STEPS[0], 1);
  return next;
}

/** Porcentagem (0–100) da barra → valor absoluto. Vida nunca vai a 0 por aqui (para isso há "Me derrubar"). */
export function fromPct(pct: number, max: number, min = 0): number {
  return Math.round(clamp((clamp(pct, 0, 100) / 100) * max, min, max));
}
