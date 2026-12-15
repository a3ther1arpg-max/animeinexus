import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SELECT_ART } from "../components/game/selectArt";
import { NAMES, PICKS, PICK_NAMES, ROSTER, cardsFor, resolvePick, stepPick } from "../game/selection";

describe("Seleção: nove personagens e o aleatório", () => {
  it("todos têm nome e arte própria em public/", () => {
    expect(ROSTER).toEqual(["naruto", "goku", "luffy", "frieren", "jotaro", "itadori", "sung", "tanjiro", "ichigo"]);
    expect(PICKS[0]).toBe("random");
    for (const p of PICKS) {
      expect(PICK_NAMES[p]).toBeTruthy();
      expect(existsSync(join("public", SELECT_ART[p])), SELECT_ART[p]).toBe(true);
    }
    for (const ch of ROSTER) expect(NAMES[ch]).toBeTruthy();
  });

  it("as 3 cartas seguem a arte: destacado sempre no meio, faixa dá a volta", () => {
    expect(cardsFor(null)).toEqual(["ichigo", "random", "naruto"]);
    expect(cardsFor("random")).toEqual(["ichigo", "random", "naruto"]);
    expect(cardsFor("naruto")).toEqual(["random", "naruto", "goku"]);
    expect(cardsFor("goku")).toEqual(["naruto", "goku", "luffy"]);
    expect(cardsFor("frieren")).toEqual(["luffy", "frieren", "jotaro"]);
    expect(cardsFor("itadori")).toEqual(["jotaro", "itadori", "sung"]);
    expect(cardsFor("sung")).toEqual(["itadori", "sung", "tanjiro"]);
    expect(cardsFor("tanjiro")).toEqual(["sung", "tanjiro", "ichigo"]);
    expect(cardsFor("ichigo")).toEqual(["tanjiro", "ichigo", "random"]);
    for (const p of PICKS) expect(cardsFor(p)[1]).toBe(p);
  });

  it("setas percorrem tudo e dão a volta", () => {
    expect(stepPick(null, 1)).toBe("random");
    expect(stepPick("random", 1)).toBe("naruto");
    expect(stepPick("itadori", 1)).toBe("sung");
    expect(stepPick("sung", 1)).toBe("tanjiro");
    expect(stepPick("ichigo", 1)).toBe("random");
    expect(stepPick("random", -1)).toBe("ichigo");
  });

  it("o aleatório sorteia um personagem de verdade", () => {
    expect(resolvePick("jotaro")).toBe("jotaro");
    expect(resolvePick("random", () => 0)).toBe("naruto");
    expect(resolvePick("random", () => 0.999)).toBe("ichigo");
    for (let i = 0; i < 50; i++) expect(ROSTER).toContain(resolvePick("random"));
  });
});
