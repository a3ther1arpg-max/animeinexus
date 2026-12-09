import { describe, expect, it } from "vitest";
import { DODGE, Dodge } from "../game/dodge";
import { BotBrain, BotControls, PERSONALITIES, type BotView } from "../game/ai";

const stage = { x0: 0, x1: 2000, floorY: 400, onPlatform: false };
const me = (extra: Partial<BotView> = {}): BotView => ({
  x: 1000,
  y: 400,
  vy: 0,
  ground: true,
  energy: 0,
  airLeft: 2,
  ch: "goku",
  form: "normal",
  hp: 150,
  maxHp: 150,
  guard: 0,
  ...extra,
});
const byLabel = (l: string) => PERSONALITIES.find((p) => p.label === l)!;

describe("Esquiva (E)", () => {
  it("fica intangível um instante e depois espera a recarga", () => {
    const d = new Dodge();
    expect(d.start()).toBe(true);
    expect(d.on).toBe(true);
    d.tick(DODGE.ms);
    expect(d.on).toBe(false);
    expect(d.start()).toBe(false);
    d.tick(DODGE.cooldownMs - DODGE.ms);
    expect(d.ready).toBe(true);
  });

  it("bot esquiva logo depois de apanhar (uma chance por golpe)", () => {
    const c = new BotControls();
    const brain = new BotBrain(c, () => 0.01, byLabel("Cauteloso"));
    brain.think(5000, me({ hurtMs: 50, dodgeReady: true }), [{ x: 1040, y: 400 }], stage);
    c.update();
    expect(c.pressed("dodge")).toBe(true);
  });
});

describe("Personalidades dos bots", () => {
  it("o Caçador vai atrás do jogador mesmo com um bot mais perto", () => {
    const c = new BotControls();
    const brain = new BotBrain(c, () => 0.9, byLabel("Caçador"));
    // Bot à direita (300 px), jogador à esquerda (550 px).
    brain.think(
      5000,
      me(),
      [
        { x: 1300, y: 400, id: "bot-2", human: false },
        { x: 450, y: 400, id: "eu", human: true },
      ],
      stage,
    );
    c.update();
    expect(c.down("left")).toBe(true);
    expect(c.down("right")).toBe(false);
  });

  it("insiste no mesmo alvo por um tempo", () => {
    const c = new BotControls();
    const brain = new BotBrain(c, () => 0.9, byLabel("Agressivo"));
    const a = { x: 700, y: 400, id: "a", human: true };
    brain.think(5000, me(), [a, { x: 1500, y: 400, id: "b", human: true }], stage);
    c.update();
    expect(c.down("left")).toBe(true);
    // "b" chega um pouco mais perto que "a", mas o bot continua no "a".
    brain.think(5400, me(), [a, { x: 1280, y: 400, id: "b", human: true }], stage);
    c.update();
    expect(c.down("left")).toBe(true);
  });

  it("o Cauteloso recua quando o alvo chega perto", () => {
    const c = new BotControls();
    const brain = new BotBrain(c, () => 0.9, byLabel("Cauteloso"));
    brain.think(5000, me(), [{ x: 1150, y: 400, id: "eu", human: true }], stage);
    c.update();
    expect(c.down("left")).toBe(true);
  });
});
