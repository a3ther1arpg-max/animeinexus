import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARENA_H,
  ARENA_W,
  MAPS,
  type Ledge,
  type MapDef,
  jumpReach,
  mainFloor,
  mapImage,
  mapThumb,
  resolveMap,
  spawnPoints,
  surfaceAt,
} from "../game/maps";
import { worldBoundsCollision } from "../game/spriteGeometry";

const publicFile = (url: string) => resolve(__dirname, "../../public", "." + url);

/** Distância horizontal entre duas superfícies (0 se se sobrepõem). */
const gapX = (a: Ledge, b: Ledge) => Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1));

/** Superfícies alcançáveis a partir do chão: subindo com pulo (folga de 6 px) ou descendo. */
function reachable(map: MapDef): Set<Ledge> {
  const reach = jumpReach(map.gravity) - 6;
  const seen = new Set<Ledge>(map.ledges.filter((l) => l.kind !== "platform"));
  let grew = true;
  while (grew) {
    grew = false;
    for (const to of map.ledges) {
      if (seen.has(to)) continue;
      const from = [...seen].find((f) => f.y - to.y <= reach && gapX(f, to) <= 200);
      if (from) {
        seen.add(to);
        grew = true;
      }
    }
  }
  return seen;
}

describe("mapas", () => {
  it("tem 31 mapas com ids e nomes únicos", () => {
    expect(MAPS).toHaveLength(31);
    expect(new Set(MAPS.map((m) => m.id)).size).toBe(MAPS.length);
    expect(new Set(MAPS.map((m) => m.name)).size).toBe(MAPS.length);
  });

  it.each(MAPS.map((m) => [m.id, m] as const))(
    "%s tem arte, miniatura e superfícies válidas",
    (_id, map) => {
      expect(existsSync(publicFile(mapImage(map.id)))).toBe(true);
      expect(existsSync(publicFile(mapThumb(map.id)))).toBe(true);
      for (const l of map.ledges) {
        expect(l.x0).toBeGreaterThanOrEqual(0);
        expect(l.x1).toBeLessThanOrEqual(ARENA_W);
        expect(l.x1).toBeGreaterThan(l.x0);
        expect(l.y).toBeGreaterThan(60);
        expect(l.y).toBeLessThan(ARENA_H);
      }
      expect(map.ledges.some((l) => l.kind !== "platform")).toBe(true);
    },
  );

  it.each(MAPS.map((m) => [m.id, m] as const))(
    "%s: toda plataforma é alcançável pulando",
    (_id, map) => {
      const seen = reachable(map);
      const missing = map.ledges.filter((l) => !seen.has(l));
      expect(missing).toEqual([]);
    },
  );

  it.each(MAPS.map((m) => [m.id, m] as const))(
    "%s: os dois nascem em chão sólido, um de cada lado",
    (_id, map) => {
      const [host, guest] = spawnPoints(map);
      expect(host.x).toBeLessThan(guest.x);
      for (const s of [host, guest]) {
        const solid = map.ledges.filter((l) => l.kind !== "platform" && s.x >= l.x0 && s.x <= l.x1);
        expect(solid.length).toBeGreaterThan(0);
        expect(s.y).toBe(Math.min(...solid.map((l) => l.y)) - 8);
      }
    },
  );

  it("chão principal é a superfície sólida mais larga", () => {
    const map = resolveMap("ruinas-selva");
    expect(mainFloor(map)).toMatchObject({ x0: 0, x1: 960, y: 505 });
    expect(surfaceAt(map, 480)).toBe(146);
  });

  it("id desconhecido (ou de versão antiga) cai no primeiro mapa", () => {
    expect(resolveMap("nao-existe").id).toBe(MAPS[0]!.id);
    expect(resolveMap(undefined).id).toBe(MAPS[0]!.id);
  });

  it("céu livre, teto só em mapas fechados; queda sempre aberta em mapas", () => {
    expect(worldBoundsCollision("multi", resolveMap("vulcao"))).toEqual([true, true, false, false]);
    expect(worldBoundsCollision("single", resolveMap("caverna-uchiha"))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(
      MAPS.filter((m) => m.ceiling)
        .map((m) => m.id)
        .sort(),
    ).toEqual(["caverna-uchiha", "esconderijo-akatsuki", "templo-celestial"]);
  });
});
