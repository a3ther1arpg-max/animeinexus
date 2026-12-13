import { useEffect, useState } from "react";
import type { CharacterId } from "@/game/net";
import { PICK_NAMES, cardsFor, resolvePick, stepPick, type Pick } from "@/game/selection";
import { SELECT_ART, preloadSelectArt } from "./selectArt";

/**
 * Tela cheia sem tarjas: a arte `bg` cobre a tela inteira (qualquer proporção, celular ou PC) e
 * os filhos ficam numa caixa 16:9 no meio, posicionados em %. `look` escurece/desfoca a arte;
 * `blurBg` = a arte de dentro da caixa tem desenho próprio (cartas da seleção): fora dela vai uma
 * cópia desfocada, para não aparecer emenda.
 */
export function Stage({ children, bg, look = "", blurBg = false }: { children: React.ReactNode; bg?: string; look?: string; blurBg?: boolean }) {
  return (
    // overflow-clip (e não hidden): corta igual, mas não deixa o navegador rolar o fundo para o lado
    // quando um painel desliza para fora da área 16:9.
    <div className="absolute inset-0 overflow-clip">
      {bg && (
        <img
          src={bg}
          alt=""
          aria-hidden
          draggable={false}
          className={`absolute inset-0 h-full w-full select-none object-cover ${blurBg ? "scale-110 blur-lg brightness-[0.45]" : ""} ${look}`}
        />
      )}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative aspect-video w-[min(100vw,177.78dvh)]">{children}</div>
      </div>
    </div>
  );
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
  const [ch, setCh] = useState<Pick | null>(null);
  const hot = "absolute cursor-pointer";
  useEffect(preloadSelectArt, []);
  // Sem destaque ainda: a arte do aleatório (mesma faixa de cartas), com o Select desligado.
  const shown: Pick = ch ?? "random";
  return (
    <Stage bg={SELECT_ART[shown]} blurBg>
      {/* Todas as artes ficam montadas e já decodificadas; só a do destaque aparece (sem piscar). */}
      {(Object.keys(SELECT_ART) as (keyof typeof SELECT_ART)[]).map((k) => (
        <img
          key={k}
          src={SELECT_ART[k]}
          alt={
            k === shown ? (ch ? `Seleção: ${PICK_NAMES[ch]} destacado` : "Seleção de personagem") : ""
          }
          aria-hidden={k !== shown}
          decoding="async"
          fetchPriority={k === shown ? "high" : "low"}
          className={`absolute inset-0 h-full w-full select-none ${k === shown ? "" : "invisible"}`}
          draggable={false}
        />
      ))}
      {cardsFor(ch).map((c, i) => (
        <button
          key={c}
          aria-label={PICK_NAMES[c]}
          aria-pressed={ch === c}
          className={`${hot} ${SLOT_CLASS[i]} top-[37.5%] h-[22.5%] w-[11.8%] rounded-sm transition-shadow ${ch === c ? "select-glow" : ""}`}
          onClick={() => setCh(c)}
        />
      ))}
      <button
        aria-label="Anterior"
        className={`${hot} left-[27%] top-[44%] h-[10%] w-[4%]`}
        onClick={() => setCh((c) => stepPick(c, -1))}
      />
      <button
        aria-label="Próximo"
        className={`${hot} left-[69.5%] top-[44%] h-[10%] w-[4%]`}
        onClick={() => setCh((c) => stepPick(c, 1))}
      />
      <button
        aria-label="Select"
        disabled={!ch}
        className={`${hot} left-[36.5%] top-[77.5%] h-[12.5%] w-[27%] disabled:cursor-not-allowed`}
        onClick={() => ch && onPick(resolvePick(ch))}
      />
      <p className="absolute top-[64%] w-full text-center font-game text-[3.4vmin] text-game-gold drop-shadow-[0_2px_0_oklch(0.2_0.05_30)]">
        {ch ? PICK_NAMES[ch] : (title ?? "Escolha seu personagem")}
      </p>
      {onBack && (
        <button className="game-btn-sm absolute left-[2%] top-[3%] z-10" onClick={onBack}>
          ← Voltar
        </button>
      )}
    </Stage>
  );
}
