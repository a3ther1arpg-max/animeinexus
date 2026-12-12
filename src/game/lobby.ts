import type { CharacterId } from "./net";
import { ROSTER } from "./selection";
import { MAPS } from "./maps";

/**
 * Regras puras do multiplayer (sem rede): fila aleatória, sala personalizada, votação de mapa com
 * roleta e quem é o anfitrião. Testadas em src/test/lobby.test.ts.
 */
export type OnlineMode = "duel" | "ffa" | "custom";
export const MAX_PLAYERS = 4;
/** Quanto a fila espera antes de completar com bots (e quanto um jogador pode sumir). */
export const QUEUE_WAIT_MS = 15000;

/** Quem luta: jogador (id da conexão) ou bot (id "bot-N", controlado pelo anfitrião). */
export interface RosterEntry {
  id: string;
  ch: CharacterId;
  bot: boolean;
  name: string;
}

export const botId = (slot: number) => `bot-${slot}`;
export const isBotId = (id: string) => id.startsWith("bot-");

export function randomCharacter(rng: () => number = Math.random): CharacterId {
  return ROSTER[Math.floor(rng() * ROSTER.length)] ?? "goku";
}

// ── Fila aleatória ───────────────────────────────────────────────────────────
export interface Waiting {
  id: string;
  joined: number;
  /** Party: id do grupo e quantos são. Uma party entra inteira na mesma partida. */
  grp?: string;
  gsz?: number;
}
export const PLAYERS_FOR: Record<Exclude<OnlineMode, "custom">, number> = { duel: 2, ffa: 4 };

/** Ordem da fila: quem chegou primeiro (empate pelo id). O primeiro é quem fecha a partida. */
export function queueOrder(w: Waiting[]): Waiting[] {
  return [...w].sort((a, b) => a.joined - b.joined || (a.id < b.id ? -1 : 1));
}

/**
 * Unidades da fila: cada jogador sozinho, ou uma party inteira. Party que ainda não chegou
 * completa na fila não entra (espera os outros membros). Ordem: quem chegou primeiro.
 */
export function queueUnits(waiting: Waiting[]): Waiting[][] {
  const groups = new Map<string, Waiting[]>();
  const units: Waiting[][] = [];
  for (const w of queueOrder(waiting)) {
    if (!w.grp) units.push([w]);
    else {
      const g = groups.get(w.grp);
      if (g) g.push(w);
      else {
        const list = [w];
        groups.set(w.grp, list);
        units.push(list);
      }
    }
  }
  return units.filter((u) => !u[0]!.grp || u.length >= (u[0]!.gsz ?? 1));
}

/** Quem fecha a partida: o primeiro da primeira unidade completa. */
export const queueLeader = (waiting: Waiting[]): Waiting | undefined => queueUnits(waiting)[0]?.[0];

/**
 * Decisão do líder da fila: junta unidades (solo ou party) na ordem, sem passar de `need`;
 * fecha quando completa. fillWithBots: depois de QUEUE_WAIT_MS fecha com quem tiver (o resto
 * vira bot). No 1v1 espera alguém de verdade. null = continua esperando.
 */
export function decideMatch(
  waiting: Waiting[],
  need: number,
  now: number,
  fillWithBots = true,
): { ids: string[]; bots: number } | null {
  const units = queueUnits(waiting);
  const first = units[0];
  if (!first || first.length > need) return null;
  const ids: string[] = [];
  for (const u of units) {
    if (ids.length + u.length > need) continue;
    ids.push(...u.map((w) => w.id));
    if (ids.length === need) return { ids, bots: 0 };
  }
  if (fillWithBots && now - first[0]!.joined >= QUEUE_WAIT_MS) return { ids, bots: need - ids.length };
  return null;
}

/** Anfitrião da partida: o primeiro jogador (não bot) da lista que ainda está conectado. */
export function pickHost(roster: RosterEntry[], present: ReadonlySet<string>): string | undefined {
  return roster.find((r) => !r.bot && present.has(r.id))?.id;
}

// ── Sala personalizada ───────────────────────────────────────────────────────
export type SlotKind = "player" | "open" | "bot" | "closed";
export interface Slot {
  kind: SlotKind;
  /** Id do jogador sentado (kind = player). */
  id?: string;
  name?: string;
}
export type RoomPhase = "room" | "chars" | "maps" | "spin";
export interface RoomState {
  slots: Slot[];
  ready: Record<string, boolean>;
  phase: RoomPhase;
  picks: Record<string, CharacterId>;
  votes: Record<string, string>;
}

export function newRoom(hostId: string, hostName: string): RoomState {
  return {
    slots: [
      { kind: "player", id: hostId, name: hostName },
      { kind: "open" },
      { kind: "open" },
      { kind: "open" },
    ],
    ready: {},
    phase: "room",
    picks: {},
    votes: {},
  };
}

