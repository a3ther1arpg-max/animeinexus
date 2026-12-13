import { useEffect, useState } from "react";
import { Bell, Check, Copy, Crown, LogOut, UserPlus, Users, X } from "lucide-react";
import { NAMES } from "@/game/selection";
import { NICK_MAX, findByNick, isFriendCode, normalizeCode, removeFriend, type Friend } from "@/game/profile";
import { PARTY_MAX } from "@/game/party";
import { updateProfile, useAccount } from "./account";
import {
  acceptParty,
  answerFriend,
  cancelRequest,
  clearToast,
  dismissNote,
  inviteToParty,
  kickFromParty,
  leaveCurrentParty,
  requestFriend,
  sendInvite,
  useSocial,
  type Note,
  type OnlineInfo,
} from "./social";
import { Avatar } from "./Avatar";

export const panel =
  "rounded-[0.8cqw] border-[0.22cqw] border-game-gold bg-[oklch(0.15_0.05_265/0.94)] shadow-[0_0_2cqw_oklch(0.05_0.03_265/0.8)]";
export const smallBtn =
  "cursor-pointer rounded-[0.4cqw] border-[0.15cqw] border-game-gold bg-gradient-to-b from-[oklch(0.62_0.22_30)] to-game-red px-[0.8cqw] py-[0.4cqh] font-game text-[1.2cqw] tracking-wide text-game-gold transition hover:brightness-115 disabled:cursor-not-allowed disabled:opacity-50";
const quietBtn = "cursor-pointer px-[0.4cqw] font-game text-[1.1cqw] text-background/60 hover:text-game-gold";
const sectionTitle = "font-game text-[1.2cqw] tracking-widest text-background/60";

/** Janela lateral: desliza da direita para a esquerda e fica presa no canto. Fechada, some de vez
 *  (invisible) ao fim da animação, para não aparecer na sobra lateral das telas mais largas que 16:9. */
function Drawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <aside
      aria-hidden={!open}
      aria-label={title}
      className={`absolute bottom-[3%] right-[1.6%] top-[18%] z-30 flex w-[28%] flex-col gap-[1.4cqh] p-[1.1cqw] transition-[transform,visibility] duration-300 ease-out ${panel} ${open ? "visible translate-x-0" : "pointer-events-none invisible translate-x-[110%]"}`}
    >
      <header className="flex items-center justify-between">
        <h3 className="font-game text-[2.4cqw] tracking-wide text-game-gold">{title}</h3>
        <button aria-label={`Fechar ${title.toLowerCase()}`} onClick={onClose} className="cursor-pointer text-background/80 hover:text-game-gold">
          <X className="h-[4cqh] w-[4cqh]" />
        </button>
      </header>
      {children}
    </aside>
  );
}

/** Linha com foto, nick e situação. */
function PersonRow({ f, o, self = false, children }: { f: Friend; o: OnlineInfo | undefined; self?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-[0.8cqw]">
      <Avatar src={o?.avatar ?? f.avatar} nick={o?.nick ?? f.nick} online={self || !!o} className="h-[5.6cqh] w-[5.6cqh]" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate font-game text-[1.5cqw] tracking-wide text-background">{o?.nick ?? f.nick}</span>
        <span className={`font-game text-[1.05cqw] ${self || o ? "text-[oklch(0.78_0.17_145)]" : "text-background/55"}`}>
          {self ? "Você" : o ? (o.status === "jogando" ? "Em partida" : "Online") : "Offline"}
        </span>
      </span>
      {children}
    </div>
  );
}

