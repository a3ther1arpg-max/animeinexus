// Party: grupo de amigos que entra junto numa partida. Sem rede aqui (regras puras).
import type { Friend } from "./profile";

export const PARTY_MAX = 4;

export type PartyMode = "duel" | "ffa" | "custom";

/** Quantos jogadores cada modo aceita. */
export const MODE_CAPACITY: Record<PartyMode, number> = { duel: 2, ffa: 4, custom: 4 };

export interface Party {
  id: string;
  /** Código de amigo do dono. */
  leader: string;
  /** Todos, dono incluído (dono primeiro). */
  members: Friend[];
}

export function newParty(leader: Friend, rng: () => number = Math.random): Party {
  return { id: Math.floor(rng() * 36 ** 6).toString(36), leader: leader.code, members: [leader] };
}

export const partySize = (p: Party | null) => p?.members.length ?? 1;

/** A party cabe no modo? Sem party = sempre cabe. */
export const fitsMode = (p: Party | null, mode: PartyMode) => partySize(p) <= MODE_CAPACITY[mode];

export function joinParty(p: Party, f: Friend): Party {
  if (p.members.some((m) => m.code === f.code) || p.members.length >= PARTY_MAX) return p;
  return { ...p, members: [...p.members, f] };
}

/** Sai (ou é removido). Se o dono sai, a party acaba (null). */
export function leaveParty(p: Party, code: string): Party | null {
  if (code === p.leader) return null;
  return { ...p, members: p.members.filter((m) => m.code !== code) };
}

export const isLeader = (p: Party | null, code: string) => !p || p.leader === code;
