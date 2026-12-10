import { STATS_RANGES, type StatsRange } from "@/lib/admin-types";
import { loadRawStats } from "@/lib/server/admin-data";
import { AdminError, handleAdmin } from "@/lib/server/admin-http";
import { buildStats } from "@/lib/server/admin-stats";
import { getAdmin } from "@/lib/server/firebase-admin";
import { parsePrice } from "@/lib/server/pricing";
import { rangeDates } from "@/lib/server/vn-date";

// Node.js runtime (the default).
export const maxDuration = 60;

function readRange(req: Request): StatsRange {
  const raw = new URL(req.url).searchParams.get("range") ?? "7d";
  if (!(STATS_RANGES as readonly string[]).includes(raw)) throw new AdminError("INVALID_INPUT");
  return raw as StatsRange;
}

export function GET(req: Request): Promise<Response> {
  return handleAdmin("stats", req, async () => {
    const range = readRange(req);
    const admin = getAdmin();
    if (!admin) throw new AdminError("ADMIN_UNAVAILABLE");

    const now = new Date();
    const { from, to } = rangeDates(range, now);
    let raw;
    try {
      raw = await loadRawStats(admin, from, to);
    } catch {
      throw new AdminError("ADMIN_ERROR");
    }
    const price = parsePrice({
      input: process.env.AI_PRICE_INPUT_PER_1M_USD,
      output: process.env.AI_PRICE_OUTPUT_PER_1M_USD,
    });
    return buildStats(raw, { range, now, price });
  });
}
