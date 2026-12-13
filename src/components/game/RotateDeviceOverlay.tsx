import { useEffect, useState } from "react";
import { RotateCw, Smartphone } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";

/** Celular/tablet (toque) segurado em pé. */
const PORTRAIT_TOUCH = "(orientation: portrait) and (pointer: coarse)";

function usePortraitTouch() {
  // Começa falso para o HTML do servidor e o primeiro render do cliente baterem (sem window no SSR).
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(PORTRAIT_TOUCH);
    const update = () => setPortrait(mql.matches);
    update();
    mql.addEventListener("change", update);
    // Alguns navegadores só atualizam o tamanho depois do evento de rotação.
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      mql.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return portrait;
}

/**
 * Tela "Gire o aparelho": cobre tudo no celular em retrato e some sozinha ao deitar o aparelho.
 * Só no jogo: a página inicial (apresentação e downloads) funciona em pé.
 */
export function RotateDeviceOverlay() {
  const portrait = usePortraitTouch();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (!portrait || path === "/") return null;
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label="Gire o aparelho"
      className="rotate-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 px-8 text-center"
    >
      <div className="relative flex size-36 items-center justify-center">
        <RotateCw aria-hidden className="absolute size-36 text-game-gold/30" strokeWidth={1.2} />
        <Smartphone aria-hidden className="rotate-phone size-20 text-game-gold" strokeWidth={1.6} />
      </div>
      <h2 className="font-game text-4xl tracking-wide text-game-gold drop-shadow-[0_3px_0_oklch(0.3_0.1_30)]">
        GIRE O APARELHO
      </h2>
      <p className="max-w-xs font-game text-xl tracking-wide text-white/85">
        Deite o celular na horizontal para entrar na arena!
      </p>
    </div>
  );
}
