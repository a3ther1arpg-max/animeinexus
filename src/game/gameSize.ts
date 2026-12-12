// Sem Phaser: usado pelo jogo e pelos testes.

/**
 * Tamanho do jogo para preencher a tela sem tarjas. A arena tem 960x540:
 *  - tela mais larga que 16:9 (celular deitado, monitor ultrawide): a largura cresce até 1400;
 *  - mais estreita (16:10, 4:3, tablet): a altura cresce até 720 (o espaço a mais fica em cima, céu).
 * Só passa desses limites (tela em pé, por exemplo) com tarja.
 */
export function gameSizeFor(w: number, h: number): { width: number; height: number } {
  if (!w || !h) return { width: 960, height: 540 };
  const a = w / h;
  if (a >= 16 / 9) return { width: Math.round(Math.min(1400, 540 * a)), height: 540 };
  return { width: 960, height: Math.round(Math.min(720, 960 / a)) };
}

/** Largura do jogo (altura 540 em telas 16:9 ou mais largas). */
export function gameWidthFor(w: number, h: number): number {
  return gameSizeFor(w, h).width;
}
