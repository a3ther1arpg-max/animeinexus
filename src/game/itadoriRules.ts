/**
 * Itadori Yuji — regras puras (sem Phaser), testadas em src/test/itadori-rules.test.ts.
 *
 * Formas: base → K → Shibuya (mais sério, Q = Kokusen). Sukuna não tem tecla: ao morrer com a
 * energia amaldiçoada em 100%, o Itadori cai, levanta como Sukuna com a vida cheia e a morte não conta.
 * Morrer como Sukuna conta normalmente e ele volta como Itadori base.
 *
 * Energia amaldiçoada não carrega com C (não existe isso em Jujutsu): ela sobe acertando golpes.
 */
export type ItadoriForm = "base" | "shibuya" | "sukuna";
export const ITADORI_FORMS: readonly ItadoriForm[] = ["base", "shibuya", "sukuna"];

/**
 * Arte em public/fighters-v2/itadori: todas as tiras têm 4 quadros 256x300 com os pés em y=280.
 * - <forma>/: idle, walk, run, air, m1a (soco), m1b (chute), special, death
 * - divergent/: idle, walk, run, air com os punhos em chama azul (Punho Divergente ligado)
 * - tech/: blue-jab, blue-kick (M1 com Punho Divergente), black-flash, todo + resolve (vira
 *   Shibuya), revive (Sukuna desperta), slash (3º M1 do Sukuna), blue-idle
 * - effects/: echo (2º impacto azul), slash (corte vermelho), dome (domo do domínio)
 */
export const ITADORI_FORM_ANIMS = [
  "idle",
  "walk",
  "run",
  "air",
  "m1a",
  "m1b",
  "special",
  "death",
] as const;
export const ITADORI_DIVERGENT_ANIMS = ["idle", "walk", "run", "air"] as const;
export const ITADORI_TECH = [
  "blue-jab",
  "blue-kick",
  "black-flash",
  "todo",
  "resolve",
  "revive",
  "slash",
  "blue-idle",
] as const;
export const ITADORI_EFFECTS = ["echo", "slash", "dome"] as const;
export const ITADORI_FRAMES = 4;

export interface SheetSpec {
  key: string;
  url: string;
  frameWidth: number;
  frameHeight: number;
}

const DIR = "/fighters-v2/itadori/";
export const itadoriKey = (form: ItadoriForm | "divergent", anim: string) =>
  `itadori_${form}_${anim}`;
export const itadoriTechKey = (name: (typeof ITADORI_TECH)[number]) => `itadori_tech_${name}`;
export const itadoriFxKey = (name: (typeof ITADORI_EFFECTS)[number]) => `itadori_fx_${name}`;

const sheet = (key: string, path: string): SheetSpec => ({
  key,
  url: DIR + path,
  frameWidth: 256,
  frameHeight: 300,
});
/** Todas as folhas do Itadori que o jogo carrega. */
export const ITADORI_SHEETS: SheetSpec[] = [
  ...ITADORI_FORMS.flatMap((form) =>
    ITADORI_FORM_ANIMS.map((a) => sheet(itadoriKey(form, a), `${form}/${a}.webp`)),
  ),
  ...ITADORI_DIVERGENT_ANIMS.map((a) => sheet(itadoriKey("divergent", a), `divergent/${a}.webp`)),
  ...ITADORI_TECH.map((t) => sheet(itadoriTechKey(t), `tech/${t}.webp`)),
  ...ITADORI_EFFECTS.map((e) => sheet(itadoriFxKey(e), `effects/${e}.webp`)),
];
/** Imagens avulsas. */
export const ITADORI_IMAGES = {
  /** Fundo do Santuário Malevolente (1672x941); a superfície do lago de sangue fica em y≈615. */
  domain: { key: "domain_shrine", url: `${DIR}domain.webp`, w: 1672, h: 941, floorY: 615 },
  hud: { key: "hud_itadori", url: `${DIR}hud.webp` },
} as const;

export const ITADORI_SCALE = 0.55;
export const ITADORI_FEET_Y = 280;

