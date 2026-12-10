import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  getAdmin: vi.fn(),
  connection: vi.fn(),
  getOverview: vi.fn(),
  saveDisplayName: vi.fn(),
  rotateCode: vi.fn(),
  checkAddAttempt: vi.fn(),
  addFriend: vi.fn(),
  removeFriend: vi.fn(),
  getFriendDays: vi.fn(),
  setShareMeals: vi.fn(),
}));

vi.mock("@/lib/server/auth", () => ({ verifyIdToken: mocks.verify }));
vi.mock("@/lib/server/firebase-admin", () => ({ getAdmin: mocks.getAdmin }));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/lib/server/friends", () => {
  class FriendsError extends Error {
    constructor(public code: string) {
      super(code);
    }
  }
  return {
    FriendsError,
    getOverview: mocks.getOverview,
    saveDisplayName: mocks.saveDisplayName,
    rotateCode: mocks.rotateCode,
    checkAddAttempt: mocks.checkAddAttempt,
    addFriend: mocks.addFriend,
    removeFriend: mocks.removeFriend,
    getFriendDays: mocks.getFriendDays,
    setShareMeals: mocks.setShareMeals,
  };
});

import { DELETE, GET, POST } from "@/app/api/friends/route";
import { GET as GET_DAYS } from "@/app/api/friends/days/route";
import { POST as POST_CODE } from "@/app/api/friends/me/code/route";
import { PUT } from "@/app/api/friends/me/route";
import { PUT as PUT_SHARING } from "@/app/api/friends/me/sharing/route";
import { FriendsError } from "@/lib/server/friends";

const DB = { fake: true };
const AUTH = { authorization: "Bearer good" };

