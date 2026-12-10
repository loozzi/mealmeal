import { connection } from "next/server";
import { ADMIN_ERROR_MESSAGE, ADMIN_ERROR_STATUS, type AdminErrorCode } from "@/lib/admin-types";
import { isAdmin } from "./admin-auth";
import { verifyIdToken } from "./auth";

// Server only. Shared wrapper for every /api/admin route.

export class AdminError extends Error {
  constructor(public code: AdminErrorCode) {
    super(code);
  }
}

const NO_STORE = { "Cache-Control": "no-store" };

async function authorize(req: Request) {
  const match = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  if (!match) throw new AdminError("UNAUTHENTICATED");
  let claims;
  try {
    claims = await verifyIdToken(match[1]);
  } catch {
    throw new AdminError("UNAUTHENTICATED");
  }
  if (!isAdmin(claims, process.env.ADMIN_EMAILS)) throw new AdminError("FORBIDDEN");
}

/** Checks the caller is an admin, runs `work`, and answers with its JSON or an error. Logs `admin {name} {outcome} {ms}ms`. */
export async function handleAdmin(name: string, req: Request, work: () => Promise<unknown>): Promise<Response> {
  // Prerendering stops here; without it the build would run this handler and catch its bail-out below.
  await connection();
  const started = Date.now();
  let outcome: AdminErrorCode | "OK" = "OK";
  let response: Response;

  try {
    await authorize(req);
    response = Response.json(await work(), { headers: NO_STORE });
  } catch (err) {
    outcome = err instanceof AdminError ? err.code : "ADMIN_ERROR";
    response = Response.json(
      { error: { code: outcome, message: ADMIN_ERROR_MESSAGE[outcome] } },
      { status: ADMIN_ERROR_STATUS[outcome], headers: NO_STORE },
    );
  }

  // No uid or email in logs.
  console.info(`admin ${name} ${outcome} ${Date.now() - started}ms`);
  return response;
}
