import { describe, expect, it } from "vitest";
import { PARTY_MAX, fitsMode, isLeader, joinParty, leaveParty, newParty, partySize } from "@/game/party";
import { acceptFriend, addOutgoing, newProfile, removeOutgoing } from "@/game/profile";

const f = (code: string) => ({ code, nick: code });

describe("party", () => {
  it("the inviter leads; members join up to the max, no duplicates", () => {
    let p = newParty(f("AAAAAA"));
    expect(p.leader).toBe("AAAAAA");
    p = joinParty(p, f("BBBBBB"));
    p = joinParty(p, f("BBBBBB"));
    expect(partySize(p)).toBe(2);
    for (const c of ["C", "D", "E", "F"]) p = joinParty(p, f(c.repeat(6)));
    expect(partySize(p)).toBe(PARTY_MAX);
  });

  it("modes refuse a party bigger than they hold", () => {
    let p = joinParty(newParty(f("AAAAAA")), f("BBBBBB"));
    expect(fitsMode(p, "duel")).toBe(true);
    p = joinParty(p, f("CCCCCC"));
    expect(fitsMode(p, "duel")).toBe(false);
    expect(fitsMode(p, "ffa")).toBe(true);
    expect(fitsMode(p, "custom")).toBe(true);
    expect(fitsMode(null, "duel")).toBe(true);
  });

  it("a member leaving shrinks it; the leader leaving ends it", () => {
    const p = joinParty(joinParty(newParty(f("AAAAAA")), f("BBBBBB")), f("CCCCCC"));
    expect(leaveParty(p, "BBBBBB")!.members.map((m) => m.code)).toEqual(["AAAAAA", "CCCCCC"]);
    expect(leaveParty(p, "AAAAAA")).toBeNull();
    expect(isLeader(p, "AAAAAA")).toBe(true);
    expect(isLeader(p, "BBBBBB")).toBe(false);
    expect(isLeader(null, "BBBBBB")).toBe(true);
  });
});

describe("friend requests", () => {
  it("a request stays pending until accepted, then becomes a friend", () => {
    let p = newProfile();
    p = addOutgoing(p, f("AAAAAA"));
    expect(p.friends).toEqual([]);
    expect(addOutgoing(p, f("AAAAAA")).outgoing).toHaveLength(1);
    p = acceptFriend(p, { code: "AAAAAA", nick: "Ana" });
    expect(p.outgoing).toEqual([]);
    expect(p.friends).toEqual([{ code: "AAAAAA", nick: "Ana" }]);
    expect(addOutgoing(p, f("AAAAAA"))).toBe(p);
    expect(removeOutgoing(p, "ZZZZZZ")).toBe(p);
  });
});
