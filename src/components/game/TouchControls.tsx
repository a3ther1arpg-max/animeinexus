import { useEffect } from "react";
import { pressTouchAction, resetTouchState, touchState, type Action } from "@/game/touch";
import { SCREEN_IMAGES } from "@/game/fighterAssets";
import type { CharacterId } from "@/game/net";

function Btn({
  img,
  action,
  label,
  className,
  imgClassName = "",
}: {
  img: string;
  action: Action;
  label: string;
  className: string;
  imgClassName?: string;
}) {
  const set = (v: boolean) => (e: React.PointerEvent) => {
    e.preventDefault();
    if (v) e.currentTarget.setPointerCapture(e.pointerId);
    if (v) pressTouchAction(action);
    else touchState[action] = false;
  };
  return (
    <button
      type="button"
      aria-label={label}
      className={`pointer-events-auto touch-none select-none transition-transform active:scale-90 ${className}`}
      onPointerDown={set(true)}
      onPointerUp={set(false)}
      onLostPointerCapture={set(false)}
      onPointerCancel={set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <img
        src={img}
        alt=""
        draggable={false}
        className={`h-full w-full object-contain ${imgClassName}`}
      />
    </button>
  );
}

const TRANSFORM_LABELS: Record<CharacterId, [string, string]> = {
  frieren: ["Despertar", "Cajado"],
  jotaro: ["Star Platinum", "Star Platinum Ultimate"],
  goku: ["Kaioken", "Super Sayajin"],
  naruto: ["Modo Sábio", "Modo 1 cauda"],
  luffy: ["Haki", "Gear Second"],
  itadori: ["Shibuya", "Sukuna (ao cair com 100%)"],
};

/** Margem do aparelho (env(safe-area-inset-*), 0 sem entalhe) + o respiro original em vmin. */
const SAFE_LEFT: React.CSSProperties = {
  left: "calc(env(safe-area-inset-left, 0px) + 3vmin)",
  bottom: "calc(env(safe-area-inset-bottom, 0px) + 4vmin)",
};
const SAFE_RIGHT: React.CSSProperties = {
  right: "calc(env(safe-area-inset-right, 0px) + 3vmin)",
  bottom: "calc(env(safe-area-inset-bottom, 0px) + 4vmin)",
};

/** HUD de toque (só celular): andar, pular, correr (segurar), ataque, especial, carregar e transformações I (K) / II (G). */
export function TouchControls({ character }: { character: CharacterId }) {
  useEffect(() => {
    const clear = () => resetTouchState();
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      clear();
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, []);
  const [t1, t2] = TRANSFORM_LABELS[character];
  const size = "size-[13vmin] max-h-20 max-w-20";
  return (
    <div className="pointer-events-none absolute inset-0 z-10 hidden [@media(pointer:coarse)]:block">
      {/* Bordas seguras: os botões nunca ficam sob o entalhe/câmera, as bordas curvas ou a barra de gestos. */}
      <div style={SAFE_LEFT} className="absolute flex items-end gap-[2vmin]">
        <Btn img={SCREEN_IMAGES.touch_left} action="left" label="Esquerda" className={size} />
        <Btn img={SCREEN_IMAGES.touch_right} action="right" label="Direita" className={size} />
        {/* Descer de plataformas flutuantes (S no teclado). */}
        <Btn
          img={SCREEN_IMAGES.touch_right}
          action="drop"
          label="Descer"
          className={size}
          imgClassName="rotate-90"
        />
      </div>
      <div style={SAFE_RIGHT} className="absolute grid grid-cols-4 items-end gap-[1.5vmin]">
        <Btn
          img={SCREEN_IMAGES.touch_k}
          action="kaioken"
          label={`Transformar I (${t1})`}
          className={size}
        />
        <Btn
          img={SCREEN_IMAGES.touch_g}
          action="ssj"
          label={`Transformar II (${t2})`}
          className={size}
        />
        <Btn
          img={SCREEN_IMAGES.btn_special}
          action="charge"
          label="Carregar energia"
          className={`${size} opacity-90`}
        />
        <Btn img={SCREEN_IMAGES.touch_jump} action="jump" label="Pular" className={size} />
        <Btn img={SCREEN_IMAGES.touch_run} action="run" label="Correr (segurar)" className={size} />
        <Btn
          img={SCREEN_IMAGES.touch_special}
          action="shoot"
          label="Ataque especial"
          className={size}
        />
        <Btn
          img={SCREEN_IMAGES.touch_punch}
          action="punch"
          label="Ataque"
          className={`${size} col-span-2 justify-self-center`}
        />
      </div>
    </div>
  );
}
