import { useEffect, useRef, useState } from "react";
import { SCREEN_IMAGES } from "@/game/fighterAssets";
import type { CharacterId, NetMsg, PartyGame, PartyLink, Peer, QueueStatus } from "@/game/net";
import {
  MAX_PLAYERS,
  PLAYERS_FOR,
  RANDOM_MAP,
  allPicked,
  botId,
  canStart,
  cycleSlot,
  newRoom,
  randomCharacter,
  randomMapId,
  removePlayer,
  roomPlayers,
  roomRoster,
  seatPlayer,
  spinWheel,
  voteWheel,
  type RoomState,
  type RosterEntry,
  type WheelSlice,
} from "@/game/lobby";
import { NAMES } from "@/game/selection";
import { myNick } from "@/components/menu/account";
import { RoomInvite } from "@/components/menu/Friends";
import { MODE_CAPACITY } from "@/game/party";
import { CharacterPicker, Stage } from "./CharacterPicker";
import { MapPicker } from "./MapPicker";
import { MapRoulette } from "./MapRoulette";

/** Partida que vai começar: sala, lutadores e o mapa sorteado. */
export interface Started {
  party: PartyGame;
  map: string;
  ch: CharacterId;
}
type StartMsg = Extract<NetMsg, { t: "start" }>;

const playerName = () => myNick();
const net = () => import("@/game/net");

/** Cria (hosting) ou entra numa sala personalizada pelo código. */
export async function openRoom(hosting: boolean, code = ""): Promise<RoomSession> {
  const n = await net();
  const c = hosting ? n.makeRoomCode() : code.trim().toUpperCase();
  const link = await n.joinParty("room-" + c, { name: playerName() }, c);
  return { link, host: hosting, code: c };
}

/** Fundos: "Jogar" (fila 1v1 / 4 jogadores) e "Sala personalizada". */
export const JOGAR_BG = "/menu/jogar.webp";
export const SALA_BG = "/menu/sala.webp";

function Backdrop({ children, bg = SCREEN_IMAGES.arena }: { children: React.ReactNode; bg?: string }) {
  return (
    <Stage>
      <img
        src={bg}
        alt=""
        className="absolute inset-0 h-full w-full object-cover brightness-[0.5]"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-[3%] px-4 text-center">
        {children}
      </div>
    </Stage>
  );
}
const Title = ({ children }: { children: React.ReactNode }) => (
  <h2 className="font-game text-[5vmin] text-game-gold drop-shadow-[0_3px_0_oklch(0.3_0.1_30)]">
    {children}
  </h2>
);
const Info = ({ children }: { children: React.ReactNode }) => (
  <p className="min-h-6 font-game text-[2.6vmin] text-background">{children}</p>
);

/** Jogar: 1v1 aleatório ou 4 jogadores aleatório (a sala personalizada fica no menu). */
export function OnlineMenu({
  onPick,
  onBack,
  partySize = 1,
}: {
  onPick: (m: "duel" | "ffa") => void;
  onBack: () => void;
  /** Tamanho da party: modo que não cabe todo mundo fica bloqueado. */
  partySize?: number;
}) {
  const full = (m: "duel" | "ffa") => partySize > MODE_CAPACITY[m];
  return (
    <Backdrop bg={JOGAR_BG}>
      <Title>JOGAR ONLINE</Title>
      {partySize > 1 && <Info>Party de {partySize}: todos entram juntos</Info>}
      <button className="game-btn w-[46%] disabled:cursor-not-allowed disabled:opacity-45" disabled={full("duel")} onClick={() => onPick("duel")}>
        1v1 ONLINE
      </button>
      <p className="-mt-[2%] font-game text-[2vmin] text-background/80">
        {full("duel") ? `party de ${partySize} não cabe no 1v1` : "fila aleatória · cada um vota no mapa · roleta"}
      </p>
      <button className="game-btn w-[46%] disabled:cursor-not-allowed disabled:opacity-45" disabled={full("ffa")} onClick={() => onPick("ffa")}>
        1v1v1v1 ONLINE
      </button>
      <p className="-mt-[2%] font-game text-[2vmin] text-background/80">
        4 jogadores aleatórios · mapa aleatório · sobra 1
      </p>
      <button className="game-btn-sm" onClick={onBack}>
        ← Menu
      </button>
    </Backdrop>
  );
}

