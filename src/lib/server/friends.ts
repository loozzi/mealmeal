import { randomInt } from "node:crypto";
import { FieldValue, Timestamp, type DocumentData, type Firestore } from "firebase-admin/firestore";
import { addDays, type DateKey } from "@/lib/dates";
import { friendDay, friendDayRange, friendMeals } from "@/lib/friend-days";
import {
  FRIEND_CODE_ALPHABET,
  FRIEND_CODE_LENGTH,
  FRIEND_DAYS,
  MAX_FRIENDS,
  normalizeDisplayName,
  normalizeFriendCode,
  type FriendDaysResponse,
  type FriendsErrorCode,
  type FriendsOverview,
} from "@/lib/friends-types";
import type { Goal, GoalMode } from "@/lib/types";
import { vnDateKey } from "./vn-date";

// Server only. All friends data lives in collections the browser can never read (firestore.rules).

export class FriendsError extends Error {
  constructor(public code: FriendsErrorCode) {
    super(code);
    this.name = "FriendsError";
  }
}

const CODE_ATTEMPTS = 5;
const MINUTE_MS = 60_000;
const PER_MINUTE = 10;
const PER_DAY = 30;

const socialPath = (uid: string) => `social/${uid}`;
const linkPath = (uid: string, friendUid: string) => `social/${uid}/friends/${friendUid}`;
const codePath = (code: string) => `friendCodes/${code}`;

export function randomFriendCode(): string {
  let code = "";
  for (let i = 0; i < FRIEND_CODE_LENGTH; i++) code += FRIEND_CODE_ALPHABET[randomInt(FRIEND_CODE_ALPHABET.length)];
  return code;
}

type Tx = FirebaseFirestore.Transaction;

/** Reads up to five candidates inside the transaction; the first unused one wins. */
async function freeCode(db: Firestore, tx: Tx, randomCode: () => string): Promise<string> {
  for (let i = 0; i < CODE_ATTEMPTS; i++) {
    const code = randomCode();
    if (!(await tx.get(db.doc(codePath(code)))).exists) return code;
  }
  throw new FriendsError("SERVER_ERROR");
}

export async function saveDisplayName(
  db: Firestore,
  uid: string,
  rawName: string,
  randomCode: () => string = randomFriendCode,
): Promise<{ displayName: string; code: string }> {
  const displayName = normalizeDisplayName(rawName);
  if (!displayName) throw new FriendsError("INVALID_NAME");
  const ref = db.doc(socialPath(uid));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) {
      tx.update(ref, { displayName, updatedAt: FieldValue.serverTimestamp() });
      return { displayName, code: String(snap.get("code")) };
    }
    const code = await freeCode(db, tx, randomCode);
    tx.create(db.doc(codePath(code)), { uid, createdAt: FieldValue.serverTimestamp() });
    tx.create(ref, {
      displayName,
      code,
      friendCount: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { displayName, code };
  });
}

export async function rotateCode(
  db: Firestore,
  uid: string,
  randomCode: () => string = randomFriendCode,
): Promise<{ displayName: string; code: string }> {
  const ref = db.doc(socialPath(uid));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new FriendsError("NO_PROFILE");
    const code = await freeCode(db, tx, randomCode);
    tx.delete(db.doc(codePath(String(snap.get("code")))));
    tx.create(db.doc(codePath(code)), { uid, createdAt: FieldValue.serverTimestamp() });
    tx.update(ref, { code, updatedAt: FieldValue.serverTimestamp() });
    return { displayName: String(snap.get("displayName")), code };
  });
}

/** The "Cho bạn bè xem món ăn" switch; only a stored `true` counts as on. */
export async function setShareMeals(db: Firestore, uid: string, shareMeals: boolean): Promise<{ shareMeals: boolean }> {
  const ref = db.doc(socialPath(uid));
  await db.runTransaction(async (tx) => {
    if (!(await tx.get(ref)).exists) throw new FriendsError("NO_PROFILE");
    tx.update(ref, { shareMeals, updatedAt: FieldValue.serverTimestamp() });
  });
  return { shareMeals };
}

/** Fixed one-minute window and a VN calendar day window. A refused attempt is not counted. */
export async function checkAddAttempt(db: Firestore, uid: string, now: Date): Promise<void> {
  const ref = db.doc(`friendAttempts/${uid}`);
  const nowMs = now.getTime();
  const today = vnDateKey(now);
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() ?? {};
    let minuteStart = typeof d.minuteStart === "number" ? d.minuteStart : nowMs;
    let minuteCount = typeof d.minuteCount === "number" ? d.minuteCount : 0;
    let dayCount = typeof d.dayCount === "number" ? d.dayCount : 0;
    if (nowMs - minuteStart >= MINUTE_MS) {
      minuteStart = nowMs;
      minuteCount = 0;
    }
    if (d.day !== today) dayCount = 0;
    if (minuteCount >= PER_MINUTE || dayCount >= PER_DAY) throw new FriendsError("RATE_LIMITED");
    tx.set(ref, { minuteStart, minuteCount: minuteCount + 1, day: today, dayCount: dayCount + 1 });
  });
}

const count = (d: DocumentData | undefined) => (typeof d?.friendCount === "number" ? d.friendCount : 0);

