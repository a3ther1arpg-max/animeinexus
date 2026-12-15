import { supabase } from "@/integrations/supabase/client";
import type { RosterEntry, RoomState, WheelSlice } from "./lobby";
import { PLAYERS_FOR, decideMatch, queueLeader, queueOrder } from "./lobby";

export type CharacterId =
  | "goku"
  | "naruto"
  | "luffy"
  | "frieren"
  | "jotaro"
  | "itadori"
  | "sung"
  | "tanjiro"
  | "ichigo";

/**
 * Mensagens da sala. Na luta, `id` diz de qual lutador é (o anfitrião fala pelos bots) e `to`
 * para quem vai; quem recebe ignora o que não é para ele.
 */
export type NetMsg =
  // ── Luta ──
  | {
      t: "s";
      id?: string;
      x: number;
      y: number;
      tex: string;
      fr: number | string;
      flip: boolean;
      ox: number;
      oy: number;
      scale: number;
      hp: number;
      hm?: number;
      en: number;
      /** Energia máxima (ausente = 100; o Sung tem 130). */
      em?: number;
      form: string;
      /** Escudo levantado (0–1 = quanto resta); ausente = sem defesa. */
      gd?: number;
      /** Esquivando (intangível) neste instante. */
      dg?: 1;
    }
  | { t: "grab"; to: string; x: number; y: number }
  | { t: "release"; to: string; damage: number; dir: number }
  /** Golpe em alguém (ou, com `sh`, numa sombra do Sung de `to`). */
  | { t: "hit"; to: string; dmg: number; dir: number; knockback?: number; sh?: string }
  /**
   * Sombras do Sung de `id` (ausente = quem mandou): [id da sombra, tipo, x, y, textura, quadro,
   * virada, vida]. Lista vazia = todas sumiram.
   */
  | { t: "sh"; id?: string; l: [string, string, number, number, string, number | string, 0 | 1, number][] }
  | { t: "ball"; id?: string; x: number; y: number; dir: number; size: number; form: string }
  | { t: "death"; id: string; deaths: number }
  /** Star Platinum: The World — todo mundo menos quem lançou para por `ms`. */
  | { t: "freeze"; ms: number; id?: string }
  /** Expansão de Domínio do Sukuna: os lutadores em `to` são puxados para dentro por `ms`. */
  | { t: "domain"; ms: number; to: string[] }
  /** O Sukuna caiu: o domínio fecha antes da hora. */
  | { t: "domain-end" }
  // ── Antes da luta ──
  /** Fila: o líder fechou a partida com estes jogadores (o resto vira bot). */
  | { t: "match"; code: string; ids: string[]; bots: number }
  /** Sala personalizada: estado completo, sempre enviado pelo anfitrião. */
  | { t: "room"; state: RoomState }
  | { t: "full"; to: string }
  | { t: "ready"; on: boolean }
  | { t: "pick"; ch: CharacterId }
  | { t: "vote"; map: string }
  /** Começa: lista de lutadores, mapa sorteado e a roleta para todos verem igual. */
  | { t: "start"; roster: RosterEntry[]; map: string; wheel?: WheelSlice[]; slice?: number };

/** Quem está conectado na sala (presença). */
export interface Peer {
  id: string;
  name: string;
  joined: number;
  ch?: CharacterId;
  /** Na fila: party (id e tamanho), para entrar todo mundo junto. */
  grp?: string;
  gsz?: number;
}

/** Sala na nuvem (websocket do Supabase): mensagens para todos + quem está presente. */
export interface PartyLink {
  me: string;
  code: string;
  send(msg: NetMsg): void;
  onMessage(cb: (msg: NetMsg, from: string) => void): () => void;
  peers(): Peer[];
  onPeers(cb: (peers: Peer[]) => void): () => void;
  /** Atualiza o que os outros veem de mim (nome, personagem). */
  track(meta: Partial<Omit<Peer, "id">>): void;
  close(): void;
}

/** Partida pronta para começar (vai para o jogo). */
export interface PartyGame {
  link: PartyLink;
  roster: RosterEntry[];
}

export function makeRoomCode(): string {
  return Math.random().toString(36).slice(2, 7).toUpperCase();
}
const newId = () => Math.random().toString(36).slice(2, 10);

type Wire = { from: string; msg: NetMsg };

