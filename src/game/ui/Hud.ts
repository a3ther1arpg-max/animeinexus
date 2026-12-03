import * as Phaser from 'phaser';
import type { CharacterId } from '../net';

/** Interior das barras no painel original (px): [topo esq, topo dir, base esq, base dir], y topo/base. */
type Bar = { y0: number; y1: number; tl: number; tr: number; bl: number; br: number };
const GEOMETRY: Record<CharacterId, { hp: Bar; en: Bar; panelW?: number; top?: number }> = {
  // Medido na arte hud_luffy (1920x639, área transparente acima de y=142).
  frieren: {
    panelW: 2172, top: 150,
    hp: { y0: 324, y1: 372, tl: 424, tr: 2064, bl: 392, br: 2016 },
    en: { y0: 416, y1: 462, tl: 378, tr: 1966, bl: 346, br: 1920 },
  },
  luffy: {
    panelW: 1920,
    top: 130,
    hp: { y0: 287, y1: 330, tl: 377, tr: 1822, bl: 350, br: 1786 },
    en: { y0: 369, y1: 411, tl: 332, tr: 1735, bl: 308, br: 1699 },
  },
  naruto: {
    hp: { y0: 167, y1: 217, tl: 410, tr: 1940, bl: 380, br: 1893 },
    en: { y0: 254, y1: 305, tl: 366, tr: 1846, bl: 336, br: 1800 },
  },
  goku: {
    hp: { y0: 159, y1: 207, tl: 427, tr: 1958, bl: 388, br: 1910 },
    en: { y0: 242, y1: 290, tl: 370, tr: 1862, bl: 337, br: 1815 },
  },
};
const PANEL_W = 2010;

/** Painel de vida + ki/chakra desenhado em cima da arte enviada. */
export class Hud {
  private g: Phaser.GameObjects.Graphics;
  private s: number;
  private hpText: Phaser.GameObjects.Text;
  private enText: Phaser.GameObjects.Text;
  flash = 0;

  constructor(scene: Phaser.Scene, private ch: CharacterId, private x: number, private y: number, width: number) {
    const geo = GEOMETRY[ch];
    this.s = width / (geo.panelW ?? PANEL_W);
    this.y = y - (geo.top ?? 0) * this.s;
    y = this.y;
    this.g = scene.add.graphics().setDepth(32.5).setScrollFactor(0);
    scene.add.image(x, y, `hud_${ch}`).setOrigin(0).setScale(this.s).setDepth(32).setScrollFactor(0);
    const style = { fontFamily: 'monospace', fontSize: '11px', color: '#ffffff', fontStyle: 'bold' };
    const label = (b: Bar) =>
      scene.add
        .text(x + ((b.tl + b.tr) / 2) * this.s, y + ((b.y0 + b.y1) / 2) * this.s, '', style)
        .setOrigin(0.5)
        .setShadow(1, 1, '#000', 2)
        .setDepth(33)
        .setScrollFactor(0);
    this.hpText = label(geo.hp);
    this.enText = label(geo.en);
  }

  private fill(b: Bar, pct: number, color: number): void {
    const { x, y, s } = this;
    const p = Phaser.Math.Clamp(pct, 0, 1);
    if (p <= 0) return;
    this.g.fillStyle(color, 1);
    this.g.fillPoints(
      [
        new Phaser.Math.Vector2(x + b.tl * s, y + b.y0 * s),
        new Phaser.Math.Vector2(x + (b.tl + (b.tr - b.tl) * p) * s, y + b.y0 * s),
        new Phaser.Math.Vector2(x + (b.bl + (b.br - b.bl) * p) * s, y + b.y1 * s),
        new Phaser.Math.Vector2(x + b.bl * s, y + b.y1 * s),
      ],
      true,
    );
    this.g.fillStyle(0xffffff, 0.25);
    this.g.fillRect(x + (b.tl + 4) * s, y + (b.y0 + 4) * s, (b.tr - b.tl) * p * s * 0.97, (b.y1 - b.y0) * 0.25 * s);
  }

  update(hp: number, energy: number, form: string, delta: number): void {
    const geo = GEOMETRY[this.ch];
    this.g.clear();
    this.fill(geo.hp, 1, 0x10151a);
    this.fill(geo.en, 1, 0x10151a);
    const hpColor = 0x34d84a; // vida sempre verde
    this.fill(geo.hp, hp / 100, hpColor);
    let enColor = 0x2f8cff; // chakra e ki sempre azuis
    if (this.flash > 0) {
      this.flash -= delta;
      enColor = 0xff4444;
    }
    this.fill(geo.en, energy / 100, enColor);
    this.hpText.setText(`VIDA ${Math.ceil(hp)}`);
    this.enText.setText(`${this.ch === 'frieren' ? 'MANA' : this.ch === 'naruto' ? 'CHAKRA' : this.ch === 'luffy' ? 'ENERGIA' : 'KI'} ${Math.floor(energy)}%`);
  }
}
