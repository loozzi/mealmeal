import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { beforeAll, describe, expect, test } from "vitest";
import { getAdmin } from "@/lib/server/firebase-admin";
import {
  FriendsError,
  addFriend,
  checkAddAttempt,
  getFriendDays,
  getOverview,
  randomFriendCode,
  removeFriend,
  rotateCode,
  saveDisplayName,
  setShareMeals,
} from "@/lib/server/friends";
import type { FriendsErrorCode } from "@/lib/friends-types";

// Runs against the Firestore emulator started by `npm run test:rules`. Every test uses fresh uids.
let db: Firestore;

beforeAll(() => {
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-mealmeal";
  db = getAdmin()!.db;
});

const uid = () => randomUUID();
const TODAY = "2026-12-09";

async function rejectsWith(p: Promise<unknown>, code: FriendsErrorCode) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(FriendsError);
  expect((err as FriendsError).code).toBe(code);
}

const data = async (path: string) => (await db.doc(path).get()).data();

function meal(id: string, date: string, kcal: number, name = "Món") {
  return {
    id,
    date,
    time: "12:00",
    title: name,
    items: [{ id: "i", name, grams: 100, per100: { kcal, carbs: 0, protein: 0, fat: 0, fiber: 0 } }],
    hasPhoto: false,
  };
}

async function seed(u: string, meals: ReturnType<typeof meal>[], goals: Array<{ effectiveFrom: string; mode: string; targetKcal: number }>) {
  await Promise.all([
    ...meals.map((m) => db.doc(`users/${u}/meals/${m.id}`).set(m)),
    ...goals.map((g) => db.doc(`users/${u}/goals/${g.effectiveFrom}`).set({ ...g, createdAt: "" })),
  ]);
}

async function friends(a: string, b: string, nameA = "A", nameB = "B") {
  await saveDisplayName(db, a, nameA);
  const pb = await saveDisplayName(db, b, nameB);
  await addFriend(db, a, pb.code);
}

