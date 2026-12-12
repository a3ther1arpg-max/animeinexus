import { describe, expect, it } from "vitest";
import {
  HISTORY_MAX,
  addFriend,
  addMatch,
  cleanNick,
  findByNick,
  codeFromUserId,
  isFriendCode,
  makeFriendCode,
  newProfile,
  normalizeCode,
  parseProfile,
  removeFriend,
  statsOf,
  type MatchRecord,
} from "@/game/profile";

const match = (won: boolean, ch: MatchRecord["ch"], at = 1): MatchRecord => ({ at, mode: "1v1", ch, won, winner: won ? "" : "X", foes: [] });

describe("profile", () => {
  it("friend codes are 6 readable characters, and a Google account always gets the same one", () => {
    const c = makeFriendCode();
    expect(isFriendCode(c)).toBe(true);
    expect(codeFromUserId("abc-123")).toBe(codeFromUserId("abc-123"));
    expect(codeFromUserId("abc-123")).not.toBe(codeFromUserId("abc-124"));
    expect(isFriendCode(codeFromUserId("abc-123"))).toBe(true);
    expect(normalizeCode(" ab-c 2 3d9 ")).toBe("ABC23D");
  });

  it("nicks are trimmed and capped", () => {
    expect(cleanNick("   Sung    Jinwoo   ")).toBe("Sung Jinwoo");
    expect(cleanNick("x".repeat(40))).toHaveLength(16);
  });

  it("friends: no self, no duplicates, updates in place, removable", () => {
    let p = newProfile();
    expect(addFriend(p, { code: p.code, nick: "eu" })).toBe(p);
    p = addFriend(p, { code: "AAAAAA", nick: "Ana" });
    p = addFriend(p, { code: "BBBBBB", nick: "Beto" });
    p = addFriend(p, { code: "AAAAAA", nick: "Ana 2" });
    expect(p.friends.map((f) => f.nick)).toEqual(["Ana 2", "Beto"]);
    expect(removeFriend(p, "AAAAAA").friends.map((f) => f.code)).toEqual(["BBBBBB"]);
  });

  it("history keeps the newest first and is capped", () => {
    let p = newProfile();
    for (let i = 0; i < HISTORY_MAX + 5; i++) p = addMatch(p, match(i % 2 === 0, "sung", i));
    expect(p.history).toHaveLength(HISTORY_MAX);
    expect(p.history[0]!.at).toBe(HISTORY_MAX + 4);
  });

  it("stats count wins and the most played fighter", () => {
    const s = statsOf([match(true, "goku"), match(false, "sung"), match(true, "sung")]);
    expect(s).toEqual({ played: 3, wins: 2, losses: 1, main: "sung" });
    expect(statsOf([]).main).toBeNull();
  });

  it("broken saved data falls back field by field", () => {
    const fb = newProfile();
    expect(parseProfile(null, fb)).toBe(fb);
    const p = parseProfile({ nick: "  Itadori ", code: "??", avatar: "javascript:x", friends: "nope" }, fb);
    expect(p.nick).toBe("Itadori");
    expect(p.code).toBe(fb.code);
    expect(p.avatar).toBeUndefined();
    expect(p.friends).toEqual([]);
  });

  it("finds online players by nick, exact match first, skipping me and friends", () => {
    const players = [
      { code: "AAAAAA", nick: "Sungzinho" },
      { code: "BBBBBB", nick: "sung" },
      { code: "CCCCCC", nick: "Monarca Sung" },
      { code: "DDDDDD", nick: "Goku" },
      { code: "EEEEEE", nick: "Súng" },
    ];
    expect(findByNick(players, "SUNG").map((p) => p.code)).toEqual(["BBBBBB", "EEEEEE", "AAAAAA", "CCCCCC"]);
    expect(findByNick(players, "sung", ["BBBBBB", "EEEEEE"]).map((p) => p.code)).toEqual(["AAAAAA", "CCCCCC"]);
    expect(findByNick(players, "  ")).toEqual([]);
  });
});
