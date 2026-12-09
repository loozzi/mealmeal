import { getFriendDays } from "@/lib/server/friends";
import { dateParam, handleFriends, uidParam } from "@/lib/server/friends-http";

export function GET(req: Request): Promise<Response> {
  return handleFriends("days", req, ({ uid, db }) => getFriendDays(db, uid, uidParam(req), dateParam(req, "to")));
}
