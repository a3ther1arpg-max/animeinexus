import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ComboChain, M1_CHAIN_MS, m1Hit } from "../game/m1Combo";
import { SHEET_CELLS, sheetCell } from "../game/gptSheetWidths";
import { SWORD_SPECS, swordSheets, swordTarget } from "../game/swordRules";
import { JOTARO_STRIP_PATHS } from "../game/jotaroRules";

describe("M1 de 3 golpes", () => {
  it("cada clique na janela emenda o próximo golpe e o finalizador recomeça a sequência", () => {
    let t = 0;
    const c = new ComboChain(() => t);
    expect(c.step("base")).toBe(0);
    t += 300;
    expect(c.step("base")).toBe(1);
    t += 300;
    expect(c.step("base")).toBe(2);
    t += 300;
    expect(c.step("base")).toBe(0);
  });

  it("demorar demais, trocar de forma ou levar golpe volta ao primeiro", () => {
    let t = 0;
    const c = new ComboChain(() => t);
    c.step("base");
    t += M1_CHAIN_MS + 1;
    expect(c.step("base")).toBe(0);
    expect(c.step("ssj")).toBe(0);
    expect(c.step("ssj")).toBe(1);
    c.reset();
    expect(c.step("ssj")).toBe(0);
  });

  it("sequência de 2 continua igual à antiga (soco → chute → soco)", () => {
    const c = new ComboChain(() => 0);
    expect([c.step("x", 2), c.step("x", 2), c.step("x", 2)]).toEqual([0, 1, 0]);
  });

  it("o finalizador bate mais forte e empurra longe", () => {
    expect(m1Hit(6, 0)).toEqual({ dmg: 6, kb: 65 });
    expect(m1Hit(6, 2).dmg).toBeGreaterThan(m1Hit(6, 1).dmg);
    expect(m1Hit(6, 2).kb).toBeGreaterThan(200);
  });
});

describe("Folhas novas", () => {
  it("toda célula larga aponta para um arquivo que existe", () => {
    for (const url of Object.keys(SHEET_CELLS)) expect(existsSync(join("public", url)), url).toBe(true);
    expect(sheetCell("/fighters-v2/qualquer.webp")).toEqual([256, 300]);
  });

  it("Goku, Naruto, Frieren e Jotaro têm os 3 golpes em cada forma", () => {
    for (const form of ["normal", "ssj", "kaioken"]) for (const m of ["m1a", "m1b", "m1c"]) expect(existsSync(join("public/fighters-v2/goku", form, m + ".webp"))).toBe(true);
    for (const form of ["base", "sage", "kyubi"]) for (const m of ["m1a", "m1b", "m1c"]) expect(existsSync(join("public/fighters-v2/naruto", form, m + ".webp"))).toBe(true);
    for (const form of ["sleepy", "awake", "staff"]) for (const m of ["m1a", "m1b", "m1c"]) expect(existsSync(join("public/fighters-v2/frieren", form, m + ".webp"))).toBe(true);
    for (const p of ["sleepy/shield", "staff/zoltraak", "fx/mana-bolt", "fx/shield", "fx/shield-break", "fx/zoltraak-circle", "fx/zoltraak-beam"])
      expect(existsSync(join("public/fighters-v2/frieren", p + ".webp")), p).toBe(true);
    for (const { url } of JOTARO_STRIP_PATHS) expect(existsSync(join("public", url)), url).toBe(true);
  });
});

describe("Tanjiro e Ichigo", () => {
  it("todas as folhas existem (3 formas, transformações, efeitos) e o HUD", () => {
    for (const ch of ["tanjiro", "ichigo"] as const) {
      const sheets = swordSheets(ch);
      expect(sheets.length).toBe(3 * 10 + 2 + 3);
      for (const s of sheets) expect(existsSync(join("public", s.url)), s.url).toBe(true);
      expect(existsSync(join("public/fighters-v2", ch, "hud.webp"))).toBe(true);
    }
  });

  it("K e G seguem a ordem das formas e a mesma tecla volta à base", () => {
    expect(swordTarget(0, "K")).toBe(1);
    expect(swordTarget(1, "K")).toBe(0);
    expect(swordTarget(1, "G")).toBe(2);
    expect(swordTarget(2, "G")).toBe(0);
    expect(SWORD_SPECS.tanjiro.forms.map((f) => f.id)).toEqual(["base", "hinokami", "demon"]);
    expect(SWORD_SPECS.ichigo.forms.map((f) => f.id)).toEqual(["shikai", "bankai", "hollow"]);
  });

  it("os Getsuga são projéteis e o Corte Relâmpago teleporta", () => {
    expect(SWORD_SPECS.ichigo.forms[0].special.kind).toBe("projectile");
    expect(SWORD_SPECS.ichigo.forms[1].special.kind).toBe("blink");
    expect(SWORD_SPECS.ichigo.forms[2].special.projectile).toBe("getsuga-black");
  });
});
