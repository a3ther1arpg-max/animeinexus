import { beforeEach, describe, expect, it } from "vitest";
import { useMemoryStorage } from "./helpers/memoryStorage";
import { DEFAULT_KEYS, KEY_ACTIONS, bindKey, keyLabel, loadAudio, loadKeys, saveKeys, volumeOf } from "@/game/settings";

useMemoryStorage();

describe("key bindings", () => {
  beforeEach(() => localStorage.clear());

  it("every action with a key has a default and a label", () => {
    for (const { action } of KEY_ACTIONS) expect(DEFAULT_KEYS[action].length).toBeGreaterThan(0);
    expect(keyLabel(81)).toBe("Q");
    expect(keyLabel(32)).toBe("Espaço");
    expect(keyLabel(37)).toBe("←");
    expect(keyLabel(114)).toBe("F3");
  });

  it("a key does one thing only: binding it moves it away from the old action", () => {
    const k = bindKey(DEFAULT_KEYS, "shoot", 0, 70); // F era defender
    expect(k.shoot).toEqual([70]);
    expect(k.block).toEqual([]);
    expect(DEFAULT_KEYS.block).toEqual([70]); // original intacto
  });

  it("second slot is added, replaced and cleared", () => {
    let k = bindKey(DEFAULT_KEYS, "shoot", 1, 74);
    expect(k.shoot).toEqual([81, 74]);
    k = bindKey(k, "shoot", 1, 76);
    expect(k.shoot).toEqual([81, 76]);
    k = bindKey(k, "shoot", 0, null);
    expect(k.shoot).toEqual([76]);
  });

  it("saved keys load back and broken saves fall back to defaults", () => {
    saveKeys(bindKey(DEFAULT_KEYS, "dodge", 0, 76));
    expect(loadKeys().dodge).toEqual([76]);
    localStorage.setItem("nexus:keys", JSON.stringify({ dodge: ["x"], left: [1, 2, 3] }));
    expect(loadKeys().dodge).toEqual(DEFAULT_KEYS.dodge);
    expect(loadKeys().left).toEqual([1, 2]);
    localStorage.setItem("nexus:keys", "{quebrado");
    expect(loadKeys()).toEqual(DEFAULT_KEYS);
  });

  it("mute silences both volumes", () => {
    const a = loadAudio();
    expect(volumeOf(a, "music")).toBeCloseTo(a.music / 100);
    expect(volumeOf({ ...a, muted: true }, "sfx")).toBe(0);
  });
});
