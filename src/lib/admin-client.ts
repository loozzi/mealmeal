import type { AdminErrorCode, AdminStats, AdminUserDays, StatsRange } from "./admin-types";
import type { DateKey } from "./dates";
import { currentUserToken, type TokenGetter } from "./api-client";

export type AdminClientCode = AdminErrorCode | "NETWORK";

export class AdminClientError extends Error {
  /** `serverMessage` is the API's own text, shown for ADMIN_UNAVAILABLE. */
  constructor(public code: AdminClientCode, public serverMessage?: string) {
    super(code);
    this.name = "AdminClientError";
  }
}

const CODES: readonly AdminErrorCode[] = ["UNAUTHENTICATED", "FORBIDDEN", "INVALID_INPUT", "ADMIN_UNAVAILABLE", "ADMIN_ERROR"];

async function tokenOrThrow(getToken: TokenGetter, forceRefresh: boolean): Promise<string> {
  const token = await getToken(forceRefresh).catch(() => null);
  if (!token) throw new AdminClientError("UNAUTHENTICATED");
  return token;
}

async function send<T>(path: string, token: string): Promise<T> {
  let response: Response;
  let body: unknown = null;
  try {
    response = await fetch(path, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    body = await response.json().catch(() => null);
  } catch {
    throw new AdminClientError("NETWORK");
  }
  if (response.ok && body !== null) return body as T;

  const error = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  const code = CODES.includes(error?.code as AdminErrorCode) ? (error!.code as AdminErrorCode) : "ADMIN_ERROR";
  throw new AdminClientError(code, typeof error?.message === "string" ? error.message : undefined);
}

/** GETs an admin API path. On a 401 the token is refreshed and the request retried once. */
async function get<T>(path: string, getToken: TokenGetter): Promise<T> {
  try {
    return await send<T>(path, await tokenOrThrow(getToken, false));
  } catch (err) {
    if (!(err instanceof AdminClientError) || err.code !== "UNAUTHENTICATED") throw err;
    // No token at all also lands here; a second attempt with a forced refresh is harmless.
    return send<T>(path, await tokenOrThrow(getToken, true));
  }
}

/** Loads `/api/admin/stats`. */
export function fetchAdminStats(range: StatsRange, getToken: TokenGetter = currentUserToken): Promise<AdminStats> {
  return get(`/api/admin/stats?range=${range}`, getToken);
}

/** Loads one user's last 30 days ending at `to`, with their meals. */
export function fetchAdminUserDays(uid: string, to: DateKey, getToken: TokenGetter = currentUserToken): Promise<AdminUserDays> {
  return get(`/api/admin/user-days?uid=${encodeURIComponent(uid)}&to=${to}`, getToken);
}
