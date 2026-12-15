import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { CharacterId, PartyGame } from "@/game/net";
import { TouchControls } from "@/components/game/TouchControls";
import { TrainingPanel } from "@/components/game/TrainingPanel";
import { MapPicker } from "@/components/game/MapPicker";
import { CharacterPicker, Stage } from "@/components/game/CharacterPicker";
import { preloadSelectArt } from "@/components/game/selectArt";
import { CustomRoom, OnlineMenu, Queue, openRoom, type RoomSession, type Started } from "@/components/game/Online";
import { TRAINING_GROUND } from "@/game/maps";
import { MainMenu, type MenuChoice } from "@/components/menu/MainMenu";
import { Settings } from "@/components/menu/Settings";
import { NoteToast } from "@/components/menu/Friends";
import { currentParty, onPartyGo, partyGo, sendInvite, setStatus, startSocial, useSocial } from "@/components/menu/social";
import { getAccount, updateProfile } from "@/components/menu/account";
import { fitsMode, isLeader, partySize } from "@/game/party";
import { addMatch, type MatchMode } from "@/game/profile";
import { applyDisplay, desktopBridge, loadDisplay } from "@/game/display";

export const Route = createFileRoute("/jogar")({
  head: () => ({
    meta: [
      { title: "Jogar — Anime Nexus" },
      { name: "description", content: "Luta de plataforma 2D com Goku, Naruto, Luffy, Frieren, Jotaro, Itadori, Sung Jinwoo, Tanjiro e Ichigo: treino solo, 1v1 e batalha de 4 online." },
      { property: "og:title", content: "Anime Nexus — Goku, Naruto, Luffy, Frieren, Jotaro, Itadori, Sung Jinwoo, Tanjiro e Ichigo" },
      { property: "og:description", content: "Treino solo, 1v1 e 1v1v1v1 online entre Goku, Naruto, Luffy, Frieren, Jotaro, Itadori, Sung Jinwoo, Tanjiro e Ichigo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Mode = "single" | "multi";
type Online = "duel" | "ffa" | "custom";
/** Party na fila: todos com o mesmo id entram na mesma partida. */
type Group = { id: string; size: number };
type Screen =
  | { s: "menu" }
  | { s: "select" }
  | { s: "maps"; ch: CharacterId }
  | { s: "online" }
  | { s: "queue-pick"; mode: "duel" | "ffa"; group?: Group }
  | { s: "queue"; mode: "duel" | "ffa"; ch: CharacterId; group?: Group }
  | { s: "room" }
  | { s: "settings" }
  | { s: "game"; mode: Mode; ch: CharacterId; party?: PartyGame; map?: string; online?: Online };

function Index() {
  const [screen, setScreen] = useState<Screen>({ s: "menu" });
  /** Sala personalizada aberta: volta para ela depois de cada partida. */
  const [room, setRoom] = useState<RoomSession | null>(null);
  /** A sala atual, lida por quem foi criado antes (o chamado da party é ligado uma vez só). */
  const roomRef = useRef(room);
  roomRef.current = room;
  const play = (online: Online, s: Started) => setScreen({ s: "game", mode: "multi", ch: s.ch, party: s.party, map: s.map, online });
  const closeRoom = () => {
    room?.link.close();
    setRoom(null);
  };
  useWarmUp();
  const [notice, setNotice] = useState("");
  useEffect(() => startSocial(), []);
  // Modo de tela salvo (TELA nas configurações): o navegador só deixa entrar em tela cheia
  // depois de um clique/tecla, então aplica no primeiro.
  useEffect(() => {
    const d = loadDisplay();
    // App para PC: a janela muda na hora (inclusive resolução), sem esperar clique.
    if (desktopBridge()) return applyDisplay(d);
    if (d.mode === "windowed") return;
    const once = () => applyDisplay(d);
    window.addEventListener("pointerdown", once, { once: true });
    window.addEventListener("keydown", once, { once: true });
    return () => {
      window.removeEventListener("pointerdown", once);
      window.removeEventListener("keydown", once);
    };
  }, []);
  useEffect(() => setStatus(screen.s === "game" ? "jogando" : "menu"), [screen.s]);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);
  const { party } = useSocial();
  const screenRef = useRef(screen);
  screenRef.current = screen;
  /** A luta atual já acabou (tela de resultado): a party pode puxar daqui. */
  const matchOver = useRef(false);
  useEffect(() => {
    if (screen.s === "game") matchOver.current = false;
  }, [screen.s]);
  const fromMenu = (c: MenuChoice) => {
    // Na party, só o dono escolhe a partida online.
    if ((c === "play" || c === "room") && !isLeader(currentParty(), getAccount().profile.code)) {
      setNotice("Só o dono da party escolhe a partida.");
      return;
    }
    if (c !== "settings") goImmersive();
    if (c === "room" && currentParty()) return void hostPartyRoom();
    setScreen(c === "play" ? { s: "online" } : c === "offline" ? { s: "select" } : c === "room" ? { s: "room" } : { s: "settings" });
  };
  /** Dono da party abre a sala e puxa todo mundo para ela. */
  const hostPartyRoom = async () => {
    if (!fitsMode(currentParty(), "custom")) return setNotice("A party não cabe na sala.");
    try {
      roomRef.current?.link.close();
      const session = await openRoom(true);
      setRoom(session);
      partyGo("custom", session.code);
      setScreen({ s: "room" });
    } catch (e) {
      console.warn("[party] sala falhou", e);
      setNotice("Não deu para criar a sala. Tente de novo.");
    }
  };
  /** Dono escolheu 1v1 ou 4 jogadores: a party vai junto para a escolha de personagem. */
  const pickOnline = (mode: "duel" | "ffa") => {
    const p = currentParty();
    if (!fitsMode(p, mode)) return setNotice(`A party tem ${partySize(p)} jogadores: não cabe nesse modo.`);
    const go = p ? partyGo(mode) : null;
    setScreen({ s: "queue-pick", mode, ...(go ? { group: { id: go.gid, size: go.size } } : {}) });
  };
  // O dono da party chamou: vai junto (menos no meio de uma luta).
  useEffect(
    () =>
      onPartyGo((go) => {
        const cur = screenRef.current;
        if (cur.s === "game") {
          if (!matchOver.current) return setNotice("Sua party entrou numa partida. Termine a sua para ir junto.");
          if (cur.online !== "custom") cur.party?.link.close();
        }
        if (go.mode === "custom") {
          if (go.room) void acceptInvite(go.room);
          return;
        }
        setScreen({ s: "queue-pick", mode: go.mode, group: { id: go.gid, size: go.size } });
        setNotice("O dono da party escolheu a partida: escolha seu personagem.");
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  /** Convidar um amigo: usa a sala aberta (se eu for o anfitrião) ou cria uma, e manda o código. */
  const invite = async (friend: string) => {
    try {
      let session = room;
      if (!session || !session.host) {
        room?.link.close();
        session = await openRoom(true);
        setRoom(session);
      }
      sendInvite(friend, session.code);
      setScreen({ s: "room" });
      setNotice("Convite enviado! Esperando o amigo entrar na sala.");
    } catch (e) {
      console.warn("[amigos] convite falhou", e);
      setNotice("Não deu para criar a sala. Tente de novo.");
    }
  };
  /** Aceitou um convite: sai da sala atual (se houver) e entra na do amigo. */
  const acceptInvite = async (code: string) => {
    try {
      roomRef.current?.link.close();
      setRoom(await openRoom(false, code));
      setScreen({ s: "room" });
    } catch (e) {
      console.warn("[amigos] entrar na sala falhou", e);
      setNotice("Não deu para entrar na sala do amigo.");
    }
  };
  return (
    <main className="relative flex h-dvh w-screen items-center justify-center overflow-hidden bg-foreground">
      {screen.s === "menu" && <MainMenu onPick={fromMenu} onInvite={(c) => void invite(c)} onJoinRoom={(c) => void acceptInvite(c)} />}
      {screen.s === "settings" && <Settings onBack={() => setScreen({ s: "menu" })} />}
      {screen.s === "select" && <CharacterPicker onBack={() => setScreen({ s: "menu" })} onPick={(ch) => setScreen({ s: "maps", ch })} />}
      {screen.s === "maps" && (
        <MapPicker
          training
          onBack={() => setScreen({ s: "select" })}
          onPick={(map) => setScreen({ s: "game", mode: "single", ch: screen.ch, ...(map === TRAINING_GROUND ? {} : { map }) })}
        />
      )}
      {screen.s === "online" && (
        <OnlineMenu onBack={() => setScreen({ s: "menu" })} onPick={pickOnline} partySize={partySize(party)} />
      )}
      {screen.s === "queue-pick" && (
        <CharacterPicker
          title={screen.mode === "duel" ? "1v1: escolha seu personagem" : "4 jogadores: escolha seu personagem"}
          onBack={() => setScreen({ s: "online" })}
          onPick={(ch) => setScreen({ s: "queue", mode: screen.mode, ch, ...(screen.group ? { group: screen.group } : {}) })}
        />
      )}
      {screen.s === "queue" && (
        <Queue mode={screen.mode} ch={screen.ch} group={screen.group} onBack={() => setScreen({ s: "online" })} onStart={(s) => play(screen.mode, s)} />
      )}
      {screen.s === "room" && (
        <CustomRoom
          session={room}
          onSession={setRoom}
          onBack={() => {
            closeRoom();
            setScreen({ s: "menu" });
          }}
          onStart={(s) => play("custom", s)}
        />
      )}
      {screen.s === "game" && (
        <Game
          mode={screen.mode}
          ch={screen.ch}
          party={screen.party}
          map={screen.map}
          online={screen.online}
          onResult={(won, winner) => {
            matchOver.current = true;
            const me = screen.party?.link.me;
            const mode: MatchMode = screen.online === "duel" ? "1v1" : screen.online === "ffa" ? "4p" : screen.online === "custom" ? "sala" : "offline";
            updateProfile((p) =>
              addMatch(p, {
                at: Date.now(),
                mode,
                ch: screen.ch,
                won,
                winner: won ? "" : winner,
                foes: (screen.party?.roster ?? []).filter((r) => r.id !== me).map((r) => ({ name: r.name, ch: r.ch })),
                ...(screen.map ? { map: screen.map } : {}),
              }),
            );
          }}
          onAgain={() => {
            // Partida online acabou: sala personalizada volta para a sala; fila entra de novo.
            if (screen.online === "custom") setScreen({ s: "room" });
            else {
              screen.party?.link.close();
              const p = currentParty();
              // Na party: o dono chama todo mundo de novo; quem não é dono espera o chamado no menu.
              if (p && screen.online) {
                if (isLeader(p, getAccount().profile.code)) pickOnline(screen.online);
                else {
                  setScreen({ s: "menu" });
                  setNotice("Esperando o dono da party escolher a próxima partida.");
                }
              } else if (screen.online) setScreen({ s: "queue", mode: screen.online, ch: screen.ch });
            }
          }}
          onExit={() => {
            if (screen.online === "custom") closeRoom();
            else screen.party?.link.close();
            setScreen({ s: screen.mode === "multi" && screen.online !== "custom" ? "online" : "menu" });
          }}
        />
      )}
      {screen.s !== "game" && <NoteToast onJoinRoom={(c) => void acceptInvite(c)} />}
      {notice && (
        <p className="absolute bottom-[calc(env(safe-area-inset-bottom,0px)+1rem)] left-1/2 z-50 -translate-x-1/2 rounded-lg border-2 border-game-gold bg-[oklch(0.15_0.05_265/0.95)] px-4 py-2 font-game text-lg tracking-wide text-background">
          {notice}
        </p>
      )}
    </main>
  );
}

/** Tela cheia + paisagem no celular (precisa ser chamado por um toque). */
function goImmersive() {
  if (typeof window === "undefined" || !window.matchMedia("(pointer: coarse)").matches) return;
  const el = document.documentElement;
  void el.requestFullscreen?.().then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape")).catch(() => {});
}

/** Com o menu na tela, baixa em segundo plano as artes da seleção, o código do jogo (Phaser) e
 *  todas as imagens das partidas, já decodificadas: assim o mapa abre sem esperar. */
function useWarmUp() {
  useEffect(() => {
    const hasIdle = typeof window.requestIdleCallback === "function";
    const idle = (cb: () => void) => (hasIdle ? window.requestIdleCallback(cb, { timeout: 1500 }) : window.setTimeout(cb, 600));
    const id = idle(() => {
      preloadSelectArt();
      void import("../game/startGame").then((m) => m.warmGameAssets()).catch(() => {});
    });
    return () => (hasIdle ? window.cancelIdleCallback(id) : window.clearTimeout(id));
  }, []);
}

type GameHandle = {
  destroy: (a: boolean, b: boolean) => void;
  events: { emit: (e: string, ...args: unknown[]) => void; on: (e: string, f: (...args: never[]) => void) => void };
};

function Game({ mode, ch, party, map, online, onResult, onAgain, onExit }: {
  mode: Mode; ch: CharacterId; party?: PartyGame | undefined; map?: string | undefined; online?: Online | undefined;
  onResult: (won: boolean, winner: string) => void; onAgain: () => void; onExit: () => void;
}) {
  const resultRef = useRef(onResult);
  resultRef.current = onResult;
  const ref = useRef<HTMLDivElement>(null);
  const gameRef = useRef<GameHandle | null>(null);
  /** null = partida rolando; senão: resultado e quem venceu. */
  const [end, setEnd] = useState<null | { won: boolean; winner: string }>(null);
  const [training, setTraining] = useState(false);
  /** Progresso do carregamento (0–1) até a cena ficar pronta; null = partida já na tela. */
  const [loading, setLoading] = useState<number | null>(0);
  useEffect(() => {
    let game: GameHandle | undefined;
    let cancelled = false;
    import("../game/startGame").then(({ startGame }) => {
      if (cancelled || !ref.current) return;
      game = startGame(ref.current, { mode, character: ch, ...(party ? { party } : {}), ...(map ? { map } : {}) }) as unknown as GameHandle;
      game.events.on("load-progress", (p: number) => setLoading((v) => (v === null ? null : Math.max(v, p))));
      game.events.on("match-ready", () => setLoading(null));
      game.events.on("match-end", (won: boolean, winner: string) => {
        setEnd({ won, winner });
        resultRef.current(won, winner);
      });
      gameRef.current = game;
    });
    return () => {
      cancelled = true;
      game?.destroy(true, false);
      gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="absolute inset-0">
      {/* O canvas ocupa só a área segura: o HUD do Phaser não fica sob o entalhe/câmera.
          O tamanho do jogo vem de gameSizeFor (preenche a tela sem tarjas). */}
      <div ref={ref} className="safe-area-box" />
      {loading !== null && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-[3vmin] bg-[oklch(0.17_0.06_268)]" role="status" aria-label="Carregando">
          <span className="font-game text-[6vmin] tracking-wide text-game-gold drop-shadow-[0_0.5vmin_0_oklch(0.3_0.1_30)]">CARREGANDO</span>
          <div className="h-[2vmin] w-[40vmin] overflow-hidden rounded-full border-[0.4vmin] border-game-gold bg-[oklch(0.12_0.04_265)]">
            <div className="h-full bg-gradient-to-r from-[oklch(0.66_0.22_35)] to-game-gold transition-[width] duration-150" style={{ width: `${Math.round(loading * 100)}%` }} />
          </div>
        </div>
      )}
      <div
        style={mode === "multi" ? { bottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)" } : { top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)", right: "calc(env(safe-area-inset-right, 0px) + 0.75rem)" }}
        className={mode === "multi" ? "absolute left-1/2 z-20 -translate-x-1/2" : "absolute z-20 flex gap-2"}
      >
        {mode === "single" && (
          <button className="game-btn-sm" onKeyDown={e => { if (e.code === "Space") e.preventDefault(); }} onClick={e => { e.currentTarget.blur(); gameRef.current?.events.emit("spawn-dummy"); }}>+ Dummy</button>
        )}
        {mode === "single" && (
          <button className="game-btn-sm" onKeyDown={e => { if (e.code === "Space") e.preventDefault(); }} onClick={e => { e.currentTarget.blur(); setTraining(v => !v); }}>Ajustes</button>
        )}
        <button className="game-btn-sm" onClick={onExit}>Menu</button>
      </div>
      {mode === "single" && training && !end && (
        <div className="absolute z-20" style={{ top: "calc(env(safe-area-inset-top, 0px) + 3.75rem)", right: "calc(env(safe-area-inset-right, 0px) + 0.75rem)" }}>
          <TrainingPanel send={cmd => gameRef.current?.events.emit("training", cmd)} onClose={() => setTraining(false)} />
        </div>
      )}
      {!end && <TouchControls character={ch} />}
      {end && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-overlay">
          <div className="flex flex-col items-center gap-5 text-center">
            <h2 className="font-game text-[8vmin] text-game-gold drop-shadow-[0_4px_0_oklch(0.3_0.1_30)]">
              {end.won ? "VITÓRIA!" : "DERROTA"}
            </h2>
            {!end.won && end.winner && <p className="font-game text-[3vmin] text-background">Venceu: {end.winner}</p>}
            <div className="flex gap-4">
              {online && <button className="game-btn" onClick={onAgain}>{online === "custom" ? "VOLTAR À SALA" : "JOGAR DE NOVO"}</button>}
              <button className="game-btn" onClick={onExit}>SAIR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
