// Regras do Jotaro sem Phaser: podem ser testadas direto no Vitest.
export type JotaroForm = "base" | "quick" | "ultimate";
export const JOTARO_FORMS: readonly JotaroForm[] = ["base", "quick", "ultimate"];

/** Folhas: public/fighters-v2/jotaro/<forma>/<anim>.webp, 4 quadros 256x300, pés em y=280. */
export const JOTARO_ANIMS = [
  "idle",
  "walk",
  "run",
  "air",
  "m1a",
  "m1b",
  "m1c",
  "special",
  "charge",
] as const;
export type JotaroAnim = (typeof JOTARO_ANIMS)[number];
export const jotaroStripKey = (form: JotaroForm, anim: JotaroAnim) => `jotaro_${form}_${anim}`;
export const JOTARO_STRIP_PATHS = JOTARO_FORMS.flatMap((form) =>
  JOTARO_ANIMS.map((anim) => ({
    key: jotaroStripKey(form, anim),
    url: `/fighters-v2/jotaro/${form}/${anim}.webp`,
  })),
);
/** Queda ao morrer, uma por forma (4 quadros 256x300): toca a da forma em que ele caiu. */
export const jotaroDeathKey = (form: JotaroForm) => `jotaro_${form}_death`;
export const JOTARO_DEATH_PATHS = JOTARO_FORMS.map((form) => ({
  key: jotaroDeathKey(form),
  url: `/fighters-v2/jotaro/${form}/death.webp`,
}));

// ---------------------------------------------------------------------------
// Ajustes: proporção do sprite e balanceamento.
// ---------------------------------------------------------------------------
/** Escala do sprite na tela (os outros lutadores usam 0.55). Ajuste aqui se a arte vier maior/menor. */
export const JOTARO_SCALE = 0.55;
/** Altura dos pés na célula de 300 px. */
export const JOTARO_FEET_Y = 280;

/** Energia de Stand gasta ao entrar na forma (K = rápido, G = ultimate). Voltar à base é grátis. */
export const JOTARO_FORM_COST: Record<JotaroForm, number> = { base: 0, quick: 10, ultimate: 30 };
/** Velocidade [andar, correr]: o modo K é o mais rápido; o Stand completo é mais pesado. */
export const JOTARO_SPEED: Record<JotaroForm, [number, number]> = {
  base: [160, 320],
  quick: [215, 410],
  ultimate: [150, 300],
};

/**
 * M1: três golpes para a frente (a = soco, b = gancho/chute, c = finalizador do Stand).
 * `hit` = quadro do Phaser (começa em 1). Alcance na mesma faixa dos outros (Sung 72–92, Goku 95).
 */
type Triple = [number, number, number];
export const JOTARO_STRIKE: Record<JotaroForm, { hit: Triple; reach: Triple; dmg: Triple; kb: Triple }> = {
  base: { hit: [3, 3, 3], reach: [80, 84, 92], dmg: [6, 7, 10], kb: [70, 90, 300] },
  quick: { hit: [3, 3, 3], reach: [84, 88, 96], dmg: [7, 8, 11], kb: [80, 100, 320] },
  ultimate: { hit: [3, 3, 3], reach: [90, 96, 104], dmg: [9, 10, 14], kb: [90, 110, 380] },
};

/** Q base: investida com soco. */
export const JOTARO_DASH = {
  cost: 15,
  dashFrame: 2,
  hitFrame: 3,
  speed: 560,
  reach: 84,
  dmg: 12,
  kb: 360,
};

/** Q no modo K: Star Platinum: The World — congela só o inimigo. */
export const THE_WORLD = {
  cost: 50,
  castFrame: 3,
  durationMs: 2500,
  cooldownMs: 12000,
  maxNetMs: 4000,
};

/** Q ultimate: sequência ORA. Cada quadro a partir de `hitFrom` acerta; o último derruba. */
export const ORA_RUSH = {
  cost: 25,
  frames: [0, 1, 2, 3, 2, 3, 2, 3, 2, 3],
  fps: 16,
  hitFrom: 3,
  reach: 96,
  dmg: 2,
  kb: 40,
  finalDmg: 8,
  finalKb: 380,
};

/** C: início → loop → saída, na folha charge de cada forma. */
export const JOTARO_CHARGE = { start: [0, 1], loop: [2, 3], end: [1, 0] };

/** Quadro de onde a saída começa ao soltar C durante o início (espelha a aura). */
export function jotaroChargeRelease(releasedDuringStart: boolean, startIndex: number): number {
  if (!releasedDuringStart) return 0;
  const endLen = JOTARO_CHARGE.end.length;
  return Math.min(endLen - 1, Math.max(0, endLen - startIndex));
}

/** Forma de destino ao apertar K (rápido) ou G (ultimate): a mesma tecla volta à base. */
export function jotaroTarget(form: JotaroForm, key: "K" | "G"): JotaroForm {
  const wanted: JotaroForm = key === "K" ? "quick" : "ultimate";
  return form === wanted ? "base" : wanted;
}

/** Sequência de quadros entre dois modos: a aura da forma atual cresce, a da nova some, termina parado. */
export function transitionFrames(
  from: JotaroForm,
  to: JotaroForm,
): { form: JotaroForm; anim: JotaroAnim; frame: number }[] {
  return [
    ...[1, 2, 3].map((frame) => ({ form: from, anim: "charge" as const, frame })),
    ...[3, 2, 1].map((frame) => ({ form: to, anim: "charge" as const, frame })),
    { form: to, anim: "idle", frame: 0 },
  ];
}

/** Recarga do The World. */
export class Cooldown {
  remaining = 0;
  tick(deltaMs: number): void {
    this.remaining = Math.max(0, this.remaining - deltaMs);
  }
  start(ms: number): void {
    this.remaining = ms;
  }
  get ready(): boolean {
    return this.remaining <= 0;
  }
}

/**
 * Tempo parado de um alvo. Enquanto ativo o alvo não age, mas ainda recebe dano;
 * `tick` devolve true no quadro em que o tempo volta a andar (retomada).
 */
export class FreezeState {
  remaining = 0;
  get active(): boolean {
    return this.remaining > 0;
  }
  /** Inicia (ou prolonga, nunca encurta) o congelamento. */
  start(ms: number): void {
    this.remaining = Math.max(this.remaining, Math.max(0, ms));
  }
  tick(deltaMs: number): boolean {
    if (!this.active) return false;
    this.remaining = Math.max(0, this.remaining - deltaMs);
    return this.remaining === 0;
  }
  /** Termina já (nocaute, fim de partida). Devolve true se estava congelado. */
  clear(): boolean {
    const was = this.active;
    this.remaining = 0;
    return was;
  }
}
