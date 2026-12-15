import { useEffect, useState } from "react";
import { pressTouchAction, resetTouchState, touchState, type Action } from "@/game/touch";
import { TOUCH_BUTTONS, buttonStyle, loadTouchLayout, parseTouchLayout, touchArt, type TouchLayout } from "@/game/touchLayout";
import type { CharacterId } from "@/game/net";

function Btn({ img, action, label, style }: { img: string; action: Action; label: string; style: React.CSSProperties }) {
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
      style={style}
      className="pointer-events-auto absolute touch-none select-none transition-transform active:scale-90"
      onPointerDown={set(true)}
      onPointerUp={set(false)}
      onLostPointerCapture={set(false)}
      onPointerCancel={set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <img src={img} alt="" draggable={false} className="h-full w-full object-contain drop-shadow-[0_0.6vmin_0.4vmin_oklch(0_0_0/0.45)]" />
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
  sung: ["Monarca Incompleto", "Monarca das Sombras"],
  tanjiro: ["Hinokami Kagura", "Tanjiro Demônio"],
  ichigo: ["Bankai", "Máscara Hollow"],
};

/** Layout salvo no editor (Configurações > HUD CELULAR); acompanha mudanças feitas em outra aba. */
export function useTouchLayout(): TouchLayout {
  const [layout, setLayout] = useState<TouchLayout>(() => parseTouchLayout(null));
  useEffect(() => {
    const read = () => setLayout(loadTouchLayout());
    read();
    window.addEventListener("nexus:touch", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("nexus:touch", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return layout;
}

/** HUD de toque (só celular). Cada botão fica onde o jogador deixou no editor, dentro da área segura. */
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
  const layout = useTouchLayout();
  const [t1, t2] = TRANSFORM_LABELS[character];
  return (
    <div className="pointer-events-none absolute inset-0 z-10 hidden [@media(pointer:coarse)]:block">
      {TOUCH_BUTTONS.map((b) => (
        <Btn
          key={b.id}
          img={touchArt(b.art)}
          action={b.action}
          label={b.id === "kaioken" ? `${b.label} (${t1})` : b.id === "ssj" ? `${b.label} (${t2})` : b.label}
          style={buttonStyle(layout[b.id])}
        />
      ))}
    </div>
  );
}
