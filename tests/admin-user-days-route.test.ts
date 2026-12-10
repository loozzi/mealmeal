import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), getAdmin: vi.fn(), load: vi.fn(), connection: vi.fn() }));

vi.mock("@/lib/server/auth", () => ({ verifyIdToken: mocks.verify }));
vi.mock("@/lib/server/firebase-admin", () => ({ getAdmin: mocks.getAdmin }));
vi.mock("@/lib/server/admin-user-days", () => ({ loadUserDays: mocks.load }));
vi.mock("next/server", () => ({ connection: mocks.connection }));

import { GET } from "@/app/api/admin/user-days/route";

const get = (query = "?uid=u2&to=2026-12-10", headers: Record<string, string> = { authorization: "Bearer admin" }) =>
  GET(new Request(`http://x/api/admin/user-days${query}`, { headers }));

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect((await res.json()).error.code).toBe(code);
}

const BODY = { uid: "u2", email: "u2@example.com", days: [], meals: {} };

beforeEach(() => {
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
  mocks.verify.mockReset().mockImplementation(async (token: string) => {
    if (token === "admin") return { uid: "a1", email: "admin@example.com", emailVerified: true };
    if (token === "user") return { uid: "u1", email: "user@example.com", emailVerified: true };
    throw new Error("bad token");
  });
  mocks.connection.mockReset().mockResolvedValue(undefined);
  mocks.getAdmin.mockReset().mockReturnValue({ db: {}, auth: {} });
  mocks.load.mockReset().mockResolvedValue(BODY);
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/admin/user-days", () => {
  it("waits for a request before reading it", async () => {
    await get();
    expect(mocks.connection.mock.invocationCallOrder[0]).toBeLessThan(mocks.verify.mock.invocationCallOrder[0]);
  });

  it("401 without a token", async () => {
    await expectError(await get(undefined, {}), 401, "UNAUTHENTICATED");
  });

  it("403 for a non-admin, before reading anything", async () => {
    await expectError(await get(undefined, { authorization: "Bearer user" }), 403, "FORBIDDEN");
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it.each(["?to=2026-12-10", "?uid=&to=2026-12-10", "?uid=a%2Fb&to=2026-12-10", `?uid=${"x".repeat(129)}&to=2026-12-10`])(
    "400 for a bad uid (%s)",
    async (q) => {
      await expectError(await get(q), 400, "INVALID_INPUT");
      expect(mocks.load).not.toHaveBeenCalled();
    },
  );

  it.each(["?uid=u2", "?uid=u2&to=2026-13-01", "?uid=u2&to=2026-02-30", "?uid=u2&to=10-12-2026"])("400 for a bad date (%s)", async (q) => {
    await expectError(await get(q), 400, "INVALID_INPUT");
  });

  it("503 without admin credentials", async () => {
    mocks.getAdmin.mockReturnValue(null);
    await expectError(await get(), 503, "ADMIN_UNAVAILABLE");
  });

  it("502 when reading fails", async () => {
    mocks.load.mockRejectedValue(new Error("boom"));
    await expectError(await get(), 502, "ADMIN_ERROR");
  });

  it("returns the user's days, uncached", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(BODY);
    expect(mocks.load).toHaveBeenCalledWith({ db: {}, auth: {} }, "u2", "2026-12-10");
  });

  it("logs only the outcome and duration", async () => {
    await get();
    const line = (console.info as unknown as { mock: { calls: unknown[][] } }).mock.calls.flat().join(" ");
    expect(line).toMatch(/^admin user-days OK \d+ms$/);
  });
});
