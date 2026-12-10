import { parseDateKey, type DateKey } from "@/lib/dates";
import { AdminError, handleAdmin } from "@/lib/server/admin-http";
import { loadUserDays } from "@/lib/server/admin-user-days";
import { getAdmin } from "@/lib/server/firebase-admin";

// Node.js runtime (the default).

const UID_MAX = 128;

function readParams(req: Request): { uid: string; to: DateKey } {
  const params = new URL(req.url).searchParams;
  const uid = params.get("uid") ?? "";
  const to = params.get("to") ?? "";
  if (!uid || uid.length > UID_MAX || uid.includes("/")) throw new AdminError("INVALID_INPUT");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to) || !parseDateKey(to)) throw new AdminError("INVALID_INPUT");
  return { uid, to: to as DateKey };
}

export function GET(req: Request): Promise<Response> {
  return handleAdmin("user-days", req, async () => {
    const { uid, to } = readParams(req);
    const admin = getAdmin();
    if (!admin) throw new AdminError("ADMIN_UNAVAILABLE");
    try {
      return await loadUserDays(admin, uid, to);
    } catch {
      throw new AdminError("ADMIN_ERROR");
    }
  });
}
