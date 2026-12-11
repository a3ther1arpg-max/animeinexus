import { describe, expect, it } from "vitest";
import { DUMMY_HP_RANGE, TRAINING_DEFAULTS, applyPatch, fromPct } from "@/game/training";

describe("ajustes do treino", () => {
  it("mantém a vida do boneco e a velocidade dentro da faixa", () => {
    expect(applyPatch(TRAINING_DEFAULTS, { dummyHp: 99999 }).dummyHp).toBe(DUMMY_HP_RANGE.max);
    expect(applyPatch(TRAINING_DEFAULTS, { dummyHp: 1 }).dummyHp).toBe(DUMMY_HP_RANGE.min);
    expect(applyPatch(TRAINING_DEFAULTS, { speed: 0.01 }).speed).toBe(0.25);
    expect(applyPatch(TRAINING_DEFAULTS, { speed: 5 }).speed).toBe(1);
  });
  it("não mexe no que não foi pedido", () => {
    const s = applyPatch(TRAINING_DEFAULTS, { infiniteHp: true });
    expect(s).toEqual({ ...TRAINING_DEFAULTS, infiniteHp: true });
  });
  it("converte a porcentagem da barra sem zerar a vida", () => {
    expect(fromPct(50, 150)).toBe(75);
    expect(fromPct(0, 150, 1)).toBe(1);
    expect(fromPct(140, 100)).toBe(100);
  });
});
