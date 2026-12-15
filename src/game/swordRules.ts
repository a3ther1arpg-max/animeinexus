// Regras do Tanjiro e do Ichigo (espadachins de 3 formas), sem Phaser: testadas direto no Vitest.
//
// Os dois usam a mesma classe (entities/SwordFighter.ts) com a ficha de cada um. Folhas em
// public/fighters-v2/<personagem>/<forma>/<anim>.webp, 4 quadros, pés em y=280 no centro da célula
// (algumas células são de 448: ver gptSheetWidths.ts).
import { sheetCell } from "./gptSheetWidths";
import { M1_STEPS } from "./m1Combo";

export type SwordChar = "tanjiro" | "ichigo";

export const SWORD_ANIMS = ["idle", "walk", "run", "air", "m1a", "m1b", "m1c", "special", "charge", "death"] as const;
export type SwordAnim = (typeof SWORD_ANIMS)[number] | "transform";

/**
 * Q de cada forma:
 *  - melee: golpe parado na frente (acerta no `hit`).
 *  - dash: avança `speed` a partir de `dashFrame` e acerta no `hit`.
 *  - blink: some e reaparece `distance` à frente no `dashFrame`; acerta tudo no caminho no `hit`.
 *  - projectile: solta o projétil `projectile` no `hit`.
 */
export interface SwordSpecial {
  label: string;
  kind: "melee" | "dash" | "blink" | "projectile";
  cost: number;
  hit: number;
  dmg: number;
  kb: number;
  reach: number;
  dashFrame?: number;
  speed?: number;
  distance?: number;
  projectile?: string;
  /** Efeito desenhado no alvo ao acertar (tanjiro_fx_claw-marks, ...). */
  fx?: string;
  fps: number;
}

export interface SwordForm {
  id: string;
  label: string;
  /** [andar, correr] */
  speed: [number, number];
  /** Dano base do M1 (m1Hit multiplica: 1×, 1,2×, 1,7×). */
  m1Dmg: number;
  /** Alcance de cada golpe do M1. */
  m1Reach: [number, number, number];
  special: SwordSpecial;
}

export interface SwordSpec {
  id: SwordChar;
  name: string;
  /** Rótulo e cor da barra de energia. */
  energy: string;
  forms: [SwordForm, SwordForm, SwordForm];
}

export const SWORD_SPECS: Record<SwordChar, SwordSpec> = {
  tanjiro: {
    id: "tanjiro",
    name: "TANJIRO",
    energy: "RESPIRAÇÃO",
    forms: [
      {
        id: "base",
        label: "Respiração da Água",
        speed: [165, 330],
        m1Dmg: 6,
        m1Reach: [104, 108, 118],
        special: { label: "Roda d'Água", kind: "dash", cost: 20, dashFrame: 2, speed: 380, hit: 3, reach: 130, dmg: 15, kb: 360, fps: 10, fx: "tanjiro_fx_water-wheel" },
      },
      {
        id: "hinokami",
        label: "Hinokami Kagura",
        speed: [170, 345],
        m1Dmg: 7,
        m1Reach: [108, 112, 124],
        special: { label: "Sol Ardente", kind: "melee", cost: 25, hit: 3, reach: 150, dmg: 20, kb: 420, fps: 9, fx: "tanjiro_fx_raging-sun" },
      },
      {
        id: "demon",
        label: "Tanjiro Demônio",
        speed: [185, 380],
        m1Dmg: 8,
        m1Reach: [96, 104, 112],
        special: { label: "Garras do Demônio", kind: "dash", cost: 25, dashFrame: 2, speed: 640, hit: 3, reach: 125, dmg: 20, kb: 400, fps: 11, fx: "tanjiro_fx_claw-marks" },
      },
    ],
  },
  ichigo: {
    id: "ichigo",
    name: "ICHIGO",
    energy: "REIATSU",
    forms: [
      {
        id: "shikai",
        label: "Zangetsu",
        speed: [155, 315],
        m1Dmg: 7,
        m1Reach: [118, 122, 126],
        special: { label: "Getsuga Tenshō", kind: "projectile", cost: 25, hit: 3, reach: 0, dmg: 18, kb: 300, fps: 10, projectile: "getsuga" },
      },
      {
        id: "bankai",
        label: "Tensa Zangetsu",
        speed: [200, 410],
        m1Dmg: 6,
        m1Reach: [108, 110, 116],
        special: { label: "Corte Relâmpago", kind: "blink", cost: 25, dashFrame: 2, distance: 230, hit: 3, reach: 60, dmg: 18, kb: 340, fps: 10, fx: "ichigo_fx_flash-slash" },
      },
      {
        id: "hollow",
        label: "Máscara Hollow",
        speed: [205, 420],
        m1Dmg: 8,
        m1Reach: [110, 114, 120],
        special: { label: "Getsuga Tenshō Negro", kind: "projectile", cost: 30, hit: 3, reach: 0, dmg: 24, kb: 380, fps: 10, projectile: "getsuga-black" },
      },
    ],
  },
};

/** Energia gasta ao entrar na forma (o portão de transformações cobra a primeira). */
export const SWORD_SCALE = 0.55;
export const SWORD_FEET_Y = 280;
export const SWORD_HP = 150;

export const swordKey = (ch: SwordChar, form: string, anim: SwordAnim) => `${ch}_${form}_${anim}`;
export const swordFxKey = (ch: SwordChar, fx: string) => `${ch}_fx_${fx}`;
export const SWORD_FX: Record<SwordChar, string[]> = {
  tanjiro: ["water-wheel", "raging-sun", "claw-marks"],
  ichigo: ["getsuga", "getsuga-black", "flash-slash"],
};

export interface SheetSpec {
  key: string;
  url: string;
  frameWidth: number;
  frameHeight: number;
}

/** Todas as folhas de um espadachim (corpo das 3 formas, transformações e efeitos). */
export function swordSheets(ch: SwordChar): SheetSpec[] {
  const out: SheetSpec[] = [];
  const add = (key: string, url: string) => {
    const [frameWidth, frameHeight] = sheetCell(url);
    out.push({ key, url, frameWidth, frameHeight });
  };
  SWORD_SPECS[ch].forms.forEach((form, tier) => {
    for (const anim of SWORD_ANIMS) add(swordKey(ch, form.id, anim), `/fighters-v2/${ch}/${form.id}/${anim}.webp`);
    if (tier > 0) add(swordKey(ch, form.id, "transform"), `/fighters-v2/${ch}/${form.id}/transform.webp`);
  });
  for (const fx of SWORD_FX[ch]) add(swordFxKey(ch, fx), `/fighters-v2/${ch}/fx/${fx}.webp`);
  return out;
}

/** Forma de destino ao apertar K ou G: a mesma tecla volta à base (como o Jotaro). */
export function swordTarget(tier: number, key: "K" | "G"): number {
  const wanted = key === "K" ? 1 : 2;
  return tier === wanted ? 0 : wanted;
}

/** C: início → loop → saída, na folha charge de cada forma. */
export const SWORD_CHARGE = { start: [0, 1], loop: [2, 3], end: [1, 0] };

export { M1_STEPS };
