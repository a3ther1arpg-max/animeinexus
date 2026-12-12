import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { SCREEN_IMAGES } from "@/game/fighterAssets";
import type { CharacterId, PartyGame } from "@/game/net";
import { TouchControls } from "@/components/game/TouchControls";
import { TrainingPanel } from "@/components/game/TrainingPanel";
import { MapPicker } from "@/components/game/MapPicker";
import { CharacterPicker, Stage } from "@/components/game/CharacterPicker";
import { preloadSelectArt } from "@/components/game/selectArt";
import { CustomRoom, OnlineMenu, Queue, type RoomSession, type Started } from "@/components/game/Online";
import { TRAINING_GROUND } from "@/game/maps";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Anime Nexus — Goku, Naruto, Luffy, Frieren, Jotaro, Itadori e Sung Jinwoo" },
      { name: "description", content: "Luta de plataforma 2D com Goku, Naruto, Luffy, Frieren, Jotaro, Itadori e Sung Jinwoo: treino solo, 1v1 e batalha de 4 online." },
      { property: "og:title", content: "Anime Nexus — Goku, Naruto, Luffy, Frieren, Jotaro, Itadori e Sung Jinwoo" },
      { property: "og:description", content: "Treino solo, 1v1 e 1v1v1v1 online entre Goku, Naruto, Luffy, Frieren, Jotaro, Itadori e Sung Jinwoo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Mode = "single" | "multi";
type Online = "duel" | "ffa" | "custom";
type Screen =
  | { s: "menu" }
  | { s: "select" }
  | { s: "maps"; ch: CharacterId }
  | { s: "online" }
  | { s: "queue-pick"; mode: "duel" | "ffa" }
  | { s: "queue"; mode: "duel" | "ffa"; ch: CharacterId }
  | { s: "room" }
  | { s: "game"; mode: Mode; ch: CharacterId; party?: PartyGame; map?: string; online?: Online };

function Index() {
  const [screen, setScreen] = useState<Screen>({ s: "menu" });
  /** Sala personalizada aberta: volta para ela depois de cada partida. */
  const [room, setRoom] = useState<RoomSession | null>(null);
  const play = (online: Online, s: Started) => setScreen({ s: "game", mode: "multi", ch: s.ch, party: s.party, map: s.map, online });
  const closeRoom = () => {
    room?.link.close();
    setRoom(null);
  };
  return (
    <main className="relative flex h-dvh w-screen items-center justify-center overflow-hidden bg-foreground">
      {screen.s === "menu" && <Menu onPick={(mode) => setScreen(mode === "single" ? { s: "select" } : { s: "online" })} />}
      {screen.s === "select" && <CharacterPicker onBack={() => setScreen({ s: "menu" })} onPick={(ch) => setScreen({ s: "maps", ch })} />}
      {screen.s === "maps" && (
        <MapPicker
          training
          onBack={() => setScreen({ s: "select" })}
          onPick={(map) => setScreen({ s: "game", mode: "single", ch: screen.ch, ...(map === TRAINING_GROUND ? {} : { map }) })}
        />
      )}
      {screen.s === "online" && (
        <OnlineMenu onBack={() => setScreen({ s: "menu" })} onPick={(m) => setScreen(m === "custom" ? { s: "room" } : { s: "queue-pick", mode: m })} />
      )}
      {screen.s === "queue-pick" && (
        <CharacterPicker
          title={screen.mode === "duel" ? "1v1: escolha seu personagem" : "4 jogadores: escolha seu personagem"}
          onBack={() => setScreen({ s: "online" })}
          onPick={(ch) => setScreen({ s: "queue", mode: screen.mode, ch })}
        />
      )}
      {screen.s === "queue" && (
        <Queue mode={screen.mode} ch={screen.ch} onBack={() => setScreen({ s: "online" })} onStart={(s) => play(screen.mode, s)} />
      )}
      {screen.s === "room" && (
        <CustomRoom
          session={room}
          onSession={setRoom}
          onBack={() => {
            closeRoom();
            setScreen({ s: "online" });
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
          onAgain={() => {
            // Partida online acabou: sala personalizada volta para a sala; fila entra de novo.
            if (screen.online === "custom") setScreen({ s: "room" });
            else {
              screen.party?.link.close();
              if (screen.online) setScreen({ s: "queue", mode: screen.online, ch: screen.ch });
            }
          }}
          onExit={() => {
            if (screen.online === "custom") closeRoom();
            else screen.party?.link.close();
            setScreen({ s: screen.mode === "multi" ? "online" : "menu" });
          }}
        />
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

/** Com o menu na tela, baixa em segundo plano as artes da seleção e o código do jogo (Phaser). */
function useWarmUp() {
  useEffect(() => {
    const hasIdle = typeof window.requestIdleCallback === "function";
    const idle = (cb: () => void) => (hasIdle ? window.requestIdleCallback(cb, { timeout: 1500 }) : window.setTimeout(cb, 600));
    const id = idle(() => {
      preloadSelectArt();
      void import("../game/startGame").catch(() => {});
    });
    return () => (hasIdle ? window.cancelIdleCallback(id) : window.clearTimeout(id));
  }, []);
}

function Menu({ onPick }: { onPick: (m: Mode) => void }) {
  useWarmUp();
  const pick = (m: Mode) => { goImmersive(); onPick(m); };
  return (
    <Stage>
      <img src={SCREEN_IMAGES.menu} alt="Anime Nexus" className="absolute inset-0 h-full w-full select-none" draggable={false} />
      <button aria-label="Singleplayer" className="absolute left-[29.5%] top-[65.5%] h-[10%] w-[41%] cursor-pointer rounded-full" onClick={() => pick("single")} />
      <button aria-label="Multiplayer" className="absolute left-[30.5%] top-[78.5%] h-[10.5%] w-[39%] cursor-pointer rounded-full" onClick={() => pick("multi")} />
    </Stage>
  );
}

type GameHandle = {
  destroy: (a: boolean, b: boolean) => void;
  events: { emit: (e: string, ...args: unknown[]) => void; on: (e: string, f: (...args: never[]) => void) => void };
};

function Game({ mode, ch, party, map, online, onAgain, onExit }: {
  mode: Mode; ch: CharacterId; party?: PartyGame | undefined; map?: string | undefined; online?: Online | undefined; onAgain: () => void; onExit: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const gameRef = useRef<GameHandle | null>(null);
  /** null = partida rolando; senão: resultado e quem venceu. */
  const [end, setEnd] = useState<null | { won: boolean; winner: string }>(null);
  const [training, setTraining] = useState(false);
  useEffect(() => {
    let game: GameHandle | undefined;
    let cancelled = false;
    import("../game/startGame").then(({ startGame }) => {
      if (cancelled || !ref.current) return;
      game = startGame(ref.current, { mode, character: ch, ...(party ? { party } : {}), ...(map ? { map } : {}) }) as unknown as GameHandle;
      game.events.on("match-end", (won: boolean, winner: string) => setEnd({ won, winner }));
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
          A largura do jogo continua vindo de gameWidthFor (960–1260 × 540). */}
      <div ref={ref} className="safe-area-box" />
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
