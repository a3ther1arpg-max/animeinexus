import { describe, expect, it } from "vitest";
import { NAMES, PAGES, ROSTER, nextPagePick, pageFor, stepRoster } from "../game/selection";

describe("Seleção com seis personagens", () => {
  it("todos os seis aparecem em alguma página e têm nome", () => {
    expect(ROSTER).toEqual(["naruto", "goku", "luffy", "frieren", "jotaro", "itadori"]);
    for (const ch of ROSTER) {
      expect(PAGES.flat()).toContain(ch);
      expect(NAMES[ch]).toBeTruthy();
    }
  });

  it("o destacado está sempre na página mostrada", () => {
    for (const ch of ROSTER) expect(PAGES[pageFor(ch)]).toContain(ch);
  });

  it("setas percorrem os seis e dão a volta", () => {
    expect(stepRoster("frieren", 1)).toBe("jotaro");
    expect(stepRoster("jotaro", 1)).toBe("itadori");
    expect(stepRoster("itadori", 1)).toBe("naruto");
    expect(stepRoster("naruto", -1)).toBe("itadori");
  });

  it("o botão do canto leva à próxima página com o personagem novo dela", () => {
    for (let p = 0; p < PAGES.length; p++) {
      const pick = nextPagePick(p);
      expect(pageFor(pick)).toBe((p + 1) % PAGES.length);
    }
  });
});
