import { describe, expect, test } from "vitest";
import {
  FRIENDS_ERROR_MESSAGE,
  FRIENDS_ERROR_STATUS,
  formatFriendCode,
  normalizeDisplayName,
  normalizeFriendCode,
} from "@/lib/friends-types";

describe("normalizeFriendCode", () => {
  test("strips spaces and dashes and uppercases", () => {
    expect(normalizeFriendCode(" abc-234 ")).toBe("ABC234");
    expect(normalizeFriendCode("ab c2 34")).toBe("ABC234");
  });
  test("rejects wrong length and characters outside the alphabet", () => {
    expect(normalizeFriendCode("ABC23")).toBeNull();
    expect(normalizeFriendCode("ABC230")).toBeNull();
    expect(normalizeFriendCode("ABCI34")).toBeNull();
  });
});

test("formatFriendCode puts a dash in the middle", () => {
  expect(formatFriendCode("ABC234")).toBe("ABC-234");
});

describe("normalizeDisplayName", () => {
  test("trims and collapses whitespace", () => {
    expect(normalizeDisplayName("  Thảo  ")).toBe("Thảo");
    expect(normalizeDisplayName("Minh\n\tAnh")).toBe("Minh Anh");
  });
  test("rejects empty and too long names", () => {
    expect(normalizeDisplayName("   ")).toBeNull();
    expect(normalizeDisplayName("a".repeat(31))).toBeNull();
    expect(normalizeDisplayName("a".repeat(30))).toBe("a".repeat(30));
  });
  test("counts code points and normalizes to NFC", () => {
    expect(normalizeDisplayName("😀".repeat(30))).toBe("😀".repeat(30));
    expect(normalizeDisplayName("Thào")).toBe("Thào");
  });
  test("rejects control characters", () => {
    expect(normalizeDisplayName("a\u0000b")).toBeNull();
  });
});

test("error table", () => {
  expect(FRIENDS_ERROR_MESSAGE.SELF).toBe("Đây là mã của chính bạn.");
  expect(FRIENDS_ERROR_STATUS.RATE_LIMITED).toBe(429);
});