/** Anfitrião manda o começo algumas vezes (quem acabou de entrar não perde). */
function broadcastStart(link: PartyLink, msg: StartMsg) {
  link.send(msg);
  setTimeout(() => link.send(msg), 400);
  setTimeout(() => link.send(msg), 1000);
}

// ── Fila aleatória ───────────────────────────────────────────────────────────

/**
 * 1v1 / 4 jogadores: espera na fila (15 s sem gente = bots), entra na partida; no 1v1 cada um vota
 * num mapa e a roleta decide; no de 4 o mapa é aleatório.
 */
export function Queue({
  mode,
  ch,
  group,
  onStart,
  onBack,
}: {
  mode: "duel" | "ffa";
  ch: CharacterId;
  /** Party: todos com o mesmo grupo caem na mesma partida. */
  group?: { id: string; size: number } | undefined;
  onStart: (s: Started) => void;
  onBack: () => void;
}) {
  const need = PLAYERS_FOR[mode];
  const [status, setStatus] = useState<QueueStatus>({ waiting: 1, need, botsIn: 15 });
  const [phase, setPhase] = useState<"search" | "join" | "vote" | "wait" | "spin" | "error">(
    "search",
  );
  const [error, setError] = useState("");
  const [start, setStart] = useState<StartMsg | null>(null);
  const linkRef = useRef<PartyLink | null>(null);
  const voteRef = useRef<string | null>(null);
  const handed = useRef(false);

  useEffect(() => {
    let alive = true;
    let cancelQueue = () => {};
    const timers: ReturnType<typeof setTimeout>[] = [];
    const name = playerName();
    // Começa um tique depois: a montagem dupla do React (modo estrito) não abre dois canais iguais.
    const boot = setTimeout(
      () =>
        void (async () => {
          try {
            const n = await net();
            const q = n.findMatch(mode, { name, ch, ...(group ? { grp: group.id, gsz: group.size } : {}) }, (s) => alive && setStatus(s));
            cancelQueue = q.cancel;
            const match = await q.result;
            if (!alive) return;
            setPhase("join");
            const link = await n.joinParty(
              "match-" + match.code,
              { name, ch },
              match.code,
              match.me,
            );
            if (!alive) {
              link.close();
              return;
            }
            linkRef.current = link;
            const isHost = match.ids[0] === link.me;
            const onStartMsg = (m: StartMsg) => {
              if (!alive || handed.current) return;
              setStart((cur) => cur ?? m);
              setPhase("spin");
            };
            link.onMessage((m) => {
              if (m.t === "start") onStartMsg(m);
            });
            if (mode === "duel") setPhase("vote");
            else setPhase("wait");
            // Votos chegam a quem já está ouvindo: repete até começar.
            const resend = setInterval(
              () => voteRef.current && link.send({ t: "vote", map: voteRef.current }),
              1500,
            );
            timers.push(resend as unknown as ReturnType<typeof setTimeout>);
            if (!isHost) {
              timers.push(
                setTimeout(
                  () =>
                    alive &&
                    !handed.current &&
                    (setError("O anfitrião da partida sumiu. Tente de novo."), setPhase("error")),
                  45000,
                ),
              );
              return;
            }
            // ── Anfitrião: espera todos chegarem (ou 6 s), monta a lista e decide o mapa.
            const votes = new Map<string, string>();
            link.onMessage((m, from) => {
              if (m.t === "vote") votes.set(from, m.map);
            });
            const t0 = Date.now();
            await new Promise<void>((res) => {
              const check = () => {
                const here = new Set(link.peers().map((p) => p.id));
                if (match.ids.every((id) => here.has(id)) || Date.now() - t0 > 6000) res();
                else timers.push(setTimeout(check, 250));
              };
              check();
            });
            if (!alive) return;
            const peers = new Map<string, Peer>(link.peers().map((p) => [p.id, p]));
            const humans = match.ids.filter((id) => peers.has(id));
            const roster: RosterEntry[] = humans.map((id) => ({
              id,
              ch: peers.get(id)?.ch ?? randomCharacter(),
              bot: false,
              name: peers.get(id)?.name ?? "Jogador",
            }));
            for (let i = roster.length, b = 1; i < need; i++, b++)
              roster.push({ id: botId(i), ch: randomCharacter(), bot: true, name: `BOT ${b}` });
            let msg: StartMsg;
            if (mode === "ffa") {
              msg = {
                t: "start",
                roster,
                map: randomMapId(),
                wheel: [{ map: RANDOM_MAP, weight: 1 }],
                slice: 0,
              };
            } else {
              const deadline = Date.now() + 25000;
              await new Promise<void>((res) => {
                const check = () => {
                  if (voteRef.current) votes.set(link.me, voteRef.current);
                  const here = new Set(link.peers().map((p) => p.id));
                  const pending = humans.filter((id) => here.has(id) && !votes.has(id));
                  if (!pending.length || Date.now() > deadline) res();
                  else timers.push(setTimeout(check, 250));
                };
                check();
              });
              if (!alive) return;
              const wheel = voteWheel(humans.map((id) => votes.get(id) ?? RANDOM_MAP));
              const spin = spinWheel(wheel);
              msg = { t: "start", roster, map: spin.map, wheel, slice: spin.slice };
            }
            broadcastStart(link, msg);
            onStartMsg(msg);
          } catch (e) {
            console.warn("[online] fila falhou", e);
            if (alive) {
              setError("Não deu para conectar. Verifique a internet e tente de novo.");
              setPhase("error");
            }
          }
        })(),
      0,
    );
    timers.push(boot);
    return () => {
      alive = false;
      cancelQueue();
      timers.forEach(clearTimeout);
      if (!handed.current) linkRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "spin" && start && linkRef.current) {
    const link = linkRef.current;
    return (
      <MapRoulette
        wheel={start.wheel ?? [{ map: start.map, weight: 1 }]}
        slice={start.slice ?? 0}
        map={start.map}
        onDone={() => {
          handed.current = true;
          onStart({ party: { link, roster: start.roster }, map: start.map, ch });
        }}
      />
    );
  }
  if (phase === "vote") {
    return (
      <MapPicker
        random
        action="VOTAR"
        note="cada um vota · a roleta decide"
        onBack={onBack}
        onPick={(map) => {
          voteRef.current = map;
          linkRef.current?.send({ t: "vote", map });
          setPhase("wait");
        }}
      />
    );
  }
  return (
    <Backdrop bg={JOGAR_BG}>
      <Title>{mode === "duel" ? "1v1 ONLINE" : "1v1v1v1 ONLINE"}</Title>
      {phase === "search" && (
        <>
          <div className="flex gap-[2vmin]">
            {Array.from({ length: need }, (_, i) => (
              <div
                key={i}
                className={`flex h-[12vmin] w-[12vmin] items-center justify-center rounded-lg border-[3px] font-game text-[5vmin] ${
                  i < status.waiting
                    ? "border-game-gold bg-game-gold/20 text-game-gold"
                    : "animate-pulse border-background/30 text-background/30"
                }`}
              >
                {i < status.waiting ? "✓" : "?"}
              </div>
            ))}
          </div>
          <Info>
            Procurando jogadores… {status.waiting}/{need}
          </Info>
          <Info>
            {status.botsIn < 0
              ? "Esperando um adversário…"
              : status.botsIn > 0
                ? `Bots completam as vagas em ${status.botsIn}s`
                : "Completando com bots…"}
          </Info>
          <p className="font-game text-[2.2vmin] text-game-gold">Você: {NAMES[ch]}</p>
        </>
      )}
      {phase === "join" && <Info>Partida encontrada! Entrando…</Info>}
      {phase === "wait" && (
        <Info>
          {mode === "duel" ? "Voto enviado. Esperando o outro jogador…" : "Sorteando o mapa…"}
        </Info>
      )}
      {phase === "error" && <Info>{error}</Info>}
      <button className="game-btn-sm" onClick={onBack}>
        Cancelar
      </button>
    </Backdrop>
  );
}

// ── Sala personalizada ───────────────────────────────────────────────────────

/** Sala aberta: continua viva entre partidas (volta para a sala ao terminar). */
export interface RoomSession {
  link: PartyLink;
  host: boolean;
  code: string;
}

/**
 * Sala com código (estilo Brawlhalla): à esquerda as 4 vagas — o anfitrião clica para alternar
 * aberta → bot → fechada. Todos dão PRONTO → escolhem personagem (bots aleatórios) → votam no mapa
 * → roleta → luta.
 */
export function CustomRoom({
  session,
  onSession,
  onStart,
  onBack,
}: {
  session: RoomSession | null;
  onSession: (s: RoomSession) => void;
  onStart: (s: Started) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!session) {
    const open = async (hosting: boolean) => {
      if (busy || (!hosting && code.trim().length < 5)) return;
      setBusy(true);
      setError("");
      try {
        onSession(await openRoom(hosting, code));
      } catch (e) {
        console.warn("[online] sala falhou", e);
        setError("Não deu para conectar. Tente de novo.");
      } finally {
        setBusy(false);
      }
    };
    return (
      <Backdrop bg={SALA_BG}>
        <Title>SALA PERSONALIZADA</Title>
        <button className="game-btn" disabled={busy} onClick={() => void open(true)}>
          CRIAR SALA
        </button>
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="CÓDIGO"
            maxLength={5}
            className="w-36 rounded-md border-2 border-game-gold bg-background px-3 py-2 text-center font-game text-xl text-foreground"
          />
          <button className="game-btn-sm" disabled={busy} onClick={() => void open(false)}>
            ENTRAR
          </button>
        </div>
        <Info>{busy ? "Conectando…" : error}</Info>
        <button className="game-btn-sm" onClick={onBack}>
          ← Voltar
        </button>
      </Backdrop>
    );
  }
  return <RoomLobby key={session.code} session={session} onStart={onStart} onBack={onBack} />;
}

function RoomLobby({
  session,
  onStart,
  onBack,
}: {
  session: RoomSession;
  onStart: (s: Started) => void;
  onBack: () => void;
}) {
  const { link, host } = session;
  const me = link.me;
  const [room, setRoom] = useState<RoomState | null>(() =>
    host ? newRoom(me, myPeerName(link)) : null,
  );
  const roomRef = useRef(room);
  const [start, setStart] = useState<StartMsg | null>(null);
  const [error, setError] = useState("");
  const [myPick, setMyPick] = useState<CharacterId | null>(null);
  /** Lista de amigos para convidar aberta. */
  const [inviting, setInviting] = useState(false);
  const handed = useRef(false);
  /** Anfitrião: aplica as próprias ações no estado da sala (mesmo caminho das mensagens). */
  const applyRef = useRef<((m: NetMsg) => void) | null>(null);

  useEffect(() => {
    let alive = true;
    const offs: (() => void)[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const show = (s: RoomState) => {
      roomRef.current = s;
      setRoom(s);
    };
    if (host) {
      // ── Anfitrião: dono do estado da sala.
      const publish = (s: RoomState) => {
        show(s);
        link.send({ t: "room", state: s });
      };
      const advance = (s: RoomState): RoomState => {
        if (s.phase === "room" && canStart(s))
          return { ...s, phase: "chars", picks: {}, votes: {} };
        if (s.phase === "chars" && allPicked(s, s.picks)) return { ...s, phase: "maps", votes: {} };
        if (s.phase === "maps" && allPicked(s, s.votes)) {
          const roster = roomRoster(s);
          const wheel = voteWheel(roomPlayers(s).map((p) => s.votes[p.id!] ?? RANDOM_MAP));
          const spin = spinWheel(wheel);
          const msg: StartMsg = { t: "start", roster, map: spin.map, wheel, slice: spin.slice };
          broadcastStart(link, msg);
          setStart(msg);
          return { ...s, phase: "spin" };
        }
        return s;
      };
      const apply = (m: NetMsg, from: string) => {
        let s = roomRef.current;
        if (!s) return;
        if (m.t === "ready" && s.phase === "room")
          s = { ...s, ready: { ...s.ready, [from]: m.on } };
        else if (m.t === "pick" && s.phase === "chars")
          s = { ...s, picks: { ...s.picks, [from]: m.ch } };
        else if (m.t === "vote" && s.phase === "maps")
          s = { ...s, votes: { ...s.votes, [from]: m.map } };
        else return;
        publish(advance(s));
      };
      const seat = (peers: Peer[]) => {
        let s = roomRef.current;
        if (!s) return;
        const here = new Set(peers.map((p) => p.id));
        for (const slot of s.slots)
          if (slot.kind === "player" && slot.id && slot.id !== me && !here.has(slot.id))
            s = removePlayer(s, slot.id);
        for (const p of peers) {
          if (p.id === me || s.slots.some((x) => x.id === p.id)) continue;
          const next = seatPlayer(s, p.id, p.name);
          if (next) s = next;
          else link.send({ t: "full", to: p.id });
        }
        publish(advance(s));
      };
      // Voltando de uma partida: sala zerada (mesmas vagas).
      const base = roomRef.current!;
      publish({ ...base, phase: "room", ready: {}, picks: {}, votes: {} });
      offs.push(link.onMessage(apply));
      offs.push(link.onPeers(seat));
      seat(link.peers());
      const beat = setInterval(
        () => roomRef.current && link.send({ t: "room", state: roomRef.current }),
        1000,
      );
      offs.push(() => clearInterval(beat));
      // Ações do próprio anfitrião passam pelo mesmo caminho.
      applyRef.current = (m) => apply(m, me);
    } else {
      // ── Convidado: segue o estado do anfitrião.
      let hostId: string | undefined;
      offs.push(
        link.onMessage((m, from) => {
          if (m.t === "room") {
            hostId = from;
            show(m.state);
            if (m.state.phase === "room") setMyPick(null);
          } else if (m.t === "full" && m.to === me) setError("Sala cheia.");
          else if (m.t === "start") setStart((cur) => cur ?? m);
        }),
      );
      offs.push(
        link.onPeers((peers) => {
          if (hostId && !peers.some((p) => p.id === hostId) && !handed.current)
            setError("O anfitrião fechou a sala.");
        }),
      );
      timers.push(
        setTimeout(() => alive && !roomRef.current && setError("Sala não encontrada."), 7000),
      );
    }
    return () => {
      alive = false;
      offs.forEach((off) => off());
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = (m: NetMsg) => {
    if (host && applyRef.current) applyRef.current(m);
    else link.send(m);
  };
  const leave = () => {
    link.close();
    onBack();
  };

  if (error)
    return (
      <Backdrop bg={SALA_BG}>
        <Title>SALA {session.code}</Title>
        <Info>{error}</Info>
        <button className="game-btn-sm" onClick={leave}>
          ← Voltar
        </button>
      </Backdrop>
    );
  if (start && (room?.phase === "spin" || !host)) {
    const ch = start.roster.find((r) => r.id === me)?.ch ?? myPick ?? "goku";
    return (
      <MapRoulette
        wheel={start.wheel ?? [{ map: start.map, weight: 1 }]}
        slice={start.slice ?? 0}
        map={start.map}
        onDone={() => {
          handed.current = true;
          onStart({ party: { link, roster: start.roster }, map: start.map, ch });
        }}
      />
    );
  }
  if (!room)
    return (
      <Backdrop bg={SALA_BG}>
        <Title>SALA {session.code}</Title>
        <Info>Entrando na sala…</Info>
        <button className="game-btn-sm" onClick={leave}>
          ← Voltar
        </button>
      </Backdrop>
    );
  const players = roomPlayers(room);
  if (room.phase === "chars") {
    if (!room.picks[me])
      return (
        <CharacterPicker
          title="Escolha seu personagem"
          onPick={(c) => {
            setMyPick(c);
            send({ t: "pick", ch: c });
          }}
        />
      );
    return (
      <Waiting
        code={session.code}
        text={`Esperando os outros escolherem (${Object.keys(room.picks).length}/${players.length})`}
        onLeave={leave}
      />
    );
  }
  if (room.phase === "maps") {
    if (!room.votes[me])
      return (
        <MapPicker
          random
          action="VOTAR"
          note="cada um vota · a roleta decide"
          onBack={leave}
          onPick={(map) => send({ t: "vote", map })}
        />
      );
    return (
      <Waiting
        code={session.code}
        text={`Esperando os votos (${Object.keys(room.votes).length}/${players.length})`}
        onLeave={leave}
      />
    );
  }
  if (room.phase === "spin")
    return <Waiting code={session.code} text="Girando a roleta…" onLeave={leave} />;

  const ready = !!room.ready[me];
  const fighters = players.length + room.slots.filter((x) => x.kind === "bot").length;
  return (
    <Stage>
      <img
        src={SALA_BG}
        alt=""
        className="absolute inset-0 h-full w-full object-cover brightness-[0.45]"
      />
      <div className="absolute inset-0 flex gap-[3%] p-[4%]">
        <div className="flex w-[42%] flex-col gap-[2.2%]">
          <p className="font-game text-[2.6vmin] text-game-gold">
            LUTADORES {fighters}/{MAX_PLAYERS}
          </p>
          {room.slots.map((slot, i) => {
            const isMe = slot.id === me;
            const label =
              slot.kind === "player"
                ? `${slot.name ?? "Jogador"}${i === 0 ? " (anfitrião)" : ""}${isMe ? " — você" : ""}`
                : slot.kind === "bot"
                  ? "BOT (IA)"
                  : slot.kind === "open"
                    ? "Vaga aberta"
                    : "Vaga fechada";
            const clickable = host && slot.kind !== "player";
            return (
              <button
                key={i}
                disabled={!clickable}
                onClick={() => {
                  const s = roomRef.current;
                  if (!s) return;
                  const next = cycleSlot(s, i);
                  roomRef.current = next;
                  setRoom(next);
                  // Reaplica o meu pronto: publica a sala e começa se já dá (ex.: colocou um bot).
                  send({ t: "ready", on: !!next.ready[me] });
                }}
                className={`flex h-[17%] items-center justify-between rounded-lg border-[3px] px-[4%] text-left font-game text-[2.6vmin] ${
                  slot.kind === "player"
                    ? "border-game-gold bg-game-gold/15 text-background"
                    : slot.kind === "bot"
                      ? "border-sky-400 bg-sky-400/15 text-sky-200"
                      : slot.kind === "open"
                        ? "border-dashed border-background/50 text-background/70"
                        : "border-background/20 text-background/30 line-through"
                } ${clickable ? "cursor-pointer hover:brightness-125" : "cursor-default"}`}
              >
                <span className="truncate">{label}</span>
                {slot.kind === "player" && slot.id && (
                  <span className={room.ready[slot.id] ? "text-green-400" : "text-background/40"}>
                    {room.ready[slot.id] ? "PRONTO ✓" : "…"}
                  </span>
                )}
              </button>
            );
          })}
          {host && (
            <p className="font-game text-[1.9vmin] text-background/70">
              Clique numa vaga: aberta → bot → fechada
            </p>
          )}
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-[4%] text-center">
          <p className="font-game text-[2.4vmin] text-background/80">CÓDIGO DA SALA</p>
          <p className="font-game text-[9vmin] tracking-[0.2em] text-game-gold drop-shadow-[0_4px_0_oklch(0.3_0.1_30)]">
            {session.code}
          </p>
          <p className="font-game text-[2.2vmin] text-background/80">
            Passe o código ou convide os amigos
          </p>
          <button className="game-btn-sm" onClick={() => setInviting(true)}>
            + CONVIDAR AMIGOS
          </button>
          <button
            className={`game-btn ${ready ? "brightness-75" : ""}`}
            onClick={() => send({ t: "ready", on: !ready })}
          >
            {ready ? "PRONTO ✓" : "PRONTO"}
          </button>
          <Info>
            {fighters < 2
              ? "Precisa de pelo menos 2 lutadores (coloque um bot)"
              : "Quando todos derem pronto, começa a escolha"}
          </Info>
          <button className="game-btn-sm" onClick={leave}>
            Sair da sala
          </button>
        </div>
      </div>
      {inviting && <RoomInvite room={session.code} onClose={() => setInviting(false)} />}
    </Stage>
  );
}

function Waiting({ code, text, onLeave }: { code: string; text: string; onLeave: () => void }) {
  return (
    <Backdrop bg={SALA_BG}>
      <Title>SALA {code}</Title>
      <Info>{text}</Info>
      <button className="game-btn-sm" onClick={onLeave}>
        Sair da sala
      </button>
    </Backdrop>
  );
}

function myPeerName(link: PartyLink): string {
  return link.peers().find((p) => p.id === link.me)?.name ?? "Jogador";
}

export type { WheelSlice };
