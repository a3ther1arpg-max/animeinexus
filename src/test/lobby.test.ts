import { describe, expect, it } from "vitest";
import {
  QUEUE_WAIT_MS,
  RANDOM_MAP,
  canStart,
  cycleSlot,
  decideMatch,
  queueLeader,
  newRoom,
  pickHost,
  removePlayer,
  roomRoster,
  seatPlayer,
  spinWheel,
  survivors,
  voteWheel,
} from "../game/lobby";
import { MAPS } from "../game/maps";
import { ROSTER } from "../game/selection";
import { AIR_JUMPS, AirJumps, TIRED_MAX_VX, tiredVx } from "../game/airJumps";
import { BotBrain, BotControls, PERSONALITIES } from "../game/ai";

describe("Fila aleatória", () => {
  const w = (id: string, joined: number) => ({ id, joined });

  it("fecha o 1v1 assim que há 2 e o de 4 só com 4", () => {
    expect(decideMatch([w("b", 2), w("a", 1)], 2, 3, false)).toEqual({ ids: ["a", "b"], bots: 0 });
    expect(decideMatch([w("a", 1), w("b", 2), w("c", 3)], 4, 10)).toBeNull();
  });

  it("depois de 15 s completa o de 4 com bots, mas o 1v1 continua esperando", () => {
    const q = [w("a", 0), w("b", 5)];
    expect(decideMatch(q, 4, QUEUE_WAIT_MS)).toEqual({ ids: ["a", "b"], bots: 2 });
    expect(decideMatch([w("a", 0)], 2, QUEUE_WAIT_MS * 3, false)).toBeNull();
  });

  it("anfitrião é o primeiro jogador ainda conectado (bots não contam)", () => {
    const roster = [
      { id: "bot-0", ch: "goku" as const, bot: true, name: "BOT" },
      { id: "a", ch: "goku" as const, bot: false, name: "A" },
      { id: "b", ch: "naruto" as const, bot: false, name: "B" },
    ];
    expect(pickHost(roster, new Set(["a", "b"]))).toBe("a");
    expect(pickHost(roster, new Set(["b"]))).toBe("b");
  });

  it("vence quem sobra com vidas", () => {
    const roster = ["a", "b", "c"].map((id) => ({ id, ch: "goku" as const, bot: false, name: id }));
    expect(
      survivors(
        roster,
        new Map([
          ["a", 3],
          ["b", 1],
        ]),
        3,
      ),
    ).toEqual(["b", "c"]);
  });
});

describe("Roleta de mapas", () => {
  const [m1, m2] = [MAPS[0]!.id, MAPS[1]!.id];

  it("mapas diferentes dividem meio a meio", () => {
    expect(voteWheel([m1, m2])).toEqual([
      { map: m1, weight: 1 },
      { map: m2, weight: 1 },
    ]);
  });

  it("aleatório dá mais chance ao mapa específico (75 × 25)", () => {
    const wheel = voteWheel([m1, RANDOM_MAP]);
    const total = wheel.reduce((a, s) => a + s.weight, 0);
    expect(wheel.find((s) => s.map === m1)!.weight / total).toBe(0.75);
    expect(wheel.find((s) => s.map === RANDOM_MAP)!.weight / total).toBe(0.25);
  });

  it("só aleatórios caem num mapa qualquer", () => {
    const wheel = voteWheel([RANDOM_MAP, RANDOM_MAP]);
    expect(wheel).toEqual([{ map: RANDOM_MAP, weight: 1 }]);
    const spin = spinWheel(wheel, () => 0.3);
    expect(spin.slice).toBe(0);
    expect(MAPS.some((m) => m.id === spin.map)).toBe(true);
  });

  it("gira pela proporção dos pesos", () => {
    const wheel = voteWheel([m1, RANDOM_MAP]);
    expect(spinWheel(wheel, () => 0.7)).toEqual({ slice: 0, map: m1 });
    expect(spinWheel(wheel, () => 0.8).slice).toBe(1);
  });
});

