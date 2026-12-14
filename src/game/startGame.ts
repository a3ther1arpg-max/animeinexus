import * as Phaser from 'phaser';
import { GameScene, warmupAssetList, type GameConfig } from './scenes/GameScene';
import { uniqueUrls, warmImages } from './assetCache';
import { gameSizeFor } from './gameSize';

export { gameSizeFor, gameWidthFor } from './gameSize';

/** Baixa e decodifica em segundo plano todas as imagens das partidas (chamado com o menu aberto). */
export function warmGameAssets(): Promise<void> {
  return warmImages(uniqueUrls(warmupAssetList()));
}

export function startGame(parent: HTMLElement, config: GameConfig): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    ...gameSizeFor(parent.clientWidth, parent.clientHeight),
    backgroundColor: '#5aa0e6',
    pixelArt: true,
    input: { activePointers: 4 },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 1500 }, debug: false } },
  });
  game.scene.add('GameScene', GameScene, true, config);
  return game;
}
