import type { CharacterId } from "./net";

/** Ordem do carrossel da seleção (setas ◀ ▶). */
export const ROSTER: CharacterId[] = ["naruto", "goku", "luffy", "frieren", "jotaro", "itadori"];
export const NAMES: Record<CharacterId, string> = {
  naruto: "NARUTO",
  goku: "GOKU",
  luffy: "LUFFY",
  frieren: "FRIEREN",
  jotaro: "JOTARO",
  itadori: "ITADORI",
};

/**
 * Páginas da faixa de 3 cartas, cada uma com sua arte pronta. A página 2 é a arte jotaro/select.webp
 * (Luffy, Frieren e Jotaro nas posições originais); a página 3 é itadori/select.webp.
 */
export const PAGES: [CharacterId, CharacterId, CharacterId][] = [
  ["naruto", "goku", "luffy"],
  ["goku", "luffy", "frieren"],
  ["luffy", "frieren", "jotaro"],
  ["frieren", "jotaro", "itadori"],
];

/** Página mostrada com `ch` destacado (cada arte pronta mostra uma faixa fixa). */
export function pageFor(ch: CharacterId | null): number {
  if (ch === "itadori") return 3;
  if (ch === "jotaro") return 2;
  if (ch === "luffy" || ch === "frieren") return 1;
  return 0;
}

/** Botão do canto: pula para a próxima página já destacando o personagem novo dela. */
export function nextPagePick(page: number): CharacterId {
  return (["frieren", "jotaro", "itadori", "naruto"] as const)[page] ?? "naruto";
}

/** Setas: anda no carrossel inteiro, com volta. */
export function stepRoster(ch: CharacterId | null, d: number): CharacterId {
  const i = ROSTER.indexOf(ch ?? "goku");
  return ROSTER[(i + d + ROSTER.length) % ROSTER.length] ?? "naruto";
}
