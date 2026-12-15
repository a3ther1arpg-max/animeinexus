import type { Action } from "./touch";
import type { Controls } from "./input";
import type { CharacterId } from "./net";
import { ComboChain } from "./m1Combo";
import { AWAKEN_HP_PCT, UPGRADE_HOLD_MS, isFull, type Tier } from "./transformRules";

/**
 * Bots: substituem quem não apareceu na fila, quem saiu da partida ou ocupam vagas na sala
 * personalizada. O cérebro só "aperta botões" (BotControls), então cada personagem joga com os
 * mesmos golpes e regras de um jogador — sem trapaça de dano ou velocidade.
 */
export class BotControls implements Controls {
  private now = new Set<Action>();
  private prev = new Set<Action>();
  private held = new Set<Action>();
  private taps = new Set<Action>();
  private punch = false;
  private chain = new ComboChain();

  update(): void {
    this.prev = this.now;
    this.now = new Set([...this.held, ...this.taps]);
    this.taps.clear();
  }
  down(a: Action): boolean {
    return this.now.has(a);
  }
  pressed(a: Action): boolean {
    if (a === "restore") return false;
    if (a === "punch") {
      const p = this.punch;
      this.punch = false;
      return p;
    }
    return this.now.has(a) && !this.prev.has(a);
  }
  nextHit(form: string): boolean {
    return this.chain.step(form, 2) === 1;
  }
  comboStep(form: string, length = 3): number {
    return this.chain.step(form, length);
  }
  resetCombo(): void {
    this.chain.reset();
  }
  /** Segura/solta uma tecla até a próxima decisão. */
  hold(a: Action, on: boolean): void {
    if (on) this.held.add(a);
    else this.held.delete(a);
  }
  /** Aperta e solta (vale por um quadro). */
  tap(a: Action): void {
    if (a === "punch") this.punch = true;
    else this.taps.add(a);
  }
  release(): void {
    this.held.clear();
  }
}

/** O que o bot sabe de si mesmo. */
export interface BotView {
  x: number;
  y: number;
  vy: number;
  ground: boolean;
  energy: number;
  airLeft: number;
  /** Personagem e forma atual (para usar os poderes certos). */
  ch?: CharacterId;
  form?: string;
  /** Transformações em sequência: 0 base, 1 forma do K, 2 forma do G. */
  tier?: Tier;
  /** Sobe da forma do K para a do G segurando carregar (todos menos o Itadori). */
  chargeUpgrade?: boolean;
  hp?: number;
  maxHp?: number;
  /** Itadori: Punho Divergente já ligado. */
  divergent?: boolean;
  /** Escudo disponível (0–1; 0 = quebrado). */
  guard?: number;
  /** ms desde o último golpe que levou. */
  hurtMs?: number;
  /** Esquiva (E) pronta. */
  dodgeReady?: boolean;
  /** Energia máxima (Sung tem 130). */
  maxEnergy?: number;
  /** Sung: sombras em campo (o Q de novo dispensaria). */
  squad?: boolean;
  /** Frieren: escudo de hexágonos ligado (o Q de novo desligaria). */
  barrier?: boolean;
}
export interface FoeView {
  x: number;
  y: number;
  /** Para não ficar trocando de alvo a cada instante. */
  id?: string;
  /** Jogador de verdade (os bots preferem eles a outros bots). */
  human?: boolean;
}

/**
 * Jeito de lutar de cada bot. Cada um sorteia uma personalidade, que aparece no nome.
 * - aggro: frequência de socos e vontade de ir para cima (1 = normal).
 * - keepAway: distância que gosta de manter (0 = cola no alvo).
 * - humanBias: multiplica a distância até jogadores de verdade (menor = foca mais no jogador).
 * - focusMs: quanto tempo insiste no mesmo alvo.
 * - block / dodge: vontade de defender (F) e de esquivar (E) no meio de um combo.
 */
