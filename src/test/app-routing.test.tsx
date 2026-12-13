import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SELECT_ART } from "@/components/game/selectArt";
import { ROSTER } from "@/game/selection";
import { CharacterPicker } from "@/components/game/CharacterPicker";
import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("serves the game at /jogar (the apps and Google sign-in open it directly)", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    expect(router.matchRoutes("/jogar").at(-1)?.routeId).toBe("/jogar");
  });
});

describe("Character selection", () => {
  it("uses the supplied highlight artwork for each fighter", () => {
    const picked: string[] = [];
    const view = render(<CharacterPicker onPick={(c) => picked.push(c)} />);
    // Todas as artes ficam montadas; a do destaque é a única visível.
    const shown = () => view.container.querySelector("img:not(.invisible)");
    expect(shown()?.getAttribute("src")).toBe(SELECT_ART.random);

    fireEvent.click(view.getByRole("button", { name: "NARUTO" }));
    expect(shown()?.getAttribute("src")).toBe(SELECT_ART.naruto);

    fireEvent.click(view.getByRole("button", { name: "GOKU" }));
    expect(shown()?.getAttribute("src")).toBe(SELECT_ART.goku);

    fireEvent.click(view.getByRole("button", { name: "LUFFY" }));
    expect(shown()?.getAttribute("src")).toBe(SELECT_ART.luffy);

    fireEvent.click(view.getByRole("button", { name: "Select" }));
    expect(picked).toEqual(["luffy"]);
  });

  it("the random card starts a real fighter", () => {
    const picked: string[] = [];
    const view = render(<CharacterPicker onPick={(c) => picked.push(c)} />);
    fireEvent.click(view.getByRole("button", { name: "ALEATÓRIO" }));
    fireEvent.click(view.getByRole("button", { name: "Select" }));
    expect(ROSTER).toContain(picked[0]);
  });
});
