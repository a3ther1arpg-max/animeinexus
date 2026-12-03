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
/** 1-based punch frame where the fist is fully extended in each form's strip. */
export const LUFFY_PUNCH_HIT_FRAME: Record<LuffyForm, number> = { normal: 5, haki: 5, gear: 4 };