/** Clique numa vaga (só o anfitrião): aberta → bot → fechada → aberta. Jogador sentado não muda. */
export function cycleSlot(s: RoomState, i: number): RoomState {
  const slot = s.slots[i];
  if (!slot || slot.kind === "player") return s;
  const next: SlotKind = slot.kind === "open" ? "bot" : slot.kind === "bot" ? "closed" : "open";
  return { ...s, slots: s.slots.map((x, j) => (j === i ? { kind: next } : x)) };
}

/** Senta quem entrou na primeira vaga aberta; null se a sala estiver cheia ou a partida já começou. */
export function seatPlayer(s: RoomState, id: string, name: string): RoomState | null {
  if (s.slots.some((x) => x.id === id)) return s;
  if (s.phase !== "room") return null;
  const i = s.slots.findIndex((x) => x.kind === "open");
  if (i < 0) return null;
  return { ...s, slots: s.slots.map((x, j) => (j === i ? { kind: "player", id, name } : x)) };
}

/** Quem saiu libera a vaga (volta a ficar aberta). */
export function removePlayer(s: RoomState, id: string): RoomState {
  const ready = { ...s.ready };
  delete ready[id];
  return { ...s, ready, slots: s.slots.map((x) => (x.id === id ? { kind: "open" } : x)) };
}

export const roomPlayers = (s: RoomState) => s.slots.filter((x) => x.kind === "player");
export const roomBots = (s: RoomState) => s.slots.filter((x) => x.kind === "bot").length;

/** Começa quando todos os jogadores deram pronto e há pelo menos 2 lutadores (bots contam). */
export function canStart(s: RoomState): boolean {
  const players = roomPlayers(s);
  return players.length + roomBots(s) >= 2 && players.every((p) => p.id && s.ready[p.id]);
}

/** Todos os jogadores escolheram (personagem ou mapa). */
export const allPicked = (s: RoomState, rec: Record<string, unknown>) =>
  roomPlayers(s).every((p) => p.id && rec[p.id] !== undefined);

/** Lista da luta: jogadores com o personagem escolhido, bots com personagem aleatório. */
export function roomRoster(s: RoomState, rng: () => number = Math.random): RosterEntry[] {
  let bots = 0;
  return s.slots.flatMap((x, i): RosterEntry[] => {
    if (x.kind === "player" && x.id)
      return [
        {
          id: x.id,
          ch: s.picks[x.id] ?? randomCharacter(rng),
          bot: false,
          name: x.name ?? "Jogador",
        },
      ];
    if (x.kind === "bot")
      return [{ id: botId(i), ch: randomCharacter(rng), bot: true, name: `BOT ${++bots}` }];
    return [];
  });
}

// ── Mapa: votos e roleta ─────────────────────────────────────────────────────
/** Voto "Aleatório" no seletor de mapas. */
export const RANDOM_MAP = "aleatorio";
export interface WheelSlice {
  /** Id do mapa ou RANDOM_MAP (cai num mapa qualquer). */
  map: string;
  weight: number;
}

/**
 * Fatias da roleta. Cada mapa escolhido vale 1. Cada voto "Aleatório" vale 1 também, mas metade
 * vai para os mapas que os outros escolheram — quem pede aleatório dá mais chance a quem escolheu
 * um mapa. Ex.: 1 específico + 1 aleatório = 75% × 25%. Só aleatórios = um mapa qualquer.
 */
export function voteWheel(votes: string[]): WheelSlice[] {
  const specific = votes.filter((v) => v !== RANDOM_MAP);
  const randoms = votes.length - specific.length;
  if (!specific.length) return [{ map: RANDOM_MAP, weight: 1 }];
  const bonus = (randoms * 0.5) / specific.length;
  const byMap = new Map<string, number>();
  for (const v of specific) byMap.set(v, (byMap.get(v) ?? 0) + 1 + bonus);
  const slices = [...byMap].map(([map, weight]) => ({ map, weight }));
  if (randoms) slices.push({ map: RANDOM_MAP, weight: randoms * 0.5 });
  return slices;
}

/** Gira: devolve a fatia sorteada e o mapa final (aleatório já resolvido). */
export function spinWheel(
  wheel: WheelSlice[],
  rng: () => number = Math.random,
): { slice: number; map: string } {
  const total = wheel.reduce((a, s) => a + s.weight, 0);
  let r = rng() * total;
  let slice = wheel.length - 1;
  for (let i = 0; i < wheel.length; i++) {
    r -= wheel[i]!.weight;
    if (r < 0) {
      slice = i;
      break;
    }
  }
  const chosen = wheel[slice]!.map;
  return { slice, map: chosen === RANDOM_MAP ? randomMapId(rng) : chosen };
}

export function randomMapId(rng: () => number = Math.random): string {
  return MAPS[Math.floor(rng() * MAPS.length)]!.id;
}

// ── Partida ──────────────────────────────────────────────────────────────────
/** Quem ainda tem vidas; a partida acaba quando sobra 1 (ou nenhum). */
export function survivors(
  roster: RosterEntry[],
  deaths: ReadonlyMap<string, number>,
  limit: number,
): string[] {
  return roster.filter((r) => (deaths.get(r.id) ?? 0) < limit).map((r) => r.id);
}