const req = (path: string, init: RequestInit = {}, headers: Record<string, string> = AUTH) =>
  new Request(`http://x${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
const json = (body: unknown) => ({ body: typeof body === "string" ? body : JSON.stringify(body) });

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const body = await res.json();
  expect(body.error.code).toBe(code);
  return body.error.message as string;
}

const routes = (headers: Record<string, string>) => [
  () => GET(req("/api/friends?today=2026-12-09", {}, headers)),
  () => POST(req("/api/friends", { method: "POST", ...json({ code: "ABC234" }) }, headers)),
  () => DELETE(req("/api/friends?uid=f1", { method: "DELETE" }, headers)),
  () => PUT(req("/api/friends/me", { method: "PUT", ...json({ displayName: "An" }) }, headers)),
  () => POST_CODE(req("/api/friends/me/code", { method: "POST" }, headers)),
  () => GET_DAYS(req("/api/friends/days?uid=f1&to=2026-12-09", {}, headers)),
  () => PUT_SHARING(req("/api/friends/me/sharing", { method: "PUT", ...json({ shareMeals: true }) }, headers)),
];

let info: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.verify.mockImplementation(async (token: string) => {
    if (token === "good") return { uid: "u1", email: "u1@example.com", emailVerified: true };
    throw new Error("bad token");
  });
  mocks.connection.mockResolvedValue(undefined);
  mocks.getAdmin.mockReturnValue({ db: DB, auth: {} });
  mocks.getOverview.mockResolvedValue({ me: null, friends: [] });
  mocks.saveDisplayName.mockResolvedValue({ displayName: "An", code: "ABC234" });
  mocks.rotateCode.mockResolvedValue({ displayName: "An", code: "XYZ234" });
  mocks.checkAddAttempt.mockResolvedValue(undefined);
  mocks.addFriend.mockResolvedValue({ uid: "f1", displayName: "Bình" });
  mocks.removeFriend.mockResolvedValue(undefined);
  mocks.getFriendDays.mockResolvedValue({ uid: "f1", displayName: "Bình", days: [] });
  mocks.setShareMeals.mockImplementation(async (_db: unknown, _uid: string, v: boolean) => ({ shareMeals: v }));
  info = vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("PUT /api/friends/me/sharing", () => {
  const put = (body: unknown) => PUT_SHARING(req("/api/friends/me/sharing", { method: "PUT", ...json(body) }));

  it("400 INVALID_INPUT unless shareMeals is a boolean", async () => {
    for (const body of [{}, { shareMeals: "true" }, { shareMeals: 1 }, { shareMeals: null }, "not json"]) {
      await expectError(await put(body), 400, "INVALID_INPUT");
    }
    expect(mocks.setShareMeals).not.toHaveBeenCalled();
  });

  it("saves the switch and logs without uid or value", async () => {
    const res = await put({ shareMeals: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ shareMeals: true });
    expect(mocks.setShareMeals).toHaveBeenCalledWith(DB, "u1", true);
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toMatch(/^friends sharing OK \d+ms$/);

    expect(await (await put({ shareMeals: false })).json()).toEqual({ shareMeals: false });
  });

  it("409 NO_PROFILE without a profile", async () => {
    mocks.setShareMeals.mockRejectedValue(new FriendsError("NO_PROFILE"));
    await expectError(await put({ shareMeals: true }), 409, "NO_PROFILE");
  });
});

describe("friends routes", () => {
  it("waits for a request before reading it", async () => {
    for (const call of routes(AUTH)) {
      mocks.connection.mockClear();
      mocks.verify.mockClear();
      await call();
      expect(mocks.connection).toHaveBeenCalledTimes(1);
      expect(mocks.connection.mock.invocationCallOrder[0]).toBeLessThan(mocks.verify.mock.invocationCallOrder[0]);
    }
  });

  it("401 without a token on every route", async () => {
    for (const call of routes({})) {
      expect(await expectError(await call(), 401, "UNAUTHENTICATED")).toBe("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
    }
    for (const call of routes({ authorization: "Bearer bad" })) await expectError(await call(), 401, "UNAUTHENTICATED");
  });

  it("400 INVALID_INPUT for bad dates", async () => {
    await expectError(await GET(req("/api/friends?today=2026-02-30")), 400, "INVALID_INPUT");
    await expectError(await GET(req("/api/friends?today=hom-nay")), 400, "INVALID_INPUT");
    await expectError(await GET(req("/api/friends")), 400, "INVALID_INPUT");
    await expectError(await GET_DAYS(req("/api/friends/days?uid=f1")), 400, "INVALID_INPUT");
    await expectError(await GET_DAYS(req("/api/friends/days?uid=f1&to=2026-13-01")), 400, "INVALID_INPUT");
    expect(mocks.getOverview).not.toHaveBeenCalled();
    expect(mocks.getFriendDays).not.toHaveBeenCalled();
  });

  it("400 INVALID_INPUT for a missing uid or a non-JSON body", async () => {
    await expectError(await DELETE(req("/api/friends", { method: "DELETE" })), 400, "INVALID_INPUT");
    await expectError(await DELETE(req(`/api/friends?uid=${"x".repeat(129)}`, { method: "DELETE" })), 400, "INVALID_INPUT");
    await expectError(await GET_DAYS(req("/api/friends/days?to=2026-12-09")), 400, "INVALID_INPUT");
    await expectError(await POST(req("/api/friends", { method: "POST", ...json("not json") })), 400, "INVALID_INPUT");
    await expectError(await POST(req("/api/friends", { method: "POST", ...json({ code: 5 }) })), 400, "INVALID_INPUT");
    await expectError(await PUT(req("/api/friends/me", { method: "PUT", ...json({}) })), 400, "INVALID_INPUT");
    expect(mocks.removeFriend).not.toHaveBeenCalled();
    expect(mocks.addFriend).not.toHaveBeenCalled();
    expect(mocks.saveDisplayName).not.toHaveBeenCalled();
  });

  it("POST /api/friends checks attempts before adding", async () => {
    const res = await POST(req("/api/friends", { method: "POST", ...json({ code: "abc-234" }) }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ uid: "f1", displayName: "Bình" });
    expect(mocks.checkAddAttempt).toHaveBeenCalledWith(DB, "u1", expect.any(Date));
    expect(mocks.addFriend).toHaveBeenCalledWith(DB, "u1", "abc-234");
    expect(mocks.checkAddAttempt.mock.invocationCallOrder[0]).toBeLessThan(mocks.addFriend.mock.invocationCallOrder[0]);

    mocks.addFriend.mockClear();
    mocks.checkAddAttempt.mockRejectedValue(new FriendsError("RATE_LIMITED"));
    await expectError(await POST(req("/api/friends", { method: "POST", ...json({ code: "abc-234" }) })), 429, "RATE_LIMITED");
    expect(mocks.addFriend).not.toHaveBeenCalled();
  });

  it("maps FriendsError codes to status and Vietnamese message", async () => {
    mocks.addFriend.mockRejectedValueOnce(new FriendsError("CODE_NOT_FOUND"));
    expect(await expectError(await POST(req("/api/friends", { method: "POST", ...json({ code: "ABC234" }) })), 404, "CODE_NOT_FOUND")).toBe(
      "Không tìm thấy mã này. Hãy kiểm tra lại.",
    );
    mocks.getFriendDays.mockRejectedValueOnce(new FriendsError("NOT_FRIEND"));
    await expectError(await GET_DAYS(req("/api/friends/days?uid=f1&to=2026-12-09")), 404, "NOT_FRIEND");
    mocks.addFriend.mockRejectedValueOnce(new FriendsError("LIMIT_REACHED"));
    await expectError(await POST(req("/api/friends", { method: "POST", ...json({ code: "ABC234" }) })), 409, "LIMIT_REACHED");
  });

  it("500 SERVER_ERROR when admin is unavailable or work throws a plain Error", async () => {
    mocks.getAdmin.mockReturnValue(null);
    await expectError(await GET(req("/api/friends?today=2026-12-09")), 500, "SERVER_ERROR");
    mocks.getAdmin.mockReturnValue({ db: DB, auth: {} });
    mocks.getOverview.mockRejectedValue(new Error("boom"));
    expect(await expectError(await GET(req("/api/friends?today=2026-12-09")), 500, "SERVER_ERROR")).toBe("Có lỗi xảy ra. Hãy thử lại.");
  });

  it("logs route, code and duration but no uid, name or code", async () => {
    await PUT(req("/api/friends/me", { method: "PUT", ...json({ displayName: "Tên Bí Mật" }) }));
    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0][0]);
    expect(line).toMatch(/^friends \S+ OK \d+ms$/);
    info.mockClear();
    mocks.addFriend.mockRejectedValueOnce(new FriendsError("SELF"));
    await POST(req("/api/friends", { method: "POST", ...json({ code: "QWE789" }) }));
    expect(info).toHaveBeenCalledTimes(1);
    const line2 = String(info.mock.calls[0][0]);
    expect(line2).toMatch(/^friends \S+ SELF \d+ms$/);
    for (const l of [line, line2]) {
      expect(l).not.toContain("u1");
      expect(l).not.toContain("Tên Bí Mật");
      expect(l).not.toContain("QWE789");
    }
  });

  it("passes today, uid and to through", async () => {
    const res = await GET(req("/api/friends?today=2026-12-09"));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ me: null, friends: [] });
    expect(mocks.getOverview).toHaveBeenCalledWith(DB, "u1", "2026-12-09");
    await GET_DAYS(req("/api/friends/days?uid=f1&to=2026-12-09"));
    expect(mocks.getFriendDays).toHaveBeenCalledWith(DB, "u1", "f1", "2026-12-09");
    const del = await DELETE(req("/api/friends?uid=f1", { method: "DELETE" }));
    expect(await del.json()).toEqual({ ok: true });
    expect(mocks.removeFriend).toHaveBeenCalledWith(DB, "u1", "f1");
    await PUT(req("/api/friends/me", { method: "PUT", ...json({ displayName: "An" }) }));
    expect(mocks.saveDisplayName).toHaveBeenCalledWith(DB, "u1", "An");
    const code = await POST_CODE(req("/api/friends/me/code", { method: "POST" }));
    expect(await code.json()).toEqual({ displayName: "An", code: "XYZ234" });
    expect(mocks.rotateCode).toHaveBeenCalledWith(DB, "u1");
  });
});
