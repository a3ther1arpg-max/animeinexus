import { describe, expect, it } from 'vitest';
import {
  LUFFY_CHARGE_FRAMES,
  LUFFY_CHARGE_TEXTURES,
  LUFFY_GEAR_SPECIAL_A_FRAMES,
  LUFFY_GEAR_SPECIAL_B_FRAMES,
  LUFFY_GEAR_ELASTIC_HIT_FRAME,
  LUFFY_PUNCH_HIT_FRAME,
} from '../game/luffyAnimationRules';
import { stripFrameWidth } from '../game/spriteOverrides';

describe('Luffy replacement animations', () => {
  it('uses all twelve eating poses for each separate form', () => {
    expect(LUFFY_CHARGE_FRAMES).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(LUFFY_CHARGE_TEXTURES).toEqual({
      normal: 'luffy_charge',
      haki: 'luffy_haki_charge',
      gear: 'luffy_gear_charge',
    });
  });

  it('plays both Gear Second elastic stages once in source order', () => {
    expect(LUFFY_GEAR_SPECIAL_A_FRAMES).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(LUFFY_GEAR_SPECIAL_B_FRAMES).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
  });

  it('lands each punch on the fully extended pose', () => {
    expect(LUFFY_PUNCH_HIT_FRAME).toEqual({ normal: 5, haki: 5, gear: 4 });
    expect(LUFFY_GEAR_ELASTIC_HIT_FRAME).toBe(1);
  });

  it('gives sideways-reaching strips wide cells with feet on the centre', () => {
    expect(stripFrameWidth('luffy_gear_elastic')).toBe(448);
    expect(stripFrameWidth('sage_rasen_throw')).toBe(448);
    expect(stripFrameWidth('luffy_charge')).toBe(256);
  });
});
