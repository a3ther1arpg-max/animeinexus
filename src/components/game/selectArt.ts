import { SCREEN_IMAGES } from "@/game/fighterAssets";
import type { CharacterId } from "@/game/net";

/** Todas as artes da seleção (uma por destaque). */
export const SELECT_ART: Record<CharacterId | "none", string> = {
  none: SCREEN_IMAGES.select_new,
  frieren: SCREEN_IMAGES.select_frieren,
  naruto: SCREEN_IMAGES.select_naruto_new,
  goku: SCREEN_IMAGES.select_goku_new,
  luffy: SCREEN_IMAGES.select_luffy,
  jotaro: SCREEN_IMAGES.select_jotaro,
  itadori: SCREEN_IMAGES.select_itadori,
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
