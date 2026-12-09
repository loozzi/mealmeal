import { addDays, type DateKey } from "./dates";
import type { FriendDay } from "./friends-types";
import { goalForDate } from "./goals";
import { mealNutrients } from "./nutrition";
import type { Goal, MealItem } from "./types";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Items from a raw meal document that can be summed; broken ones are dropped. */
function validItems(items: unknown): MealItem[] {
  if (!Array.isArray(items)) return [];
  return items.filter(
    (it): it is MealItem =>
      isRecord(it) &&
      typeof it.grams === "number" &&
      Number.isFinite(it.grams) &&
      isRecord(it.per100) &&
      typeof it.per100.kcal === "number" &&
      Number.isFinite(it.per100.kcal),
  );
}

/** Calories eaten and the goal in effect on one day, from raw meal documents. Never rounded. */
export function friendDay(meals: unknown[], goals: Goal[], date: DateKey): FriendDay {
  let consumed = 0;
  let mealCount = 0;
  for (const m of meals) {
    if (!isRecord(m) || m.date !== date) continue;
    mealCount += 1;
    const items = validItems(m.items).map((it) => ({
      ...it,
      per100: { kcal: it.per100.kcal, carbs: 0, protein: 0, fat: 0, fiber: 0 },
    }));
    consumed += mealNutrients({ items }).kcal;
  }
  const goal = goalForDate(goals, date);
  return { date, consumed, mealCount, target: goal?.targetKcal ?? null, mode: goal?.mode ?? null };
}

/** `count` days ending at `to`, newest first. */
export function friendDayRange(meals: unknown[], goals: Goal[], to: DateKey, count: number): FriendDay[] {
  return Array.from({ length: count }, (_, i) => friendDay(meals, goals, addDays(to, -i)));
}