export interface Personality {
  label: string;
  aggro: number;
  keepAway: number;
  humanBias: number;
  focusMs: number;
  block: number;
  dodge: number;
}
export const PERSONALITIES: readonly Personality[] = [
  {
    label: "Agressivo",
    aggro: 1.45,
    keepAway: 0,
    humanBias: 0.7,
    focusMs: 2500,
    block: 0.5,
    dodge: 0.25,
  },
  {
    label: "Cauteloso",
    aggro: 0.6,
    keepAway: 240,
    humanBias: 0.85,
    focusMs: 3000,
    block: 1.6,
    dodge: 0.55,
  },
  {
    label: "Caçador",
    aggro: 1.15,
    keepAway: 0,
    humanBias: 0.4,
    focusMs: 7000,
    block: 1,
    dodge: 0.4,
  },
  {
    label: "Distraído",
    aggro: 0.9,
    keepAway: 0,
    humanBias: 1,
    focusMs: 900,
    block: 0.7,
    dodge: 0.15,
  },
  {
    label: "Equilibrado",
    aggro: 1,
    keepAway: 130,
    humanBias: 0.6,
    focusMs: 3500,
    block: 1,
    dodge: 0.35,
  },
];
/** Chão principal e plataformas (para voltar à arena e não andar para o buraco). */
export interface StageView {
  x0: number;
  x1: number;
  floorY: number;
  onPlatform: boolean;
}

/** Números do comportamento (mais altos = bot mais agressivo). */
export const BOT = {
  thinkMs: [120, 210],
  punchReach: 78,
  punchCooldownMs: [230, 460],
  chaseRunPx: 240,
  /** Intervalo entre tentativas de poder (Q). */
  specialGapMs: [900, 2100],
  /** Intervalo entre tentativas de transformação. */
  formGapMs: [2500, 6000],
  /** Segundo Q do Kokusen: tempo depois do primeiro (janela do Black Flash). */
  kokusenFollowMs: [150, 215],
  /** Chance de acertar o tempo do Black Flash. */
  blackFlashChance: 0.55,
  /** Vida baixa: recua para carregar em vez de trocar golpes. */
  lowHpPct: 0.25,
  /** Quanto tempo segura a defesa (F) quando decide defender. */
  blockMs: [350, 800],
  /** Chance de defender com o inimigo colado (vida normal / vida baixa). */
  blockChance: [0.12, 0.24],
} as const;

type Rng = () => number;
const between = (r: Rng, [a, b]: readonly [number, number]) => a + (b - a) * r();

/** Como é o Q numa forma: alcance (px), se segura (carrega e solta) e se precisa estar no chão. */
interface SpecialMove {
  min: number;
  max: number;
  /** Segura Q por [a, b] ms antes de soltar (ki do Goku). */
  holdMs?: readonly [number, number];
  ground?: boolean;
  /** Energia mínima para tentar (evita apertar sem ter). */
  energy: number;
  /** Altura máxima de diferença com o alvo. */
  dy?: number;
}

/**
 * Kit de cada personagem: o Q de cada forma e se carrega energia com C. As transformações
 * seguem as regras de transformRules.ts (iguais para todos).
 */
const KITS: Record<
  CharacterId,
  {
    specials: Record<string, SpecialMove>;
    charges: boolean;
  }