// ── Vida e energia ───────────────────────────────────────────────────────────
/** Itadori tem menos vida que os outros (150) porque pode voltar como Sukuna com a vida cheia. */
export const ITADORI_HP = 110;
export const SUKUNA_HP = 150;
export const CURSED_MAX = 100;
/** Energia amaldiçoada ganha por acerto (só assim ela sobe). */
export const CURSED_GAIN = { hit: 7, divergent: 3, kokusen: 25, sukuna: 4 } as const;

/** Sukuna desperta se o Itadori (não o Sukuna) morre com a energia cheia. */
export function sukunaAwakens(form: ItadoriForm, energy: number): boolean {
  return form !== "sukuna" && energy >= CURSED_MAX;
}

// ── Movimento e golpes ───────────────────────────────────────────────────────
export const ITADORI_SPEED: Record<ItadoriForm, [walk: number, run: number]> = {
  base: [175, 340],
  shibuya: [190, 360],
  sukuna: [180, 350],
};

export interface Strike {
  /** m1a = soco, m1b = chute, slash = recua e corta (Sukuna). */
  anim: "m1a" | "m1b" | "slash";
  /** Quadro (1 = primeiro, índice do Phaser) em que o golpe acerta. */
  hit: number;
  reach: number;
  dmg: number;
  kb: number;
  fps: number;
}
/** Sequência de M1: Itadori soco, soco, chute; Sukuna soco, chute e corte à distância. */
export const ITADORI_CHAIN: Record<ItadoriForm, Strike[]> = {
  base: [
    { anim: "m1a", hit: 3, reach: 78, dmg: 6, kb: 70, fps: 14 },
    { anim: "m1a", hit: 3, reach: 80, dmg: 7, kb: 90, fps: 16 },
    { anim: "m1b", hit: 3, reach: 96, dmg: 9, kb: 320, fps: 12 },
  ],
  shibuya: [
    { anim: "m1a", hit: 3, reach: 82, dmg: 7, kb: 80, fps: 15 },
    { anim: "m1a", hit: 3, reach: 84, dmg: 8, kb: 100, fps: 17 },
    { anim: "m1b", hit: 3, reach: 100, dmg: 11, kb: 360, fps: 13 },
  ],
  sukuna: [
    { anim: "m1a", hit: 3, reach: 86, dmg: 8, kb: 90, fps: 14 },
    { anim: "m1b", hit: 3, reach: 100, dmg: 10, kb: 300, fps: 13 },
    // O terceiro M1 recua e lança o corte: quem acerta é o projétil (SLASH).
    { anim: "slash", hit: 4, reach: 0, dmg: 0, kb: 0, fps: 11 },
  ],
};
/** Tempo para emendar o próximo M1 da sequência. */
export const CHAIN_WINDOW_MS = 700;
/** Próximo golpe da sequência: continua se veio dentro da janela, senão recomeça. */
export function nextChainIndex(form: ItadoriForm, last: number, sinceLastMs: number): number {
  if (last < 0 || sinceLastMs > CHAIN_WINDOW_MS) return 0;
  return (last + 1) % ITADORI_CHAIN[form].length;
}

/** Corte do Sukuna: projétil de alcance médio. */
export const SLASH = { speed: 760, rangePx: 330, dmg: 9, recoil: 140 } as const;
/** Tempo de vida do corte para andar `rangePx`. */
export const slashTtlMs = () => (SLASH.rangePx / SLASH.speed) * 1000;

// ── Q base: Punho Divergente ─────────────────────────────────────────────────
/**
 * Ativável: liga com Q (custo) e drena enquanto ligado; Q de novo desliga.
 * Cada M1 que acerta dá o dano normal e, depois de `delayMs`, um segundo impacto sozinho no mesmo alvo.
 */
export const DIVERGENT = {
  activateCost: 10,
  drainPerSec: 4,
  delayMs: 650,
  extraRatio: 0.6,
} as const;
export function divergentExtra(dmg: number): number {
  return Math.max(1, Math.round(dmg * DIVERGENT.extraRatio));
}

// ── K: Shibuya ───────────────────────────────────────────────────────────────
/** Cai chorando, Todo levanta e bate na mão dele (tech/todo) → rosto sério (tech/resolve). */
export const SHIBUYA_COST = 30;
export const SHIBUYA_TRANSFORM_FPS = 4;

