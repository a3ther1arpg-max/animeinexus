// Amigos online: um canal de presença do Supabase onde cada jogador aparece pelo código de amigo.
// Também leva pedidos de amizade e convites para sala personalizada.
import { useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { addFriend, statsOf, type Friend, type Profile, type Stats } from "@/game/profile";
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

export interface Invite {
  from: Friend;
  room: string;
  at: number;
}

type Wire =
  | { t: "friend"; to: string; from: Friend }
  | { t: "invite"; to: string; from: Friend; room: string };

let channel: RealtimeChannel | null = null;
let channelCode = "";
let status: Status = "menu";
let online: Record<string, OnlineInfo> = {};
let invite: Invite | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const me = (p: Profile): Friend => ({ code: p.code, nick: p.nick, ...(p.avatar ? { avatar: p.avatar } : {}) });

function info(p: Profile): OnlineInfo {
  return { ...me(p), status, stats: statsOf(p.history) };
}

function readPresence(ch: RealtimeChannel) {
  const state = ch.presenceState() as Record<string, Array<Partial<OnlineInfo>>>;
  const next: Record<string, OnlineInfo> = {};
  for (const [code, metas] of Object.entries(state)) {
    const m = metas[0];
    if (m && typeof m.nick === "string" && m.stats) next[code] = { ...(m as OnlineInfo), code };
  }
  online = next;
  // Amigo que mudou de nick ou de foto: atualiza a lista.
  updateProfile((p) => {
    let out = p;
    for (const f of p.friends) {
      const o = next[f.code];
      if (o && (o.nick !== f.nick || o.avatar !== f.avatar)) {
        out = addFriend(out, { code: f.code, nick: o.nick, ...(o.avatar ? { avatar: o.avatar } : {}) });
      }
    }
    return out;
  });
  emit();
}

function onWire(w: Wire) {
  const p = getAccount().profile;
  if (w.to !== p.code) return;
  if (w.t === "friend") updateProfile((x) => addFriend(x, w.from));
  else {
    invite = { from: w.from, room: w.room, at: Date.now() };
    emit();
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
  const ch = supabase.channel("aetheria-social", {
    config: { broadcast: { self: false, ack: false }, presence: { key: p.code } },
  });
  ch.on("presence", { event: "sync" }, () => readPresence(ch));
  ch.on("broadcast", { event: "w" }, ({ payload }) => onWire(payload as Wire));
  ch.subscribe((s) => {
    if (s === "SUBSCRIBED") void ch.track(info(getAccount().profile));
  });
  channel = ch;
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
  }, 1000);
  return () => window.clearInterval(tick);
}

export function setStatus(s: Status) {
  if (status === s) return;
  status = s;
  if (channel) void channel.track(info(getAccount().profile));
}

function send(w: Wire) {
  void channel?.send({ type: "broadcast", event: "w", payload: w });
}

/** Adiciona pelo código e avisa o outro (se ele estiver online, ele também me adiciona). */
export function requestFriend(code: string) {
  const o = online[code];
  updateProfile((p) => addFriend(p, { code, nick: o?.nick ?? code, ...(o?.avatar ? { avatar: o.avatar } : {}) }));
  send({ t: "friend", to: code, from: me(getAccount().profile) });
}

export function sendInvite(code: string, room: string) {
  send({ t: "invite", to: code, from: me(getAccount().profile), room });
}

export function clearInvite() {
  invite = null;
  emit();
}

interface SocialSnapshot {
  online: Record<string, OnlineInfo>;
  invite: Invite | null;
}
let snap: SocialSnapshot = { online, invite };
const EMPTY: SocialSnapshot = { online: {}, invite: null };

export function useSocial(): SocialSnapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => {
      if (snap.online !== online || snap.invite !== invite) snap = { online, invite };
      return snap;
    },
    () => EMPTY,
  );
}
