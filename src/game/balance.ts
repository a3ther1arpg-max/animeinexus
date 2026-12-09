/**
 * Balanceamento geral do combate (todos os personagens). Sem Phaser: testado em src/test/balance.test.ts.
 *
 * Lutas mais longas: vida máxima 150 (forms.ts HP_MAX) e todo dano que sai é multiplicado por
 * DAMAGE_SCALE. Combos longos perdem força (não dá para travar o inimigo até a morte), cada acerto
 * tem uma pausa de impacto curta e quem acerta / apanha ganha um pouco de energia.
 */
export const DAMAGE_SCALE = 0.85;
export const DUMMY_HP = 150;

/** Acertos seguidos contam como combo se vierem com no máximo esse intervalo. */
export const COMBO_GAP_MS = 1100;

/** Multiplicador do N-ésimo acerto do combo: cheio até o 4º, cai 7% por acerto até 55%. */
export function comboScale(hit: number): number {
  if (hit <= 4) return 1;
  return Math.max(0.55, 1 - (hit - 4) * 0.07);
}

/** Dano final que sai do atacante: escala geral + queda do combo (mínimo 1). */
export function outgoingDamage(base: number, comboHit = 1): number {
  return Math.max(1, Math.round(base * DAMAGE_SCALE * comboScale(comboHit)));
}

/** Pausa de impacto (ms): golpes mais fortes "seguram" mais. */
export function hitstopMs(dmg: number, heavy = false): number {
  const ms = 28 + dmg * 3.2;
  return Math.round(Math.min(heavy ? 190 : 95, Math.max(35, heavy ? ms * 1.8 : ms)));
}

/** Energia ganha por quem acerta e por quem apanha (Itadori tem regra própria ao acertar). */
export const ENERGY_ON_HIT = { dealt: 2.5, taken: 1.5 } as const;
