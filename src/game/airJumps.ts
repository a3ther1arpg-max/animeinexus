/**
 * Pulos no ar (estilo Brawlhalla): todo lutador tem 2 pulos extras para voltar à arena.
 * No segundo ele "cansa": não pula mais e cai quase reto até encostar no chão, que devolve os pulos.
 */
export const AIR_JUMPS = 2;
/** Um pouco mais fraco que o pulo do chão (660). */
export const AIR_JUMP_SPEED = 600;
/** Cansado: quase sem controle para os lados até pousar. */
export const TIRED_MAX_VX = 90;
export const TIRED_TINT = 0x8c96a8;

export class AirJumps {
  left = AIR_JUMPS;
  tired = false;
  /** Encostou no chão: pulos de volta. */
  land(): void {
    this.left = AIR_JUMPS;
    this.tired = false;
  }
  /** Tenta pular no ar; o último pulo deixa o lutador cansado. */
  tryJump(): boolean {
    if (this.left <= 0) return false;
    this.left--;
    if (this.left === 0) this.tired = true;
    return true;
  }
}

/** Velocidade lateral permitida enquanto cansado. */
export function tiredVx(vx: number): number {
  return Math.max(-TIRED_MAX_VX, Math.min(TIRED_MAX_VX, vx));
}
