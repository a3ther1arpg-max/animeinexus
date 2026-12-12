// Amigos online: um canal de presença do Supabase onde cada jogador aparece pelo código de amigo.
// Por ele passam pedidos de amizade, convites (sala e party) e o controle da party.
import { useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { acceptFriend, addFriend, addOutgoing, removeOutgoing, statsOf, type Friend, type Profile, type Stats } from "@/game/profile";
import { PARTY_MAX, joinParty, leaveParty, newParty, type Party, type PartyMode } from "@/game/party";
import { getAccount, updateProfile } from "./account";

export type Status = "menu" | "jogando";

/** O que cada jogador online mostra para os outros. */
export interface OnlineInfo {
  code: string;
  nick: string;
  avatar?: string;
  status: Status;
  stats: Stats;
}

/** Notificação que fica guardada até o jogador responder. */
export type Note =
  | { id: string; kind: "friend"; from: Friend; at: number }
  | { id: string; kind: "room"; from: Friend; room: string; at: number }
  | { id: string; kind: "party"; from: Friend; pid: string; at: number };

/** O dono da party chamou todo mundo para um modo. */
export interface PartyGo {
  mode: PartyMode;
  /** Grupo da fila (todos usam o mesmo, para cair na mesma partida). */
  gid: string;
  size: number;
  /** Sala personalizada já criada pelo dono. */
  room?: string;
}

type Wire =
  | { t: "freq"; to: string; from: Friend }
  | { t: "fok"; to: string; from: Friend }
  | { t: "fno"; to: string; from: Friend }
  | { t: "room"; to: string; from: Friend; room: string }
  | { t: "pinv"; to: string; from: Friend; pid: string }
  | { t: "pjoin"; to: string; from: Friend; pid: string }
  | { t: "pleave"; to: string; from: Friend; pid: string }
  | { t: "pstate"; to: string; party: Party }
  | { t: "pend"; to: string; pid: string; why: string }
  | { t: "pgo"; to: string; pid: string; go: PartyGo };

/** Convite de sala/party expira: depois disso a sala provavelmente já fechou. */
const INVITE_TTL = 10 * 60 * 1000;
/** Quanto tempo sem aparecer na presença até a party considerar que a pessoa saiu. */
const GONE_MS = 10000;

let channel: RealtimeChannel | null = null;
let channelCode = "";
let status: Status = "menu";
let online: Record<string, OnlineInfo> = {};
let notes: Note[] = [];
let toast: Note | null = null;
let party: Party | null = null;
let partyMsg = "";
const lastSeen = new Map<string, number>();
/** Pedidos já reenviados para quem acabou de ficar online (uma vez por aparição). */
const resent = new Set<string>();
const goListeners = new Set<(g: PartyGo) => void>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const myCode = () => getAccount().profile.code;
const me = (p: Profile = getAccount().profile): Friend => ({
  code: p.code,
  nick: p.nick,
  ...(p.avatar ? { avatar: p.avatar } : {}),
});
const info = (p: Profile): OnlineInfo => ({ ...me(p), status, stats: statsOf(p.history) });
const noteId = () => Math.random().toString(36).slice(2, 10);

// ── Notificações (guardadas por conta) ───────────────────────────────────────
const notesKey = () => `nexus:notes:${myCode()}`;
function loadNotes() {
  try {
    const raw = JSON.parse(localStorage.getItem(notesKey()) ?? "[]") as Note[];
    notes = Array.isArray(raw) ? raw.filter((n) => n.kind === "friend" || Date.now() - n.at < INVITE_TTL) : [];
  } catch {
    notes = [];
  }
}
function saveNotes() {
  try {
    localStorage.setItem(notesKey(), JSON.stringify(notes));
  } catch {
    /* sem espaço */
  }
}
/** Nova notificação substitui a anterior do mesmo tipo e da mesma pessoa. */
function pushNote(n: Note) {
  notes = [n, ...notes.filter((x) => !(x.kind === n.kind && x.from.code === n.from.code))].slice(0, 30);
  toast = n;
  saveNotes();
  emit();
}
export function dismissNote(id: string) {
  notes = notes.filter((n) => n.id !== id);
  if (toast?.id === id) toast = null;
  saveNotes();
  emit();
}
export function clearToast() {
  toast = null;
  emit();
}

// ── Canal ────────────────────────────────────────────────────────────────────
function send(w: Wire) {
  void channel?.send({ type: "broadcast", event: "w", payload: w });
}

function readPresence(ch: RealtimeChannel) {
  const state = ch.presenceState() as Record<string, Array<Partial<OnlineInfo>>>;
  const next: Record<string, OnlineInfo> = {};
  const now = Date.now();
  for (const [code, metas] of Object.entries(state)) {
    const m = metas[0];
    if (m && typeof m.nick === "string" && m.stats) {
      next[code] = { ...(m as OnlineInfo), code };
      lastSeen.set(code, now);
    }
  }
  for (const code of resent) if (!next[code]) resent.delete(code);
  online = next;
  const p = getAccount().profile;
  // Pedido que eu mandei para quem estava offline: reenvia quando a pessoa aparece.
  for (const f of p.outgoing) {
    if (next[f.code] && !resent.has(f.code)) {
      resent.add(f.code);
      send({ t: "freq", to: f.code, from: me(p) });
    }
  }
  // Amigo que mudou de nick ou de foto: atualiza a lista.
  updateProfile((prof) => {
    let out = prof;
    for (const f of prof.friends) {
      const o = next[f.code];
      if (o && (o.nick !== f.nick || o.avatar !== f.avatar)) {
        out = addFriend(out, { code: f.code, nick: o.nick, ...(o.avatar ? { avatar: o.avatar } : {}) });
      }
    }
    return out;
  });
  emit();
}

function setParty(p: Party | null, msg = "") {
  party = p && p.members.length > 0 ? p : null;
  partyMsg = msg;
  emit();
}
/** Dono manda o estado da party para todos (e para quem acabou de sair). */
function broadcastParty(p: Party, alsoTo: string[] = []) {
  for (const m of [...p.members.map((x) => x.code), ...alsoTo]) if (m !== myCode()) send({ t: "pstate", to: m, party: p });
}

function onWire(w: Wire) {
  const p = getAccount().profile;
  if (w.to !== p.code) return;
  switch (w.t) {
    case "freq":
      // Já é amigo, ou eu também tinha pedido: aceita na hora.
      if (p.friends.some((f) => f.code === w.from.code) || p.outgoing.some((f) => f.code === w.from.code)) {
        updateProfile((x) => acceptFriend(x, w.from));
        send({ t: "fok", to: w.from.code, from: me(p) });
      } else pushNote({ id: noteId(), kind: "friend", from: w.from, at: Date.now() });
      break;
    case "fok":
      updateProfile((x) => acceptFriend(x, w.from));
      notes = notes.filter((n) => !(n.kind === "friend" && n.from.code === w.from.code));
      saveNotes();
      emit();
      break;
    case "fno":
      updateProfile((x) => removeOutgoing(x, w.from.code));
      break;
    case "room":
      pushNote({ id: noteId(), kind: "room", from: w.from, room: w.room, at: Date.now() });
      break;
    case "pinv":
      if (party?.id !== w.pid) pushNote({ id: noteId(), kind: "party", from: w.from, pid: w.pid, at: Date.now() });
      break;
    case "pjoin": {
      if (!party || party.id !== w.pid || party.leader !== p.code) {
        send({ t: "pend", to: w.from.code, pid: w.pid, why: "Essa party não existe mais." });
        break;
      }
      if (party.members.length >= PARTY_MAX) {
        send({ t: "pend", to: w.from.code, pid: w.pid, why: "A party está cheia." });
        break;
      }
      const next = joinParty(party, w.from);
      setParty(next);
      broadcastParty(next);
      break;
    }
    case "pleave":
      if (party && party.id === w.pid && party.leader === p.code) {
        const next = leaveParty(party, w.from.code)!;
        setParty(next.members.length > 1 ? next : null);
        broadcastParty(next);
      }
      break;
    case "pstate":
      // Se eu não estou mais na lista, fui removido.
      if (w.party.members.some((m) => m.code === p.code)) setParty(w.party);
      else if (party?.id === w.party.id) setParty(null, "Você saiu da party.");
      break;
    case "pend":
      if (!party || party.id === w.pid) setParty(null, w.why);
      break;
    case "pgo":
      if (party?.id === w.pid) goListeners.forEach((l) => l(w.go));
      break;
  }
}

/** Entra (ou reentra, se o código mudou) no canal de amigos. */
function connect() {
  const p = getAccount().profile;
  if (typeof window === "undefined" || p.code === "------") return;
  if (channel && channelCode === p.code) {
    void channel.track(info(p));
    return;
  }
  if (channel) void supabase.removeChannel(channel);
  channelCode = p.code;
  loadNotes();
  party = null;
  const ch = supabase.channel("aetheria-social", {
    config: { broadcast: { self: false, ack: false }, presence: { key: p.code } },
  });
  ch.on("presence", { event: "sync" }, () => readPresence(ch));
  ch.on("broadcast", { event: "w" }, ({ payload }) => onWire(payload as Wire));
  ch.subscribe((s) => {
    if (s === "SUBSCRIBED") void ch.track(info(getAccount().profile));
  });
  channel = ch;
  emit();
}

/** Party: quem sumiu da presença por um tempo sai (ou, se for o dono, a party acaba). */
function checkParty() {
  if (!party) return;
  const now = Date.now();
  const gone = (code: string) => code !== myCode() && now - (lastSeen.get(code) ?? now) > GONE_MS && !online[code];
  if (party.leader === myCode()) {
    const lost = party.members.filter((m) => gone(m.code));
    if (!lost.length) return;
    let next: Party = party;
    for (const m of lost) next = leaveParty(next, m.code)!;
    setParty(next.members.length > 1 ? next : null);
    broadcastParty(next);
  } else if (gone(party.leader)) setParty(null, "O dono da party saiu.");
}

let lastProfile: Profile | null = null;
/** Liga o canal e reenvia a presença quando o perfil muda. Chamar no cliente. */
export function startSocial(): () => void {
  connect();
  const tick = window.setInterval(() => {
    const p = getAccount().profile;
    if (p !== lastProfile) {
      lastProfile = p;
      connect();
    }
    checkParty();
  }, 1000);
  return () => window.clearInterval(tick);
}

export function setStatus(s: Status) {
  if (status === s) return;
  status = s;
  if (channel) void channel.track(info(getAccount().profile));
}

// ── Amizade ──────────────────────────────────────────────────────────────────
/** Manda pedido de amizade: só vira amigo quando o outro aceitar. Offline: chega quando ele ficar online. */
export function requestFriend(code: string) {
  const o = online[code];
  updateProfile((p) => addOutgoing(p, { code, nick: o?.nick ?? code, ...(o?.avatar ? { avatar: o.avatar } : {}) }));
  if (o) resent.add(code);
  send({ t: "freq", to: code, from: me() });
}
export function cancelRequest(code: string) {
  updateProfile((p) => removeOutgoing(p, code));
}
export function answerFriend(n: Extract<Note, { kind: "friend" }>, yes: boolean) {
  if (yes) updateProfile((p) => acceptFriend(p, n.from));
  send({ t: yes ? "fok" : "fno", to: n.from.code, from: me() });
  dismissNote(n.id);
}

// ── Convites ────────────────────────────────────────────────────────────────
export function sendInvite(code: string, room: string) {
  send({ t: "room", to: code, from: me(), room });
}

// ── Party ────────────────────────────────────────────────────────────────────
/** Convida para a party; sem party, cria uma com você de dono. */
export function inviteToParty(code: string): string | null {
  const mine = me();
  if (party && party.leader !== mine.code) return "Só o dono da party convida.";
  if (party && party.members.length >= PARTY_MAX) return "A party está cheia.";
  if (party?.members.some((m) => m.code === code)) return "Já está na party.";
  if (!party) setParty(newParty(mine));
  send({ t: "pinv", to: code, from: mine, pid: party!.id });
  return null;
}

/** Aceitou o convite: sai da party atual (se houver) e entra na do amigo (ele é o dono). */
export function acceptParty(n: Extract<Note, { kind: "party" }>) {
  leaveCurrentParty();
  send({ t: "pjoin", to: n.from.code, from: me(), pid: n.pid });
  dismissNote(n.id);
}

export function leaveCurrentParty() {
  if (!party) return;
  const mine = myCode();
  if (party.leader === mine) {
    for (const m of party.members) {
      if (m.code !== mine) send({ t: "pend", to: m.code, pid: party.id, why: "O dono desfez a party." });
    }
  } else {
    send({ t: "pleave", to: party.leader, from: me(), pid: party.id });
  }
  setParty(null);
}

export function kickFromParty(code: string) {
  if (!party || party.leader !== myCode()) return;
  const next = leaveParty(party, code)!;
  setParty(next.members.length > 1 ? next : null);
  broadcastParty(next, [code]);
}

/** Dono chama a party para um modo; devolve o que ele mesmo usa (grupo da fila). */
export function partyGo(mode: PartyMode, room?: string): PartyGo | null {
  if (!party || party.leader !== myCode() || party.members.length < 2) return null;
  const go: PartyGo = { mode, gid: `${party.id}-${noteId()}`, size: party.members.length, ...(room ? { room } : {}) };
  for (const m of party.members) if (m.code !== myCode()) send({ t: "pgo", to: m.code, pid: party.id, go });
  return go;
}

export function onPartyGo(cb: (g: PartyGo) => void): () => void {
  goListeners.add(cb);
  return () => void goListeners.delete(cb);
}

export const currentParty = () => party;

// ── Leitura pela interface ───────────────────────────────────────────────────
interface SocialSnapshot {
  online: Record<string, OnlineInfo>;
  notes: Note[];
  toast: Note | null;
  party: Party | null;
  partyMsg: string;
}
let snap: SocialSnapshot = { online, notes, toast, party, partyMsg };
const EMPTY: SocialSnapshot = { online: {}, notes: [], toast: null, party: null, partyMsg: "" };

export function useSocial(): SocialSnapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => {
      if (snap.online !== online || snap.notes !== notes || snap.toast !== toast || snap.party !== party || snap.partyMsg !== partyMsg)
        snap = { online, notes, toast, party, partyMsg };
      return snap;
    },
    () => EMPTY,
  );
}