export async function addFriend(db: Firestore, uid: string, rawCode: string): Promise<{ uid: string; displayName: string }> {
  const code = normalizeFriendCode(rawCode);
  if (!code) throw new FriendsError("INVALID_CODE");
  const meRef = db.doc(socialPath(uid));
  if (!(await meRef.get()).exists) throw new FriendsError("NO_PROFILE");

  return db.runTransaction(async (tx) => {
    const codeSnap = await tx.get(db.doc(codePath(code)));
    if (!codeSnap.exists) throw new FriendsError("CODE_NOT_FOUND");
    const friendUid = String(codeSnap.get("uid"));
    if (friendUid === uid) throw new FriendsError("SELF");
    const themRef = db.doc(socialPath(friendUid));
    const [me, them, link] = await Promise.all([
      tx.get(meRef),
      tx.get(themRef),
      tx.get(db.doc(linkPath(uid, friendUid))),
    ]);
    if (!me.exists) throw new FriendsError("NO_PROFILE");
    if (!them.exists) throw new FriendsError("CODE_NOT_FOUND");
    const result = { uid: friendUid, displayName: String(them.get("displayName")) };
    if (link.exists) return result;
    if (count(me.data()) >= MAX_FRIENDS) throw new FriendsError("LIMIT_REACHED");
    if (count(them.data()) >= MAX_FRIENDS) throw new FriendsError("FRIEND_LIMIT_REACHED");
    const since = Timestamp.now();
    tx.set(db.doc(linkPath(uid, friendUid)), { since });
    tx.set(db.doc(linkPath(friendUid, uid)), { since });
    tx.update(meRef, { friendCount: FieldValue.increment(1) });
    tx.update(themRef, { friendCount: FieldValue.increment(1) });
    return result;
  });
}

/** Idempotent: removing someone who is not a friend succeeds and changes nothing. */
export async function removeFriend(db: Firestore, uid: string, friendUid: string): Promise<void> {
  const meRef = db.doc(socialPath(uid));
  const themRef = db.doc(socialPath(friendUid));
  const mine = db.doc(linkPath(uid, friendUid));
  const theirs = db.doc(linkPath(friendUid, uid));
  await db.runTransaction(async (tx) => {
    const [me, them, a, b] = await Promise.all([tx.get(meRef), tx.get(themRef), tx.get(mine), tx.get(theirs)]);
    if (!a.exists && !b.exists) return;
    tx.delete(mine);
    tx.delete(theirs);
    if (me.exists) tx.update(meRef, { friendCount: Math.max(0, count(me.data()) - 1) });
    if (them.exists) tx.update(themRef, { friendCount: Math.max(0, count(them.data()) - 1) });
  });
}

const GOAL_MODES: readonly GoalMode[] = ["cut", "maintain", "bulk"];

/** Goal documents that have what goalForDate and the response need; others are ignored. */
export async function readGoals(db: Firestore, uid: string): Promise<Goal[]> {
  const snap = await db.collection(`users/${uid}/goals`).get();
  const goals: Goal[] = [];
  for (const doc of snap.docs) {
    const d = doc.data();
    if (
      typeof d.effectiveFrom === "string" &&
      typeof d.targetKcal === "number" &&
      Number.isFinite(d.targetKcal) &&
      GOAL_MODES.includes(d.mode)
    ) {
      goals.push({ effectiveFrom: d.effectiveFrom, mode: d.mode, targetKcal: d.targetKcal, createdAt: "" });
    }
  }
  return goals;
}

export async function getOverview(db: Firestore, uid: string, today: DateKey): Promise<FriendsOverview> {
  const me = await db.doc(socialPath(uid)).get();
  if (!me.exists) return { me: null, friends: [] };
  const links = await db.collection(`social/${uid}/friends`).get();
  const rows = await Promise.all(
    links.docs.map(async (link) => {
      const friendUid = link.id;
      const [profile, meals, goals] = await Promise.all([
        db.doc(socialPath(friendUid)).get(),
        db.collection(`users/${friendUid}/meals`).where("date", "==", today).get(),
        readGoals(db, friendUid),
      ]);
      if (!profile.exists) return null;
      const since = link.get("since");
      return {
        uid: friendUid,
        displayName: String(profile.get("displayName")),
        since: since instanceof Timestamp ? since.toDate().toISOString() : "",
        today: friendDay(
          meals.docs.map((m) => m.data()),
          goals,
          today,
        ),
      };
    }),
  );
  const friends = rows
    .filter((r) => r !== null)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "vi") || a.since.localeCompare(b.since));
  return {
    me: { displayName: String(me.get("displayName")), code: String(me.get("code")), shareMeals: me.get("shareMeals") === true },
    friends,
  };
}

export async function getFriendDays(
  db: Firestore,
  uid: string,
  friendUid: string,
  to: DateKey,
): Promise<FriendDaysResponse> {
  const link = await db.doc(linkPath(uid, friendUid)).get();
  if (!link.exists) throw new FriendsError("NOT_FRIEND");
  const from = addDays(to, 1 - FRIEND_DAYS);
  const [profile, meals, goals] = await Promise.all([
    db.doc(socialPath(friendUid)).get(),
    db.collection(`users/${friendUid}/meals`).where("date", ">=", from).where("date", "<=", to).get(),
    readGoals(db, friendUid),
  ]);
  if (!profile.exists) throw new FriendsError("NOT_FRIEND");
  const docs = meals.docs.map((m) => m.data());
  const sharesMeals = profile.get("shareMeals") === true;
  return {
    uid: friendUid,
    displayName: String(profile.get("displayName")),
    sharesMeals,
    days: friendDayRange(docs, goals, to, FRIEND_DAYS),
    // Without the switch the key is absent, not undefined.
    ...(sharesMeals ? { meals: friendMeals(docs, to, FRIEND_DAYS) } : {}),
  };
}