describe("profile", () => {
  test("saveDisplayName creates a profile with a code, then only renames", async () => {
    const a = uid();
    const first = await saveDisplayName(db, a, "  Thảo  ");
    expect(first.displayName).toBe("Thảo");
    expect(first.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect((await data(`friendCodes/${first.code}`))?.uid).toBe(a);
    expect((await data(`social/${a}`))?.friendCount).toBe(0);

    const second = await saveDisplayName(db, a, "Thảo Mới");
    expect(second).toEqual({ displayName: "Thảo Mới", code: first.code });
    expect((await data(`social/${a}`))?.displayName).toBe("Thảo Mới");
  });

  test("saveDisplayName rejects an invalid name", async () => {
    const a = uid();
    await rejectsWith(saveDisplayName(db, a, "   "), "INVALID_NAME");
    expect(await data(`social/${a}`)).toBeUndefined();
  });

  test("code collisions are retried, five in a row fail", async () => {
    const taken = randomFriendCode();
    const fresh = randomFriendCode();
    await db.doc(`friendCodes/${taken}`).set({ uid: "someone" });
    const seq = [taken, taken, fresh];
    const p = await saveDisplayName(db, uid(), "B", () => seq.shift()!);
    expect(p.code).toBe(fresh);
    await rejectsWith(saveDisplayName(db, uid(), "C", () => taken), "SERVER_ERROR");
  });

  test("rotateCode retires the old code and keeps friends", async () => {
    const [a, b] = [uid(), uid()];
    await friends(a, b);
    const old = (await data(`social/${b}`))!.code as string;
    const next = await rotateCode(db, b);
    expect(next.code).not.toBe(old);
    expect(next.displayName).toBe("B");
    expect(await data(`friendCodes/${old}`)).toBeUndefined();
    expect((await data(`friendCodes/${next.code}`))?.uid).toBe(b);
    const c = uid();
    await saveDisplayName(db, c, "C");
    await rejectsWith(addFriend(db, c, old), "CODE_NOT_FOUND");
    expect(await data(`social/${a}/friends/${b}`)).toBeDefined();
    await rejectsWith(rotateCode(db, uid()), "NO_PROFILE");
  });
});

describe("addFriend", () => {
  test("links both sides once", async () => {
    const [a, b] = [uid(), uid()];
    const pa = await saveDisplayName(db, a, "A");
    await saveDisplayName(db, b, "B");
    const typed = `${pa.code.slice(0, 3)}-${pa.code.slice(3)}`.toLowerCase();
    expect(await addFriend(db, b, typed)).toEqual({ uid: a, displayName: "A" });
    const ab = await data(`social/${a}/friends/${b}`);
    const ba = await data(`social/${b}/friends/${a}`);
    expect(ab?.since).toBeDefined();
    expect(ab?.since.isEqual(ba?.since)).toBe(true);
    expect((await data(`social/${a}`))?.friendCount).toBe(1);
    expect((await data(`social/${b}`))?.friendCount).toBe(1);

    expect(await addFriend(db, b, pa.code)).toEqual({ uid: a, displayName: "A" });
    expect((await data(`social/${a}`))?.friendCount).toBe(1);
    expect((await data(`social/${b}`))?.friendCount).toBe(1);
  });

  test("concurrent mutual adds keep counts right", async () => {
    const [a, b] = [uid(), uid()];
    const pa = await saveDisplayName(db, a, "A");
    const pb = await saveDisplayName(db, b, "B");
    await Promise.all([addFriend(db, a, pb.code), addFriend(db, b, pa.code)]);
    expect((await data(`social/${a}`))?.friendCount).toBe(1);
    expect((await data(`social/${b}`))?.friendCount).toBe(1);
  });

  test("errors", async () => {
    const [a, b] = [uid(), uid()];
    const pa = await saveDisplayName(db, a, "A");
    await rejectsWith(addFriend(db, a, "ABC23"), "INVALID_CODE");
    let missing = randomFriendCode();
    while (await data(`friendCodes/${missing}`)) missing = randomFriendCode();
    await rejectsWith(addFriend(db, a, missing), "CODE_NOT_FOUND");
    await rejectsWith(addFriend(db, a, pa.code), "SELF");
    await rejectsWith(addFriend(db, b, pa.code), "NO_PROFILE");
  });

  test("friend limit of 50 on either side", async () => {
    const [a, b] = [uid(), uid()];
    const pa = await saveDisplayName(db, a, "A");
    const pb = await saveDisplayName(db, b, "B");
    await db.doc(`social/${a}`).update({ friendCount: 50 });
    await rejectsWith(addFriend(db, a, pb.code), "LIMIT_REACHED");
    await rejectsWith(addFriend(db, b, pa.code), "FRIEND_LIMIT_REACHED");
    expect(await data(`social/${a}/friends/${b}`)).toBeUndefined();
  });
});

test("removeFriend unlinks both sides and is idempotent", async () => {
  const [a, b] = [uid(), uid()];
  await friends(a, b);
  await removeFriend(db, a, b);
  expect(await data(`social/${a}/friends/${b}`)).toBeUndefined();
  expect(await data(`social/${b}/friends/${a}`)).toBeUndefined();
  await removeFriend(db, a, b);
  expect((await data(`social/${a}`))?.friendCount).toBe(0);
  expect((await data(`social/${b}`))?.friendCount).toBe(0);
  await rejectsWith(getFriendDays(db, a, b, TODAY), "NOT_FRIEND");
  await rejectsWith(getFriendDays(db, b, a, TODAY), "NOT_FRIEND");
});

test("checkAddAttempt: 10 per minute, 30 per VN day, refusals free", async () => {
  const a = uid();
  const t0 = new Date("2026-12-09T03:00:00Z").getTime();
  const at = (ms: number) => new Date(t0 + ms);
  for (let i = 0; i < 10; i++) await checkAddAttempt(db, a, at(0));
  await rejectsWith(checkAddAttempt(db, a, at(1000)), "RATE_LIMITED");
  expect((await data(`friendAttempts/${a}`))?.minuteCount).toBe(10);
  for (let i = 0; i < 10; i++) await checkAddAttempt(db, a, at(60_000));
  for (let i = 0; i < 10; i++) await checkAddAttempt(db, a, at(120_000));
  await rejectsWith(checkAddAttempt(db, a, at(180_000)), "RATE_LIMITED");
  expect((await data(`friendAttempts/${a}`))?.dayCount).toBe(30);
  await checkAddAttempt(db, a, new Date("2026-12-09T17:00:00Z"));
  expect(await data(`friendAttempts/${a}`)).toMatchObject({ day: "2026-12-10", dayCount: 1 });
});

describe("getOverview", () => {
  test("returns only allowed keys and today's numbers", async () => {
    const [a, b] = [uid(), uid()];
    await friends(a, b);
    await seed(
      b,
      [meal("m1", TODAY, 300, "Cơm gà bí mật"), meal("m2", TODAY, 450.6), meal("m3", "2026-12-08", 999)],
      [{ effectiveFrom: "2026-12-01", mode: "cut", targetKcal: 1800 }],
    );
    const o = await getOverview(db, a, TODAY);
    expect(o.me?.displayName).toBe("A");
    expect(o.me?.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(o.friends).toHaveLength(1);
    const f = o.friends[0];
    expect(f.uid).toBe(b);
    expect(f.displayName).toBe("B");
    expect(f.today).toMatchObject({ date: TODAY, mealCount: 2, target: 1800, mode: "cut" });
    expect(f.today.consumed).toBeCloseTo(750.6, 6);
    expect(Object.keys(f).sort()).toEqual(["displayName", "since", "today", "uid"]);
    expect(Object.keys(f.today).sort()).toEqual(["consumed", "date", "mealCount", "mode", "target"]);
    expect(Object.keys(o).sort()).toEqual(["friends", "me"]);
    expect(Object.keys(o.me!).sort()).toEqual(["code", "displayName", "shareMeals"]);
    expect(o.me!.shareMeals).toBe(false);
    expect(JSON.stringify(o)).not.toContain("Cơm gà bí mật");
    expect(Number.isNaN(Date.parse(f.since))).toBe(false);

    expect(await getOverview(db, uid(), TODAY)).toEqual({ me: null, friends: [] });
  });

  test("drops a friend whose profile is gone and sorts by name", async () => {
    const [a, b, c, d] = [uid(), uid(), uid(), uid()];
    await friends(a, b, "A", "Ðạt");
    await friends(a, c, "A", "Bình");
    await friends(a, d, "A", "Zed");
    await db.doc(`social/${d}`).delete();
    const o = await getOverview(db, a, TODAY);
    expect(o.friends.map((f) => f.displayName)).toEqual(["Bình", "Ðạt"]);
  });
});

test("getFriendDays: 30 days newest first, NOT_FRIEND for strangers and unknown uids", async () => {
  const [a, b, c] = [uid(), uid(), uid()];
  await friends(a, b);
  await saveDisplayName(db, c, "C");
  await seed(b, [meal("m1", TODAY, 300), meal("m2", "2026-11-10", 100), meal("m3", "2026-11-09", 999)], []);
  const r = await getFriendDays(db, a, b, TODAY);
  expect(r.uid).toBe(b);
  expect(r.displayName).toBe("B");
  expect(r.days).toHaveLength(30);
  expect(r.days[0]).toEqual({ date: TODAY, consumed: 300, mealCount: 1, target: null, mode: null });
  expect(r.days[29]).toMatchObject({ date: "2026-11-10", consumed: 100 });
  expect(Object.keys(r).sort()).toEqual(["days", "displayName", "sharesMeals", "uid"]);
  expect(r.sharesMeals).toBe(false);
  await rejectsWith(getFriendDays(db, c, b, TODAY), "NOT_FRIEND");
  await rejectsWith(getFriendDays(db, a, "khong-ton-tai", TODAY), "NOT_FRIEND");
});

describe("meal sharing", () => {
  test("setShareMeals toggles the switch; overview reflects it", async () => {
    const a = uid();
    await saveDisplayName(db, a, "A");
    expect((await getOverview(db, a, TODAY)).me?.shareMeals).toBe(false);
    expect(await setShareMeals(db, a, true)).toEqual({ shareMeals: true });
    expect((await getOverview(db, a, TODAY)).me?.shareMeals).toBe(true);
    expect(await setShareMeals(db, a, false)).toEqual({ shareMeals: false });
    expect((await getOverview(db, a, TODAY)).me?.shareMeals).toBe(false);
  });

  test("setShareMeals without a profile is NO_PROFILE", async () => {
    const a = uid();
    await rejectsWith(setShareMeals(db, a, true), "NO_PROFILE");
    expect(await data(`social/${a}`)).toBeUndefined();
  });

  test("getFriendDays returns meals only while the friend shares", async () => {
    const [a, b] = [uid(), uid()];
    await friends(a, b);
    await db.doc(`users/${b}/meals/m1`).set({
      id: "m1",
      date: TODAY,
      time: "07:30",
      title: "Bữa sáng",
      description: "secret",
      notes: "ghi chú riêng",
      hasPhoto: true,
      items: [{ id: "i", name: "Phở", grams: 200, per100: { kcal: 100, carbs: 1, protein: 2, fat: 3, fiber: 4 } }],
    });

    let r = await getFriendDays(db, a, b, TODAY);
    expect(r.sharesMeals).toBe(false);
    expect("meals" in r).toBe(false);

    await db.doc(`social/${b}`).update({ shareMeals: "yes" });
    r = await getFriendDays(db, a, b, TODAY);
    expect(r.sharesMeals).toBe(false);
    expect("meals" in r).toBe(false);
    expect((await getOverview(db, b, TODAY)).me?.shareMeals).toBe(false);

    await setShareMeals(db, b, true);
    r = await getFriendDays(db, a, b, TODAY);
    expect(r.sharesMeals).toBe(true);
    expect(r.meals).toEqual({
      [TODAY]: [{ time: "07:30", title: "Bữa sáng", kcal: 200, items: [{ name: "Phở", grams: 200, kcal: 200 }] }],
    });
    expect(JSON.stringify(r)).not.toMatch(/secret|ghi chú riêng|per100|hasPhoto/);
    expect((await getOverview(db, a, TODAY)).friends[0]).not.toHaveProperty("meals");

    await setShareMeals(db, b, false);
    r = await getFriendDays(db, a, b, TODAY);
    expect("meals" in r).toBe(false);
  });
});