> = {
  goku: {
    specials: {
      normal: { min: 120, max: 620, holdMs: [250, 900], ground: true, energy: 20 },
      kaioken: { min: 120, max: 620, holdMs: [250, 700], ground: true, energy: 20 },
      ssj: { min: 120, max: 680, holdMs: [400, 1100], ground: true, energy: 25 },
    },
    charges: true,
  },
  naruto: {
    specials: {
      normal: { min: 0, max: 230, ground: true, energy: 30 },
      sage: { min: 0, max: 520, ground: true, energy: 30 },
      kyubi: { min: 0, max: 280, ground: true, energy: 20 },
    },
    charges: true,
  },
  luffy: {
    specials: {
      normal: { min: 0, max: 240, energy: 20 },
      haki: { min: 0, max: 260, energy: 20 },
      gear: { min: 0, max: 300, ground: true, energy: 20 },
    },
    charges: true,
  },
  frieren: {
    specials: {
      // Sonolenta: o Q liga o escudo de hexágonos quando o alvo chega perto.
      sleepy: { min: 0, max: 150, energy: 0 },
      awake: { min: 90, max: 680, energy: 15 },
      staff: { min: 90, max: 720, energy: 20 },
    },
    charges: true,
  },
  jotaro: {
    specials: {
      base: { min: 60, max: 300, energy: 15 },
      quick: { min: 0, max: 420, energy: 40 },
      ultimate: { min: 0, max: 130, energy: 25 },
    },
    charges: true,
  },
  itadori: {
    specials: {
      base: { min: 0, max: 200, energy: 10 },
      shibuya: { min: 0, max: 110, energy: 15 },
      sukuna: { min: 0, max: 340, energy: 40, dy: 160 },
    },
    // Energia amaldiçoada só sobe acertando: carregar com C não adianta.
    charges: false,
  },
  // Tanjiro: Roda d'Água e Garras avançam; o Sol Ardente é de perto.
  tanjiro: {
    specials: {
      base: { min: 0, max: 220, ground: true, energy: 20 },
      hinokami: { min: 0, max: 150, ground: true, energy: 25 },
      demon: { min: 0, max: 260, ground: true, energy: 25 },
    },
    charges: true,
  },
  // Ichigo: Getsuga de longe; o Corte Relâmpago atravessa a distância.
  ichigo: {
    specials: {
      shikai: { min: 90, max: 620, ground: true, energy: 25 },
      bankai: { min: 40, max: 260, ground: true, energy: 25 },
      hollow: { min: 90, max: 640, ground: true, energy: 30 },
    },
    charges: true,
  },
  // Sung: invoca as sombras da forma (Q) e deixa elas lutarem; vira Monarca com energia sobrando.
  sung: {
    specials: {
      base: { min: 0, max: 520, ground: true, energy: 30 },
      incompleto: { min: 0, max: 520, ground: true, energy: 45 },
      monarca: { min: 0, max: 520, ground: true, energy: 55 },
    },
    charges: true,
  },
};

/**
 * Decide os botões do bot. Chame todo quadro com a visão atual da luta. Usa o kit inteiro do
 * personagem: golpes, poder (Q) de cada forma, transformações, carregar energia e os pulos no ar.
 */
export class BotBrain {
  private nextThink = 0;
  private nextPunch = 0;
  private nextSpecial = 0;
  private nextForm = 0;
  private followUpAt = -1;
  private chargeUntil = 0;
  /** Segurando Q (carga do ki) até esta hora. */
  private shootUntil = 0;
  private retreatUntil = 0;
  private blockUntil = 0;
  private targetId: string | undefined;
  private targetUntil = 0;
  /** Último golpe levado em que já decidiu se esquiva (uma chance por golpe). */
  private rolledHitAt = -1;
  readonly personality: Personality;
  constructor(
    private c: BotControls,
    private rng: Rng = Math.random,
    personality?: Personality,
  ) {
    this.personality =
      personality ?? PERSONALITIES[Math.floor(rng() * PERSONALITIES.length)] ?? PERSONALITIES[0]!;
    this.nextForm = 1500 + rng() * 2500;
  }

