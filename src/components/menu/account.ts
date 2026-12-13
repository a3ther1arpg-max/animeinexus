// Conta do jogador: convidado (só neste navegador) ou Google (o perfil vai junto para a conta).
import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { OAUTH_RETURN_KEY } from "@/lib/oauthReturn";
import {
  HISTORY_MAX,
  codeFromUserId,
  newProfile,
  parseProfile,
  type Profile,
} from "@/game/profile";

export interface AccountState {
  kind: "guest" | "google";
  email?: string;
  profile: Profile;
}

const GUEST_KEY = "nexus:profile:guest";
const userKey = (id: string) => `nexus:profile:${id}`;
/** Até onde o perfil vai para a conta Google (os dados da conta viajam no token de login). */
const SYNC_HISTORY = 20;

let state: AccountState | null = null;
let userId: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function readLocal(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeLocal(key: string, p: Profile) {
  try {
    localStorage.setItem(key, JSON.stringify(p));
  } catch {
    /* sem espaço: segue só na memória */
  }
}

function guestProfile(): Profile {
  const fresh = newProfile();
  const p = parseProfile(readLocal(GUEST_KEY), fresh);
  if (p === fresh) writeLocal(GUEST_KEY, p);
  return p;
}

let syncTimer: number | undefined;
/** Manda o perfil para a conta Google (sem fotos dos amigos e com o histórico curto). */
function syncToGoogle(p: Profile) {
  window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    const nx = {
      ...p,
      friends: p.friends.map(({ code, nick }) => ({ code, nick })),
      outgoing: p.outgoing.map(({ code, nick }) => ({ code, nick })),
      history: p.history.slice(0, SYNC_HISTORY),
    };
    void supabase.auth.updateUser({ data: { nx } }).catch((e) => console.warn("[conta] sincronização falhou", e));
  }, 1500);
}

type GoogleUser = {
  id: string;
  email?: string | undefined;
  user_metadata?: Record<string, unknown> | undefined;
};

function enterGoogle(user: GoogleUser) {
  if (userId === user.id) return;
  userId = user.id;
  const meta = user.user_metadata ?? {};
  const guest = guestProfile();
  // Primeira vez nesta conta: leva o perfil de convidado (nick, foto, amigos, histórico).
  const base: Profile = {
    ...guest,
    nick: typeof meta["full_name"] === "string" ? meta["full_name"].split(" ")[0]! : guest.nick,
    ...(guest.avatar ? {} : typeof meta["avatar_url"] === "string" ? { avatar: meta["avatar_url"] } : {}),
  };
  const remote = parseProfile(meta["nx"], base);
  const local = readLocal(userKey(user.id));
  const profile = { ...parseProfile(local, remote), code: codeFromUserId(user.id) };
  // O que for mais completo ganha: a conta (outro aparelho) ou o que já estava aqui.
  if (remote.history.length > profile.history.length) profile.history = remote.history.slice(0, HISTORY_MAX);
  writeLocal(userKey(user.id), profile);
  state = { kind: "google", ...(user.email ? { email: user.email } : {}), profile };
  emit();
}

function enterGuest() {
  userId = null;
  state = { kind: "guest", profile: guestProfile() };
  emit();
}

let started = false;
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  state = { kind: "guest", profile: guestProfile() };
  void supabase.auth.getSession().then(({ data }) => {
    if (data.session?.user) enterGoogle(data.session.user);
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    // Fora do fluxo de eventos do Supabase (ele pede para não chamar a API aqui dentro).
    window.setTimeout(() => (session?.user ? enterGoogle(session.user) : userId && enterGuest()), 0);
  });
}

/** No servidor (e na hidratação) ainda não há perfil: um convidado neutro. */
const SERVER_STATE: AccountState = { kind: "guest", profile: { code: "------", nick: "Jogador", friends: [], outgoing: [], history: [] } };

export function getAccount(): AccountState {
  start();
  return state ?? SERVER_STATE;
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (l) => {
      start();
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getAccount,
    () => SERVER_STATE,
  );
}

/** Muda o perfil (nick, foto, amigos, histórico) e salva. */
export function updateProfile(fn: (p: Profile) => Profile) {
  const cur = getAccount();
  const profile = fn(cur.profile);
  if (profile === cur.profile) return;
  state = { ...cur, profile };
  writeLocal(cur.kind === "google" && userId ? userKey(userId) : GUEST_KEY, profile);
  if (cur.kind === "google") syncToGoogle(profile);
  emit();
}

export const myNick = () => getAccount().profile.nick;

export async function signInWithGoogle(): Promise<string | null> {
  try {
    try {
      sessionStorage.setItem(OAUTH_RETURN_KEY, "1");
    } catch {
      /* sem sessionStorage: a página inicial ainda repassa pelos parâmetros da volta */
    }
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) return result.error.message;
    // A sessão é entregue pelo helper e observada pelo listener já existente.
    // No fluxo de página inteira, aguarde o retorno sem simular uma sessão.
    if (result.redirected) return null;
    return null;
  } catch {
    return "Não foi possível abrir o login. Tente novamente.";
  }
}

export async function signOut() {
  await supabase.auth.signOut();
  enterGuest();
}

/** Reduz a foto escolhida para 96×96 (corte central) e devolve um jpeg pequeno. */
export function shrinkAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const S = 96;
      const c = document.createElement("canvas");
      c.width = c.height = S;
      const side = Math.min(img.width, img.height);
      c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Imagem inválida"));
    };
    img.src = url;
  });
}
