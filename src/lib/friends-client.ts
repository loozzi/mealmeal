import { currentUserToken, type TokenGetter } from "./api-client";
import type { DateKey } from "./dates";
import {
  FRIENDS_ERROR_CODES,
  FRIENDS_ERROR_MESSAGE,
  type FriendDaysResponse,
  type FriendsErrorCode,
  type FriendsOverview,
} from "./friends-types";

export type FriendsClientCode = FriendsErrorCode | "NETWORK";

export class FriendsClientError extends Error {
  constructor(public code: FriendsClientCode) {
    super(code);
    this.name = "FriendsClientError";
  }
}

type Init = { method?: "GET" | "POST" | "PUT" | "DELETE"; json?: unknown };
type Profile = { displayName: string; code: string };

async function tokenOrThrow(getToken: TokenGetter, forceRefresh: boolean): Promise<string> {
  const token = await getToken(forceRefresh).catch(() => null);
  if (!token) throw new FriendsClientError("UNAUTHENTICATED");
  return token;
}

async function send<T>(url: string, init: Init, token: string): Promise<T> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (init.json !== undefined) headers["content-type"] = "application/json";
  let response: Response;
  let body: unknown = null;
  try {
    response = await fetch(url, {
      method: init.method ?? "GET",
      headers,
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
      cache: "no-store",
    });
    body = await response.json().catch(() => null);
  } catch {
    throw new FriendsClientError("NETWORK");
  }
  if (response.ok && body !== null) return body as T;
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  throw new FriendsClientError(
    FRIENDS_ERROR_CODES.includes(code as FriendsErrorCode) ? (code as FriendsErrorCode) : "SERVER_ERROR",
  );
}

/** One request; on a 401 the token is refreshed and the request retried once. */
async function request<T>(url: string, init: Init, getToken: TokenGetter): Promise<T> {
  try {
    return await send<T>(url, init, await tokenOrThrow(getToken, false));
  } catch (err) {
    if (!(err instanceof FriendsClientError) || err.code !== "UNAUTHENTICATED") throw err;
    return send<T>(url, init, await tokenOrThrow(getToken, true));
  }
}

export function fetchFriends(today: DateKey, getToken: TokenGetter = currentUserToken): Promise<FriendsOverview> {
  return request(`/api/friends?today=${today}`, {}, getToken);
}

export function saveDisplayName(displayName: string, getToken: TokenGetter = currentUserToken): Promise<Profile> {
  return request("/api/friends/me", { method: "PUT", json: { displayName } }, getToken);
}

export function rotateFriendCode(getToken: TokenGetter = currentUserToken): Promise<Profile> {
  return request("/api/friends/me/code", { method: "POST" }, getToken);
}

export function setShareMeals(shareMeals: boolean, getToken: TokenGetter = currentUserToken): Promise<{ shareMeals: boolean }> {
  return request("/api/friends/me/sharing", { method: "PUT", json: { shareMeals } }, getToken);
}

/** The server normalizes the code; send it as typed. */
export function addFriendByCode(
  code: string,
  getToken: TokenGetter = currentUserToken,
): Promise<{ uid: string; displayName: string }> {
  return request("/api/friends", { method: "POST", json: { code } }, getToken);
}

export async function removeFriend(uid: string, getToken: TokenGetter = currentUserToken): Promise<void> {
  await request(`/api/friends?uid=${encodeURIComponent(uid)}`, { method: "DELETE" }, getToken);
}

export function fetchFriendDays(
  uid: string,
  to: DateKey,
  getToken: TokenGetter = currentUserToken,
): Promise<FriendDaysResponse> {
  return request(`/api/friends/days?uid=${encodeURIComponent(uid)}&to=${to}`, {}, getToken);
}

export function friendsErrorMessage(err: unknown): string {
  return err instanceof FriendsClientError ? FRIENDS_ERROR_MESSAGE[err.code] : FRIENDS_ERROR_MESSAGE.SERVER_ERROR;
}
