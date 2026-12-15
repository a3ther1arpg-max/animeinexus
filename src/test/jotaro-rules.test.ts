import { describe, expect, it } from "vitest";
import {
  Cooldown,
  FreezeState,
  JOTARO_ANIMS,
  JOTARO_CHARGE,
  JOTARO_FORMS,
  JOTARO_FORM_COST,
  JOTARO_SPEED,
  JOTARO_STRIKE,
  JOTARO_STRIP_PATHS,
  ORA_RUSH,
  THE_WORLD,
  jotaroChargeRelease,
  jotaroTarget,
  transitionFrames,
} from "../game/jotaroRules";

describe("Jotaro: folhas e formas", () => {
  it("carrega as 9 animações das 3 formas na pasta jotaro", () => {
    expect(JOTARO_STRIP_PATHS).toHaveLength(27);
    expect(JOTARO_STRIP_PATHS).toContainEqual({
      key: "jotaro_quick_special",
      url: "/fighters-v2/jotaro/quick/special.webp",
    });
    expect(JOTARO_ANIMS).toEqual(["idle", "walk", "run", "air", "m1a", "m1b", "m1c", "special", "charge"]);
  });

  it("K alterna base ↔ rápido e G alterna ↔ ultimate", () => {
    expect(jotaroTarget("base", "K")).toBe("quick");
    expect(jotaroTarget("quick", "K")).toBe("base");
    expect(jotaroTarget("ultimate", "K")).toBe("quick");
    expect(jotaroTarget("base", "G")).toBe("ultimate");
    expect(jotaroTarget("quick", "G")).toBe("ultimate");
    expect(jotaroTarget("ultimate", "G")).toBe("base");
    expect(JOTARO_FORM_COST.base).toBe(0);
  });

  it("transição passa pela carga das duas formas e termina parado na nova", () => {
    const seq = transitionFrames("base", "ultimate");
    expect(seq[0]).toEqual({ form: "base", anim: "charge", frame: 1 });
    expect(seq.some((f) => f.form === "ultimate" && f.anim === "charge")).toBe(true);
    expect(seq.at(-1)).toEqual({ form: "ultimate", anim: "idle", frame: 0 });
  });

  it("modo K é o mais rápido", () => {
    expect(JOTARO_SPEED.quick[0]).toBeGreaterThan(JOTARO_SPEED.base[0]);
    expect(JOTARO_SPEED.quick[1]).toBeGreaterThan(JOTARO_SPEED.ultimate[1]);
  });

  it("M1 tem dois golpes distintos por forma, em quadros que existem", () => {
    for (const form of JOTARO_FORMS) {
      const s = JOTARO_STRIKE[form];
      expect(s.dmg[0]).not.toBe(s.dmg[1]);
      for (const hit of s.hit) {
        expect(hit).toBeGreaterThanOrEqual(1);
        expect(hit).toBeLessThanOrEqual(4);
      }
    }
  });

  it("ORA acerta várias vezes e termina com o golpe forte", () => {
    const hits = ORA_RUSH.frames.length - ORA_RUSH.hitFrom + 1;
    expect(hits).toBeGreaterThan(4);
    expect(ORA_RUSH.finalDmg).toBeGreaterThan(ORA_RUSH.dmg);
  });
});

describe("Jotaro: carga (C)", () => {
  it("soltar no início espelha a aura; depois toca a saída inteira", () => {
    expect(jotaroChargeRelease(false, 2)).toBe(0);
    JOTARO_CHARGE.start.forEach((shown, i) => {
      expect(JOTARO_CHARGE.end[jotaroChargeRelease(true, i + 1)]).toBe(shown);
    });
  });
});

describe("The World", () => {
  it("tem custo, recarga e duração limitada", () => {
    expect(THE_WORLD.cost).toBeGreaterThan(0);
    expect(THE_WORLD.cooldownMs).toBeGreaterThan(THE_WORLD.durationMs);
    expect(THE_WORLD.durationMs).toBeLessThanOrEqual(THE_WORLD.maxNetMs);
  });

  it("recarga volta a ficar pronta", () => {
    const c = new Cooldown();
    expect(c.ready).toBe(true);
    c.start(THE_WORLD.cooldownMs);
    c.tick(THE_WORLD.cooldownMs - 1);
    expect(c.ready).toBe(false);
    c.tick(1);
    expect(c.ready).toBe(true);
  });

  it("congela por tempo limitado e avisa uma única vez na retomada", () => {
    const f = new FreezeState();
    f.start(2500);
    expect(f.active).toBe(true);
    expect(f.tick(2000)).toBe(false);
    expect(f.tick(600)).toBe(true);
    expect(f.active).toBe(false);
    expect(f.tick(16)).toBe(false);
  });

  it("um segundo The World prolonga, nunca encurta", () => {
    const f = new FreezeState();
    f.start(2500);
    f.tick(2000);
    f.start(300);
    expect(f.remaining).toBe(500);
    f.start(2500);
    expect(f.remaining).toBe(2500);
  });

  it("nocaute ou fim de partida soltam na hora", () => {
    const f = new FreezeState();
    f.start(2500);
    expect(f.clear()).toBe(true);
    expect(f.active).toBe(false);
    expect(f.clear()).toBe(false);
  });
});
