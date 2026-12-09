/**
 * Mapas de luta: arte em /maps/<id>.webp (1280x720, desenhada esticada em 960x540)
 * e o contorno de cada superfície medido sobre a arte em coordenadas 960x540.
 *
 * - floor: chão principal sólido (não dá para descer com S). Fora dele há queda, a menos que a arte tenha chão.
 * - platform: plataforma flutuante; atravessa por baixo e S desce por ela.
 * - block: ilha/rocha sólida do topo até o fim da tela (laterais e topo colidem).
 *
 * Pulo: 660 px/s com gravidade 1500 → alcança ~145 px. Os degraus foram medidos para caber nisso;
 * onde a arte não tem degrau, o mapa usa gravidade menor.
 */
export type LedgeKind = "floor" | "platform" | "block";
export interface Ledge {
  x0: number;
  x1: number;
  /** Topo da superfície, onde ficam os pés. */
  y: number;
  kind: LedgeKind;
}
export interface MapDef {
  id: string;
  name: string;
  ledges: Ledge[];
  /** Mapas fechados (caverna, templo): o topo da tela é teto. O resto tem céu livre. */
  ceiling?: boolean;
  /** Gravidade própria quando o degrau da arte é alto demais para o pulo normal. */
  gravity?: number;
  /** Nascimento [quem cria a sala, quem entra]; padrão: 25% e 75% do chão principal. */
  spawnX?: [number, number];
}

export const ARENA_W = 960;
export const ARENA_H = 540;
export const DEFAULT_GRAVITY = 1500;
export const JUMP_SPEED = 660;
/** Altura máxima de um pulo parado com a gravidade dada. */
export const jumpReach = (gravity = DEFAULT_GRAVITY) => (JUMP_SPEED * JUMP_SPEED) / (2 * gravity);

const F = (x0: number, x1: number, y: number): Ledge => ({ x0, x1, y, kind: "floor" });
const P = (x0: number, x1: number, y: number): Ledge => ({ x0, x1, y, kind: "platform" });
const B = (x0: number, x1: number, y: number): Ledge => ({ x0, x1, y, kind: "block" });

