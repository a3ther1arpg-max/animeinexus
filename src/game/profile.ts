// Perfil do jogador: nick, foto, amigos e histórico. Sem Phaser nem Supabase (a conta Google
// é ligada em components/menu/account.ts). Fica no navegador, uma cópia por conta.
import type { CharacterId } from "./net";

export interface Friend {
  /** Código de amigo (o mesmo que aparece no perfil). */
  code: string;
  nick: string;
  avatar?: string;
}

export type MatchMode = "1v1" | "4p" | "sala" | "offline";

export interface MatchRecord {
  at: number;
  mode: MatchMode;
  ch: CharacterId;
  won: boolean;
  /** Nick de quem venceu (vazio quando fui eu). */
  winner: string;
  foes: { name: string; ch: CharacterId }[];
  map?: string;
}

export interface Profile {
  code: string;
  nick: string;
  /** Foto pequena em data URL (jpeg 96×96). */
  avatar?: string;
  friends: Friend[];
  /** Pedidos de amizade que eu mandei e ainda não foram aceitos. */
  outgoing: Friend[];
  history: MatchRecord[];
}

export const NICK_MAX = 16;
export const HISTORY_MAX = 40;
export const FRIENDS_MAX = 50;
export const CODE_LENGTH = 6;

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeFriendCode(rng: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_CHARS[Math.floor(rng() * CODE_CHARS.length)];
  return s;
}

/** Código fixo de uma conta Google: sempre o mesmo em qualquer aparelho. */
export function codeFromUserId(id: string): string {
  let h = 2166136261;
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    for (const c of id + i) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    s += CODE_CHARS[h % CODE_CHARS.length];
  }
  return s;
}

export const normalizeCode = (raw: string) =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
export const isFriendCode = (c: string) => c.length === CODE_LENGTH && [...c].every((x) => CODE_CHARS.includes(x));

export function cleanNick(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, NICK_MAX);
}

/** Foto aceita: a enviada pelo jogador (data URL) ou a da conta Google (https). */
export const isAvatar = (a: string) => a.startsWith("data:image/") || a.startsWith("https://");

export function newProfile(rng: () => number = Math.random): Profile {
  return { code: makeFriendCode(rng), nick: `Jogador ${100 + Math.floor(rng() * 900)}`, friends: [], outgoing: [], history: [] };
}

/** Lê um perfil salvo, descartando o que vier quebrado. */
export function parseProfile(raw: unknown, fallback: Profile): Profile {
  if (!raw || typeof raw !== "object") return fallback;
  const p = raw as Partial<Profile>;
  return {
    code: typeof p.code === "string" && isFriendCode(p.code) ? p.code : fallback.code,
    nick: typeof p.nick === "string" && cleanNick(p.nick) ? cleanNick(p.nick) : fallback.nick,
    ...(typeof p.avatar === "string" && isAvatar(p.avatar)
      ? { avatar: p.avatar }
      : fallback.avatar
        ? { avatar: fallback.avatar }
        : {}),
    friends: Array.isArray(p.friends)
      ? p.friends.filter((f) => f && typeof f.code === "string" && typeof f.nick === "string").slice(0, FRIENDS_MAX)
      : fallback.friends,
    outgoing: Array.isArray(p.outgoing)
      ? p.outgoing.filter((f) => f && typeof f.code === "string" && typeof f.nick === "string").slice(0, FRIENDS_MAX)
      : fallback.outgoing,
    history: Array.isArray(p.history)
      ? p.history.filter((m) => m && typeof m.at === "number" && typeof m.ch === "string").slice(0, HISTORY_MAX)
      : fallback.history,
  };
}

export function addFriend(p: Profile, f: Friend): Profile {
  if (f.code === p.code) return p;
  const old = p.friends.find((x) => x.code === f.code);
  // Amigo que já estava na lista só atualiza nick/foto e fica no mesmo lugar.
  if (old) return { ...p, friends: p.friends.map((x) => (x.code === f.code ? { ...x, ...f } : x)) };
  return { ...p, friends: [...p.friends, f].slice(-FRIENDS_MAX) };
}

/**
 * Procura jogadores online pelo nick (sem diferenciar maiúsculas/acentos): nick igual primeiro,
 * depois os que começam ou contêm o texto. `skip` = códigos que não entram (eu e quem já é amigo).
 */
export function findByNick<T extends { code: string; nick: string }>(players: T[], text: string, skip: string[] = []): T[] {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const q = norm(text);
  if (!q) return [];
  const rank = (n: string) => (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3);
  return players
    .filter((p) => !skip.includes(p.code))
    .map((p) => [p, rank(norm(p.nick))] as const)
    .filter(([, r]) => r < 3)
    .sort((a, b) => a[1] - b[1] || a[0].nick.localeCompare(b[0].nick))
    .map(([p]) => p);
}

export const removeFriend = (p: Profile, code: string): Profile => ({
  ...p,
  friends: p.friends.filter((f) => f.code !== code),
});

/** Pedido enviado: fica pendente até o outro aceitar (não entra se já é amigo). */
export function addOutgoing(p: Profile, f: Friend): Profile {
  if (f.code === p.code || p.friends.some((x) => x.code === f.code) || p.outgoing.some((x) => x.code === f.code)) return p;
  return { ...p, outgoing: [...p.outgoing, f].slice(-FRIENDS_MAX) };
}
export const removeOutgoing = (p: Profile, code: string): Profile =>
  p.outgoing.some((f) => f.code === code) ? { ...p, outgoing: p.outgoing.filter((f) => f.code !== code) } : p;

/** Pedido aceito (por mim ou pelo outro): vira amigo e sai dos pendentes. */
export const acceptFriend = (p: Profile, f: Friend): Profile => removeOutgoing(addFriend(p, f), f.code);

/** Partida nova entra no topo; guarda as últimas HISTORY_MAX. */
export const addMatch = (p: Profile, m: MatchRecord): Profile => ({
  ...p,
  history: [m, ...p.history].slice(0, HISTORY_MAX),
});

export interface Stats {
  played: number;
  wins: number;
  losses: number;
  /** Personagem mais usado (null sem partidas). */
  main: CharacterId | null;
}

export function statsOf(history: MatchRecord[]): Stats {
  const count = new Map<CharacterId, number>();
  let wins = 0;
  for (const m of history) {
    if (m.won) wins++;
    count.set(m.ch, (count.get(m.ch) ?? 0) + 1);
  }
  let main: CharacterId | null = null;
  let best = 0;
  for (const [ch, n] of count) if (n > best) [main, best] = [ch, n];
  return { played: history.length, wins, losses: history.length - wins, main };
}

export const MODE_NAMES: Record<MatchMode, string> = {
  "1v1": "1v1 online",
  "4p": "1v1v1v1",
  sala: "Sala personalizada",
  offline: "Offline",
};
