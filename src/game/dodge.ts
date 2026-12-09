import type * as Phaser from "phaser";

/**
 * Esquiva (E): por um instante o lutador fica intangível (branco e transparente) e nenhum golpe,
 * poder ou agarrão pega nele — serve para escapar de combo. Não é infinita: tem recarga.
 */
export const DODGE = {
  /** Quanto tempo fica intangível. */
  ms: 550,
  /** Espera até poder esquivar de novo (conta a partir do início da esquiva). */
  cooldownMs: 3200,
  /** Transparência enquanto intangível. */
  alpha: 0.45,
} as const;

export class Dodge {
  /** ms restantes intangível. */
  active = 0;
  /** ms até poder esquivar de novo. */
  cooldown = 0;
  get on(): boolean {
    return this.active > 0;
  }
  get ready(): boolean {
    return this.active <= 0 && this.cooldown <= 0;
  }
  /** 0 = acabou de usar, 1 = pronta. */
  get charge(): number {
    return 1 - this.cooldown / DODGE.cooldownMs;
  }
  /** Tenta esquivar; devolve se começou. */
  start(): boolean {
    if (!this.ready) return false;
    this.active = DODGE.ms;
    this.cooldown = DODGE.cooldownMs;
    return true;
  }
  tick(delta: number): void {
    this.active = Math.max(0, this.active - delta);
    this.cooldown = Math.max(0, this.cooldown - delta);
  }
  reset(): void {
    this.active = 0;
    this.cooldown = 0;
  }
}

/** Liga/desliga o visual da esquiva (só mexe quando muda, para não brigar com outros efeitos). */
export function dodgeLook(s: Phaser.GameObjects.Sprite, on: boolean): void {
  if (on === Boolean(s.getData("dodging"))) return;
  s.setData("dodging", on);
  if (on) s.setTintFill(0xffffff).setAlpha(DODGE.alpha);
  else s.clearTint().setAlpha(1);
}
