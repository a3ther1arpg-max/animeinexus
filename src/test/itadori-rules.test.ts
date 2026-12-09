import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CURSED_MAX,
  DOMAIN,
  DomainCharges,
  ITADORI_CHAIN,
  ITADORI_IMAGES,
  ITADORI_SHEETS,
  KOKUSEN,
  divergentExtra,
  domainBackdrop,
  domainSlots,
  inDomainRange,
  kokusenImpactMs,
  kokusenTiming,
  nextChainIndex,
  sukunaAwakens,
} from "../game/itadoriRules";
import { COMBO_GAP_MS, comboScale, hitstopMs, outgoingDamage } from "../game/balance";
import { HP_MAX } from "../game/forms";

const pub = (url: string) => join(process.cwd(), "public", url);

describe("Itadori: arte", () => {
  it("toda folha e imagem existe em public/", () => {
    for (const s of ITADORI_SHEETS) expect(existsSync(pub(s.url)), s.url).toBe(true);
    for (const i of Object.values(ITADORI_IMAGES)) expect(existsSync(pub(i.url)), i.url).toBe(true);
  });
  it("usa as transformações entregues (tech/todo e tech/revive)", () => {
    const urls = ITADORI_SHEETS.map((s) => s.url);
    expect(urls).toContain("/fighters-v2/itadori/tech/todo.webp");
    expect(urls).toContain("/fighters-v2/itadori/tech/revive.webp");
  });
});

describe("Itadori: Sukuna", () => {
  it("desperta só se o Itadori cair com a energia cheia", () => {
    expect(sukunaAwakens("base", CURSED_MAX)).toBe(true);
    expect(sukunaAwakens("shibuya", CURSED_MAX)).toBe(true);
    expect(sukunaAwakens("base", CURSED_MAX - 1)).toBe(false);
  });
  it("morrer como Sukuna é morte de verdade", () => {
    expect(sukunaAwakens("sukuna", CURSED_MAX)).toBe(false);
  });
});

describe("Itadori: golpes", () => {
  it("a sequência de M1 emenda dentro da janela e recomeça fora dela", () => {
    expect(nextChainIndex("sukuna", -1, 0)).toBe(0);
    expect(nextChainIndex("sukuna", 0, 300)).toBe(1);
    expect(nextChainIndex("sukuna", 1, 300)).toBe(2);
    expect(nextChainIndex("sukuna", 2, 300)).toBe(0);
    expect(nextChainIndex("base", 1, 5000)).toBe(0);
  });
  it("o terceiro M1 do Sukuna é o corte à distância; os outros têm soco e chute", () => {
    expect(ITADORI_CHAIN.sukuna.map((s) => s.anim)).toEqual(["m1a", "m1b", "slash"]);
    expect(ITADORI_CHAIN.base.map((s) => s.anim)).toEqual(["m1a", "m1a", "m1b"]);
  });
  it("Punho Divergente: segundo impacto menor que o golpe", () => {
    expect(divergentExtra(10)).toBe(6);
    expect(divergentExtra(1)).toBe(1);
  });
});

describe("Itadori: Kokusen", () => {
  it("só o segundo Q dentro da janela vira Kokusen", () => {
    expect(kokusenTiming(null)).toBe("none");
    expect(kokusenTiming(KOKUSEN.windowStartMs - 1)).toBe("early");
    expect(kokusenTiming(KOKUSEN.windowStartMs)).toBe("perfect");
    expect(kokusenTiming(KOKUSEN.windowEndMs)).toBe("perfect");
    expect(kokusenTiming(KOKUSEN.windowEndMs + 1)).toBe("late");
  });
  it("a janela fecha até o impacto (o resultado é decidido no quadro do soco)", () => {
    expect(KOKUSEN.windowEndMs).toBeLessThanOrEqual(kokusenImpactMs());
    expect(KOKUSEN.windowEndMs - KOKUSEN.windowStartMs).toBeGreaterThanOrEqual(100);
  });
});

describe("Itadori: Expansão de Domínio", () => {
  it("recarga e usos limitados por vida", () => {
    const d = new DomainCharges();
    expect(d.ready).toBe(true);
    d.use();
    expect(d.ready).toBe(false);
    d.tick(DOMAIN.cooldownMs);
    expect(d.ready).toBe(true);
    for (let i = 1; i < DOMAIN.usesPerLife; i++) d.use();
    d.tick(DOMAIN.cooldownMs);
    expect(d.spent).toBe(true);
    expect(d.ready).toBe(false);
    d.reset();
    expect(d.ready).toBe(true);
  });
  it("raio e posições dentro da área separada", () => {
    expect(inDomainRange(0, 0, DOMAIN.radius, 0)).toBe(true);
    expect(inDomainRange(0, 0, DOMAIN.radius + 1, 0)).toBe(false);
    const s = domainSlots(3);
    expect(s.caster).toBeGreaterThan(DOMAIN.originX);
    for (const x of s.targets) expect(x).toBeLessThan(DOMAIN.originX + DOMAIN.width);
  });
  it("o fundo cobre a tela e o lago fica logo acima do chão", () => {
    const b = domainBackdrop(220, 540);
    expect(b.y).toBeLessThanOrEqual(0);
    expect(b.y + b.h).toBeGreaterThanOrEqual(540);
    expect(b.w).toBeGreaterThanOrEqual(DOMAIN.width + 440);
    const lake = b.y + ITADORI_IMAGES.domain.floorY * (b.h / ITADORI_IMAGES.domain.h);
    expect(Math.abs(lake - (DOMAIN.floorY - 10))).toBeLessThan(2);
  });
});

describe("Combate mais longo", () => {
  it("mais vida e menos dano por golpe", () => {
    expect(HP_MAX).toBe(150);
    expect(outgoingDamage(10)).toBeLessThan(10);
    expect(outgoingDamage(0.2)).toBe(1);
  });
  it("combo longo perde força aos poucos, com piso", () => {
    expect(comboScale(4)).toBe(1);
    expect(comboScale(6)).toBeLessThan(1);
    expect(comboScale(50)).toBe(0.55);
    expect(outgoingDamage(10, 20)).toBeLessThan(outgoingDamage(10, 1));
    expect(COMBO_GAP_MS).toBeGreaterThan(500);
  });
  it("pausa de impacto maior em golpes pesados, sempre curta", () => {
    expect(hitstopMs(28, true)).toBeGreaterThan(hitstopMs(6));
    expect(hitstopMs(100, true)).toBeLessThanOrEqual(190);
    expect(hitstopMs(1)).toBeGreaterThanOrEqual(35);
  });
});
