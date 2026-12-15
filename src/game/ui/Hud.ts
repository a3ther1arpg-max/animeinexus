import * as Phaser from 'phaser';
import type { CharacterId } from '../net';
import { HP_MAX } from '../forms';

/** Interior das barras no painel original (px): [topo esq, topo dir, base esq, base dir], y topo/base. */
type Bar = { y0: number; y1: number; tl: number; tr: number; bl: number; br: number };
type Geometry = { hp: Bar; en: Bar; panelW?: number; top?: number; fitTexture?: boolean };
const GEOMETRY: Record<CharacterId, Geometry> = {
  // Medido na arte hud_luffy (1920x639, área transparente acima de y=142).
  frieren: {
    panelW: 2172, top: 150,
    hp: { y0: 324, y1: 372, tl: 424, tr: 2064, bl: 392, br: 2016 },
    en: { y0: 416, y1: 462, tl: 378, tr: 1966, bl: 346, br: 1920 },
  },
  // Medido na arte jotaro/hud.webp (2170x725). fitTexture reescala se a imagem mudar de largura.
  jotaro: {
    panelW: 2170, top: 150, fitTexture: true,
    hp: { y0: 325, y1: 374, tl: 433, tr: 2066, bl: 401, br: 2019 },
    en: { y0: 418, y1: 469, tl: 396, tr: 1968, bl: 365, br: 1926 },
  },
  // Medido na arte itadori/hud.webp (2172x724), mesmo molde do Jotaro.
  itadori: {
    panelW: 2172, top: 150, fitTexture: true,
    hp: { y0: 324, y1: 373, tl: 433, tr: 2068, bl: 403, br: 2021 },
    en: { y0: 417, y1: 467, tl: 397, tr: 1971, bl: 367, br: 1929 },
  },
  // Medido na arte sung/hud.webp (2170x725): mesmo molde do Jotaro.
  sung: {
    panelW: 2170, top: 150, fitTexture: true,
    hp: { y0: 325, y1: 374, tl: 433, tr: 2072, bl: 401, br: 2027 },
    en: { y0: 418, y1: 470, tl: 396, tr: 1975, bl: 365, br: 1934 },
  },
  // Medidos nas artes tanjiro/hud.webp e ichigo/hud.webp (2172x724), mesmo molde do Itadori.
  tanjiro: {
    panelW: 2172, top: 150, fitTexture: true,
    hp: { y0: 323, y1: 372, tl: 429, tr: 2073, bl: 399, br: 2029 },
    en: { y0: 416, y1: 467, tl: 395, tr: 1974, bl: 365, br: 1931 },
  },
  ichigo: {
    panelW: 2172, top: 150, fitTexture: true,
    hp: { y0: 324, y1: 373, tl: 427, tr: 2073, bl: 398, br: 2029 },
    en: { y0: 417, y1: 467, tl: 394, tr: 1974, bl: 363, br: 1932 },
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
/** Nome e cor da barra de energia de cada personagem (o resto usa azul). */
const ENERGY: Partial<Record<CharacterId, { label: string; color: number }>> = {
  frieren: { label: 'MANA', color: 0x2f8cff },
  naruto: { label: 'CHAKRA', color: 0x2f8cff },
  luffy: { label: 'ENERGIA', color: 0x2f8cff },
  jotaro: { label: 'STAND', color: 0x8a5cff },
  itadori: { label: 'AMALDIÇOADA', color: 0x3aa0ff },
  sung: { label: 'MANA', color: 0x9b4dff },
  tanjiro: { label: 'RESPIRAÇÃO', color: 0x3aa0ff },
  ichigo: { label: 'REIATSU', color: 0x6fd0ff },
};

/** Ajusta as medidas à largura real da textura (para artes entregues em outro tamanho). */
function fitGeometry(scene: Phaser.Scene, ch: CharacterId, geo: Geometry): Geometry {
  const key = `hud_${ch}`;
  if (!geo.fitTexture || !geo.panelW || !scene.textures.exists(key)) return geo;
  const w = scene.textures.get(key).getSourceImage().width;
  if (!w || w === geo.panelW) return geo;
  const k = w / geo.panelW;
  const bar = (b: Bar): Bar => ({ y0: b.y0 * k, y1: b.y1 * k, tl: b.tl * k, tr: b.tr * k, bl: b.bl * k, br: b.br * k });
  return { ...geo, panelW: w, top: (geo.top ?? 0) * k, hp: bar(geo.hp), en: bar(geo.en) };
}

/** Painel de vida + ki/chakra desenhado em cima da arte enviada. */
export class Hud {
  private g: Phaser.GameObjects.Graphics;
  private s: number;
  private hpText: Phaser.GameObjects.Text;
  private enText: Phaser.GameObjects.Text;
  private geo: Geometry;
  private panel: Phaser.GameObjects.Image;
  flash = 0;

  constructor(scene: Phaser.Scene, private ch: CharacterId, private x: number, private y: number, width: number) {
    const geo = (this.geo = fitGeometry(scene, ch, GEOMETRY[ch]));
    this.s = width / (geo.panelW ?? PANEL_W);
    this.y = y - (geo.top ?? 0) * this.s;
    y = this.y;
    this.g = scene.add.graphics().setDepth(32.5).setScrollFactor(0);
    this.panel = scene.add.image(x, y, `hud_${ch}`).setOrigin(0).setScale(this.s).setDepth(32).setScrollFactor(0);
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

  destroy(): void {
    this.g.destroy();
    this.panel.destroy();
    this.hpText.destroy();
    this.enText.destroy();
  }

  private fill(b: Bar, pct: number, color: number, alpha = 1): void {
    const { x, y, s } = this;
    const p = Phaser.Math.Clamp(pct, 0, 1);
    if (p <= 0) return;
    this.g.fillStyle(color, alpha);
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

  /** `enAlpha` < 1 faz a barra de energia piscar (dá para subir de forma). */
  update(hp: number, energy: number, form: string, delta: number, maxHp = HP_MAX, maxEn = 100, enAlpha = 1): void {
    const geo = this.geo;
    this.g.clear();
    this.fill(geo.hp, 1, 0x10151a);
    this.fill(geo.en, 1, 0x10151a);
    const hpColor = 0x34d84a; // vida sempre verde
    this.fill(geo.hp, hp / maxHp, hpColor);
    // ki/chakra/mana azuis; Stand roxo; Sukuna vermelho
    let enColor = this.ch === 'itadori' && form === 'sukuna' ? 0xd0202a : ENERGY[this.ch]?.color ?? 0x2f8cff;
    if (this.flash > 0) {
      this.flash -= delta;
      enColor = 0xff4444;
    }
    this.fill(geo.en, energy / maxEn, enColor, enAlpha);
    this.hpText.setText(`VIDA ${Math.ceil(hp)}`);
    // Energia padrão em %; quem tem mais que 100 (Sung) mostra o número e o máximo.
    const label = ENERGY[this.ch]?.label ?? 'KI';
    this.enText.setText(maxEn === 100 ? `${label} ${Math.floor(energy)}%` : `${label} ${Math.floor(energy)}/${maxEn}`);
  }
}