export const MAPS: MapDef[] = [
  // ── Arenas avulsas ──
  {
    id: "dragao-celestial",
    name: "Dragão Celestial",
    ledges: [
      F(5, 955, 372),
      P(25, 265, 286),
      P(695, 935, 286),
      P(175, 360, 192),
      P(590, 780, 192),
      P(372, 587, 115),
    ],
  },
  {
    id: "torneio-celestial",
    name: "Torneio Celestial",
    ledges: [
      F(25, 935, 385),
      P(190, 350, 264),
      P(612, 772, 264),
      P(200, 365, 168),
      P(597, 760, 168),
      P(382, 580, 95),
    ],
  },
  {
    id: "entre-nuvens",
    name: "Arena entre Nuvens",
    ledges: [
      F(5, 955, 392),
      P(88, 290, 282),
      P(670, 872, 282),
      P(332, 630, 196),
      P(172, 288, 112),
      P(672, 785, 112),
    ],
  },
  {
    id: "ruinas-selva",
    name: "Ruínas na Selva",
    // Fora do altar ainda há chão de selva (sem queda).
    ledges: [F(30, 935, 362), F(0, 960, 505), P(125, 350, 240), P(610, 835, 240), P(322, 638, 146)],
  },
  {
    id: "templo-celestial",
    name: "Templo Celestial",
    ceiling: true,
    ledges: [
      F(115, 845, 398),
      F(0, 960, 488),
      P(208, 403, 302),
      P(558, 752, 302),
      P(140, 306, 208),
      P(655, 822, 208),
      P(374, 586, 166),
    ],
  },
  {
    id: "por-do-sol",
    name: "Ruínas ao Pôr do Sol",
    ledges: [
      F(15, 945, 370),
      P(45, 258, 288),
      P(703, 915, 288),
      P(166, 395, 202),
      P(566, 795, 202),
      P(318, 645, 108),
    ],
  },
  {
    id: "montanhas-gelo",
    name: "Montanhas de Gelo",
    ledges: [
      F(0, 960, 405),
      P(180, 330, 366),
      P(630, 790, 326), // rochas nevadas: degraus até as plataformas
      P(170, 382, 246),
      P(568, 785, 246),
      P(0, 150, 198),
      P(800, 960, 212),
      P(98, 252, 136),
      P(702, 856, 136),
      P(333, 628, 110),
    ],
  },
  {
    id: "cidade-neon",
    name: "Cidade Neon",
    ledges: [
      F(0, 960, 372),
      P(108, 325, 262),
      P(635, 850, 262),
      P(368, 594, 208),
      P(228, 378, 124),
      P(582, 732, 124),
    ],
  },
  {
    id: "monumento-ninja",
    name: "Monumento Ninja",
    ledges: [F(58, 900, 345), P(118, 378, 215), P(580, 842, 215), P(380, 578, 123)],
  },
  {
    id: "vulcao",
    name: "Arena Vulcânica",
    ledges: [F(0, 960, 382), P(290, 668, 243), P(80, 320, 140), P(640, 880, 140)],
  },
  {
    id: "fortaleza-naval",
    name: "Fortaleza Naval",
    ledges: [
      F(0, 960, 400),
      P(0, 100, 365),
      P(860, 960, 365), // canhões
      P(45, 303, 237),
      P(657, 915, 237),
      P(372, 586, 239),
      P(127, 286, 128),
      P(676, 836, 128),
    ],
  },
  {
    id: "vale-por-do-sol",
    name: "Vale do Fim ao Pôr do Sol",
    ledges: [
      F(40, 950, 415),
      P(28, 262, 292),
      P(698, 950, 292),
      P(104, 278, 183),
      P(682, 858, 183),
      P(328, 632, 238),
    ],
  },
  // ── Nove arenas ──
  {
    id: "vale-cachoeira",
    name: "Vale da Cachoeira",
    ledges: [F(0, 960, 440), P(82, 298, 316), P(665, 885, 316), P(335, 630, 228)],
  },
  {
    id: "arena-campo",
    name: "Arena do Campo",
    ledges: [F(0, 960, 392), P(120, 335, 284), P(638, 853, 284), P(377, 597, 150)],
  },
  {
    id: "marineford-canhoes",
    name: "Muralha dos Canhões",
    gravity: 1400, // do canhão à plataforma lateral são ~140 px
    ledges: [
      F(0, 960, 425),
      P(25, 130, 366),
      P(260, 368, 366),
      P(630, 738, 366),
      P(860, 960, 366), // canhões
      P(25, 245, 226),
      P(733, 950, 226),
      P(372, 622, 204),
    ],
  },
  {
    id: "vila-telhados",
    name: "Telhados da Vila",
    gravity: 1210,
    ledges: [F(0, 960, 395), P(62, 272, 230), P(690, 905, 230), P(346, 618, 168)],
  },
  {
    id: "torneio-artes-marciais",
    name: "Torneio de Artes Marciais",
    ledges: [F(0, 960, 380), P(10, 355, 318), P(615, 950, 318), P(80, 292, 203), P(683, 895, 203)],
  },
  {
    id: "navio-pirata",
    name: "Navio Pirata",
    ledges: [
      F(0, 960, 378),
      P(40, 135, 260),
      P(825, 955, 260),
      P(352, 660, 232),
      P(113, 325, 104),
      P(685, 898, 104),
    ],
  },
  {
    id: "esconderijo-akatsuki",
    name: "Esconderijo da Nuvem Vermelha",
    ceiling: true,
    ledges: [
      F(0, 960, 356),
      P(20, 110, 288),
      P(880, 950, 288),
      P(105, 320, 218),
      P(662, 875, 218),
      P(347, 620, 150),
    ],
  },
  {
    id: "enies-cachoeiras",
    name: "Ilhas das Cachoeiras",
    spawnX: [250, 720],
    // Ilhas sólidas com cachoeiras entre elas: cair nas cachoeiras é queda.
    ledges: [
      B(0, 110, 318),
      B(130, 410, 372),
      B(460, 612, 316),
      B(548, 665, 362),
      B(665, 785, 292),
      B(850, 960, 362),
      P(110, 330, 232),
      P(650, 870, 232),
      P(368, 605, 125),
    ],
  },
  {
    id: "arena-cosmica",
    name: "Arena Cósmica",
    ledges: [F(0, 960, 358), P(113, 320, 234), P(670, 878, 234), P(357, 635, 150)],
  },
  // ── Pacote Anime Nexus ──
  {
    id: "vale-do-fim",
    name: "Vale do Fim",
    ledges: [F(45, 918, 455), P(108, 262, 350), P(698, 852, 350), P(400, 560, 290)],
  },
  {
    id: "arena-do-cell",
    name: "Arena do Cell",
    ledges: [F(20, 940, 452), P(153, 322, 348), P(636, 806, 348), P(383, 576, 258)],
  },
  {
    id: "marineford",
    name: "Marineford",
    ledges: [F(52, 910, 462), P(180, 344, 340), P(617, 782, 340)],
  },
  {
    id: "vila-da-folha",
    name: "Vila da Folha",
    ledges: [F(35, 925, 455), P(138, 312, 326), P(650, 822, 326)],
  },
  {
    id: "planeta-namek",
    name: "Planeta Namek",
    ledges: [F(125, 835, 465), P(172, 318, 342), P(645, 790, 342), P(407, 553, 280)],
  },
  {
    id: "enies-lobby",
    name: "Enies Lobby",
    ledges: [F(110, 848, 470), P(183, 320, 336), P(638, 775, 336)],
  },
  {
    id: "caverna-uchiha",
    name: "Caverna Uchiha",
    ceiling: true,
    ledges: [
      F(72, 890, 445),
      P(0, 80, 392),
      P(880, 960, 392),
      P(150, 305, 333),
      P(658, 812, 333),
      P(408, 555, 350),
    ],
  },
  {
    id: "torneio-do-poder",
    name: "Torneio do Poder",
    ledges: [F(35, 925, 445), P(398, 560, 380), P(185, 340, 306), P(617, 773, 306)],
  },
  {
    id: "pais-das-ondas",
    name: "País das Ondas",
    ledges: [F(68, 893, 466), P(196, 338, 348), P(623, 768, 348)],
  },
  {
    id: "ilha-dos-ceus",
    name: "Ilha dos Céus",
    ledges: [
      F(110, 848, 450),
      P(62, 188, 363),
      P(800, 910, 300),
      P(182, 321, 333),
      P(640, 778, 333),
      P(375, 580, 276),
    ],
  },
];

