import { describe, expect, it } from "vitest";
import data from "@/data/foods.json";

describe("foods.json", () => {
  const foods = data.foods;

  it("has unique, well-formed ids and names", () => {
    const ids = foods.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of foods) {
      expect(f.id).toMatch(/^[a-z0-9_]{1,40}$/);
      expect(f.name.length).toBeGreaterThanOrEqual(1);
      expect(f.name.length).toBeLessThanOrEqual(60);
      expect(Number.isInteger(f.fdcId) && f.fdcId > 0).toBe(true);
    }
  });

  it("has plausible per-100 g values", () => {
    for (const f of foods) {
      const { kcal, carbs, protein, fat, fiber } = f.per100;
      for (const v of [kcal, carbs, protein, fat, fiber]) expect(v, f.id).toBeGreaterThanOrEqual(0);
      // USDA carbohydrate "by difference" already includes fiber.
      expect(carbs + protein + fat, f.id).toBeLessThanOrEqual(100.5);
      expect(kcal, f.id).toBeLessThanOrEqual(902);
    }
  });

  it("contains cooking oil", () => {
    expect(foods.some((f) => f.id === "dau_an")).toBe(true);
  });
});
