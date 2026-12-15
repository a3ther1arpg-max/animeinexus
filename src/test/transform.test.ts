import { describe, expect, it } from "vitest";
import { AWAKEN_HP_PCT, FIRST_KEEP, UPGRADE_HOLD_MS, UpgradeMeter, energyBlink, firstBlocked, type Tier } from "@/game/transformRules";
import { FormGate, type Transformer } from "@/game/formGate";
import type { Action, Controls } from "@/game/input";

describe("transformation rules", () => {
  it("the K form needs life at about half and full energy", () => {
    expect(firstBlocked(150, 150, 100, 100)).toMatch(/metade/);
    expect(firstBlocked(80, 150, 60, 100)).toMatch(/energia cheia/);
    expect(firstBlocked(150 * AWAKEN_HP_PCT, 150, 100, 100)).toBeNull();
    expect(firstBlocked(150, 150, 100, 100, true)).toBeNull(); // treino: qualquer vida
  });

  it("upgrading needs 3 s of charging at full energy in the K form; letting go resets", () => {
    const m = new UpgradeMeter();
    const s = { tier: 1 as Tier, transforming: false, charging: true, full: true, enabled: true };
    expect(m.update(UPGRADE_HOLD_MS - 100, s)).toBe(false);
    expect(m.update(50, { ...s, charging: false })).toBe(false);
    expect(m.held).toBe(0);
    expect(m.update(UPGRADE_HOLD_MS - 10, s)).toBe(false);
    expect(m.update(20, s)).toBe(true);
    expect(m.update(UPGRADE_HOLD_MS, { ...s, tier: 0 })).toBe(false);
    expect(m.update(UPGRADE_HOLD_MS, { ...s, enabled: false })).toBe(false);
  });

  it("the energy bar blinks only in the K form", () => {
    expect(energyBlink(0, true, 0, 123)).toBe(1);
    expect(energyBlink(2, true, 0, 123)).toBe(1);
    const values = Array.from({ length: 40 }, (_, i) => energyBlink(1, true, 0, i * 37));
    expect(Math.min(...values)).toBeLessThan(0.7);
  });
});

/** Controles falsos: o teste diz o que está apertado em cada quadro. */
class FakeControls implements Controls {
  pressedNow = new Set<Action>();
  downNow = new Set<Action>();
  update() {}
  down(a: Action) {
    return this.downNow.has(a);
  }
  pressed(a: Action) {
    return this.pressedNow.has(a);
  }
  nextHit() {
    return false;
  }
  comboStep() {
    return 0;
  }
  resetCombo() {}
}

function setup(over: Partial<Transformer> = {}) {
  let t = 0;
  const hints: string[] = [];
  let dodging = false;
  const f = {
    power: { hp: 150, maxHp: 150, ki: 100, maxKi: 100 },
    formTier: 0 as Tier,
    transforming: false,
    chargeUpgrade: true,
    upgrades: 0,
    upgrade() {
      this.upgrades++;
      this.formTier = 2;
      return true;
    },
    ...over,
  };
  const inner = new FakeControls();
  const gate = new FormGate(inner, () => f, { now: () => t, hint: (h) => hints.push(h), dodging: () => dodging });
  const frame = (ms = 16, press: Action[] = [], hold: Action[] = []) => {
    t += ms;
    inner.pressedNow = new Set(press);
    inner.downNow = new Set(hold);
    gate.update();
  };
  return { f, gate, frame, hints, setDodge: (v: boolean) => (dodging = v) };
}

describe("form gate", () => {
  it("K at full life is held back with a hint; at half life it passes and energy drops to half", () => {
    const { f, gate, frame, hints } = setup();
    frame(16, ["kaioken"]);
    expect(gate.pressed("kaioken")).toBe(false);
    expect(hints.at(-1)).toMatch(/metade/);
    f.power.hp = 70;
    frame(16, ["kaioken"]);
    expect(gate.pressed("kaioken")).toBe(true);
    f.transforming = true; // o personagem começou a animação
    frame();
    expect(f.power.ki).toBe(100 * FIRST_KEEP);
  });

  it("G never transforms from base; in the K form it tells how to upgrade", () => {
    const { f, gate, frame, hints } = setup({ power: { hp: 70, maxHp: 150, ki: 100, maxKi: 100 } });
    frame(16, ["ssj"]);
    expect(gate.pressed("ssj")).toBe(false);
    expect(hints.at(-1)).toMatch(/Primeiro/);
    f.formTier = 1;
    frame(16, ["ssj"]);
    expect(gate.pressed("ssj")).toBe(false);
    expect(hints.at(-1)).toMatch(/segure C/);
  });

  it("holding charge 3 s at full energy in the K form upgrades once", () => {
    const { f, frame } = setup({ formTier: 1 });
    for (let i = 0; i < 200; i++) frame(16, [], ["charge"]);
    expect(f.upgrades).toBe(1);
  });

  it("in the G form, K or G goes back (through the fighter's G)", () => {
    const { gate, frame } = setup({ formTier: 2 });
    frame(16, ["kaioken"]);
    expect(gate.pressed("kaioken")).toBe(false);
    expect(gate.pressed("ssj")).toBe(true);
  });

  it("no attacks while dodging", () => {
    const { gate, frame, setDodge } = setup();
    setDodge(true);
    frame(16, ["punch", "shoot"]);
    expect(gate.pressed("punch")).toBe(false);
    expect(gate.pressed("shoot")).toBe(false);
    setDodge(false);
    expect(gate.pressed("punch")).toBe(true);
  });
});