export function FriendsPanel({
  open,
  onClose,
  onInvite,
  onEditProfile,
}: {
  open: boolean;
  onClose: () => void;
  onInvite: (code: string) => void;
  onEditProfile: () => void;
}) {
  const { profile } = useAccount();
  const { online, notes, party } = useSocial();
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Friend | null>(null);
  /** Vários online com o mesmo nick: o jogador escolhe. */
  const [choices, setChoices] = useState<OnlineInfo[]>([]);
  useEffect(() => {
    if (!open) setMenu(null);
  }, [open]);

  const sendRequest = (c: string) => {
    if (c === profile.code) return setMsg("Esse é o seu código.");
    if (profile.friends.some((f) => f.code === c)) return setMsg("Já está na sua lista.");
    if (profile.outgoing.some((f) => f.code === c)) return setMsg("Pedido já enviado. Esperando aceitar.");
    requestFriend(c);
    setCode("");
    setChoices([]);
    setMsg(online[c] ? `Pedido enviado para ${online[c]!.nick}!` : "Pedido enviado! Chega quando a pessoa ficar online.");
  };
  /** Código (6 letras/números) ou nick de quem está online. */
  const add = () => {
    const text = code.trim();
    if (!text) return;
    const asCode = normalizeCode(text);
    if (text.length === asCode.length && isFriendCode(asCode)) return sendRequest(asCode);
    const found = findByNick(Object.values(online), text, [profile.code, ...profile.friends.map((f) => f.code)]);
    setChoices([]);
    if (found.length === 0) return setMsg("Ninguém online com esse nick. Para quem está offline, use o código.");
    if (found.length === 1) return sendRequest(found[0]!.code);
    setChoices(found);
    setMsg("Mais de um jogador com esse nick. Escolha:");
  };
  const copy = () => {
    void navigator.clipboard?.writeText(profile.code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  const partyInvite = (c: string) => {
    const err = inviteToParty(c);
    setMsg(err ?? "Convite de party enviado!");
    setMenu(null);
  };
  // Online primeiro, depois por nome.
  const list = [...profile.friends].sort(
    (a, b) => Number(!!online[b.code]) - Number(!!online[a.code]) || a.nick.localeCompare(b.nick),
  );
  const incoming = notes.filter((n): n is Extract<Note, { kind: "friend" }> => n.kind === "friend");

  return (
    <>
      <Drawer open={open} title="AMIGOS" onClose={onClose}>
        <div className="flex items-center justify-between rounded-[0.5cqw] bg-[oklch(0.22_0.06_265)] px-[0.8cqw] py-[0.8cqh]">
          <span className="font-game text-[1.2cqw] tracking-wide text-background/80">
            SEU CÓDIGO <span className="ml-[0.4cqw] text-[1.6cqw] text-game-gold">{profile.code}</span>
          </span>
          <button aria-label="Copiar código" onClick={copy} className="cursor-pointer text-background/80 hover:text-game-gold">
            {copied ? <Check className="h-[3.4cqh] w-[3.4cqh]" /> : <Copy className="h-[3.4cqh] w-[3.4cqh]" />}
          </button>
        </div>
        <form
          className="flex gap-[0.5cqw]"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value.slice(0, NICK_MAX));
              setMsg("");
              setChoices([]);
            }}
            placeholder="CÓDIGO OU NICK"
            aria-label="Código ou nick do amigo"
            className="min-w-0 flex-1 rounded-[0.4cqw] border-[0.15cqw] border-game-gold/70 bg-background px-[0.7cqw] font-game text-[1.4cqw] tracking-wide text-foreground"
          />
          <button type="submit" className={`${smallBtn} flex items-center gap-[0.3cqw]`}>
            <UserPlus className="h-[2.8cqh] w-[2.8cqh]" /> PEDIR
          </button>
        </form>
        {msg && <p className="-mt-[0.6cqh] font-game text-[1.1cqw] text-background/85">{msg}</p>}
        {choices.length > 0 && (
          <ul className="-mt-[0.4cqh] flex max-h-[24cqh] flex-col gap-[0.4cqh] overflow-y-auto">
            {choices.map((o) => (
              <li key={o.code}>
                <button
                  onClick={() => sendRequest(o.code)}
                  className="flex w-full cursor-pointer items-center gap-[0.7cqw] rounded-[0.4cqw] border-[0.15cqw] border-game-gold/50 bg-[oklch(0.24_0.06_265)] px-[0.6cqw] py-[0.5cqh] text-left hover:border-game-gold"
                >
                  <Avatar src={o.avatar} nick={o.nick} online className="h-[4.6cqh] w-[4.6cqh]" />
                  <span className="flex-1 truncate font-game text-[1.35cqw] text-background">{o.nick}</span>
                  <span className="font-game text-[1.1cqw] tracking-widest text-background/60">#{o.code}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="-mx-[0.4cqw] flex min-h-0 flex-1 flex-col gap-[0.8cqh] overflow-y-auto px-[0.4cqw]">
          {incoming.length > 0 && (
            <>
              <p className={sectionTitle}>PEDIDOS RECEBIDOS</p>
              {incoming.map((n) => (
                <div key={n.id} className="rounded-[0.5cqw] bg-[oklch(0.24_0.07_265)] px-[0.6cqw] py-[0.7cqh]">
                  <PersonRow f={n.from} o={online[n.from.code]}>
                    <button aria-label={`Aceitar ${n.from.nick}`} className={smallBtn} onClick={() => answerFriend(n, true)}>
                      ACEITAR
                    </button>
                    <button aria-label={`Recusar ${n.from.nick}`} className={quietBtn} onClick={() => answerFriend(n, false)}>
                      <X className="h-[3cqh] w-[3cqh]" />
                    </button>
                  </PersonRow>
                </div>
              ))}
            </>
          )}
          {profile.outgoing.length > 0 && (
            <>
              <p className={sectionTitle}>PEDIDOS ENVIADOS</p>
              {profile.outgoing.map((f) => (
                <div key={f.code} className="rounded-[0.5cqw] bg-[oklch(0.21_0.05_265)] px-[0.6cqw] py-[0.7cqh] opacity-80">
                  <PersonRow f={f} o={online[f.code]}>
                    <button className={quietBtn} onClick={() => cancelRequest(f.code)}>
                      cancelar
                    </button>
                  </PersonRow>
                </div>
              ))}
            </>
          )}
          <p className={sectionTitle}>AMIGOS ({list.length})</p>
          {list.length === 0 && (
            <p className="mt-[1cqh] text-center font-game text-[1.3cqw] leading-snug text-background/70">
              Nenhum amigo ainda. Mande o seu código ou peça a amizade de alguém.
            </p>
          )}
          {list.map((f) => {
            const o = online[f.code];
            const isOpen = menu === f.code;
            const inParty = !!party?.members.some((m) => m.code === f.code);
            return (
              <div key={f.code} className="rounded-[0.5cqw] bg-[oklch(0.21_0.05_265)]">
                <button
                  onClick={() => setMenu(isOpen ? null : f.code)}
                  className="w-full cursor-pointer px-[0.6cqw] py-[0.7cqh] text-left hover:bg-[oklch(0.26_0.06_265)]"
                >
                  <PersonRow f={f} o={o}>
                    {inParty && <Users className="h-[3cqh] w-[3cqh] text-game-gold" aria-label="Na sua party" />}
                  </PersonRow>
                </button>
                {isOpen && (
                  <div className="flex flex-wrap gap-[0.4cqw] px-[0.6cqw] pb-[0.8cqh]">
                    <button className={smallBtn} onClick={() => setViewing(f)}>
                      EXIBIR PERFIL
                    </button>
                    <button className={smallBtn} disabled={!o || inParty} onClick={() => partyInvite(f.code)}>
                      CONVIDAR PARA PARTY
                    </button>
                    <button
                      className={smallBtn}
                      disabled={!o}
                      title={o ? undefined : "Só dá para convidar quem está online"}
                      onClick={() => {
                        onInvite(f.code);
                        onClose();
                      }}
                    >
                      CONVIDAR PARA SALA
                    </button>
                    <button className={`${quietBtn} hover:text-[oklch(0.7_0.2_25)]`} onClick={() => updateProfile((p) => removeFriend(p, f.code))}>
                      remover
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button onClick={onEditProfile} className="cursor-pointer self-center font-game text-[1.1cqw] text-background/70 underline-offset-2 hover:text-game-gold hover:underline">
          editar meu perfil
        </button>
      </Drawer>
      {viewing && (
        <FriendProfile
          friend={viewing}
          info={online[viewing.code]}
          onClose={() => setViewing(null)}
          onInvite={onInvite}
          onParty={partyInvite}
        />
      )}
    </>
  );
}

function FriendProfile({
  friend,
  info,
  onClose,
  onInvite,
  onParty,
}: {
  friend: Friend;
  info: OnlineInfo | undefined;
  onClose: () => void;
  onInvite: (code: string) => void;
  onParty: (code: string) => void;
}) {
  const nick = info?.nick ?? friend.nick;
  const s = info?.stats;
  const rate = s && s.played ? Math.round((s.wins / s.played) * 100) : 0;
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[oklch(0.08_0.03_265/0.6)]" onClick={onClose}>
      <div className={`relative flex w-[34%] flex-col items-center gap-[1.6cqh] p-[2cqw] ${panel}`} onClick={(e) => e.stopPropagation()}>
        <button aria-label="Fechar perfil" onClick={onClose} className="absolute right-[1cqw] top-[1cqh] cursor-pointer text-background/80 hover:text-game-gold">
          <X className="h-[4cqh] w-[4cqh]" />
        </button>
        <Avatar src={info?.avatar ?? friend.avatar} nick={nick} online={!!info} className="h-[16cqh] w-[16cqh]" />
        <div className="text-center">
          <h3 className="font-game text-[2.8cqw] tracking-wide text-game-gold">{nick}</h3>
          <p className="font-game text-[1.2cqw] tracking-widest text-background/60">#{friend.code}</p>
        </div>
        {s ? (
          <div className="grid w-full grid-cols-3 gap-[0.6cqw] text-center">
            {[
              ["PARTIDAS", String(s.played)],
              ["VITÓRIAS", `${s.wins} (${rate}%)`],
              ["MAIS USADO", s.main ? NAMES[s.main] : "—"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-[0.5cqw] bg-[oklch(0.22_0.06_265)] py-[1cqh]">
                <p className="font-game text-[1cqw] tracking-wide text-background/60">{k}</p>
                <p className="font-game text-[1.6cqw] text-background">{v}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="font-game text-[1.3cqw] text-background/70">Offline: as estatísticas aparecem quando estiver online.</p>
        )}
        <div className="flex gap-[0.6cqw]">
          <button
            className={smallBtn}
            disabled={!info}
            onClick={() => {
              onParty(friend.code);
              onClose();
            }}
          >
            CONVIDAR PARA PARTY
          </button>
          <button
            className={smallBtn}
            disabled={!info}
            onClick={() => {
              onInvite(friend.code);
              onClose();
            }}
          >
            CONVIDAR PARA SALA
          </button>
        </div>
      </div>
    </div>
  );
}

const NOTE_TEXT: Record<Note["kind"], string> = {
  friend: "quer ser seu amigo",
  room: "te convidou para uma sala",
  party: "te chamou para a party",
};

/** Botões de responder uma notificação (mesmos no painel e no aviso que aparece na hora). */
function NoteActions({ n, onJoinRoom, big = false }: { n: Note; onJoinRoom: (room: string) => void; big?: boolean }) {
  const yes = () => {
    if (n.kind === "friend") answerFriend(n, true);
    else if (n.kind === "party") acceptParty(n);
    else {
      dismissNote(n.id);
      onJoinRoom(n.room);
    }
  };
  const no = () => (n.kind === "friend" ? answerFriend(n, false) : dismissNote(n.id));
  return (
    <span className="flex shrink-0 items-center gap-[0.3cqw]">
      <button className={big ? "game-btn-sm" : smallBtn} onClick={yes}>
        {n.kind === "room" ? "ENTRAR" : "ACEITAR"}
      </button>
      <button className={big ? "cursor-pointer font-game text-background/70 hover:text-game-gold" : quietBtn} onClick={no}>
        recusar
      </button>
    </span>
  );
}

/** Notificações guardadas: pedidos de amizade e convites que ainda não foram respondidos. */
export function NotesPanel({ open, onClose, onJoinRoom }: { open: boolean; onClose: () => void; onJoinRoom: (room: string) => void }) {
  const { notes } = useSocial();
  return (
    <Drawer open={open} title="NOTIFICAÇÕES" onClose={onClose}>
      <ul className="-mx-[0.4cqw] flex min-h-0 flex-1 flex-col gap-[0.8cqh] overflow-y-auto px-[0.4cqw]">
        {notes.length === 0 && (
          <li className="mt-[2cqh] text-center font-game text-[1.3cqw] text-background/70">Nada por aqui.</li>
        )}
        {notes.map((n) => (
          <li key={n.id} className="flex flex-col gap-[0.6cqh] rounded-[0.5cqw] bg-[oklch(0.22_0.06_265)] px-[0.7cqw] py-[0.8cqh]">
            <div className="flex items-center gap-[0.8cqw]">
              <Avatar src={n.from.avatar} nick={n.from.nick} className="h-[5cqh] w-[5cqh]" />
              <p className="min-w-0 flex-1 font-game text-[1.3cqw] leading-tight text-background">
                <span className="text-game-gold">{n.from.nick}</span> {NOTE_TEXT[n.kind]}
              </p>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-game text-[1cqw] text-background/50">
                {new Date(n.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              </span>
              <NoteActions n={n} onJoinRoom={onJoinRoom} />
            </div>
          </li>
        ))}
      </ul>
    </Drawer>
  );
}

/** Party: membros (dono com coroa), convidar amigos online, sair/remover. */
export function PartyPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile } = useAccount();
  const { online, party, partyMsg } = useSocial();
  const [msg, setMsg] = useState("");
  const amLeader = !party || party.leader === profile.code;
  const members: Friend[] = party?.members ?? [{ code: profile.code, nick: profile.nick, ...(profile.avatar ? { avatar: profile.avatar } : {}) }];
  const invitable = profile.friends.filter((f) => online[f.code] && !members.some((m) => m.code === f.code));
  return (
    <Drawer open={open} title={`PARTY ${members.length}/${PARTY_MAX}`} onClose={onClose}>
      <ul className="flex flex-col gap-[0.6cqh]">
        {members.map((m) => {
          const leader = party ? party.leader === m.code : m.code === profile.code;
          return (
            <li key={m.code} className="rounded-[0.5cqw] bg-[oklch(0.22_0.06_265)] px-[0.6cqw] py-[0.7cqh]">
              <PersonRow f={m} o={m.code === profile.code ? undefined : online[m.code]} self={m.code === profile.code}>
                {leader && <Crown className="h-[3cqh] w-[3cqh] text-game-gold" aria-label="Dono da party" />}
                {amLeader && party && m.code !== profile.code && (
                  <button className={`${quietBtn} hover:text-[oklch(0.7_0.2_25)]`} onClick={() => kickFromParty(m.code)}>
                    remover
                  </button>
                )}
              </PersonRow>
            </li>
          );
        })}
      </ul>
      <p className="font-game text-[1.15cqw] leading-snug text-background/70">
        {amLeader
          ? party
            ? "Você é o dono: escolha JOGAR ou SALA PERSONALIZADA e a party vai junto."
            : "Convide amigos online. Você fica como dono da party."
          : "O dono da party escolhe a partida."}
      </p>
      {(msg || partyMsg) && <p className="font-game text-[1.15cqw] text-game-gold">{msg || partyMsg}</p>}
      {amLeader && members.length < PARTY_MAX && (
        <>
          <p className={sectionTitle}>CONVIDAR</p>
          <ul className="-mx-[0.4cqw] flex min-h-0 flex-1 flex-col gap-[0.5cqh] overflow-y-auto px-[0.4cqw]">
            {invitable.length === 0 && <li className="font-game text-[1.2cqw] text-background/60">Nenhum amigo online agora.</li>}
            {invitable.map((f) => (
              <li key={f.code} className="rounded-[0.5cqw] bg-[oklch(0.21_0.05_265)] px-[0.6cqw] py-[0.6cqh]">
                <PersonRow f={f} o={online[f.code]}>
                  <button className={smallBtn} onClick={() => setMsg(inviteToParty(f.code) ?? `Convite enviado para ${f.nick}!`)}>
                    CONVIDAR
                  </button>
                </PersonRow>
              </li>
            ))}
          </ul>
        </>
      )}
      {party && (
        <button className={`${smallBtn} mt-auto flex items-center gap-[0.4cqw] self-start`} onClick={leaveCurrentParty}>
          <LogOut className="h-[2.8cqh] w-[2.8cqh]" /> {amLeader ? "DESFAZER PARTY" : "SAIR DA PARTY"}
        </button>
      )}
    </Drawer>
  );
}

/** Lista de amigos online para chamar para a sala aberta (dentro da sala personalizada). */
export function RoomInvite({ room, onClose }: { room: string; onClose: () => void }) {
  const { profile } = useAccount();
  const { online } = useSocial();
  const [sent, setSent] = useState<string[]>([]);
  const list = profile.friends.filter((f) => online[f.code]);
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[oklch(0.08_0.03_265/0.6)] [container-type:size]" onClick={onClose}>
      <div className={`flex max-h-[70%] w-[34%] flex-col gap-[1.4cqh] p-[1.6cqw] ${panel}`} onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between">
          <h3 className="font-game text-[2.2cqw] tracking-wide text-game-gold">CONVIDAR AMIGOS</h3>
          <button aria-label="Fechar convite" onClick={onClose} className="cursor-pointer text-background/80 hover:text-game-gold">
            <X className="h-[4cqh] w-[4cqh]" />
          </button>
        </header>
        <ul className="flex min-h-0 flex-col gap-[0.6cqh] overflow-y-auto">
          {list.length === 0 && <li className="font-game text-[1.3cqw] text-background/70">Nenhum amigo online agora.</li>}
          {list.map((f) => (
            <li key={f.code} className="rounded-[0.5cqw] bg-[oklch(0.21_0.05_265)] px-[0.6cqw] py-[0.6cqh]">
              <PersonRow f={f} o={online[f.code]}>
                <button
                  className={smallBtn}
                  disabled={sent.includes(f.code)}
                  onClick={() => {
                    sendInvite(f.code, room);
                    setSent((s) => [...s, f.code]);
                  }}
                >
                  {sent.includes(f.code) ? "ENVIADO" : "CONVIDAR"}
                </button>
              </PersonRow>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Aviso na hora em que chega uma notificação (some sozinho; ela continua no sininho). */
export function NoteToast({ onJoinRoom }: { onJoinRoom: (room: string) => void }) {
  const { toast } = useSocial();
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(clearToast, 12000);
    return () => window.clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className="absolute left-1/2 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border-[3px] border-game-gold bg-[oklch(0.15_0.05_265/0.95)] px-4 py-2 shadow-[0_0_24px_oklch(0.05_0.03_265/0.8)]">
      <Bell className="h-5 w-5 text-game-gold" />
      <Avatar src={toast.from.avatar} nick={toast.from.nick} className="h-10 w-10" />
      <p className="font-game text-lg tracking-wide text-background">
        <span className="text-game-gold">{toast.from.nick}</span> {NOTE_TEXT[toast.kind]}
      </p>
      <NoteActions n={toast} onJoinRoom={onJoinRoom} big />
      <button aria-label="Fechar aviso" className="cursor-pointer text-background/60 hover:text-game-gold" onClick={clearToast}>
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}