/** Entra num canal (sala, fila ou partida). Resolve quando já está presente para os outros. */
export function joinParty(
  channel: string,
  meta: { name: string; ch?: CharacterId; grp?: string; gsz?: number },
  code = channel,
  id?: string,
): Promise<PartyLink> {
  /** Na partida, cada um reusa o id da fila (é o que a lista de lutadores conhece). */
  const me = id ?? newId();
  const ch = supabase.channel("aetheria-" + channel, {
    config: { broadcast: { self: false, ack: false }, presence: { key: me } },
  });
  let mine: Peer = {
    id: me,
    name: meta.name,
    joined: Date.now(),
    ...(meta.ch ? { ch: meta.ch } : {}),
    ...(meta.grp ? { grp: meta.grp, gsz: meta.gsz ?? 1 } : {}),
  };
  let list: Peer[] = [mine];
  let closed = false;
  const listeners = new Set<(m: NetMsg, from: string) => void>();
  const peerListeners = new Set<(p: Peer[]) => void>();
  const readPeers = () => {
    const state = ch.presenceState() as Record<string, Array<Partial<Peer>>>;
    const found: Peer[] = Object.entries(state).flatMap(([key, metas]) => {
      const m = metas[0];
      return m
        ? [
            {
              id: key,
              name: m.name ?? "Jogador",
              joined: m.joined ?? 0,
              ...(m.ch ? { ch: m.ch } : {}),
              ...(m.grp ? { grp: m.grp, gsz: m.gsz ?? 1 } : {}),
            },
          ]
        : [];
    });
    if (!found.some((p) => p.id === me)) found.push(mine);
    list = found.sort((a, b) => a.joined - b.joined || (a.id < b.id ? -1 : 1));
    peerListeners.forEach((cb) => cb(list));
  };
  const close = () => {
    if (closed) return;
    closed = true;
    listeners.clear();
    peerListeners.clear();
    void ch.untrack().catch(() => {});
    void supabase.removeChannel(ch);
  };
  return new Promise<PartyLink>((resolve, reject) => {
    const timer = setTimeout(() => {
      close();
      reject(new Error("Falha de conexão"));
    }, 12000);
    ch.on("broadcast", { event: "m" }, ({ payload }) => {
      const w = payload as Wire;
      if (closed || w.from === me) return;
      listeners.forEach((l) => l(w.msg, w.from));
    });
    ch.on("presence", { event: "sync" }, () => !closed && readPeers());
    ch.subscribe((status) => {
      if (closed) return;
      if (status === "SUBSCRIBED") {
        void ch.track(mine).then(() => {
          clearTimeout(timer);
          if (closed) return;
          resolve({
            me,
            code,
            send: (msg) => {
              if (!closed)
                void ch.send({
                  type: "broadcast",
                  event: "m",
                  payload: { from: me, msg } satisfies Wire,
                });
            },
            onMessage: (cb) => {
              listeners.add(cb);
              return () => void listeners.delete(cb);
            },
            peers: () => list,
            onPeers: (cb) => {
              peerListeners.add(cb);
              return () => void peerListeners.delete(cb);
            },
            track: (m) => {
              mine = { ...mine, ...m };
              if (!closed) void ch.track(mine);
            },
            close,
          });
        });
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        close();
        reject(new Error("Falha de conexão"));
      }
    });
  });
}

export interface QueueStatus {
  waiting: number;
  need: number;
  /** Segundos até completar com bots (só o primeiro da fila conta); -1 = sem bots (1v1). */
  botsIn: number;
}

/**
 * Fila aleatória (1v1 ou 4 jogadores): quem chegou primeiro é o líder e fecha a partida quando
 * junta gente suficiente — ou, passados 15 s, com quem tiver (o resto vira bot).
 */
export function findMatch(
  mode: "duel" | "ffa",
  meta: { name: string; ch: CharacterId; grp?: string; gsz?: number },
  onStatus: (s: QueueStatus) => void,
): {
  result: Promise<{ code: string; ids: string[]; bots: number; me: string }>;
  cancel: () => void;
} {
  const need = PLAYERS_FOR[mode];
  let link: PartyLink | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;
  let cancelled = false;
  let done = false;
  const stop = () => {
    clearInterval(tick);
    link?.close();
  };
  const result = new Promise<{ code: string; ids: string[]; bots: number; me: string }>(
    (resolve, reject) => {
      const finish = (code: string, ids: string[], bots: number) => {
        if (done || !link) return;
        done = true;
        const me = link.me;
        clearInterval(tick);
        // Sai da fila um pouco depois: dá tempo de o aviso de partida chegar a todos.
        setTimeout(() => link?.close(), 1500);
        resolve({ code, ids, bots, me });
      };
      joinParty("mm-" + mode, meta)
        .then((l) => {
          if (cancelled) {
            l.close();
            return;
          }
          link = l;
          const since = Date.now();
          l.onMessage((m) => {
            if (m.t === "match" && m.ids.includes(l.me)) finish(m.code, m.ids, m.bots);
          });
          const check = () => {
            if (done) return;
            const peers = l.peers();
            const order = queueOrder(peers);
            const leader = queueLeader(peers);
            const mine = peers.find((p) => p.id === l.me);
            onStatus({
              waiting: Math.min(peers.length, need),
              need,
              botsIn:
                mode === "duel"
                  ? -1
                  : leader && mine
                    ? Math.max(0, Math.ceil((leader.joined + 15000 - Date.now()) / 1000))
                    : 15,
            });
            // Só o líder decide, e só depois de a presença assentar (evita dois líderes no começo).
            if (leader?.id !== l.me || Date.now() - since < 1500) return;
            const d = decideMatch(order, need, Date.now(), mode === "ffa");
            if (!d) return;
            const code = makeRoomCode();
            const msg: NetMsg = { t: "match", code, ids: d.ids, bots: d.bots };
            l.send(msg);
            setTimeout(() => l.send(msg), 300);
            setTimeout(() => l.send(msg), 900);
            finish(code, d.ids, d.bots);
          };
          l.onPeers(check);
          tick = setInterval(check, 400);
          check();
        })
        .catch(reject);
    },
  );
  return {
    result,
    cancel: () => {
      cancelled = true;
      stop();
    },
  };
}
