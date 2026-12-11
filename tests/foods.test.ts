import { describe, expect, it } from "vitest";
import type { ModelItem } from "@/lib/schema";
import { applyFoods, findFood, FOOD_CATALOG_PROMPT, FOODS } from "@/lib/server/foods";
import { SYSTEM_PROMPT } from "@/lib/server/prompt";
import { mealAnalysisJsonSchema } from "@/lib/schema";

const rice = findFood("com_trang")!; // 130 kcal / 100 g
const coffee = findFood("ca_phe_den")!; // under 20 kcal / 100 g

const item = (over: Partial<ModelItem>): ModelItem => ({
  name: "Cơm",
  grams: 200,
  kcal: 260,
  carbs_g: 50,
  protein_g: 5,
  fat_g: 1,
  fiber_g: 1,
  food_id: "com_trang",
  ...over,
});

describe("applyFoods", () => {
  it("replaces nutrients with the table's values", () => {
    const r = applyFoods([item({})]);
    expect(r.matched).toBe(1);
    expect(r.items[0]).toEqual({
      name: "Cơm",
      grams: 200,
      kcal: rice.per100.kcal * 2,
      carbs_g: rice.per100.carbs * 2,
      protein_g: rice.per100.protein * 2,
      fat_g: rice.per100.fat * 2,
      fiber_g: rice.per100.fiber * 2,
    });
  });

  it("keeps the model's numbers for null, unknown or empty ids", () => {
    for (const food_id of [null, "khong_co", ""]) {
      const r = applyFoods([item({ food_id })]);
      expect(r.matched).toBe(0);
      expect(r.items[0].kcal).toBe(260);
      expect(r.items[0].carbs_g).toBe(50);
    }
  });

  it("guards with the 0.5–2.0 density ratio, bounds inclusive", () => {
    const at = (ratio: number) => applyFoods([item({ grams: 100, kcal: rice.per100.kcal * ratio })]);
    expect(at(0.49).matched).toBe(0);
    expect(at(0.49).items[0].kcal).toBeCloseTo(rice.per100.kcal * 0.49);
    expect(at(2.01).matched).toBe(0);
    expect(at(0.5).matched).toBe(1);
    expect(at(2).matched).toBe(1);
    expect(at(2).items[0].kcal).toBe(rice.per100.kcal);
  });

  it("only rejects dense model values for low-density foods", () => {
    expect(coffee.per100.kcal).toBeLessThan(20);
    const at = (kcal: number) => applyFoods([item({ food_id: "ca_phe_den", grams: 100, kcal })]);
    expect(at(50).matched).toBe(1);
    expect(at(60).matched).toBe(1);
    expect(at(61).matched).toBe(0);
    expect(at(61).items[0].kcal).toBe(61);
  });

  it("keeps the model's numbers when the result would exceed the limits", () => {
    const oil = findFood("dau_an")!;
    const grams = 2000; // 884 kcal/100 g × 20 = 17 680 kcal
    const r = applyFoods([item({ food_id: "dau_an", grams, kcal: 9000, fat_g: 1000, carbs_g: 0, protein_g: 0 })]);
    expect(oil.per100.kcal * (grams / 100)).toBeGreaterThan(10_000);
    expect(r.matched).toBe(0);
    expect(r.items[0].kcal).toBe(9000);
  });

  it("never returns food_id", () => {
    const r = applyFoods([item({}), item({ food_id: null })]);
    for (const i of r.items) expect(i).not.toHaveProperty("food_id");
  });
});

describe("catalog in the prompt", () => {
  it("lists every food id and name in the system prompt", () => {
    expect(SYSTEM_PROMPT).toContain(FOOD_CATALOG_PROMPT);
    for (const f of FOODS) expect(SYSTEM_PROMPT).toContain(`${f.id}: ${f.name}`);
  });

  it("requires food_id in the strict schema", () => {
    const items = mealAnalysisJsonSchema.properties.items.items;
    expect(items.required).toContain("food_id");
    expect(items.properties.food_id).toEqual({ type: ["string", "null"] });
  });
});
