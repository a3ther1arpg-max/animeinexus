import { useEffect, useState } from "react";
import type { CharacterId } from "@/game/net";
import { NAMES, PAGES, nextPagePick, pageFor, stepRoster } from "@/game/selection";
import { SELECT_ART, preloadSelectArt } from "./selectArt";

/** Caixa 16:9 que cabe na tela; filhos posicionados em %. */
export function Stage({ children }: { children: React.ReactNode }) {
  return <div className="relative aspect-video w-[min(100vw,177.78dvh)]">{children}</div>;
}

/** Posição das 3 cartas na arte da seleção (esquerda, meio, direita); igual em todas as artes. */
const SLOT_CLASS = ["left-[31.4%]", "left-[44.5%]", "left-[57.2%]"];

export function CharacterPicker({
  onPick,
  onBack,
  title,
}: {
  onPick: (c: CharacterId) => void;
  onBack?: () => void;
  title?: string;
}) {
  const [ch, setCh] = useState<CharacterId | null>(null);
  const hot = "absolute cursor-pointer";
  const page = pageFor(ch);
  const next = nextPagePick(page);
  useEffect(preloadSelectArt, []);
  const shown = ch ?? "none";
  return (
    <Stage>
      {/* Todas as artes ficam montadas e já decodificadas; só a do destaque aparece (sem piscar). */}
      {(Object.keys(SELECT_ART) as (keyof typeof SELECT_ART)[]).map((k) => (
        <img
          key={k}
          src={SELECT_ART[k]}
          alt={
            k === shown ? (ch ? `Seleção: ${NAMES[ch]} destacado` : "Seleção de personagem") : ""
          }
          aria-hidden={k !== shown}
          decoding="async"
          fetchPriority={k === shown ? "high" : "low"}
          className={`absolute inset-0 h-full w-full select-none ${k === shown ? "" : "invisible"}`}
          draggable={false}
        />
      ))}
      {PAGES[page]!.map((c, i) => (
        <button
          key={c}
          aria-label={NAMES[c]}
          aria-pressed={ch === c}
          className={`${hot} ${SLOT_CLASS[i]} top-[37.5%] h-[22.5%] w-[11.8%] rounded-sm transition-shadow ${ch === c ? "select-glow" : ""}`}
          onClick={() => setCh(c)}
        />
      ))}
      <button className="game-btn-sm absolute right-[2%] top-[3%] z-10" onClick={() => setCh(next)}>
        {NAMES[next]}
      </button>
      <button
        aria-label="Anterior"
        className={`${hot} left-[27%] top-[44%] h-[10%] w-[4%]`}
        onClick={() => setCh((c) => stepRoster(c, -1))}
      />
      <button
        aria-label="Próximo"
        className={`${hot} left-[69.5%] top-[44%] h-[10%] w-[4%]`}
        onClick={() => setCh((c) => stepRoster(c, 1))}
      />
      <button
        aria-label="Select"
        disabled={!ch}
        className={`${hot} left-[36.5%] top-[77.5%] h-[12.5%] w-[27%] disabled:cursor-not-allowed`}
        onClick={() => ch && onPick(ch)}
      />
      <p className="absolute top-[64%] w-full text-center font-game text-[3.4vmin] text-game-gold drop-shadow-[0_2px_0_oklch(0.2_0.05_30)]">
        {ch ? NAMES[ch] : (title ?? "Escolha seu personagem")}
      </p>
      {onBack && (
        <button className="game-btn-sm absolute left-[2%] top-[3%] z-10" onClick={onBack}>
          ← Voltar
        </button>
      )}
    </Stage>
  );
}
