import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HP_MAX, KI_MAX, PowerState } from "../game/forms";
import {
  SHADOWS,
  SHADOW_LEASH,
  SUMMONS,
  SUNG_HP,
  SUNG_KI,
  SUNG_SHEETS,
  pickShadowTarget,
  shadowDrain,
  shadowThink,
  sungTarget,
  sungTransition,
} from "../game/sungRules";

describe("Sung: folhas e formas", () => {
  it("toda folha listada existe em public/ (Sung, sombras e a poça)", () => {
    for (const sh of SUNG_SHEETS) expect(existsSync(join("public", sh.url)), sh.url).toBe(true);
    expect(SUNG_SHEETS.find((s) => s.key === "shadow_igris_attack1")?.frameWidth).toBe(448);
  });

  it("menos vida que todos e mais energia", () => {
    expect(SUNG_HP).toBeLessThan(110);
    expect(SUNG_KI).toBeGreaterThan(KI_MAX);
    const p = new PowerState();
    p.maxHp = SUNG_HP;
    p.maxKi = SUNG_KI;
    p.restore();
    expect([p.hp, p.ki]).toEqual([SUNG_HP, SUNG_KI]);
    p.ki = 0;
    p.charge(60_000);
    expect(p.ki).toBe(SUNG_KI);
    expect(new PowerState().maxHp).toBe(HP_MAX);
  });

  it("K e G alternam com a base; cada forma invoca a sua sombra", () => {
    expect(sungTarget("base", "K")).toBe("incompleto");
    expect(sungTarget("incompleto", "K")).toBe("base");
    expect(sungTarget("incompleto", "G")).toBe("monarca");
    expect(sungTarget("monarca", "G")).toBe("base");
    expect([SUMMONS.base.kind, SUMMONS.base.count]).toEqual(["soldado", 2]);
    expect(SUMMONS.incompleto.kind).toBe("igris");
    expect(SUMMONS.monarca.kind).toBe("beru");
  });

  it("transição: veste a armadura subindo, tira voltando, troca entre as duas", () => {
    expect(sungTransition("base", "monarca")).toEqual([0, 1, 2, 3].map((frame) => ({ form: "monarca", frame })));
    expect(sungTransition("incompleto", "base").map((t) => t.frame)).toEqual([3, 2, 1, 0]);
    const swap = sungTransition("monarca", "incompleto");
    expect(swap[0]).toEqual({ form: "monarca", frame: 3 });
    expect(swap.at(-1)).toEqual({ form: "incompleto", frame: 3 });
  });

  it("sombras em campo gastam energia por segundo, somando cada uma", () => {
    expect(shadowDrain(["soldado", "soldado"], 1000)).toBeCloseTo(SUMMONS.base.drain * 2);
    expect(shadowDrain(["beru"], 500)).toBeCloseTo(SUMMONS.monarca.drain / 2);
    expect(shadowDrain([], 1000)).toBe(0);
  });
});

describe("Sung: IA das sombras", () => {
  const owner = { x: 400, y: 300, facing: 1 as const };
  const me = { x: 340, y: 300, ground: true, ready: true, slot: 0 };

  it("vinga quem bateu no Sung; senão pega o inimigo mais perto dele", () => {
    const foes = [
      { id: "a", x: 520, y: 300 },
      { id: "b", x: 300, y: 300 },
      { id: "longe", x: 1400, y: 300 },
    ];
    expect(pickShadowTarget(owner, foes)?.id).toBe("b");
    expect(pickShadowTarget(owner, foes, "a")?.id).toBe("a");
    expect(pickShadowTarget(owner, [foes[2]!])).toBeUndefined();
  });

  it("ataca o alvo no alcance, anda até ele quando longe", () => {
    const near = shadowThink("igris", me, owner, { x: 400, y: 300 }, () => 0.9);
    expect(near.attack).toBe(0);
    expect(near.move).toBe(0);
    const strong = shadowThink("igris", me, owner, { x: 400, y: 300 }, () => 0.1);
    expect(strong.attack).toBe(1);
    const far = shadowThink("soldado", me, owner, { x: 600, y: 300 });
    expect([far.move, far.attack]).toEqual([1, -1]);
    const wait = shadowThink("soldado", { ...me, ready: false }, owner, { x: 380, y: 300 });
    expect([wait.move, wait.attack]).toEqual([0, -1]);
  });

  it("sem alvo fica atrás do Sung; longe demais volta correndo e larga o alvo", () => {
    const idle = shadowThink("beru", { ...me, x: 330 }, owner, undefined);
    expect(idle.move).toBe(0);
    const back = shadowThink("beru", { ...me, x: 400 - SHADOW_LEASH - 50 }, owner, { x: -900, y: 300 });
    expect([back.move, back.hurry]).toEqual([1, true]);
  });

  it("pula atrás de alvo em plataforma mais alta", () => {
    const up = shadowThink("beru", me, owner, { x: 600, y: 150 });
    expect(up.jump).toBe(true);
    expect(SHADOWS.beru.jump).toBeGreaterThan(0);
  });
});