describe("Sala personalizada", () => {
  it("vaga alterna aberta → bot → fechada → aberta; o anfitrião não sai do lugar", () => {
    let s = newRoom("h", "Host");
    s = cycleSlot(s, 1);
    expect(s.slots[1]!.kind).toBe("bot");
    s = cycleSlot(s, 1);
    expect(s.slots[1]!.kind).toBe("closed");
    s = cycleSlot(s, 1);
    expect(s.slots[1]!.kind).toBe("open");
    expect(cycleSlot(s, 0)).toBe(s);
  });

  it("senta jogadores nas vagas abertas e recusa quando lota", () => {
    let s = newRoom("h", "Host");
    s = cycleSlot(cycleSlot(s, 1), 1); // fechada
    s = cycleSlot(s, 2); // bot
    s = seatPlayer(s, "p", "P")!;
    expect(s.slots[3]).toEqual({ kind: "player", id: "p", name: "P" });
    expect(seatPlayer(s, "q", "Q")).toBeNull();
    expect(removePlayer(s, "p").slots[3]!.kind).toBe("open");
  });

  it("começa com todos prontos e pelo menos 2 lutadores (bot conta)", () => {
    let s = newRoom("h", "Host");
    s = { ...s, ready: { h: true } };
    expect(canStart(s)).toBe(false);
    s = cycleSlot(s, 1);
    expect(canStart(s)).toBe(true);
    s = seatPlayer(s, "p", "P")!;
    expect(canStart(s)).toBe(false);
    expect(canStart({ ...s, ready: { h: true, p: true } })).toBe(true);
  });

  it("bots recebem personagem aleatório; jogadores o escolhido", () => {
    let s = cycleSlot(newRoom("h", "Host"), 2);
    s = { ...s, picks: { h: "itadori" } };
    const roster = roomRoster(s, () => 0);
    expect(roster).toEqual([
      { id: "h", ch: "itadori", bot: false, name: "Host" },
      { id: "bot-2", ch: ROSTER[0], bot: true, name: "BOT 1" },
    ]);
  });
});

describe("Pulos no ar", () => {
  it("2 pulos extras; no último cansa; o chão devolve", () => {
    const a = new AirJumps();
    expect(a.tryJump()).toBe(true);
    expect(a.tired).toBe(false);
    expect(a.tryJump()).toBe(true);
    expect(a.tired).toBe(true);
    expect(a.tryJump()).toBe(false);
    a.land();
    expect(a.left).toBe(AIR_JUMPS);
    expect(a.tired).toBe(false);
    expect(tiredVx(400)).toBe(TIRED_MAX_VX);
    expect(tiredVx(-400)).toBe(-TIRED_MAX_VX);
  });
});

describe("Bot", () => {
  const stage = { x0: 100, x1: 900, floorY: 400, onPlatform: false };
  const me = { x: 500, y: 400, vy: 0, ground: true, energy: 50, airLeft: 2 };

  it("anda até o inimigo e soca quando chega perto", () => {
    const c = new BotControls();
    const brain = new BotBrain(c, () => 0.99, PERSONALITIES[0]);
    brain.think(1000, me, [{ x: 800, y: 400 }], stage);
    c.update();
    expect(c.down("right")).toBe(true);
    const near = new BotControls();
    new BotBrain(near, () => 0.99, PERSONALITIES[0]).think(1000, me, [{ x: 550, y: 400 }], stage);
    near.update();
    expect(near.pressed("punch")).toBe(true);
  });

  it("fora da arena volta para o centro usando pulos no ar", () => {
    const c = new BotControls();
    new BotBrain(c, () => 0.5).think(
      1000,
      { ...me, x: 20, y: 500, ground: false, vy: 50 },
      [{ x: 500, y: 400 }],
      stage,
    );
    c.update();
    expect(c.down("right")).toBe(true);
    expect(c.pressed("jump")).toBe(true);
  });
});

