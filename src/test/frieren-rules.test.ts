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

  it("na sonolenta a saída espelha o quadro em que o início parou", () => {
    const { start, end } = FRIEREN_CHARGE.sleepy;
    start.forEach((shown, i) => {
      expect(end[chargeReleaseFrame("sleepy", true, i + 1)]).toBe(shown);
    });
  });

  it("soltar cedo pula a parte da saída com aura que ainda não cresceu", () => {
    expect(chargeReleaseFrame("awake", true, 1)).toBe(2);
    expect(chargeReleaseFrame("staff", true, 2)).toBe(1);
    expect(chargeReleaseFrame("staff", true, 5)).toBe(0);
  });
});

describe("Frieren: transformações", () => {
  it("invocar o cajado custa mana só na primeira vez da ativação; guardar é grátis", () => {
    expect(staffSummonCost("sleepy", false)).toBe(STAFF_SUMMON_COST);
    expect(staffSummonCost("awake", false)).toBe(STAFF_SUMMON_COST);
    expect(staffSummonCost("awake", true)).toBe(0);
    expect(staffSummonCost("staff", true)).toBe(0);
  });

  it("K passa pelo bocejo da sonolenta e pela postura desperta", () => {
    expect(FRIEREN_WAKE_FRAMES[0]?.tex).toBe("sleepy");
    expect(FRIEREN_WAKE_FRAMES.at(-1)?.tex).toBe("awake");
    expect(FRIEREN_SLEEP_FRAMES[0]?.tex).toBe("awake");
    expect(FRIEREN_SLEEP_FRAMES.at(-1)).toEqual({ tex: "sleepy", frame: 0 });
  });
});
