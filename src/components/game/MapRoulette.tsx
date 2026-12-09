import { useEffect, useState } from "react";
import { MAPS, findMap, mapImage, mapThumb } from "@/game/maps";
import { RANDOM_MAP, type WheelSlice } from "@/game/lobby";

/**
 * Roleta dos mapas votados: o destaque corre pelas opções desacelerando até parar na fatia
 * sorteada (decidida pelo anfitrião, igual em todas as telas). Aleatório revela o mapa no fim.
 */
export function MapRoulette({
  wheel,
  slice,
  map,
  onDone,
}: {
  wheel: WheelSlice[];
  slice: number;
  map: string;
  onDone: () => void;
}) {
  const total = wheel.reduce((a, s) => a + s.weight, 0);
  const [at, setAt] = useState(0);
  const [stopped, setStopped] = useState(wheel.length < 2);

  useEffect(() => {
    if (wheel.length < 2) {
      const t = setTimeout(onDone, 1800);
      return () => clearTimeout(t);
    }
    // Voltas completas + a fatia sorteada; cada passo um pouco mais lento.
    const steps = wheel.length * 4 + slice;
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      i++;
      setAt(i % wheel.length);
      if (i >= steps) {
        setStopped(true);
        timer = setTimeout(onDone, 1800);
        return;
      }
      timer = setTimeout(tick, 70 + (i / steps) ** 3 * 420);
    };
    timer = setTimeout(tick, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const final = findMap(map) ?? MAPS[0]!;
  return (
    <div className="relative aspect-video w-[min(100vw,177.78dvh)] overflow-hidden">
      <img
        src={mapImage(
          stopped
            ? final.id
            : ((wheel[at]?.map === RANDOM_MAP ? MAPS[0]!.id : wheel[at]?.map) ?? final.id),
        )}
        alt=""
        className="absolute inset-0 h-full w-full scale-110 object-cover blur-md brightness-[0.35] transition-all"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-[4%]">
        <h2 className="font-game text-[5vmin] text-game-gold drop-shadow-[0_3px_0_oklch(0.3_0.1_30)]">
          ROLETA DE MAPAS
        </h2>
        <div className="flex flex-wrap items-end justify-center gap-[2vmin] px-[4%]">
          {wheel.map((s, i) => {
            const m = s.map === RANDOM_MAP ? undefined : findMap(s.map);
            const lit = i === (stopped ? slice : at);
            return (
              <div
                key={s.map}
                className={`flex w-[22vmin] flex-col items-center gap-1 transition-transform ${lit ? "scale-110" : "opacity-60"}`}
              >
                <div
                  className={`relative aspect-video w-full overflow-hidden rounded-md border-[3px] ${
                    lit ? "select-glow border-game-gold" : "border-game-gold/40"
                  }`}
                >
                  <img
                    src={mapThumb(m?.id ?? MAPS[0]!.id)}
                    alt=""
                    className={`h-full w-full object-cover ${m ? "" : "blur-sm brightness-50"}`}
                  />
                  {!m && (
                    <span className="absolute inset-0 flex items-center justify-center font-game text-[6vmin] text-game-gold">
                      ?
                    </span>
                  )}
                </div>
                <span className="font-game text-[2vmin] text-background">
                  {m?.name ?? "Aleatório"}
                </span>
                <span className="font-game text-[2.4vmin] text-game-gold">
                  {Math.round((s.weight / total) * 100)}%
                </span>
              </div>
            );
          })}
        </div>
        <p
          className={`font-game text-[4.4vmin] text-game-gold transition-opacity ${stopped ? "opacity-100" : "opacity-0"}`}
        >
          {final.name}
        </p>
      </div>
    </div>
  );
}