describe("Bot usa o kit do personagem", () => {
  const stage = { x0: 100, x1: 900, floorY: 400, onPlatform: false };
  const base = { x: 500, y: 400, vy: 0, ground: true, airLeft: 2, hp: 150, maxHp: 150 };
  /** Roda o cérebro alguns segundos e junta tudo o que ele apertou. */
  const run = (me: Parameters<BotBrain["think"]>[1], foeX: number, ms = 6000, rng = () => 0.3) => {
    const c = new BotControls();
    const brain = new BotBrain(c, rng);
    const pressed = new Set<string>();
    const held = new Set<string>();
    for (let t = 0; t < ms; t += 16) {
      brain.think(t, me, [{ x: foeX, y: 400 }], stage);
      c.update();
      for (const a of ["shoot", "kaioken", "ssj", "charge", "jump"] as const) {
        if (c.pressed(a)) pressed.add(a);
        if (c.down(a)) held.add(a);
      }
      if (c.pressed("punch")) pressed.add("punch");
    }
    return { pressed, held };
  };

  it("bot transforma em sequência: K com metade da vida e energia cheia, depois segura C para subir", () => {
    // vida cheia: não transforma
    expect(run({ ...base, ch: "goku", form: "normal", tier: 0, chargeUpgrade: true, energy: 100 }, 900).pressed.has("kaioken")).toBe(false);
    // vida pela metade e energia cheia: K
    const low = { ...base, hp: 70, ch: "goku" as const, form: "normal", tier: 0 as const, chargeUpgrade: true, energy: 100 };
    expect(run(low, 900).pressed.has("kaioken")).toBe(true);
    // nunca aperta G para transformar
    expect(run(low, 900).pressed.has("ssj")).toBe(false);
    // na forma do K com a energia cheia: segura carregar (para subir de forma)
    expect(run({ ...low, form: "kaioken", tier: 1 }, 900).held.has("charge")).toBe(true);
    const shot = run({ ...base, ch: "goku", form: "ssj", energy: 60 }, 800);
    expect(shot.held.has("shoot")).toBe(true);
  });

  it("Itadori em Shibuya dá o segundo Q do Kokusen; na base só liga o Punho Divergente", () => {
    const c = new BotControls();
    const brain = new BotBrain(c, () => 0.3);
    let shots = 0;
    for (let t = 0; t < 1200; t += 16) {
      brain.think(
        t,
        { ...base, ch: "itadori", form: "shibuya", energy: 60 },
        [{ x: 590, y: 400 }],
        stage,
      );
      c.update();
      if (c.pressed("shoot")) shots++;
    }
    expect(shots).toBeGreaterThanOrEqual(2);
    expect(
      run({ ...base, ch: "itadori", form: "base", energy: 60, divergent: true }, 640).pressed.has(
        "shoot",
      ),
    ).toBe(false);
    expect(
      run({ ...base, ch: "itadori", form: "base", energy: 60, divergent: false }, 640).pressed.has(
        "shoot",
      ),
    ).toBe(true);
  });

  it("sem energia e longe, carrega com C (o Itadori não, ele ganha batendo)", () => {
    expect(
      run({ ...base, ch: "naruto", form: "normal", energy: 5 }, 880, 6000, () => 0.2).held.has(
        "charge",
      ),
    ).toBe(true);
    expect(
      run({ ...base, ch: "itadori", form: "base", energy: 5 }, 880, 6000, () => 0.2).held.has(
        "charge",
      ),
    ).toBe(false);
  });

  it("caindo fora da arena usa os pulos no ar", () => {
    const r = run(
      { ...base, ch: "luffy", form: "normal", energy: 0, x: 40, y: 480, vy: 120, ground: false },
      500,
      200,
    );
    expect(r.pressed.has("jump")).toBe(true);
  });
});

describe("party in the queue", () => {
  const g = (id: string, joined: number, grp?: string, gsz = 1) => ({ id, joined, ...(grp ? { grp, gsz } : {}) });

  it("a party only counts once all members are in the queue, and enters whole", () => {
    // party p (2) chegou primeiro, mas só um membro está na fila ainda
    expect(decideMatch([g("a", 1, "p", 2), g("x", 2), g("y", 3)], 2, 4, false)).toEqual({ ids: ["x", "y"], bots: 0 });
    // com os dois membros, a party fecha o 1v1 sozinha (lutam entre si)
    expect(decideMatch([g("a", 1, "p", 2), g("b", 5, "p", 2), g("x", 2)], 2, 6, false)).toEqual({ ids: ["a", "b"], bots: 0 });
  });

  it("4 players: a party of 3 plus one solo; a solo that does not fit waits", () => {
    const q = [g("a", 1, "p", 3), g("b", 2, "p", 3), g("c", 3, "p", 3), g("x", 4), g("y", 5)];
    expect(decideMatch(q, 4, 6)).toEqual({ ids: ["a", "b", "c", "x"], bots: 0 });
    const q2 = [g("x", 1), g("a", 2, "p", 4), g("b", 2, "p", 4), g("c", 2, "p", 4), g("d", 2, "p", 4)];
    // a party de 4 não cabe junto com x: x fecha com bots depois da espera
    expect(decideMatch(q2, 4, 3)).toBeNull();
    expect(decideMatch(q2, 4, QUEUE_WAIT_MS + 1)).toEqual({ ids: ["x"], bots: 3 });
  });

  it("the queue leader is the first member of the first complete unit", () => {
    expect(queueLeader([g("a", 1, "p", 2), g("x", 2)])?.id).toBe("x");
    expect(queueLeader([g("a", 1, "p", 2), g("x", 2), g("b", 3, "p", 2)])?.id).toBe("a");
  });
});
