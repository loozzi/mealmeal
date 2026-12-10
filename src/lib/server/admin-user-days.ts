import type { Firestore } from "firebase-admin/firestore";
import type { AdminUserDays } from "@/lib/admin-types";
import { addDays, type DateKey } from "@/lib/dates";
import { friendDayRange, friendMeals } from "@/lib/friend-days";
import { FRIEND_DAYS } from "@/lib/friends-types";
import type { AdminHandles } from "./firebase-admin";
import { readGoals } from "./friends";

// Server only. Read at request time, never stored (admin meals design §2).

/** A user's last FRIEND_DAYS days ending at `to`, with every meal, whatever their sharing switch. */
export async function readUserDays(db: Firestore, uid: string, to: DateKey): Promise<Omit<AdminUserDays, "email">> {
  const from = addDays(to, 1 - FRIEND_DAYS);
  const [meals, goals] = await Promise.all([
    db.collection(`users/${uid}/meals`).where("date", ">=", from).where("date", "<=", to).get(),
    readGoals(db, uid),
  ]);
  const docs = meals.docs.map((m) => m.data());
  return { uid, days: friendDayRange(docs, goals, to, FRIEND_DAYS), meals: friendMeals(docs, to, FRIEND_DAYS) };
}

async function emailOf(auth: AdminHandles["auth"], uid: string): Promise<string | null> {
  try {
    return (await auth.getUser(uid)).email ?? null;
  } catch (err) {
    // A deleted account can still have meals; anything else is a real failure.
    if ((err as { code?: unknown })?.code === "auth/user-not-found") return null;
    throw err;
  }
}

export async function loadUserDays(admin: AdminHandles, uid: string, to: DateKey): Promise<AdminUserDays> {
  const [data, email] = await Promise.all([readUserDays(admin.db, uid, to), emailOf(admin.auth, uid)]);
  return { ...data, email };
}
