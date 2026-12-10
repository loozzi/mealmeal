import { setShareMeals } from "@/lib/server/friends";
import { bodyBoolean, handleFriends } from "@/lib/server/friends-http";

export function PUT(req: Request): Promise<Response> {
  return handleFriends("sharing", req, async ({ uid, db }) => setShareMeals(db, uid, await bodyBoolean(req, "shareMeals")));
}
