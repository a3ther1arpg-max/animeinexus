import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SELECT_ART } from "../components/game/selectArt";
import { NAMES, PICKS, PICK_NAMES, ROSTER, cardsFor, resolvePick, stepPick } from "../game/selection";

describe("Seleção: sete personagens e o aleatório", () => {
  it("todos têm nome e arte própria em public/", () => {
    expect(ROSTER).toEqual(["naruto", "goku", "luffy", "frieren", "jotaro", "itadori", "sung"]);
    expect(PICKS[0]).toBe("random");
    for (const p of PICKS) {
      expect(PICK_NAMES[p]).toBeTruthy();
      expect(existsSync(join("public", SELECT_ART[p])), SELECT_ART[p]).toBe(true);
    }
    for (const ch of ROSTER) expect(NAMES[ch]).toBeTruthy();
  });

  it("as 3 cartas seguem a arte: destacado no meio, faixa parada nas pontas", () => {
    expect(cardsFor(null)).toEqual(["random", "naruto", "goku"]);
    expect(cardsFor("random")).toEqual(["random", "naruto", "goku"]);
    expect(cardsFor("naruto")).toEqual(["random", "naruto", "goku"]);
    expect(cardsFor("goku")).toEqual(["naruto", "goku", "luffy"]);
    expect(cardsFor("frieren")).toEqual(["luffy", "frieren", "jotaro"]);
    expect(cardsFor("itadori")).toEqual(["jotaro", "itadori", "sung"]);
    expect(cardsFor("sung")).toEqual(["jotaro", "itadori", "sung"]);
    for (const p of PICKS) expect(cardsFor(p)).toContain(p);
  });

  it("setas percorrem tudo e dão a volta", () => {
    expect(stepPick(null, 1)).toBe("random");
    expect(stepPick("random", 1)).toBe("naruto");
    expect(stepPick("itadori", 1)).toBe("sung");
    expect(stepPick("sung", 1)).toBe("random");
    expect(stepPick("random", -1)).toBe("sung");
  });

  it("o aleatório sorteia um personagem de verdade", () => {
    expect(resolvePick("jotaro")).toBe("jotaro");
    expect(resolvePick("random", () => 0)).toBe("naruto");
    expect(resolvePick("random", () => 0.999)).toBe("sung");
    for (let i = 0; i < 50; i++) expect(ROSTER).toContain(resolvePick("random"));
  });
});
