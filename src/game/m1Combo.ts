// M1 de 3 golpes (sem Phaser: testado no Vitest).
//
// Cada clique dentro da janela emenda o próximo golpe: a → b → c. O terceiro é o finalizador
// (mais dano e empurrão) e fecha a sequência: o clique seguinte recomeça no primeiro.

export const M1_STEPS = ["m1a", "m1b", "m1c"] as const;
export type M1Anim = (typeof M1_STEPS)[number];

/** Quanto tempo depois de um golpe o próximo clique ainda emenda. */
export const M1_CHAIN_MS = 1050;

/** Quadro (Phaser, começa em 1) em que o golpe acerta: nas folhas novas, o 3º é o braço/arma esticado. */
export const M1_HIT_FRAME = 3;
/** Velocidade de cada golpe (4 quadros): o finalizador é um pouco mais pesado. */
export const M1_FPS: readonly [number, number, number] = [13, 13, 11];

/** Multiplicadores do dano base e empurrão de cada golpe da sequência. */
const DMG_MULT = [1, 1.2, 1.7] as const;
const KNOCKBACK = [65, 90, 300] as const;

/** Dano e empurrão do golpe `step` (0–2) para um lutador de dano base `base`. */
export function m1Hit(base: number, step: number): { dmg: number; kb: number } {
  const i = Math.max(0, Math.min(2, step));
  return { dmg: Math.round(base * (DMG_MULT[i] ?? 1)), kb: KNOCKBACK[i] ?? 65 };
}

/** Sequência de golpes de um lutador. `now` é injetável para teste. */
export class ComboChain {
  private form = "";
  private next = 0;
  private until = 0;
  constructor(private now: () => number = () => performance.now()) {}

  /** Qual golpe sai agora (0, 1 ou 2), numa sequência de `length` golpes. */
  step(form: string, length = 3): number {
    const t = this.now();
    const step = this.form === form && t < this.until ? this.next % length : 0;
    this.form = form;
    this.next = (step + 1) % length;
    this.until = this.next === 0 ? 0 : t + M1_CHAIN_MS;
    return step;
  }

  reset(): void {
    this.until = 0;
    this.next = 0;
  }
}
