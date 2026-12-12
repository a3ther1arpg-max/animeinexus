import { useRef, useState } from "react";
import {
  DEFAULT_TOUCH_LAYOUT,
  SIZE_MAX,
  SIZE_MIN,
  TOUCH_BUTTONS,
  buttonStyle,
  clampButton,
  loadTouchLayout,
  saveTouchLayout,
  touchArt,
  type TouchId,
  type TouchLayout,
} from "@/game/touchLayout";
import { MENU_ART } from "./MainMenu";

const tool =
  "cursor-pointer rounded-[1vmin] border-[0.4vmin] border-game-gold bg-gradient-to-b from-[oklch(0.62_0.22_30)] to-game-red px-[2vmin] py-[1vmin] font-game text-[3vmin] tracking-wide text-game-gold transition hover:brightness-115 active:scale-95";

/**
 * Editor do HUD de toque, em tela cheia (do mesmo tamanho que o jogo usa): arraste cada botão;
 * o selecionado muda de tamanho na barra de cima. Salvar grava no aparelho.
 */
export function TouchEditor({ onClose }: { onClose: () => void }) {
  const [layout, setLayout] = useState<TouchLayout>(() => loadTouchLayout());
  const [sel, setSel] = useState<TouchId>("punch");
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: TouchId; dx: number; dy: number } | null>(null);

  const move = (id: TouchId, patch: Partial<TouchLayout[TouchId]>) =>
    setLayout((l) => ({ ...l, [id]: clampButton({ ...l[id], ...patch }) }));
  const toPct = (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };
  const current = TOUCH_BUTTONS.find((b) => b.id === sel)!;

  return (
    <div ref={area} className="fixed inset-0 z-50 touch-none select-none overflow-hidden bg-foreground">
      <img src={MENU_ART} alt="" className="absolute inset-0 h-full w-full object-cover brightness-[0.3]" />
      {/* Linhas guia: metade da tela e as bordas seguras. */}
      <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-background/20" />
      <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-background/20" />

      {TOUCH_BUTTONS.map((b) => (
        <button
          key={b.id}
          type="button"
          aria-label={`Mover ${b.label}`}
          style={buttonStyle(layout[b.id])}
          className={`absolute cursor-grab touch-none rounded-full outline-offset-[0.4vmin] active:cursor-grabbing ${
            sel === b.id ? "outline outline-[0.6vmin] outline-game-gold" : "outline outline-[0.3vmin] outline-background/30"
          }`}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setSel(b.id);
            const p = toPct(e);
            drag.current = { id: b.id, dx: layout[b.id].x - p.x, dy: layout[b.id].y - p.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== b.id) return;
            const p = toPct(e);
            move(b.id, { x: p.x + d.dx, y: p.y + d.dy });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <img src={touchArt(b.art)} alt="" draggable={false} className="pointer-events-none h-full w-full object-contain" />
        </button>
      ))}

      {/* Barra de ferramentas no topo, no meio. */}
      <div className="absolute left-1/2 top-[calc(env(safe-area-inset-top,0px)+1.5vmin)] flex -translate-x-1/2 flex-wrap items-center justify-center gap-[1.5vmin] rounded-[1.5vmin] border-[0.4vmin] border-game-gold bg-[oklch(0.15_0.05_265/0.92)] px-[2vmin] py-[1.2vmin]">
        <span className="min-w-[22vmin] font-game text-[3vmin] tracking-wide text-game-gold">{current.label.toUpperCase()}</span>
        <label className="flex items-center gap-[1vmin] font-game text-[2.6vmin] text-background">
          TAMANHO
          <input
            type="range"
            min={SIZE_MIN}
            max={SIZE_MAX}
            step={0.5}
            value={layout[sel].size}
            onChange={(e) => move(sel, { size: Number(e.target.value) })}
            className="w-[22vmin] accent-[oklch(0.84_0.17_85)]"
          />
        </label>
        <button className={tool} onClick={() => move(sel, DEFAULT_TOUCH_LAYOUT[sel])}>
          PADRÃO DESTE
        </button>
        <button className={tool} onClick={() => setLayout({ ...DEFAULT_TOUCH_LAYOUT })}>
          TUDO PADRÃO
        </button>
        <button className={tool} onClick={onClose}>
          CANCELAR
        </button>
        <button
          className={tool}
          onClick={() => {
            saveTouchLayout(layout);
            onClose();
          }}
        >
          SALVAR
        </button>
      </div>
    </div>
  );
}
