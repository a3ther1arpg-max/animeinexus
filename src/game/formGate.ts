// Portão entre os controles e o lutador: aplica as regras de transformação em sequência e
// impede golpes durante a esquiva. Cada personagem continua com o próprio código de K/G.
import type { Action, Controls } from "./input";
import { FIRST_KEEP, UPGRADE_HOLD_MS, UpgradeMeter, firstBlocked, isFull, type Tier } from "./transformRules";

/** O que o portão precisa saber do lutador. */
export interface Transformer {
  readonly power: { hp: number; maxHp: number; ki: number; maxKi: number };
  /** 0 base, 1 forma do K, 2 forma do G. */
  readonly formTier: Tier;
  /** No meio da animação de transformação (fica invencível). */
  readonly transforming: boolean;
  /** Sobe da forma do K para a do G carregando (Itadori não: o Sukuna vem no nocaute). */
  readonly chargeUpgrade: boolean;
  /** Sobe da forma do K para a do G (no chão, sem estar no meio de um golpe). false = agora não dá. */
  upgrade(): boolean;
}

export interface GateOptions {
  /** Relógio em ms. */
  now: () => number;
  /** Avisos para o jogador (bots não recebem). */
  hint?: (text: string) => void;
  /** Esquivando (intangível): não bate. */
  dodging?: () => boolean;
  /** Treino: transformar com qualquer vida. */
  free?: () => boolean;
}

/** Depois de liberar o K, quanto tempo esperar a transformação começar para cobrar a energia. */
const SPEND_WINDOW_MS = 400;

export class FormGate implements Controls {
  readonly meter = new UpgradeMeter();
  private outK = false;
  private outG = false;
  private last: number | null = null;
  /** Liberou o K na forma base: cobra a energia quando a transformação começar. */
  private spendUntil = 0;

  constructor(
    private readonly inner: Controls,
    private readonly fighter: () => Transformer | undefined,
    private readonly opts: GateOptions,
  ) {}

  update(): void {
    this.inner.update();
    const now = this.opts.now();
    const dt = this.last === null ? 0 : Math.min(100, Math.max(0, now - this.last));
    this.last = now;
    this.outK = this.outG = false;
    const f = this.fighter();
    if (!f) return;
    const p = f.power;
    const tier = f.formTier;

    // Primeira transformação começou: a energia cai e precisa encher de novo para subir.
    if (this.spendUntil && (f.transforming || tier >= 1)) {
      p.ki = Math.min(p.ki, p.maxKi * FIRST_KEEP);
      this.spendUntil = 0;
    } else if (this.spendUntil && now > this.spendUntil) this.spendUntil = 0;

    if (this.meter.update(dt, { tier, transforming: f.transforming, charging: this.inner.down("charge"), full: isFull(p.ki, p.maxKi), enabled: f.chargeUpgrade })) {
      // Não deu agora (no ar, no meio de um golpe): tenta de novo no próximo quadro se continuar segurando.
      if (!f.upgrade()) this.meter.held = UPGRADE_HOLD_MS - 1;
      return;
    }

    const k = this.inner.pressed("kaioken");
    const g = this.inner.pressed("ssj");
    if (f.transforming) return;
    if (k) {
      if (tier === 0) {
        const why = firstBlocked(p.hp, p.maxHp, p.ki, p.maxKi, this.opts.free?.() ?? false);
        if (why) this.opts.hint?.(why);
        else {
          this.outK = true;
          this.spendUntil = now + SPEND_WINDOW_MS;
        }
      } else if (tier === 1) this.outK = true; // K de novo: volta à base
      else this.outG = true; // na forma do G, o K também volta (pelo G do personagem)
    } else if (g) {
      if (tier === 2) this.outG = true; // G na forma do G: volta
      else if (tier === 0) this.opts.hint?.("Primeiro a transformação do K");
      else if (f.chargeUpgrade) this.opts.hint?.("Encha a energia e segure C por 3 s para subir de forma");
    }
  }

  down(a: Action): boolean {
    return this.inner.down(a);
  }

  pressed(a: Action): boolean {
    if (a === "kaioken") return this.outK;
    if (a === "ssj") return this.outG;
    const p = this.inner.pressed(a);
    // Intangível na esquiva: o aperto é gasto, mas não vira golpe.
    if ((a === "punch" || a === "shoot") && this.opts.dodging?.()) return false;
    return p;
  }

  nextHit(form: string): boolean {
    return this.inner.nextHit(form);
  }

  comboStep(form: string, length?: number): number {
    return this.inner.comboStep(form, length);
  }

  resetCombo(): void {
    this.inner.resetCombo();
  }
}
