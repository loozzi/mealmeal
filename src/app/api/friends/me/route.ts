import { saveDisplayName } from "@/lib/server/friends";
import { bodyString, handleFriends } from "@/lib/server/friends-http";

export function PUT(req: Request): Promise<Response> {
  return handleFriends("name", req, async ({ uid, db }) => saveDisplayName(db, uid, await bodyString(req, "displayName")));
}
