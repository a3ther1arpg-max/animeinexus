import type * as Phaser from "phaser";
import type { Controls } from "./input";

/**
 * Defesa (segurar F): um escudo na frente do lutador. Aguenta um tanto de dano e quebra; quebrado,
 * o lutador fica tonto um instante e não pode defender por alguns segundos. Enche devagar quando
 * não está defendendo e gasta um pouco enquanto segura — não dá para ficar defendendo para sempre.
 */
export const GUARD = {
  max: 60,
  /** Gasto por segundo enquanto segura F. */
  drainPerSec: 4,
  /** Recarga por segundo sem defender (depois de um tempinho sem levar golpe). */
  regenPerSec: 14,
  regenDelayMs: 900,
  /** Quebrou: tonto por este tempo... */
  breakStunMs: 1100,
  /** ...e sem escudo por este tempo (depois recarrega do zero). */
  brokenMs: 3500,
  /** Mínimo para levantar o escudo de novo. */
  minUp: 12,
  /** Empurrão de quem defende (bem menor que um golpe). */
  pushback: 90,
} as const;

export class Guard {
  hp: number = GUARD.max;
  /** ms até poder defender de novo (escudo quebrado). */
  broken = 0;
  private sinceHit: number = GUARD.regenDelayMs;
  /** Pode levantar o escudo agora. */
  get ready(): boolean {
    return this.broken <= 0 && this.hp >= GUARD.minUp;
  }
  get pct(): number {
    return this.hp / GUARD.max;
  }
  /** Chame todo quadro. `up` = escudo levantado neste quadro. */
  tick(delta: number, up: boolean): void {
    this.sinceHit += delta;
    if (this.broken > 0) {
      this.broken = Math.max(0, this.broken - delta);
      return;
    }
    if (up) this.hp = Math.max(0, this.hp - (GUARD.drainPerSec * delta) / 1000);
    else if (this.sinceHit >= GUARD.regenDelayMs)
      this.hp = Math.min(GUARD.max, this.hp + (GUARD.regenPerSec * delta) / 1000);
  }
  /** Golpe no escudo: gasta o dano; true = quebrou. */
  absorb(dmg: number): boolean {
    this.sinceHit = 0;
    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp > 0) return false;
    this.broken = GUARD.brokenMs;
    return true;
  }
  reset(): void {
    this.hp = GUARD.max;
    this.broken = 0;
    this.sinceHit = GUARD.regenDelayMs;
  }
}

/** O golpe vem da frente? `dir` = para onde o golpe empurra (do atacante para o alvo). */
export function blocksFrom(facing: number, dir: number): boolean {
  return dir === 0 || facing === -Math.sign(dir);
}

/** Lutador que sabe defender (todos os personagens). */
export interface Guarding {
  facing: -1 | 1;
  /** A cena pede a defesa (F segurado e escudo pronto). */
  wantGuard: boolean;
  /** O lutador está mesmo defendendo neste quadro (livre, no chão). */
  guardUp: boolean;
  /** Escudo quebrou: fica tonto. */
  guardBreak(ms: number): void;
}

type Body = Phaser.Physics.Arcade.Sprite & { facing: -1 | 1 };

/** Postura de defesa: parado no chão, vira com ←/→, sem atacar. */
export function guardStance(f: Body, c: Controls, idleKey: string): void {
  const dir = Number(c.down("right")) - Number(c.down("left"));
  if (dir) f.facing = dir < 0 ? -1 : 1;
  f.setVelocityX(0);
  f.setFlipX(f.facing < 0);
  if (f.anims.currentAnim?.key !== idleKey && f.scene.anims.exists(idleKey)) f.play(idleKey);
}

/** Andar durante o soco: mais devagar que o normal. */
export const ATTACK_MOVE_MULT = 0.7;

/**
 * Durante um golpe corpo a corpo o lutador continua andando/correndo (mais devagar) e pode pular,
 * sem virar de lado no meio do golpe.
 */
export function steerDuringAttack(
  f: Phaser.Physics.Arcade.Sprite,
  c: Controls,
  walk: number,
  run: number,
  jump = 660,
): void {
  const b = f.body as Phaser.Physics.Arcade.Body;
  const ground = b.blocked.down || b.touching.down;
  const dir = Number(c.down("right")) - Number(c.down("left"));
  f.setVelocityX(dir * (c.down("run") ? run : walk) * ATTACK_MOVE_MULT);
  if (ground && c.down("jump")) f.setVelocityY(-jump);
}
