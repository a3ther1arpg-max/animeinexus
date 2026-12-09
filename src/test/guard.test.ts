import { describe, expect, it } from "vitest";
import { GUARD, Guard, blocksFrom } from "../game/guard";
import { BotBrain, BotControls } from "../game/ai";

describe("Defesa (F)", () => {
  it("segura golpes da frente, não das costas", () => {
    // Olhando para a direita (1): golpe vindo da direita empurra para a esquerda (-1).
    expect(blocksFrom(1, -1)).toBe(true);
    expect(blocksFrom(1, 1)).toBe(false);
    expect(blocksFrom(-1, 1)).toBe(true);
  });

  it("vai quebrando com os golpes e, quebrado, não levanta por um tempo", () => {
    const g = new Guard();
    expect(g.absorb(25)).toBe(false);
    expect(g.absorb(25)).toBe(false);
    expect(g.absorb(25)).toBe(true);
    expect(g.ready).toBe(false);
    g.tick(GUARD.brokenMs - 1, false);
    expect(g.ready).toBe(false);
    g.tick(2, false);
    // Acabou o tempo quebrado: recarrega do zero até o mínimo para levantar.
    g.tick(1000, false);
    expect(g.hp).toBeGreaterThan(0);
    g.tick(2000, false);
    expect(g.ready).toBe(true);
  });

  it("gasta segurando e enche sem defender", () => {
    const g = new Guard();
    g.tick(5000, true);
    expect(g.hp).toBeCloseTo(GUARD.max - GUARD.drainPerSec * 5);
    g.tick(GUARD.regenDelayMs, false);
    g.tick(10000, false);
    expect(g.hp).toBe(GUARD.max);
  });

  it("bot levanta o escudo virado para o inimigo colado", () => {
    const c = new BotControls();
    const brain = new BotBrain(c, () => 0.05);
    brain.think(
      5000,
      {
        x: 500,
        y: 400,
        vy: 0,
        ground: true,
        energy: 0,
        airLeft: 2,
        ch: "goku",
        form: "normal",
        hp: 150,
        maxHp: 150,
        guard: 1,
      },
      [{ x: 440, y: 400 }],
      {
        x0: 100,
        x1: 900,
        floorY: 400,
        onPlatform: false,
      },
    );
    c.update();
    expect(c.down("block")).toBe(true);
    expect(c.down("left")).toBe(true);
  });
});
