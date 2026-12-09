import { addFriend, checkAddAttempt, getOverview, removeFriend } from "@/lib/server/friends";
import { bodyString, dateParam, handleFriends, uidParam } from "@/lib/server/friends-http";

// Node.js runtime (the default).

export function GET(req: Request): Promise<Response> {
  return handleFriends("overview", req, ({ uid, db }) => getOverview(db, uid, dateParam(req, "today")));
}

export function POST(req: Request): Promise<Response> {
  return handleFriends("add", req, async ({ uid, db }) => {
    const code = await bodyString(req, "code");
    await checkAddAttempt(db, uid, new Date());
    return addFriend(db, uid, code);
  });
}

export function DELETE(req: Request): Promise<Response> {
  return handleFriends("remove", req, async ({ uid, db }) => {
    await removeFriend(db, uid, uidParam(req));
    return { ok: true };
  });
}