export const DEFAULT_MAP = MAPS[0]!.id;
/** Treino sem mapa: o campo original, com chão infinito. */
export const TRAINING_GROUND = "treino";

export const mapImage = (id: string) => `/maps/${id}.webp`;
export const mapThumb = (id: string) => `/maps/thumbs/${id}.webp`;

export function findMap(id: string | undefined): MapDef | undefined {
  return MAPS.find((m) => m.id === id);
}

/** Mapa válido para a partida online (quem entra usa o do anfitrião; id desconhecido cai no padrão). */
export function resolveMap(id: string | undefined): MapDef {
  return findMap(id) ?? MAPS[0]!;
}

/** Superfície mais alta sob x (para nascer em pé). */
export function surfaceAt(map: MapDef, x: number): number | undefined {
  const ys = map.ledges.filter((l) => x >= l.x0 && x <= l.x1).map((l) => l.y);
  return ys.length ? Math.min(...ys) : undefined;
}

/** Chão principal: o mais largo entre floor/block. */
export function mainFloor(map: MapDef): Ledge {
  const solid = map.ledges.filter((l) => l.kind !== "platform");
  return solid.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
}

/** Pontos de nascimento: [anfitrião, convidado], sempre sobre uma superfície sólida. */
export function spawnPoints(map: MapDef): [{ x: number; y: number }, { x: number; y: number }] {
  const f = mainFloor(map);
  const xs = map.spawnX ?? [f.x0 + (f.x1 - f.x0) * 0.25, f.x0 + (f.x1 - f.x0) * 0.75];
  const solidAt = (x: number) =>
    Math.min(
      ...map.ledges.filter((l) => l.kind !== "platform" && x >= l.x0 && x <= l.x1).map((l) => l.y),
    );
  return [
    { x: Math.round(xs[0]), y: solidAt(xs[0]) - 8 },
    { x: Math.round(xs[1]), y: solidAt(xs[1]) - 8 },
  ];
}

/**
 * Nascimento de até 4 lutadores: os dois primeiros nos pontos de sempre (spawnPoints); o 3º e o 4º
 * no chão principal entre eles, sempre em superfície sólida.
 */
export function spawnLayout(map: MapDef, n: number): { x: number; y: number }[] {
  const [a, b] = spawnPoints(map);
  if (n <= 2) return [a, b].slice(0, Math.max(1, n));
  const f = mainFloor(map);
  const solidAt = (x: number) =>
    Math.min(...map.ledges.filter((l) => l.kind !== "platform" && x >= l.x0 && x <= l.x1).map((l) => l.y));
  const extra = [0.42, 0.58].map((k) => {
    const x = Math.round(f.x0 + (f.x1 - f.x0) * k);
    return { x, y: solidAt(x) - 8 };
  });
  return [a, b, ...extra].slice(0, n);
}