  think(now: number, me: BotView, foes: FoeView[], stage: StageView): void {
    const c = this.c;
    const ch = me.ch ?? "goku";
    const kit = KITS[ch];
    const form = me.form ?? Object.keys(kit.specials)[0]!;
    if (this.followUpAt > 0 && now >= this.followUpAt) {
      this.followUpAt = -1;
      c.tap("shoot"); // Kokusen: segundo Q no impacto
    }
    // Fora da arena (ou caindo no buraco): volta para o centro usando os pulos no ar, um por vez,
    // na descida — para render o máximo de altura.
    const mid = (stage.x0 + stage.x1) / 2;
    const off = me.x < stage.x0 - 6 || me.x > stage.x1 + 6 || me.y > stage.floorY + 24;
    if (off) {
      this.shootUntil = 0;
      this.chargeUntil = 0;
      c.release();
      c.hold(me.x < mid ? "right" : "left", true);
      c.hold("run", true);
      const below = me.y > stage.floorY - 40;
      if (!me.ground && me.airLeft > 0 && (me.vy > -40 || (below && me.vy > -200))) c.tap("jump");
      return;
    }
    // Carga do ki (Goku): segura Q e solta no tempo escolhido.
    if (this.shootUntil) {
      if (now < this.shootUntil) return;
      this.shootUntil = 0;
      c.hold("shoot", false);
    }
    // Esquiva (E) no meio do combo: uma chance a cada golpe levado, logo depois do impacto.
    if (me.hurtMs !== undefined && me.hurtMs < 1200 && me.dodgeReady) {
      const hitAt = Math.round(now - me.hurtMs);
      if (Math.abs(hitAt - this.rolledHitAt) > 40) {
        this.rolledHitAt = hitAt;
        if (this.rng() < this.personality.dodge) {
          c.tap("dodge");
          // Quem gosta de distância aproveita para sair de perto.
          if (this.personality.keepAway) this.retreatUntil = now + 450;
          return;
        }
      }
    }
    if (now < this.nextThink) return;
    this.nextThink = now + between(this.rng, BOT.thinkMs);
    c.release();
    if (now < this.chargeUntil) {
      c.hold("charge", true);
      return;
    }
    const foe = this.pickFoe(now, me, foes);
    if (!foe) {
      if (kit.charges && me.ground && me.energy < (me.maxEnergy ?? 100)) c.hold("charge", true);
      return;
    }
    const dx = foe.x - me.x,
      dy = foe.y - me.y,
      adx = Math.abs(dx);
    const toward = dx < 0 ? "left" : "right";
    const away = dx < 0 ? "right" : "left";
    const hpPct = me.hp !== undefined && me.maxHp ? me.hp / me.maxHp : 1;

    // Defesa (F): com o inimigo colado, às vezes levanta o escudo virado para ele.
    if (this.blockUntil) {
      if (now < this.blockUntil && adx < 180 && me.ground && (me.guard ?? 0) > 0) {
        c.hold("block", true);
        c.hold(toward, true);
        return;
      }
      this.blockUntil = 0;
    }
    const p = this.personality;
    const blockChance = BOT.blockChance[hpPct < 0.4 ? 1 : 0] * p.block;
    if (
      me.ground &&
      (me.guard ?? 0) > 0.35 &&
      adx < 120 &&
      Math.abs(dy) < 80 &&
      this.rng() < blockChance
    ) {
      this.blockUntil = now + between(this.rng, BOT.blockMs);
      c.hold("block", true);
      c.hold(toward, true);
      return;
    }

    // Vida baixa e sem energia: recua um pouco e carrega (se o personagem carrega).
    if (now < this.retreatUntil) {
      const edgeBehind =
        (away === "left" && me.x - 60 < stage.x0) || (away === "right" && me.x + 60 > stage.x1);
      if (!edgeBehind) c.hold(away, true);
      c.hold("run", true);
      if (me.ground && this.rng() < 0.15) c.hold("jump", true);
      return;
    }
    if (hpPct < BOT.lowHpPct && adx < 220 && me.energy < 30 && this.rng() < 0.12) {
      this.retreatUntil = now + 500 + this.rng() * 500;
      return;
    }

    // Transformações em sequência: K com a vida pela metade e energia cheia; depois, com a
    // energia cheia de novo, segura carregar para subir para a forma do G.
    const full = isFull(me.energy, me.maxEnergy ?? 100);
    if (me.tier !== undefined && now >= this.nextForm && me.ground && (adx > 110 || this.rng() < 0.4)) {
      this.nextForm = now + between(this.rng, BOT.formGapMs);
      if (me.tier === 0 && full && hpPct <= AWAKEN_HP_PCT) {
        c.tap("kaioken");
        return;
      }
      if (me.tier === 1 && me.chargeUpgrade && full && adx > 160) {
        this.chargeUntil = now + UPGRADE_HOLD_MS + 400;
        c.hold("charge", true);
        return;
      }
    }
    // Vida pela metade sem energia cheia (ou na forma do K, para subir): enche a barra de longe.
    const wantsFull = (me.tier === 0 && hpPct <= AWAKEN_HP_PCT) || (me.tier === 1 && me.chargeUpgrade);
    if (wantsFull && !full && kit.charges && me.ground && adx > 260 && this.rng() < 0.3) {
      this.chargeUntil = now + 900 + this.rng() * 600;
      c.hold("charge", true);
      return;
    }

    // Poder (Q) da forma atual, no alcance certo.
    const sp = kit.specials[form];
    if (
      sp &&
      now >= this.nextSpecial &&
      me.energy >= sp.energy &&
      adx >= sp.min &&
      adx <= sp.max &&
      Math.abs(dy) < (sp.dy ?? 90) &&
      (!sp.ground || me.ground) &&
      this.wantsSpecial(ch, form, me)
    ) {
      this.nextSpecial = now + between(this.rng, BOT.specialGapMs);
      c.hold(toward, true); // vira para o alvo
      if (sp.holdMs) {
        c.hold("shoot", true);
        this.shootUntil = now + between(this.rng, sp.holdMs);
        return;
      }
      c.tap("shoot");
      if (ch === "itadori" && form === "shibuya" && this.rng() < BOT.blackFlashChance)
        this.followUpAt = now + between(this.rng, BOT.kokusenFollowMs);
      return;
    }

    // Gosta de distância: com o alvo perto demais, recua (às vezes ainda troca um soco).
    const edgeBehind =
      (away === "left" && me.x - 60 < stage.x0) || (away === "right" && me.x + 60 > stage.x1);
    if (p.keepAway && adx < p.keepAway && !edgeBehind) {
      const closeEnough = adx <= BOT.punchReach && Math.abs(dy) < 70;
      if (!closeEnough || this.rng() > p.aggro * 0.6) {
        c.hold(away, true);
        if (adx < p.keepAway * 0.5) c.hold("run", true);
        return;
      }
    }

    // Não anda para o buraco atrás de ninguém: perto da borda fica parado esperando.
    const edgeAhead =
      (toward === "left" && me.x - 40 < stage.x0) || (toward === "right" && me.x + 40 > stage.x1);
    const chases = p.aggro >= 1 || this.rng() < p.aggro;
    if (chases && adx > Math.max(BOT.punchReach * 0.7, p.keepAway) && !(edgeAhead && me.ground)) {
      c.hold(toward, true);
      if (adx > BOT.chaseRunPx) c.hold("run", true);
    }
    // Alvo acima: pula (e usa o pulo no ar na subida seguinte); abaixo numa plataforma: desce com S.
    if (dy < -70 && adx < 280) {
      if (me.ground) c.hold("jump", true);
      else if (me.vy > -80 && me.airLeft > 1 && dy < -110) c.tap("jump");
    } else if (dy > 80 && me.ground && stage.onPlatform) c.hold("drop", true);

    if (adx <= BOT.punchReach && Math.abs(dy) < 70) {
      c.hold(toward, true);
      if (now >= this.nextPunch) {
        c.tap("punch");
        this.nextPunch = now + between(this.rng, BOT.punchCooldownMs) / p.aggro;
      }
      return;
    }
    // Longe e com pouca energia: carrega com C (quem carrega).
    if (kit.charges && me.energy < 35 && adx > 300 && me.ground && this.rng() < 0.35) {
      this.chargeUntil = now + 600 + this.rng() * 700;
      c.release();
      c.hold("charge", true);
    }
  }

