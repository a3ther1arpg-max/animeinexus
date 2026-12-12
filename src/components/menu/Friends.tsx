import { useEffect, useState } from "react";
import { Copy, Check, UserPlus, X } from "lucide-react";
import { NAMES } from "@/game/selection";
import { NICK_MAX, findByNick, isFriendCode, normalizeCode, removeFriend, type Friend } from "@/game/profile";
import { updateProfile, useAccount } from "./account";
import { clearInvite, requestFriend, useSocial, type OnlineInfo } from "./social";
import { Avatar } from "./Avatar";

const panel =
  "rounded-[0.8cqw] border-[0.22cqw] border-game-gold bg-[oklch(0.15_0.05_265/0.94)] shadow-[0_0_2cqw_oklch(0.05_0.03_265/0.8)]";
const smallBtn =
  "cursor-pointer rounded-[0.4cqw] border-[0.15cqw] border-game-gold bg-gradient-to-b from-[oklch(0.62_0.22_30)] to-game-red px-[0.8cqw] py-[0.4cqh] font-game text-[1.2cqw] tracking-wide text-game-gold transition hover:brightness-115 disabled:cursor-not-allowed disabled:opacity-50";

/** Janela de amigos: desliza da direita para a esquerda e fica presa no canto. */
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
  const { online } = useSocial();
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

  const addCode = (c: string) => {
    if (c === profile.code) return setMsg("Esse é o seu código.");
    if (profile.friends.some((f) => f.code === c)) return setMsg("Já está na sua lista.");
    requestFriend(c);
    setCode("");
    setChoices([]);
    setMsg(online[c] ? `${online[c]!.nick} adicionado!` : "Adicionado! Aparece quando ficar online.");
  };
  /** Código (6 letras/números) ou nick de quem está online. */
  const add = () => {
    const text = code.trim();
    if (!text) return;
    const asCode = normalizeCode(text);
    if (text.length === asCode.length && isFriendCode(asCode)) return addCode(asCode);
    const found = findByNick(Object.values(online), text, [profile.code, ...profile.friends.map((f) => f.code)]);
    setChoices([]);
    if (found.length === 0) return setMsg("Ninguém online com esse nick. Para quem está offline, use o código.");
    if (found.length === 1) return addCode(found[0]!.code);
    setChoices(found);
    setMsg("Mais de um jogador com esse nick. Escolha:");
  };
  const copy = () => {
    void navigator.clipboard?.writeText(profile.code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  // Online primeiro, depois por nome.
  const list = [...profile.friends].sort(
    (a, b) => Number(!!online[b.code]) - Number(!!online[a.code]) || a.nick.localeCompare(b.nick),
  );

  return (
    <>
      <aside
        aria-hidden={!open}
        className={`absolute bottom-[3%] right-[1.6%] top-[18%] z-30 flex w-[28%] flex-col gap-[1.4cqh] p-[1.1cqw] transition-transform duration-300 ease-out ${panel} ${open ? "translate-x-0" : "pointer-events-none translate-x-[110%]"}`}
      >
        <header className="flex items-center justify-between">
          <h3 className="font-game text-[2.4cqw] tracking-wide text-game-gold">AMIGOS</h3>
          <button aria-label="Fechar amigos" onClick={onClose} className="cursor-pointer text-background/80 hover:text-game-gold">
            <X className="h-[4cqh] w-[4cqh]" />
          </button>
        </header>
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
            <UserPlus className="h-[2.8cqh] w-[2.8cqh]" /> ADICIONAR
          </button>
        </form>
        {msg && <p className="-mt-[0.6cqh] font-game text-[1.1cqw] text-background/85">{msg}</p>}
        {choices.length > 0 && (
          <ul className="-mt-[0.4cqh] flex max-h-[24cqh] flex-col gap-[0.4cqh] overflow-y-auto">
            {choices.map((o) => (
              <li key={o.code}>
                <button
                  onClick={() => addCode(o.code)}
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
        <ul className="-mx-[0.4cqw] flex min-h-0 flex-1 flex-col gap-[0.6cqh] overflow-y-auto px-[0.4cqw]">
          {list.length === 0 && (
            <li className="mt-[2cqh] text-center font-game text-[1.3cqw] leading-snug text-background/70">
              Nenhum amigo ainda. Mande o seu código ou adicione o de alguém.
            </li>
          )}
          {list.map((f) => {
            const o = online[f.code];
            const isOpen = menu === f.code;
            return (
              <li key={f.code} className="rounded-[0.5cqw] bg-[oklch(0.21_0.05_265)]">
                <button
                  onClick={() => setMenu(isOpen ? null : f.code)}
                  className="flex w-full cursor-pointer items-center gap-[0.8cqw] px-[0.6cqw] py-[0.7cqh] text-left hover:bg-[oklch(0.26_0.06_265)]"
                >
                  <Avatar src={o?.avatar ?? f.avatar} nick={o?.nick ?? f.nick} online={!!o} className="h-[5.6cqh] w-[5.6cqh]" />
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="truncate font-game text-[1.5cqw] tracking-wide text-background">{o?.nick ?? f.nick}</span>
                    <span className={`font-game text-[1.05cqw] ${o ? "text-[oklch(0.78_0.17_145)]" : "text-background/55"}`}>
                      {o ? (o.status === "jogando" ? "Em partida" : "Online") : "Offline"}
                    </span>
                  </span>
                </button>
                {isOpen && (
                  <div className="flex flex-wrap gap-[0.4cqw] px-[0.6cqw] pb-[0.8cqh]">
                    <button className={smallBtn} onClick={() => setViewing(f)}>
                      EXIBIR PERFIL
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
                      CONVIDAR PARA PARTIDA
                    </button>
                    <button
                      className="cursor-pointer px-[0.4cqw] font-game text-[1.1cqw] text-background/60 hover:text-[oklch(0.7_0.2_25)]"
                      onClick={() => updateProfile((p) => removeFriend(p, f.code))}
                    >
                      remover
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <button onClick={onEditProfile} className="cursor-pointer self-center font-game text-[1.1cqw] text-background/70 underline-offset-2 hover:text-game-gold hover:underline">
          editar meu perfil
        </button>
      </aside>
      {viewing && (
        <FriendProfile friend={viewing} info={online[viewing.code]} onClose={() => setViewing(null)} onInvite={onInvite} />
      )}
    </>
  );
}

function FriendProfile({
  friend,
  info,
  onClose,
  onInvite,
}: {
  friend: Friend;
  info: OnlineInfo | undefined;
  onClose: () => void;
  onInvite: (code: string) => void;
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
        <button
          className={smallBtn}
          disabled={!info}
          onClick={() => {
            onInvite(friend.code);
            onClose();
          }}
        >
          CONVIDAR PARA PARTIDA
        </button>
      </div>
    </div>
  );
}

/** Convite recebido: aparece em cima de qualquer tela fora da luta. */
export function InviteToast({ onAccept }: { onAccept: (room: string) => void }) {
  const { invite } = useSocial();
  useEffect(() => {
    if (!invite) return;
    const t = window.setTimeout(clearInvite, 30000);
    return () => window.clearTimeout(t);
  }, [invite]);
  if (!invite) return null;
  return (
    <div className="absolute left-1/2 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border-[3px] border-game-gold bg-[oklch(0.15_0.05_265/0.95)] px-4 py-2 shadow-[0_0_24px_oklch(0.05_0.03_265/0.8)]">
      <Avatar src={invite.from.avatar} nick={invite.from.nick} className="h-10 w-10" />
      <p className="font-game text-lg tracking-wide text-background">
        <span className="text-game-gold">{invite.from.nick}</span> te convidou para uma sala
      </p>
      <button
        className="game-btn-sm"
        onClick={() => {
          clearInvite();
          onAccept(invite.room);
        }}
      >
        ENTRAR
      </button>
      <button className="cursor-pointer font-game text-background/70 hover:text-game-gold" onClick={clearInvite}>
        recusar
      </button>
    </div>
  );
}
