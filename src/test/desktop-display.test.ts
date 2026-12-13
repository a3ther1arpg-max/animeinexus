import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { RESOLUTIONS, WINDOW_MODES } from "@/game/display";

// O app para PC (desktop/display.cjs) entende os mesmos valores que a aba TELA salva.
const display = createRequire(import.meta.url)("../../desktop/display.cjs") as {
  MODES: string[];
  parse: (raw: unknown) => { mode: string; resolution: string };
  windowSize: (r: string, area: { width: number; height: number }) => { width: number; height: number };
  needsFrame: (mode: string) => boolean;
};

describe("desktop app display settings", () => {
  it("knows every mode and resolution the settings tab offers", () => {
    expect(display.MODES.sort()).toEqual(WINDOW_MODES.map((m) => m.id).sort());
    for (const r of RESOLUTIONS) expect(display.parse({ mode: "windowed", resolution: r }).resolution).toBe(r);
  });
  it("rejects junk from the page", () => {
    expect(display.parse({ mode: "evil", resolution: "../x" })).toEqual({ mode: "windowed", resolution: "auto" });
  });
  it("never makes the window bigger than the monitor or smaller than the arena", () => {
    const laptop = { width: 1366, height: 728 };
    expect(display.windowSize("1920x1080", laptop)).toEqual({ width: 1366, height: 728 });
    expect(display.windowSize("auto", { width: 800, height: 500 })).toEqual({ width: 960, height: 540 });
  });
  it("only borderless drops the window frame", () => {
    expect(display.needsFrame("borderless")).toBe(false);
    expect(display.needsFrame("fullscreen")).toBe(true);
  });
});
