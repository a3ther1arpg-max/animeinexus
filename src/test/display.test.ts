import { describe, expect, it } from "vitest";
import { DEFAULT_DISPLAY, parseDisplay } from "@/game/display";
import { DEFAULT_TOUCH_LAYOUT, SIZE_MAX, SIZE_MIN, TOUCH_BUTTONS, clampButton, loadTouchLayout, parseTouchLayout, saveTouchLayout } from "@/game/touchLayout";
import { gameSizeFor } from "@/game/gameSize";
import { useMemoryStorage } from "./helpers/memoryStorage";

describe("game size fills the screen", () => {
  it("16:9 stays 960x540", () => expect(gameSizeFor(1920, 1080)).toEqual({ width: 960, height: 540 }));
  it("phones lying down get a wider view", () => expect(gameSizeFor(2340, 1080)).toEqual({ width: 1170, height: 540 }));
  it("16:10 and 4:3 get a taller view instead of bars", () => {
    expect(gameSizeFor(1440, 900)).toEqual({ width: 960, height: 600 });
    expect(gameSizeFor(1024, 768)).toEqual({ width: 960, height: 720 });
  });
  it("never smaller than the arena", () => {
    const s = gameSizeFor(400, 900);
    expect(s.width).toBeGreaterThanOrEqual(960);
    expect(s.height).toBeGreaterThanOrEqual(540);
  });
});

describe("display settings", () => {
  it("unknown values fall back to defaults", () => {
    expect(parseDisplay({ mode: "weird", resolution: "1x1" })).toEqual(DEFAULT_DISPLAY);
    expect(parseDisplay({ mode: "borderless", resolution: "1920x1080" })).toEqual({ mode: "borderless", resolution: "1920x1080" });
  });
});

describe("touch layout", () => {
  useMemoryStorage();
  it("has a default for every button", () => {
    for (const b of TOUCH_BUTTONS) expect(DEFAULT_TOUCH_LAYOUT[b.id]).toBeDefined();
  });
  it("clamps position and size", () => {
    expect(clampButton({ x: -5, y: 140, size: 99 })).toEqual({ x: 0, y: 100, size: SIZE_MAX });
    expect(clampButton({ x: 50, y: 50, size: 1 }).size).toBe(SIZE_MIN);
  });
  it("broken or partial saves keep the other buttons at default", () => {
    const l = parseTouchLayout({ punch: { x: 10, y: 20, size: 15 }, jump: { x: "a" } });
    expect(l.punch).toEqual({ x: 10, y: 20, size: 15 });
    expect(l.jump).toEqual(DEFAULT_TOUCH_LAYOUT.jump);
  });
  it("saves and loads", () => {
    const l = { ...DEFAULT_TOUCH_LAYOUT, left: { x: 30, y: 40, size: 20 } };
    saveTouchLayout(l);
    expect(loadTouchLayout().left).toEqual({ x: 30, y: 40, size: 20 });
  });
});

import { oauthForward } from "@/lib/oauthReturn";

describe("Google sign-in return", () => {
  it("forwards to the game with whatever the login sent", () => {
    expect(oauthForward("", "#access_token=a&refresh_token=b", false)).toBe("/jogar#access_token=a&refresh_token=b");
    expect(oauthForward("?code=x", "", false)).toBe("/jogar?code=x");
    expect(oauthForward("", "", true)).toBe("/jogar");
  });
  it("leaves normal visits on the landing page", () => {
    expect(oauthForward("", "#downloads", false)).toBeNull();
    expect(oauthForward("?ref=site", "", false)).toBeNull();
  });
});
