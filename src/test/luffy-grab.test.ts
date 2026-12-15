import { describe, expect, it } from "vitest";
import { LUFFY_GRAB, LUFFY_GRAB_FRAMES, luffyGrabBox } from "@/game/luffyAnimationRules";

describe("Sino do Luffy (agarrão do Gear)", () => {
  it("alcança bem mais que um soco, para o lado que ele olha", () => {
    const right = luffyGrabBox(500, 400, 1);
    expect(right.x).toBe(500);
    expect(right.w).toBe(LUFFY_GRAB.reach);
    expect(LUFFY_GRAB.reach).toBeGreaterThanOrEqual(140);
    const left = luffyGrabBox(500, 400, -1);
    expect(left.x + left.w).toBe(500);
  });

  it("cobre a altura do corpo a partir dos pés", () => {
    const b = luffyGrabBox(0, 400, 1);
    expect(b.y).toBeLessThan(400 - 90);
    expect(b.y + b.h).toBeLessThanOrEqual(400);
  });

  it("tenta pegar em mais de um quadro (janela), e segura menos tempo do que dura um golpe longo", () => {
    expect(LUFFY_GRAB_FRAMES.length).toBeGreaterThan(1);
    expect(LUFFY_GRAB.maxHoldMs).toBeLessThanOrEqual(1500);
  });
});
