import { useEffect, useRef, useState } from "react";
import { SCREEN_IMAGES } from "@/game/fighterAssets";
import { MAPS, TRAINING_GROUND, mapImage, mapThumb } from "@/game/maps";
import { RANDOM_MAP } from "@/game/lobby";

type Option = { id: string; name: string; full: string; thumb: string; random?: boolean };

const OPTIONS: Option[] = MAPS.map((m) => ({
  id: m.id,
  name: m.name,
  full: mapImage(m.id),
  thumb: mapThumb(m.id),
}));
/** Online: deixa a roleta decidir (e dá mais chance ao mapa que o outro escolheu). */
const RANDOM: Option = {
  id: RANDOM_MAP,
  name: "Aleatório",
  full: mapImage(MAPS[0]!.id),
  thumb: mapThumb(MAPS[0]!.id),
  random: true,
};
const TRAINING: Option = {
  id: TRAINING_GROUND,
  name: "Campo de Treino",
  full: SCREEN_IMAGES.training,
  thumb: SCREEN_IMAGES.training,
};

/**
 * Seleção de mapa: grade com todos os mapas à esquerda e a prévia grande do escolhido à direita.
 * No treino, o primeiro card é o campo de treino original (chão infinito).
 */
export function MapPicker({
  onPick,
  onBack,
  training = false,
  random = false,
  action = "LUTAR!",
  note,
}: {
  onPick: (id: string) => void;
  onBack: () => void;
  training?: boolean;
  /** Primeiro card = Aleatório (multiplayer). */
  random?: boolean;
  action?: string;
  note?: string;
}) {
  const options = training ? [TRAINING, ...OPTIONS] : random ? [RANDOM, ...OPTIONS] : OPTIONS;
  const [sel, setSel] = useState(options[0]!);
  const index = options.findIndex((o) => o.id === sel.id);
  const step = (d: number) => setSel(options[(index + d + options.length) % options.length]!);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    gridRef.current
      ?.querySelector<HTMLElement>(`[data-map="${sel.id}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [sel.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowDown") step(4);
      else if (e.key === "ArrowUp") step(-4);
      else if (e.key === "Enter") onPick(sel.id);
      else if (e.key === "Escape") onBack();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <div className="relative aspect-video w-[min(100vw,177.78dvh)] overflow-hidden">
      <img
        src={sel.full}
        alt=""
        className="absolute inset-0 h-full w-full scale-110 object-cover blur-md brightness-[0.35]"
      />
      <div className="absolute inset-0 flex gap-[2%] p-[2%] pt-[7%]">
        <div
          ref={gridRef}
          className="grid h-full w-[56%] auto-rows-min grid-cols-4 gap-[1.6vmin] overflow-y-auto overscroll-contain p-[1vmin] [scrollbar-color:var(--game-gold)_transparent] [scrollbar-width:thin]"
        >
          {options.map((o) => (
            <button
              key={o.id}
              data-map={o.id}
              aria-label={o.name}
              aria-pressed={o.id === sel.id}
              onClick={() => setSel(o)}
              onDoubleClick={() => onPick(o.id)}
              className={`group relative aspect-video overflow-hidden rounded-md border-2 transition-transform hover:-translate-y-0.5 ${
                o.id === sel.id ? "select-glow border-game-gold" : "border-game-gold/40"
              }`}
            >
              <img
                src={o.thumb}
                alt=""
                loading="lazy"
                draggable={false}
                className={`h-full w-full object-cover ${o.random ? "blur-sm brightness-50" : ""}`}
              />
              {o.random && (
                <span className="absolute inset-0 flex items-center justify-center font-game text-[6vmin] text-game-gold">
                  ?
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 to-transparent px-1 pt-3 text-left font-game text-[1.9vmin] leading-tight tracking-wide text-game-gold">
                {o.name}
              </span>
            </button>
          ))}
        </div>
        <div className="flex h-full flex-1 flex-col items-center justify-center gap-[3%]">
          <div className="relative w-full overflow-hidden rounded-lg border-[3px] border-game-gold shadow-[0_0_28px_oklch(0.88_0.17_90/0.45)]">
            <img
              src={sel.full}
              alt={`Mapa: ${sel.name}`}
              className={`aspect-video w-full object-cover ${sel.random ? "blur-md brightness-50" : ""}`}
              draggable={false}
            />
            {sel.random && (
              <span className="absolute inset-0 flex items-center justify-center font-game text-[14vmin] text-game-gold drop-shadow-[0_4px_0_oklch(0.2_0.05_30)]">
                ?
              </span>
            )}
            <button
              aria-label="Mapa anterior"
              className="game-btn-sm absolute left-1 top-1/2 -translate-y-1/2"
              onClick={() => step(-1)}
            >
              ‹
            </button>
            <button
              aria-label="Próximo mapa"
              className="game-btn-sm absolute right-1 top-1/2 -translate-y-1/2"
              onClick={() => step(1)}
            >
              ›
            </button>
          </div>
          <p className="text-center font-game text-[4.2vmin] leading-none text-game-gold drop-shadow-[0_3px_0_oklch(0.2_0.05_30)]">
            {sel.name}
          </p>
          <p className="font-game text-[2.2vmin] tracking-wide text-background/80">
            {index + 1} / {options.length}
            {note ? ` · ${note}` : ""}
          </p>
          <button className="game-btn" onClick={() => onPick(sel.id)}>
            {action}
          </button>
        </div>
      </div>
      <h2 className="absolute left-1/2 top-[1.5%] -translate-x-1/2 font-game text-[5vmin] text-game-gold drop-shadow-[0_3px_0_oklch(0.3_0.1_30)]">
        ESCOLHA O MAPA
      </h2>
      <button className="game-btn-sm absolute left-[2%] top-[2.5%] z-10" onClick={onBack}>
        ← Voltar
      </button>
    </div>
  );
}
