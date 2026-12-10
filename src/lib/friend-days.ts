import { addDays, type DateKey } from "./dates";
import type { FriendDay, FriendMeal } from "./friends-types";
import { goalForDate } from "./goals";
import { itemNutrients, mealNutrients } from "./nutrition";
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

const TIME_RE = /^\d{2}:\d{2}$/;

/** What a friend may see of one meal document: time, title, and per-item name, grams, kcal. Never rounded. */
function friendMeal(m: Record<string, unknown>): FriendMeal {
  const valid = validItems(m.items);
  return {
    time: typeof m.time === "string" && TIME_RE.test(m.time) ? m.time : "",
    title: typeof m.title === "string" ? m.title : "",
    kcal: mealNutrients({ items: valid }).kcal,
    items: valid.map((it) => ({
      name: typeof it.name === "string" ? it.name : "",
      grams: it.grams,
      kcal: itemNutrients(it).kcal,
    })),
  };
}

/**
 * Meals of the `count` days ending at `to`, keyed by day; days without meals have no key.
 * Within a day: by time ascending, meals without a time last in read order.
 */
export function friendMeals(meals: unknown[], to: DateKey, count: number): Record<DateKey, FriendMeal[]> {
  const days = new Set(Array.from({ length: count }, (_, i) => addDays(to, -i)));
  const out: Record<DateKey, FriendMeal[]> = {};
  for (const m of meals) {
    if (!isRecord(m) || typeof m.date !== "string" || !days.has(m.date as DateKey)) continue;
    (out[m.date as DateKey] ??= []).push(friendMeal(m));
  }
  for (const list of Object.values(out)) {
    list.sort((a, b) => (a.time === "" ? 1 : 0) - (b.time === "" ? 1 : 0) || (a.time && b.time ? a.time.localeCompare(b.time) : 0));
  }
  return out;
}
