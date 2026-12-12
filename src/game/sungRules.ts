// Regras do Sung Jinwoo e das sombras dele, sem Phaser: testadas direto no Vitest.
//
// Sung tem menos vida que todos e mais energia. O Q de cada forma invoca sombras (soldados, Igris,
// Beru) que lutam sozinhas protegendo ele; enquanto estão em campo a energia cai sem parar e, ao
// zerar, elas se desfazem.

export type SungForm = "base" | "incompleto" | "monarca";
export const SUNG_FORMS: readonly SungForm[] = ["base", "incompleto", "monarca"];

/** Folhas: public/fighters-v2/sung/<forma>/<anim>.webp, 4 quadros 256x300, pés em y=280. */
export const SUNG_ANIMS = [
  "idle",
  "walk",
  "run",
  "air",
  "m1a",
  "m1b",
  "summon",
  "charge",
  "death",
] as const;
export type SungAnim = (typeof SUNG_ANIMS)[number] | "transform";

export type ShadowKind = "soldado" | "igris" | "beru";
export const SHADOW_KINDS: readonly ShadowKind[] = ["soldado", "igris", "beru"];
/** Animações de cada sombra (o nome é o arquivo em sombras/<tipo>/). */
export const SHADOW_ANIMS: Record<ShadowKind, readonly string[]> = {
  soldado: ["spawn", "idle", "move", "attack", "death"],
  igris: ["spawn", "idle", "walk", "attack1", "attack2", "death"],
  beru: ["spawn", "idle", "move", "attack1", "attack2", "death"],
};
/** Tiras mais largas (o golpe de espada do Igris e o bote do Beru passam da célula de 256). */
const WIDE: Record<string, number> = {
  "igris/attack1": 448,
  "igris/attack2": 448,
  "beru/attack2": 448,
};

export interface SheetSpec {
  key: string;
  url: string;
  frameWidth: number;
  frameHeight: number;
}

const DIR = "/fighters-v2/sung/";
export const sungKey = (form: SungForm, anim: SungAnim) => `sung_${form}_${anim}`;
export const shadowKey = (kind: ShadowKind, anim: string) => `shadow_${kind}_${anim}`;
export const SUNG_FX_POOL = "sung_fx_poca";

/** Todas as folhas do Sung e das sombras que o jogo carrega. */
export const SUNG_SHEETS: SheetSpec[] = [
  ...SUNG_FORMS.flatMap((form) => [
    ...SUNG_ANIMS.map((anim) => ({
      key: sungKey(form, anim),
      url: `${DIR}${form}/${anim}.webp`,
      frameWidth: 256,
      frameHeight: 300,
    })),
    ...(form === "base"
      ? []
      : [
          {
            key: sungKey(form, "transform"),
            url: `${DIR}${form}/transform.webp`,
            frameWidth: 256,
            frameHeight: 300,
          },
        ]),
  ]),
  ...SHADOW_KINDS.flatMap((kind) =>
    SHADOW_ANIMS[kind].map((anim) => ({
      key: shadowKey(kind, anim),
      url: `${DIR}sombras/${kind}/${anim}.webp`,
      frameWidth: WIDE[`${kind}/${anim}`] ?? 256,
      frameHeight: 300,
    })),
  ),
  { key: SUNG_FX_POOL, url: `${DIR}fx/poca.webp`, frameWidth: 256, frameHeight: 300 },
];

// ---------------------------------------------------------------------------
// Ajustes: balanceamento.
// ---------------------------------------------------------------------------
/** Menos vida que todos (os outros têm 150; o Itadori 110). */
export const SUNG_HP = 100;
/** Mais energia que todos (os outros têm 100). */
export const SUNG_KI = 130;
export const SUNG_SCALE = 0.55;
export const SUNG_FEET_Y = 280;

/** Energia gasta ao entrar na forma (K = Monarca Incompleto, G = Monarca). Voltar à base é grátis. */
export const SUNG_FORM_COST: Record<SungForm, number> = { base: 0, incompleto: 15, monarca: 40 };
/** Velocidade [andar, correr]. */
export const SUNG_SPEED: Record<SungForm, [number, number]> = {
  base: [165, 330],
  incompleto: [175, 345],
  monarca: [185, 360],
};

/** M1: soco (a) e chute (b). `hit` = quadro do Phaser (começa em 1). */
export const SUNG_STRIKE: Record<
  SungForm,
  { hit: [number, number]; reach: [number, number]; dmg: [number, number]; kb: [number, number] }
> = {
  base: { hit: [3, 3], reach: [72, 84], dmg: [5, 8], kb: [70, 300] },
  incompleto: { hit: [3, 3], reach: [76, 88], dmg: [6, 9], kb: [80, 320] },
  monarca: { hit: [3, 3], reach: [80, 92], dmg: [7, 11], kb: [90, 360] },
};

