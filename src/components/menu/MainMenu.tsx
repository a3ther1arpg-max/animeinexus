import { useState } from "react";
import { Settings2, Swords, Users, Wifi, Gamepad2 } from "lucide-react";
import { Stage } from "@/components/game/CharacterPicker";
import { useAccount } from "./account";
import { useSocial } from "./social";
import { FriendsPanel } from "./Friends";
import { Avatar } from "./Avatar";

export const MENU_ART = "/menu/menu.webp";

export type MenuChoice = "play" | "offline" | "room" | "settings";

const BUTTONS: { id: MenuChoice; label: string; tone: string; Icon: typeof Swords }[] = [
  { id: "play", label: "JOGAR", tone: "from-[oklch(0.66_0.22_35)] to-[oklch(0.5_0.21_25)]", Icon: Swords },
  { id: "offline", label: "JOGAR OFFLINE", tone: "from-[oklch(0.58_0.16_250)] to-[oklch(0.42_0.16_262)]", Icon: Gamepad2 },
  { id: "room", label: "SALA PERSONALIZADA", tone: "from-[oklch(0.55_0.2_300)] to-[oklch(0.4_0.19_295)]", Icon: Wifi },
  { id: "settings", label: "CONFIGURAÇÕES", tone: "from-[oklch(0.48_0.05_260)] to-[oklch(0.34_0.05_262)]", Icon: Settings2 },
];

/** Menu principal (estilo Brawlhalla): botões à esquerda, perfil e amigos no canto de cima. */
export function MainMenu({
  onPick,
  onInvite,
}: {
  onPick: (c: MenuChoice) => void;
  onInvite: (code: string) => void;
}) {
  const [friends, setFriends] = useState(false);
  return (
    <Stage>
      <div className="absolute inset-0 overflow-hidden [container-type:size]">
        <img src={MENU_ART} alt="Anime Nexus" className="absolute inset-0 h-full w-full select-none" draggable={false} />
        {/* sombra na esquerda para os botões lerem bem sobre o céu */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[36%] bg-gradient-to-r from-[oklch(0.12_0.05_265/0.75)] to-transparent" />
        <nav className="absolute left-[3%] top-[27%] flex w-[27%] flex-col gap-[2.2cqh]">
          {BUTTONS.map(({ id, label, tone, Icon }, i) => (
            <button
              key={id}
              aria-label={label}
              onClick={() => onPick(id)}
              className={`group relative -skew-x-12 cursor-pointer border-[0.25cqw] border-game-gold bg-gradient-to-b ${tone} text-left shadow-[0_0.5cqh_0_oklch(0.2_0.06_270),0_0_1.6cqw_oklch(0.88_0.17_90/0.35)] transition-transform duration-100 hover:translate-x-[0.8cqw] hover:brightness-115 active:translate-y-[0.3cqh] ${i === 0 ? "py-[1.6cqh]" : "py-[1.1cqh]"}`}
            >
              <span className="flex skew-x-12 items-center gap-[1cqw] px-[1.4cqw]">
                <Icon className="h-[3.6cqh] w-[3.6cqh] shrink-0 text-game-gold" strokeWidth={2.5} />
                <span className="flex flex-col leading-none">
                  <span className={`font-game tracking-wide text-game-gold drop-shadow-[0_0.3cqh_0_oklch(0.25_0.08_30)] ${i === 0 ? "text-[3.3cqw]" : "text-[2.2cqw]"}`}>
                    {label}
                  </span>
                </span>
              </span>
            </button>
          ))}
        </nav>
        <ProfileChip onFriends={() => setFriends((v) => !v)} />
        <FriendsPanel open={friends} onClose={() => setFriends(false)} onInvite={onInvite} onEditProfile={() => onPick("settings")} />
      </div>
    </Stage>
  );
}

function ProfileChip({ onFriends }: { onFriends: () => void }) {
  const { profile } = useAccount();
  const { online } = useSocial();
  const friendsOnline = profile.friends.filter((f) => online[f.code]).length;
  return (
    <div className="absolute right-[1.6%] top-[2.4%] z-20 flex items-stretch">
      {/* foto quadrada na moldura */}
      <div className="relative z-10 h-[13cqh] w-[13cqh] border-[0.25cqw] border-game-gold bg-[oklch(0.2_0.06_262)] p-[0.35cqw] shadow-[0_0.4cqh_0_oklch(0.1_0.04_265),0_0_1.2cqw_oklch(0.88_0.17_90/0.25)]">
        <Avatar square src={profile.avatar} nick={profile.nick} className="h-full w-full" />
      </div>
      {/* barra encostada: nick em cima, botões embaixo */}
      <div className="-ml-[0.25cqw] flex flex-col justify-between py-[0.9cqh]">
        <div className="flex h-[3.6cqh] min-w-[16cqw] items-center border-y-[0.2cqw] border-r-[0.2cqw] border-game-gold/80 bg-[oklch(0.2_0.06_262/0.92)] pl-[1cqw] pr-[1.4cqw]">
          <span className="max-w-[16cqw] truncate font-game text-[1.25cqw] tracking-wide text-background">{profile.nick}</span>
        </div>
        <div className="flex gap-[0.4cqw] pl-[0.8cqw]">
          <button
            aria-label="Amigos"
            onClick={onFriends}
            className="relative flex h-[5.6cqh] w-[5.6cqh] cursor-pointer items-center justify-center border-[0.2cqw] border-game-gold/80 bg-[oklch(0.2_0.06_262/0.92)] transition hover:border-game-gold hover:bg-[oklch(0.27_0.07_262)] active:translate-y-[0.3cqh]"
          >
            <Users className="h-[3.2cqh] w-[3.2cqh] text-game-gold" strokeWidth={2.5} />
            {friendsOnline > 0 && (
              <span className="absolute -right-[0.5cqw] -top-[0.7cqh] min-w-[2.2cqh] rounded-full bg-[oklch(0.72_0.19_145)] px-[0.3cqw] font-game text-[1cqw] leading-[2.2cqh] text-foreground">
                {friendsOnline}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
