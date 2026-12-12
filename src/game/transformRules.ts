// Transformações em sequência (estilo Ninja Storm). Sem Phaser: regras puras.
//  1. Forma do K: energia cheia e vida até AWAKEN_HP_PCT (mais ou menos metade).
//  2. Depois de transformar, a energia cai para FIRST_KEEP e a barra pisca.
//  3. Com a energia cheia de novo, segurar carregar por UPGRADE_HOLD_MS sobe para a forma do G.

/** 0 = forma base, 1 = forma do K, 2 = forma do G. */
export type Tier = 0 | 1 | 2;

/** Vida máxima (fração) para liberar a primeira transformação. */
export const AWAKEN_HP_PCT = 0.55;
/** Quanto da energia sobra depois da primeira transformação (precisa encher de novo). */
export const FIRST_KEEP = 0.5;
/** Quanto tempo segurando carregar com a energia cheia para subir de forma. */
export const UPGRADE_HOLD_MS = 3000;
/** Margem para considerar a barra cheia (a energia sobe em frações). */
const FULL_EPS = 0.5;

export const isFull = (energy: number, max: number) => energy >= max - FULL_EPS;

/** Por que a forma do K ainda não pode (null = pode). `free` = treino sem exigir vida baixa. */
export function firstBlocked(hp: number, maxHp: number, energy: number, maxEnergy: number, free = false): string | null {
  const lowEnough = free || hp <= maxHp * AWAKEN_HP_PCT;
  const full = isFull(energy, maxEnergy);
  if (!lowEnough && !full) return "Transformar precisa de vida pela metade e energia cheia";
  if (!lowEnough) return "Transformar só com a vida pela metade";
  if (!full) return "Transformar precisa da energia cheia: segure C";
  return null;
}

/**
 * Contador da subida de forma: na forma do K, com a energia cheia e carregando, enche até
 * UPGRADE_HOLD_MS e dispara uma vez. Soltar o carregar (ou perder a energia cheia) zera.
 */
export class UpgradeMeter {
  held = 0;

  /** Devolve true no quadro em que deve subir para a forma do G. */
  update(dt: number, s: { tier: Tier; transforming: boolean; charging: boolean; full: boolean; enabled: boolean }): boolean {
    if (!s.enabled || s.tier !== 1 || s.transforming || !s.charging || !s.full) {
      this.held = 0;
      return false;
    }
    this.held += dt;
    if (this.held < UPGRADE_HOLD_MS) return false;
    this.held = 0;
    return true;
  }

  /** 0–1: quanto falta para subir (para a barra). */
  get progress() {
    return Math.min(1, this.held / UPGRADE_HOLD_MS);
  }
}

/**
 * Barra de energia piscando: na forma do K (dá para subir). Pisca mais rápido quando já está
 * cheia, e mais ainda enquanto segura para subir.
 */
export function energyBlink(tier: Tier, full: boolean, progress: number, now: number, enabled = true): number {
  if (!enabled || tier !== 1) return 1;
  const period = progress > 0 ? 160 : full ? 320 : 700;
  return 0.55 + 0.45 * Math.abs(Math.cos((now / period) * Math.PI));
}