/** C: início → loop → saída, na folha charge de cada forma (como o Jotaro). */
export const SUNG_CHARGE = { start: [0, 1], loop: [2, 3], end: [1, 0] };

/** Q: o que cada forma invoca. `drain` = energia por segundo por sombra em campo. */
export const SUMMONS: Record<
  SungForm,
  { kind: ShadowKind; count: number; cost: number; drain: number; label: string }
> = {
  base: { kind: "soldado", count: 2, cost: 20, drain: 1.3, label: "Soldados das sombras" },
  incompleto: { kind: "igris", count: 1, cost: 35, drain: 3, label: "Igris" },
  monarca: { kind: "beru", count: 1, cost: 45, drain: 4, label: "Beru" },
};
/** Quadro do Q (1–4) em que a poça aparece e as sombras saem. */
export const SUMMON_CAST_FRAME = 4;

export interface ShadowAttack {
  anim: string;
  /** Quadro (1–4) em que o golpe acerta. */
  hit: number;
  dmg: number;
  kb: number;
  reach: number;
  /** Avança junto com o golpe (bote do Beru). */
  lunge?: number;
}
export interface ShadowStats {
  hp: number;
  /** Corpo (px da célula, antes da escala). */
  body: { w: number; h: number };
  speed: number;
  /** Anim de andar. */
  move: string;
  attacks: ShadowAttack[];
  /** Pausa entre golpes. */
  cooldownMs: number;
  /** Fração do empurrão que sofre (as maiores quase não saem do lugar). */
  knockback: number;
  /** Pula atrás de alvos em plataformas. */
  jump: number;
}
export const SHADOWS: Record<ShadowKind, ShadowStats> = {
  // Meio soldado sem pernas: frágil, só garras.
  soldado: {
    hp: 22,
    body: { w: 60, h: 110 },
    speed: 175,
    move: "move",
    attacks: [{ anim: "attack", hit: 3, dmg: 3, kb: 90, reach: 58 }],
    cooldownMs: 850,
    knockback: 1,
    jump: 560,
  },
  // Cavaleiro: corte largo e estocada.
  igris: {
    hp: 70,
    body: { w: 70, h: 210 },
    speed: 205,
    move: "walk",
    attacks: [
      { anim: "attack1", hit: 3, dmg: 7, kb: 220, reach: 110 },
      { anim: "attack2", hit: 3, dmg: 9, kb: 320, reach: 130 },
    ],
    cooldownMs: 1100,
    knockback: 0.4,
    jump: 620,
  },
  // Formiga: garras rápidas e um bote saltando.
  beru: {
    hp: 85,
    body: { w: 70, h: 200 },
    speed: 250,
    move: "move",
    attacks: [
      { anim: "attack1", hit: 3, dmg: 7, kb: 200, reach: 95 },
      { anim: "attack2", hit: 3, dmg: 11, kb: 360, reach: 120, lunge: 420 },
    ],
    cooldownMs: 900,
    knockback: 0.5,
    jump: 680,
  },
};

/** Forma de destino ao apertar K (Monarca Incompleto) ou G (Monarca): a mesma tecla volta à base. */
export function sungTarget(form: SungForm, key: "K" | "G"): SungForm {
  const wanted: SungForm = key === "K" ? "incompleto" : "monarca";
  return form === wanted ? "base" : wanted;
}

/**
 * Quadros da troca de forma. Subindo: a folha transform da forma nova (base → armadura). Voltando
 * à base: a da forma atual de trás para frente. Entre as duas armaduras: desfaz uma e veste a outra.
 */
export function sungTransition(from: SungForm, to: SungForm): { form: SungForm; frame: number }[] {
  const down = (f: SungForm) => [3, 2, 1, 0].map((frame) => ({ form: f, frame }));
  const up = (f: SungForm, skipFirst = false) =>
    [0, 1, 2, 3].slice(skipFirst ? 1 : 0).map((frame) => ({ form: f, frame }));
  if (to === "base") return from === "base" ? [] : down(from);
  if (from === "base") return up(to);
  return [...down(from), ...up(to, true)];
}

/** Quadro de onde a saída da carga começa ao soltar C no meio do início (espelha a aura). */
export function sungChargeRelease(releasedDuringStart: boolean, startIndex: number): number {
  if (!releasedDuringStart) return 0;
  const endLen = SUNG_CHARGE.end.length;
  return Math.min(endLen - 1, Math.max(0, endLen - startIndex));
}

