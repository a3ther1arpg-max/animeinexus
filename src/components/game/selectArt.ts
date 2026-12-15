import type { Pick } from "@/game/selection";

/**
 * Arte da seleção de cada destaque (public/fighters-v2/select/<id>.webp, 1672x941). Cada uma já
 * traz as 3 cartas de cardsFor(destaque) nas mesmas posições.
 */
export const SELECT_ART: Record<Pick, string> = {
  random: "/fighters-v2/select/random.webp",
  naruto: "/fighters-v2/select/naruto.webp",
  goku: "/fighters-v2/select/goku.webp",
  luffy: "/fighters-v2/select/luffy.webp",
  frieren: "/fighters-v2/select/frieren.webp",
  jotaro: "/fighters-v2/select/jotaro.webp",
  itadori: "/fighters-v2/select/itadori.webp",
  sung: "/fighters-v2/select/sung.webp",
  tanjiro: "/fighters-v2/select/tanjiro.webp",
  ichigo: "/fighters-v2/select/ichigo.webp",
};

let preloaded = false;
/** Baixa as artes da seleção antes de precisar (chame no menu): trocar de personagem fica instantâneo. */
export function preloadSelectArt(): void {
  if (preloaded || typeof window === "undefined") return;
  preloaded = true;
  for (const src of Object.values(SELECT_ART)) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    void img.decode?.().catch(() => {});
  }
}
