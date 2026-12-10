import { expect, test } from "vitest";
import { friendDay, friendDayRange, friendMeals } from "@/lib/friend-days";
import type { Goal } from "@/lib/types";

const item = (grams: number, kcal100: number) => ({
  id: "i",
  name: "x",
  grams,
  per100: { kcal: kcal100, carbs: 0, protein: 0, fat: 0, fiber: 0 },
});
const goals: Goal[] = [
  { effectiveFrom: "2026-12-05", mode: "cut", targetKcal: 1800, createdAt: "" },
  { effectiveFrom: "2026-12-08", mode: "maintain", targetKcal: 2000, createdAt: "" },
];
const meals = [
  { date: "2026-12-09", items: [item(100, 300)] },
  { date: "2026-12-09", items: [item(200, 225.3)] },
  { date: "2026-12-07", items: [item(100, 500)] },
];

test("sums kcal of the day unrounded and picks the goal in effect", () => {
  const d = friendDay(meals, goals, "2026-12-09");
  expect(d).toMatchObject({ date: "2026-12-09", mealCount: 2, target: 2000, mode: "maintain" });
  expect(d.consumed).toBeCloseTo(750.6, 9);
  expect(friendDay(meals, goals, "2026-12-07")).toMatchObject({ consumed: 500, mealCount: 1, target: 1800, mode: "cut" });
});

test("days before the first goal use the earliest goal", () => {
  expect(friendDay([], goals, "2026-12-01")).toMatchObject({ consumed: 0, mealCount: 0, target: 1800, mode: "cut" });
});

test("no goals gives null target and mode", () => {
  expect(friendDay(meals, [], "2026-12-09")).toMatchObject({ target: null, mode: null });
});

test("broken meal documents do not break the day", () => {
  const broken = [
    { date: "2026-12-09" },
    { date: "2026-12-09", items: [item(100, NaN), item(100, 100), null, { grams: 100, per100: null }] },
    null,
    { date: "2026-12-09", items: "x" },
  ];
  expect(friendDay(broken, [], "2026-12-09")).toMatchObject({ consumed: 100, mealCount: 3 });
});

test("range is newest first, fixed length, across a month boundary", () => {
  const days = friendDayRange(meals, goals, "2026-12-09", 30);
  expect(days).toHaveLength(30);
  expect(days[0].date).toBe("2026-12-09");
  expect(days[29].date).toBe("2026-11-10");
  expect(days[2]).toMatchObject({ date: "2026-12-07", consumed: 500 });
});

const named = (name: unknown, grams: number, kcal100: number) => ({ ...item(grams, kcal100), name });

test("friendMeals groups by day, sorts by time, empty time last", () => {
  const out = friendMeals(
    [
      { date: "2026-12-09", time: "12:10", title: "Trưa", items: [named("Cơm", 100, 200)] },
      { date: "2026-12-09", time: "", title: "Không giờ", items: [] },
      { date: "2026-12-09", time: "07:30", title: "Sáng", items: [named("Phở", 100, 100)] },
      { date: "2026-11-01", time: "08:00", title: "Cũ", items: [] },
    ],
    "2026-12-09",
    30,
  );
  expect(Object.keys(out)).toEqual(["2026-12-09"]);
  expect(out["2026-12-09"].map((m) => m.time)).toEqual(["07:30", "12:10", ""]);
  expect(out["2026-12-09"].map((m) => m.title)).toEqual(["Sáng", "Trưa", "Không giờ"]);
});

test("friendMeals drops broken items and blanks bad fields", () => {
  const out = friendMeals(
    [
      { date: "2026-12-09", time: 730, title: 5, items: [named(7, 100, 300), { grams: "x" }, null] },
      { date: "2026-12-09", time: "7:30", title: "Hỏng", items: [{ grams: 10, per100: {} }] },
    ],
    "2026-12-09",
    30,
  );
  expect(out["2026-12-09"]).toEqual([
    { time: "", title: "", kcal: 300, items: [{ name: "", grams: 100, kcal: 300 }] },
    { time: "", title: "Hỏng", kcal: 0, items: [] },
  ]);
});

test("friendMeals kcal matches consumed", () => {
  const all = [...meals, { date: "2026-12-07", items: [item(50, 333.3), { grams: 1 }] }];
  const out = friendMeals(all, "2026-12-09", 30);
  for (const d of ["2026-12-09", "2026-12-07"] as const) {
    const sum = out[d].reduce((s, m) => s + m.kcal, 0);
    expect(sum).toBeCloseTo(friendDay(all, goals, d).consumed, 9);
  }
});

test("friendMeals returns only allowed keys", () => {
  const out = friendMeals(
    [
      {
        id: "m",
        date: "2026-12-09",
        time: "08:00",
        title: "t",
        description: "d",
        notes: "n",
        hasPhoto: true,
        confidence: "high",
        source: "ai",
        items: [{ ...named("x", 100, 100), confidence: "low" }],
      },
    ],
    "2026-12-09",
    30,
  );
  const meal = out["2026-12-09"][0];
  expect(Object.keys(meal).sort()).toEqual(["items", "kcal", "time", "title"]);
  expect(Object.keys(meal.items[0]).sort()).toEqual(["grams", "kcal", "name"]);
});
