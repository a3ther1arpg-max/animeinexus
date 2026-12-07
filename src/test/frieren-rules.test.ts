import { describe, expect, it } from "vitest";
import {
  FRIEREN_CHARGE,
  FRIEREN_SLEEP_FRAMES,
  FRIEREN_WAKE_FRAMES,
  STAFF_SUMMON_COST,
  chargeReleaseFrame,
  staffSummonCost,
  type FrierenForm,
} from "../game/frierenAnimationRules";

const FORMS: FrierenForm[] = ["sleepy", "awake", "staff"];

describe("Frieren: carga (C)", () => {
  it("tem início, loop e saída em todas as formas", () => {
    for (const form of FORMS) {
      const c = FRIEREN_CHARGE[form];
      expect(c.start.length).toBeGreaterThan(0);
      expect(c.loop.length).toBeGreaterThan(1);
      expect(c.end.length).toBeGreaterThan(0);
    }
  });

  it("soltar depois do início toca a saída inteira", () => {
    for (const form of FORMS) expect(chargeReleaseFrame(form, false, 1)).toBe(0);
  });

  it("soltar durante o início sempre cai num quadro válido da saída", () => {
    for (const form of FORMS) {
      const { start, end } = FRIEREN_CHARGE[form];
      for (let index = 1; index <= start.length; index++) {
        const f = chargeReleaseFrame(form, true, index);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThan(end.length);
      }
    }
  });

  it("na sonolenta e no cajado a saída espelha o quadro em que o início parou", () => {
    for (const form of ["sleepy", "staff"] as const) {
      const { start, end } = FRIEREN_CHARGE[form];
      start.forEach((shown, i) => {
        expect(end[chargeReleaseFrame(form, true, i + 1)]).toBe(Math.min(shown, end[0]!));
      });
    }
  });

  it("cajado: início [0,1,2,3] e fim [2,1,0] na folha staff/mana", () => {
    expect(FRIEREN_CHARGE.staff.start).toEqual([0, 1, 2, 3]);
    expect(FRIEREN_CHARGE.staff.end).toEqual([2, 1, 0]);
  });

  it("soltar cedo pula a parte da saída com aura que ainda não cresceu", () => {
    expect(chargeReleaseFrame("awake", true, 1)).toBe(2);
    expect(chargeReleaseFrame("staff", true, 2)).toBe(1);
    expect(chargeReleaseFrame("staff", true, 4)).toBe(0);
  });
});

describe("Frieren: transformações", () => {
  it("invocar o cajado custa mana só na primeira vez da ativação; guardar é grátis", () => {
    expect(staffSummonCost("sleepy", false)).toBe(STAFF_SUMMON_COST);
    expect(staffSummonCost("awake", false)).toBe(STAFF_SUMMON_COST);
    expect(staffSummonCost("awake", true)).toBe(0);
    expect(staffSummonCost("staff", true)).toBe(0);
  });

  it("K usa a folha awake/wake e o seu reverso", () => {
    expect(FRIEREN_WAKE_FRAMES).toEqual([0, 1, 2, 3]);
    expect(FRIEREN_SLEEP_FRAMES).toEqual([3, 2, 1, 0]);
  });
});
