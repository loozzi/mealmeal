import type { Firestore } from "firebase-admin/firestore";
import { connection } from "next/server";
import { parseDateKey, type DateKey } from "@/lib/dates";
import { FRIENDS_ERROR_MESSAGE, FRIENDS_ERROR_STATUS, type FriendsErrorCode } from "@/lib/friends-types";
import { verifyIdToken } from "./auth";
import { getAdmin } from "./firebase-admin";
import { FriendsError } from "./friends";

// Server only. Shared wrapper for every /api/friends route.

const NO_STORE = { "Cache-Control": "no-store" };
const UID_MAX = 128;

export type FriendsWork = (ctx: { uid: string; db: Firestore }) => Promise<unknown>;

/** Query param that must be a real "YYYY-MM-DD" date. */
export function dateParam(req: Request, name: string): DateKey {
  const raw = new URL(req.url).searchParams.get(name) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !parseDateKey(raw)) throw new FriendsError("INVALID_INPUT");
  return raw as DateKey;
}

/** Query param holding another user's uid. */
export function uidParam(req: Request, name = "uid"): string {
  const raw = new URL(req.url).searchParams.get(name) ?? "";
  if (!raw || raw.length > UID_MAX || raw.includes("/")) throw new FriendsError("INVALID_INPUT");
  return raw;
}

async function bodyField(req: Request, field: string): Promise<unknown> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new FriendsError("INVALID_INPUT");
  }
  return body && typeof body === "object" ? (body as Record<string, unknown>)[field] : undefined;
}

/** A string field of the JSON body. */
export async function bodyString(req: Request, field: string): Promise<string> {
  const value = await bodyField(req, field);
  if (typeof value !== "string") throw new FriendsError("INVALID_INPUT");
  return value;
}

/** A boolean field of the JSON body; "true", 1 and null are refused. */
export async function bodyBoolean(req: Request, field: string): Promise<boolean> {
  const value = await bodyField(req, field);
  if (typeof value !== "boolean") throw new FriendsError("INVALID_INPUT");
  return value;
}

async function authorize(req: Request): Promise<string> {
  const match = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  if (!match) throw new FriendsError("UNAUTHENTICATED");
  try {
    return (await verifyIdToken(match[1])).uid;
  } catch {
    throw new FriendsError("UNAUTHENTICATED");
  }
}

/** Authenticates, runs `work`, maps errors, logs one line without uid, name or code. */
export async function handleFriends(route: string, req: Request, work: FriendsWork): Promise<Response> {
  // Prerendering stops here; the build must never run the handler.
  await connection();
  const started = Date.now();
  let outcome: FriendsErrorCode | "OK" = "OK";
  let response: Response;
  try {
    const uid = await authorize(req);
    const admin = getAdmin();
    if (!admin) throw new FriendsError("SERVER_ERROR");
    response = Response.json(await work({ uid, db: admin.db }), { headers: NO_STORE });
  } catch (err) {
    outcome = err instanceof FriendsError ? err.code : "SERVER_ERROR";
    response = Response.json(
      { error: { code: outcome, message: FRIENDS_ERROR_MESSAGE[outcome] } },
      { status: FRIENDS_ERROR_STATUS[outcome], headers: NO_STORE },
    );
  }
  console.info(`friends ${route} ${outcome} ${Date.now() - started}ms`);
  return response;
}