// ── Q Shibuya: Kokusen (Black Flash) ─────────────────────────────────────────
/**
 * Q solta o soco (shibuya/special, aura azul). Apertar Q de novo dentro da janela — enquanto ele
 * avança com o punho brilhando, antes do impacto — transforma em Kokusen (tech/black-flash):
 * aura e raios vermelhos, dano e empurrão bem maiores e devolve energia.
 * Errar (cedo/tarde) ou não apertar: o soco sai normal, só azul.
 */
export const KOKUSEN = {
  cost: 15,
  /** 8 fps → cada quadro dura 125 ms; o impacto (quadro 3) começa em 250 ms. */
  fps: 8,
  impactFrame: 3,
  windowStartMs: 110,
  windowEndMs: 250,
  dmg: 12,
  kb: 360,
  blackFlashDmg: 28,
  blackFlashKb: 600,
  reach: 92,
  cooldownMs: 700,
} as const;
/** Instante (ms desde o Q) em que o impacto é decidido. */
export const kokusenImpactMs = () => ((KOKUSEN.impactFrame - 1) * 1000) / KOKUSEN.fps;
export type KokusenTiming = "none" | "early" | "perfect" | "late";
/** Resultado do segundo Q, pelo tempo desde o início do soco (null = não apertou). */
export function kokusenTiming(pressMs: number | null): KokusenTiming {
  if (pressMs === null) return "none";
  if (pressMs < KOKUSEN.windowStartMs) return "early";
  if (pressMs > KOKUSEN.windowEndMs) return "late";
  return "perfect";
}

// ── Q Sukuna: Expansão de Domínio (Santuário Malevolente) ───────────────────
/**
 * Quem estiver dentro do raio é puxado com o Sukuna para uma área separada, fechada num domo.
 * Lá dentro os cortes acertam sozinhos (acerto garantido) até o domínio acabar; depois todos voltam.
 * Forte, então tem custo, recarga longa e poucos usos por vida do Sukuna.
 */
export const DOMAIN = {
  cost: 40,
  cooldownMs: 22000,
  usesPerLife: 2,
  radius: 340,
  durationMs: 6000,
  tickMs: 450,
  tickDmg: 4,
  /** Quadro do sukuna/special (mãos juntas, aura no máximo) em que o domínio abre. */
  castFrame: 4,
  /** Área do domínio no mundo, longe do mapa (o mapa vai de 0 a 960). */
  originX: 4000,
  floorY: 420,
  width: 960,
} as const;

/** Usos e recarga do domínio. */
export class DomainCharges {
  uses = 0;
  remaining = 0;
  get ready() {
    return this.remaining <= 0 && this.uses < DOMAIN.usesPerLife;
  }
  get spent() {
    return this.uses >= DOMAIN.usesPerLife;
  }
  tick(delta: number) {
    this.remaining = Math.max(0, this.remaining - delta);
  }
  use() {
    this.uses++;
    this.remaining = DOMAIN.cooldownMs;
  }
  reset() {
    this.uses = 0;
    this.remaining = 0;
  }
}

/** Distância para entrar no domínio (centro a centro). */
export function inDomainRange(cx: number, cy: number, x: number, y: number): boolean {
  return Math.hypot(x - cx, y - cy) <= DOMAIN.radius;
}

/** Posições dentro do domínio: Sukuna à esquerda, alvos espalhados à direita. */
export function domainSlots(targets: number): { caster: number; targets: number[] } {
  const x0 = DOMAIN.originX;
  return {
    caster: x0 + 300,
    targets: Array.from({ length: targets }, (_, i) => x0 + 600 + i * 90),
  };
}

/**
 * Fundo do domínio cobrindo a área (com margem para telas largas): escala e posição para que a
 * superfície do lago fique logo acima do chão físico (os pés pisam na água).
 */
export function domainBackdrop(margin: number, arenaH: number) {
  const { w, h, floorY } = ITADORI_IMAGES.domain;
  const width = DOMAIN.width + margin * 2;
  const s = Math.max(width / w, arenaH / h);
  const y = Math.min(0, DOMAIN.floorY - 10 - floorY * s);
  return { x: DOMAIN.originX - margin, y: Math.max(y, arenaH - h * s), w: w * s, h: h * s };
}
