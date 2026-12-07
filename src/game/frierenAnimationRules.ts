// Regras da Frieren sem Phaser: podem ser testadas direto no Vitest.
export type FrierenForm = "sleepy" | "awake" | "staff";

/** Mana gasta ao invocar o cajado (G). Cobrada uma vez por ativação; guardar o cajado é grátis. */
export const STAFF_SUMMON_COST = 25;

/** Carga (C) de cada forma: início, manutenção em loop e saída ao soltar. */
export const FRIEREN_CHARGE: Record<
  FrierenForm,
  { start: number[]; loop: number[]; end: number[] }
> = {
  sleepy: { start: [0, 1, 2], loop: [2, 3], end: [2, 1, 0] },
  awake: { start: [0, 1, 2, 3, 4], loop: [5, 6, 7, 8, 0, 1, 2, 3, 4], end: [5, 6, 7] },
  // staff/mana (4 quadros 256x300) no início e no fim; loop continua em staff/hold.
  staff: { start: [0, 1, 2, 3], loop: [0, 1, 2, 3], end: [2, 1, 0] },
};

/**
 * Quadro de onde a saída começa ao soltar C.
 * Soltando no meio do início, a aura ainda é pequena: pula a parte da saída que ainda nem cresceu.
 * `startIndex` é o índice do Phaser (começa em 1) do quadro atual do início.
 */
export function chargeReleaseFrame(
  form: FrierenForm,
  releasedDuringStart: boolean,
  startIndex: number,
): number {
  if (!releasedDuringStart) return 0;
  const endLen = FRIEREN_CHARGE[form].end.length;
  return Math.min(endLen - 1, Math.max(0, endLen - startIndex));
}

/** Transição do K na folha awake/wake: despertar = ordem normal, voltar a ter sono = reverso. */
export const FRIEREN_WAKE_FRAMES = [0, 1, 2, 3];
export const FRIEREN_SLEEP_FRAMES = [...FRIEREN_WAKE_FRAMES].reverse();

/** Custo de G nesta ativação: 0 ao guardar o cajado ou se a invocação já foi paga (ex.: interrompida por golpe). */
export function staffSummonCost(form: FrierenForm, alreadyPaid: boolean): number {
  return form === "staff" || alreadyPaid ? 0 : STAFF_SUMMON_COST;
}
