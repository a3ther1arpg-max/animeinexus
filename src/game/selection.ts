import type { CharacterId } from "./net";

/** Personagens jogáveis, na ordem da seleção. */
export const ROSTER: CharacterId[] = [
  "naruto",
  "goku",
  "luffy",
  "frieren",
  "jotaro",
  "itadori",
  "sung",
  "tanjiro",
  "ichigo",
];
export const NAMES: Record<CharacterId, string> = {
  naruto: "NARUTO",
  goku: "GOKU",
  luffy: "LUFFY",
  frieren: "FRIEREN",
  jotaro: "JOTARO",
  itadori: "ITADORI",
  sung: "SUNG JINWOO",
  tanjiro: "TANJIRO",
  ichigo: "ICHIGO",
};

/** O que dá para destacar na seleção: um personagem ou a carta "?" (sorteia ao confirmar). */
export type Pick = CharacterId | "random";
/** Ordem das cartas (setas ◀ ▶): o aleatório vem primeiro, como na arte. */
export const PICKS: Pick[] = ["random", ...ROSTER];
export const PICK_NAMES: Record<Pick, string> = { random: "ALEATÓRIO", ...NAMES };

/**
 * As 3 cartas mostradas com `pick` destacado: o destacado fica sempre no meio e a faixa dá a volta
 * (aleatório mostra Ichigo · ? · Naruto; Ichigo mostra Tanjiro · Ichigo · ?).
 * Cada destaque tem a sua arte pronta com exatamente essa faixa.
 */
export function cardsFor(pick: Pick | null): [Pick, Pick, Pick] {
  const i = Math.max(0, PICKS.indexOf(pick ?? "random"));
  const at = (d: number) => PICKS[(i + d + PICKS.length) % PICKS.length] ?? "random";
  return [at(-1), at(0), at(1)];
}

/** Setas: anda pelas cartas, com volta. */
export function stepPick(pick: Pick | null, d: number): Pick {
  const i = pick ? PICKS.indexOf(pick) : d > 0 ? -1 : 0;
  return PICKS[(i + d + PICKS.length) % PICKS.length] ?? "random";
}

/** Confirma a escolha: o "?" vira um personagem sorteado. */
export function resolvePick(pick: Pick, rng: () => number = Math.random): CharacterId {
  if (pick !== "random") return pick;
  return ROSTER[Math.floor(rng() * ROSTER.length)] ?? "naruto";
}