/** Energia que as sombras em campo gastam em `deltaMs`. */
export function shadowDrain(kinds: readonly ShadowKind[], deltaMs: number): number {
  const per = (k: ShadowKind) => SUMMONS[SUNG_FORMS.find((f) => SUMMONS[f].kind === k)!].drain;
  return (kinds.reduce((s, k) => s + per(k), 0) * deltaMs) / 1000;
}

// ---------------------------------------------------------------------------
// IA das sombras.
// ---------------------------------------------------------------------------
/** Distância do Sung em que as sombras vão atrás de inimigos. */
export const SHADOW_ENGAGE = 380;
/** Longe assim do Sung, voltam correndo para perto dele (largam o alvo). */
export const SHADOW_LEASH = 560;
/** Mais longe que isso (ou caiu do mapa), reaparecem do lado dele. */
export const SHADOW_TELEPORT = 1100;
/** Quem bateu no Sung há menos que isso vira o alvo preferido. */
export const SHADOW_REVENGE_MS = 3000;

export interface Point {
  x: number;
  y: number;
}
export interface ShadowFoe extends Point {
  id: string;
}

/**
 * Alvo das sombras: quem bateu no Sung há pouco (se estiver perto), senão o inimigo mais perto
 * dele dentro do raio. Ninguém perto = nenhum alvo (elas ficam guardando o Sung).
 */
export function pickShadowTarget(
  owner: Point,
  foes: readonly ShadowFoe[],
  revengeId?: string,
): ShadowFoe | undefined {
  const dist = (f: Point) => Math.hypot(f.x - owner.x, (f.y - owner.y) * 0.7);
  const revenge = revengeId ? foes.find((f) => f.id === revengeId) : undefined;
  if (revenge && dist(revenge) <= SHADOW_ENGAGE * 1.4) return revenge;
  let best: ShadowFoe | undefined;
  for (const f of foes) if (dist(f) <= SHADOW_ENGAGE && (!best || dist(f) < dist(best))) best = f;
  return best;
}

export interface ShadowView extends Point {
  ground: boolean;
  /** Pronta para golpear (recarga acabou). */
  ready: boolean;
  /** Posição na fila atrás do Sung (0, 1…). */
  slot: number;
}
export interface ShadowIntent {
  /** -1 esquerda, 0 parado, 1 direita. */
  move: -1 | 0 | 1;
  /** Para onde olhar quando parado. */
  face: -1 | 1;
  jump: boolean;
  /** Descer da plataforma (alvo/Sung embaixo). */
  drop: boolean;
  /** Índice do golpe a usar, ou -1. */
  attack: number;
  /** Andando para voltar ao Sung (mais rápido). */
  hurry: boolean;
}

/**
 * Decide o que a sombra faz neste quadro: atacar o alvo ao alcance, ir até ele, ou voltar para o
 * lado do Sung. Puro (testável): o Phaser só aplica o resultado.
 */
export function shadowThink(
  kind: ShadowKind,
  me: ShadowView,
  owner: Point & { facing: -1 | 1 },
  target: Point | undefined,
  rng: () => number = Math.random,
): ShadowIntent {
  const st = SHADOWS[kind];
  const toOwner = owner.x - me.x;
  const far = Math.abs(toOwner) > SHADOW_LEASH;
  const idle = (face: -1 | 1): ShadowIntent => ({
    move: 0,
    face,
    jump: false,
    drop: false,
    attack: -1,
    hurry: false,
  });
  const goTo = (p: Point, hurry: boolean): ShadowIntent => {
    const dx = p.x - me.x;
    const dir: -1 | 1 = dx < 0 ? -1 : 1;
    return {
      move: dir,
      face: dir,
      jump: me.ground && p.y < me.y - 90,
      drop: me.ground && p.y > me.y + 80,
      attack: -1,
      hurry,
    };
  };
  if (target && !far) {
    const dx = target.x - me.x;
    const face: -1 | 1 = dx < 0 ? -1 : 1;
    const reach = Math.min(...st.attacks.map((a) => a.reach));
    if (Math.abs(dx) <= reach * 0.9 && Math.abs(target.y - me.y) < 100) {
      if (!me.ready) return idle(face);
      // Golpe forte de vez em quando (Igris estoca, Beru dá o bote).
      const attack = st.attacks.length > 1 && rng() < 0.35 ? 1 : 0;
      return { ...idle(face), attack };
    }
    return goTo(target, false);
  }
  // Sem alvo: fica atrás do Sung, cada sombra num lugar.
  const spot = { x: owner.x - owner.facing * (70 + me.slot * 55), y: owner.y };
  if (far || Math.abs(spot.x - me.x) > 28) return goTo(spot, far);
  return idle(owner.facing);
}
