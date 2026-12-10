import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addFriendByCode,
  fetchFriendDays,
  fetchFriends,
  friendsErrorMessage,
  FriendsClientError,
  removeFriend,
  rotateFriendCode,
  saveDisplayName,
  setShareMeals,
} from "@/lib/friends-client";

const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn();
const token = async () => "t0";

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function call(i = 0) {
  const [url, init] = fetchMock.mock.calls[i];
  return {
    url,
    method: init.method ?? "GET",
    body: init.body,
    auth: new Headers(init.headers).get("authorization"),
    type: new Headers(init.headers).get("content-type"),
    cache: init.cache,
  };
}

describe("friends client requests", () => {
  it("fetchFriends sends GET with today and the token", async () => {
    const overview = { me: null, friends: [] };
    fetchMock.mockResolvedValueOnce(res(200, overview));
    await expect(fetchFriends("2026-12-09", token)).resolves.toEqual(overview);
    expect(call()).toMatchObject({ url: "/api/friends?today=2026-12-09", method: "GET", auth: "Bearer t0", cache: "no-store" });
  });

  it("addFriendByCode posts the raw code", async () => {
    fetchMock.mockResolvedValueOnce(res(200, { uid: "f1", displayName: "Bình" }));
    await expect(addFriendByCode("abc-234", token)).resolves.toEqual({ uid: "f1", displayName: "Bình" });
    expect(call()).toMatchObject({ url: "/api/friends", method: "POST", body: '{"code":"abc-234"}', type: "application/json" });
  });

  it("saveDisplayName puts the name", async () => {
    fetchMock.mockResolvedValueOnce(res(200, { displayName: "An", code: "ABC234" }));
    await expect(saveDisplayName("An", token)).resolves.toEqual({ displayName: "An", code: "ABC234" });
    expect(call()).toMatchObject({ url: "/api/friends/me", method: "PUT", body: '{"displayName":"An"}' });
  });

  it("rotateFriendCode posts to me/code", async () => {
    fetchMock.mockResolvedValueOnce(res(200, { displayName: "An", code: "XYZ234" }));
    await expect(rotateFriendCode(token)).resolves.toEqual({ displayName: "An", code: "XYZ234" });
    expect(call()).toMatchObject({ url: "/api/friends/me/code", method: "POST" });
  });

  it("setShareMeals puts the switch", async () => {
    fetchMock.mockResolvedValueOnce(res(200, { shareMeals: true }));
    await expect(setShareMeals(true, token)).resolves.toEqual({ shareMeals: true });
    expect(call()).toMatchObject({ url: "/api/friends/me/sharing", method: "PUT", body: '{"shareMeals":true}' });
  });

  it("removeFriend sends DELETE with an encoded uid", async () => {
    fetchMock.mockResolvedValueOnce(res(200, { ok: true }));
    await expect(removeFriend("a b&c", token)).resolves.toBeUndefined();
    expect(call()).toMatchObject({ url: "/api/friends?uid=a%20b%26c", method: "DELETE" });
  });

  it("fetchFriendDays sends uid and to", async () => {
    const days = { uid: "f1", displayName: "Bình", days: [] };
    fetchMock.mockResolvedValueOnce(res(200, days));
    await expect(fetchFriendDays("f1", "2026-12-09", token)).resolves.toEqual(days);
    expect(call()).toMatchObject({ url: "/api/friends/days?uid=f1&to=2026-12-09", method: "GET" });
  });
});

describe("friends client errors", () => {
  it("refreshes the token once after a 401", async () => {
    const getToken = vi.fn(async (force: boolean) => (force ? "t1" : "t0"));
    fetchMock.mockResolvedValueOnce(res(401, { error: { code: "UNAUTHENTICATED", message: "" } }));
    fetchMock.mockResolvedValueOnce(res(200, { me: null, friends: [] }));
    await expect(fetchFriends("2026-12-09", getToken)).resolves.toEqual({ me: null, friends: [] });
    expect(getToken.mock.calls).toEqual([[false], [true]]);
    expect(call(1).auth).toBe("Bearer t1");
  });

  it("gives UNAUTHENTICATED after a second 401", async () => {
    fetchMock.mockImplementation(async () => res(401, { error: { code: "UNAUTHENTICATED", message: "" } }));
    await expect(rotateFriendCode(token)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives NETWORK when fetch throws", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    const err = await fetchFriends("2026-12-09", token).catch((e) => e);
    expect(err).toBeInstanceOf(FriendsClientError);
    expect(err.code).toBe("NETWORK");
  });

  it("keeps a known code from the body", async () => {
    fetchMock.mockResolvedValueOnce(res(404, { error: { code: "CODE_NOT_FOUND" } }));
    await expect(addFriendByCode("ABC234", token)).rejects.toMatchObject({ code: "CODE_NOT_FOUND" });
  });

  it("maps an unknown code or body to SERVER_ERROR", async () => {
    fetchMock.mockResolvedValueOnce(res(500, { error: { code: "WHAT" } }));
    await expect(fetchFriends("2026-12-09", token)).rejects.toMatchObject({ code: "SERVER_ERROR" });
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    await expect(fetchFriends("2026-12-09", token)).rejects.toMatchObject({ code: "SERVER_ERROR" });
  });

  it("friendsErrorMessage", () => {
    expect(friendsErrorMessage(new Error())).toBe("Có lỗi xảy ra. Hãy thử lại.");
    expect(friendsErrorMessage(new FriendsClientError("NETWORK"))).toBe("Không có kết nối mạng.");
    expect(friendsErrorMessage(new FriendsClientError("SELF"))).toBe("Đây là mã của chính bạn.");
  });
});