  /**
   * Escolhe o alvo: o mais perto, mas jogadores de verdade "parecem" mais perto conforme a
   * personalidade, e o bot insiste no mesmo alvo por um tempo (sem ficar pulando de um para outro).
   */
  private pickFoe(now: number, me: BotView, foes: FoeView[]): FoeView | undefined {
    const p = this.personality;
    const score = (f: FoeView) =>
      Math.hypot(f.x - me.x, (f.y - me.y) * 1.5) * (f.human ? p.humanBias : 1);
    const best = nearestBy(foes, score);
    if (!best) return undefined;
    const cur = this.targetId === undefined ? undefined : foes.find((f) => f.id === this.targetId);
    if (cur && now < this.targetUntil && score(cur) < score(best) * 2.5 + 60) return cur;
    this.targetId = best.id;
    this.targetUntil = now + p.focusMs * (0.6 + 0.8 * this.rng());
    return best;
  }

  /** Regras extras do Q: o Punho Divergente só liga (não desliga). */
  private wantsSpecial(ch: CharacterId, form: string, me: BotView): boolean {
    if (ch === "itadori" && form === "base") return !me.divergent;
    if (ch === "sung") return !me.squad;
    if (ch === "frieren" && form === "sleepy") return !me.barrier;
    return true;
  }
}

function nearestBy(foes: FoeView[], score: (f: FoeView) => number): FoeView | undefined {
  let best: FoeView | undefined,
    d = Infinity;
  for (const f of foes) {
    const dd = score(f);
    if (dd < d) {
      d = dd;
      best = f;
    }
  }
  return best;
}
