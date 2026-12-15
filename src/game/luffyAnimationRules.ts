export type LuffyForm = 'normal' | 'haki' | 'gear';

export const LUFFY_CHARGE_TEXTURES: Record<LuffyForm, string> = {
  normal: 'luffy_charge',
  haki: 'luffy_haki_charge',
  gear: 'luffy_gear_charge',
};

export const LUFFY_CHARGE_FRAMES = Array.from({ length: 12 }, (_, frame) => frame);
/** Bell: grab and wind-up, then headbutt and recovery. */
export const LUFFY_GEAR_SPECIAL_A_FRAMES = [0, 1, 2, 3, 4, 5, 6, 7];
export const LUFFY_GEAR_SPECIAL_B_FRAMES = [8, 9, 10, 11, 12, 13, 14, 15];
/** 1-based frame of special-b where the headbutt lands. */
export const LUFFY_HEADBUTT_FRAME = 4;
/** 1-based frames of special-a (arms reaching out) that try to grab: a window, not a single frame. */
export const LUFFY_GRAB_FRAMES: readonly number[] = [3, 4];

/** Sino (Gear): agarrão de braços de borracha + cabeçada que não pode ser defendida. */
export const LUFFY_GRAB = {
  /** Alcance à frente do centro do Luffy (os braços esticam: bem mais que um soco). */
  reach: 150,
  /** Faixa de altura do agarrão, medida a partir dos pés. */
  top: 110,
  bottom: 5,
  /** Onde o preso fica, à frente do Luffy. */
  holdDx: 44,
  damage: 20,
  knockback: 440,
  /** Segurança: se a cabeçada não vier (Luffy apanhou, caiu...), o preso se solta sozinho. */
  maxHoldMs: 1300,
} as const;

export type GrabBox = { x: number; y: number; w: number; h: number };

/** Área do agarrão a partir dos pés (x, y) e do lado para onde o Luffy olha. */
export function luffyGrabBox(x: number, y: number, facing: number): GrabBox {
  const { reach, top, bottom } = LUFFY_GRAB;
  return { x: facing > 0 ? x : x - reach, y: y - top, w: reach, h: top - bottom };
}
/** 1-based punch frame where the fist is fully extended in each form's strip. */
export const LUFFY_PUNCH_HIT_FRAME: Record<LuffyForm, number> = { normal: 5, haki: 5, gear: 4 };
