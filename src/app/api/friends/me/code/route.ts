import { rotateCode } from "@/lib/server/friends";
import { handleFriends } from "@/lib/server/friends-http";

export function POST(req: Request): Promise<Response> {
  return handleFriends("code", req, ({ uid, db }) => rotateCode(db, uid));
}
