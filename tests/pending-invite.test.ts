import { describe, expect, it } from "vitest";
import { clearInvite, PENDING_INVITE_KEY as KEY, rememberInvite, takeInvite } from "@/lib/pending-invite";

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const throwingStorage = {
  getItem: () => {
    throw new Error("denied");
  },
  setItem: () => {
    throw new Error("denied");
  },
  removeItem: () => {
    throw new Error("denied");
  },
} as unknown as Storage;

describe("pending invite", () => {
  it("remembers a normalized code from /friends only", () => {
    const s = fakeStorage();
    rememberInvite("/friends", "?code=abc-234", s);
    expect(s.getItem(KEY)).toBe("ABC234");
    const s2 = fakeStorage();
    rememberInvite("/friends", "?code=bad", s2);
    expect(s2.getItem(KEY)).toBeNull();
    const s3 = fakeStorage();
    rememberInvite("/", "?code=ABC234", s3);
    expect(s3.getItem(KEY)).toBeNull();
    const s4 = fakeStorage();
    rememberInvite("/friends", "", s4);
    expect(s4.getItem(KEY)).toBeNull();
  });

  it("takeInvite reads once", () => {
    const s = fakeStorage();
    rememberInvite("/friends", "?code=abc-234", s);
    expect(takeInvite(s)).toBe("ABC234");
    expect(takeInvite(s)).toBeNull();
  });

  it("clearInvite removes it", () => {
    const s = fakeStorage();
    rememberInvite("/friends", "?code=ABC234", s);
    clearInvite(s);
    expect(takeInvite(s)).toBeNull();
  });

  it("swallows storage errors", () => {
    expect(() => rememberInvite("/friends", "?code=ABC234", throwingStorage)).not.toThrow();
    expect(takeInvite(throwingStorage)).toBeNull();
    expect(() => clearInvite(throwingStorage)).not.toThrow();
  });

  it("returns null without a window in the default storage", () => {
    expect(takeInvite()).toBeNull();
  });
});
