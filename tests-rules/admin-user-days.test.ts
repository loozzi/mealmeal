import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { beforeAll, describe, expect, test } from "vitest";
import { readUserDays } from "@/lib/server/admin-user-days";
import { getAdmin } from "@/lib/server/firebase-admin";
import { saveDisplayName, setShareMeals } from "@/lib/server/friends";

// Runs against the Firestore emulator started by `npm run test:rules`.
let db: Firestore;

beforeAll(() => {
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-mealmeal";
  db = getAdmin()!.db;
});

const TODAY = "2026-12-10";

describe("readUserDays", () => {
  test("shows every meal even with the sharing switch off, without description or notes", async () => {
    const u = randomUUID();
    await saveDisplayName(db, u, "Lan");
    await setShareMeals(db, u, false);
    await Promise.all([
      db.doc(`users/${u}/meals/m1`).set({
        id: "m1",
        date: TODAY,
        time: "12:30",
        title: "Cơm trưa",
        description: "bí mật",
        notes: "ghi chú",
        hasPhoto: true,
        items: [{ id: "i", name: "Cơm trắng", grams: 200, per100: { kcal: 130, carbs: 28, protein: 2.7, fat: 0.3, fiber: 0.4 } }],
      }),
      db.doc(`users/${u}/meals/old`).set({ id: "old", date: "2026-11-10", time: "08:00", title: "Cũ", items: [] }),
      db.doc(`users/${u}/goals/2026-12-01`).set({ effectiveFrom: "2026-12-01", mode: "cut", targetKcal: 1800, createdAt: "" }),
    ]);

    const res = await readUserDays(db, u, TODAY);
    expect(res.uid).toBe(u);
    expect(res.days).toHaveLength(30);
    expect(res.days[0]).toMatchObject({ date: TODAY, mealCount: 1, consumed: 260, target: 1800, mode: "cut" });
    expect(res.meals).toEqual({
      [TODAY]: [{ time: "12:30", title: "Cơm trưa", kcal: 260, items: [{ name: "Cơm trắng", grams: 200, kcal: 260 }] }],
    });
    expect(JSON.stringify(res)).not.toMatch(/bí mật|ghi chú|hasPhoto|carbs/);
  });

  test("a user with nothing recorded gets 30 empty days and no meals", async () => {
    const res = await readUserDays(db, randomUUID(), TODAY);
    expect(res.days.every((d) => d.mealCount === 0 && d.target === null)).toBe(true);
    expect(res.meals).toEqual({});
  });
});
