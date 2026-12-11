// Builds src/data/foods.json from scripts/foods/catalog.csv using the USDA FoodData Central API.
// Usage: FDC_API_KEY=... npm run foods:build   (falls back to DEMO_KEY: 30 requests/hour per IP)
// Never commit the key. Design: docs/superpowers/specs/2026-12-11-mealmeal-nutrition-db-design.md §3.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./csv.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CATALOG = `${ROOT}scripts/foods/catalog.csv`;
const OUT = `${ROOT}src/data/foods.json`;
const API = "https://api.nal.usda.gov/fdc/v1/foods";
const BATCH = 20;

// Our field -> USDA nutrient number and unit (abridged format).
const NUTRIENTS = {
  kcal: ["208", "KCAL"],
  protein: ["203", "G"],
  fat: ["204", "G"],
  carbs: ["205", "G"],
  fiber: ["291", "G"],
};

const ID = /^[a-z0-9_]{1,40}$/;

function fail(msg) {
  console.error(`foods:build failed: ${msg}`);
  process.exit(1);
}

function localDateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function readCatalog() {
  const rows = parseCsv(await readFile(CATALOG, "utf8"));
  const [header, ...body] = rows;
  if (header?.join(",") !== "id,name,fdc_id,usda_description") fail("catalog.csv header must be id,name,fdc_id,usda_description");
  const ids = new Set();
  const fdcIds = new Set();
  return body.map((r, i) => {
    const line = i + 2;
    if (r.length !== 4) fail(`line ${line}: expected 4 columns, got ${r.length}`);
    const [id, name, fdc, description] = r.map((s) => s.trim());
    if (!ID.test(id)) fail(`line ${line}: bad id "${id}"`);
    if (ids.has(id)) fail(`line ${line}: duplicate id "${id}"`);
    if (name.length < 1 || name.length > 60) fail(`line ${line}: name must be 1-60 characters`);
    if (!/^[1-9][0-9]*$/.test(fdc)) fail(`line ${line}: fdc_id must be a positive integer`);
    const fdcId = Number(fdc);
    if (fdcIds.has(fdcId)) fail(`line ${line}: duplicate fdc_id ${fdcId}`);
    ids.add(id);
    fdcIds.add(fdcId);
    return { id, name, fdcId, description };
  });
}

async function fetchBatch(fdcIds, key) {
  const res = await fetch(`${API}?api_key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fdcIds, format: "abridged", nutrients: Object.values(NUTRIENTS).map(([n]) => Number(n)) }),
  });
  if (!res.ok) fail(`USDA API answered ${res.status} ${res.statusText}`);
  return res.json();
}

function toFood(entry, usda) {
  const where = `${entry.id} (fdcId ${entry.fdcId})`;
  if (usda.dataType !== "SR Legacy") fail(`${where}: dataType is "${usda.dataType}", expected "SR Legacy"`);
  const byNumber = new Map((usda.foodNutrients ?? []).map((n) => [String(n.number), n]));
  const per100 = {};
  let fiberMissing = false;
  for (const [field, [number, unit]] of Object.entries(NUTRIENTS)) {
    const n = byNumber.get(number);
    if (!n || typeof n.amount !== "number") {
      if (field === "fiber") {
        fiberMissing = true;
        per100.fiber = 0;
        continue;
      }
      fail(`${where}: nutrient ${number} (${field}) is missing`);
    }
    if (String(n.unitName).toUpperCase() !== unit) fail(`${where}: nutrient ${number} unit is ${n.unitName}, expected ${unit}`);
    per100[field] = n.amount;
  }
  const { kcal, carbs, protein, fat, fiber } = per100;
  if ([kcal, carbs, protein, fat, fiber].some((v) => !Number.isFinite(v) || v < 0)) fail(`${where}: negative or non-numeric value`);
  // USDA carbohydrate "by difference" already includes fiber.
  if (carbs + protein + fat > 100.5) fail(`${where}: macros add up to more than 100 g`);
  if (kcal > 902) fail(`${where}: more than 902 kcal per 100 g`);
  const fromMacros = 4 * carbs + 4 * protein + 9 * fat;
  if (Math.abs(kcal - fromMacros) > 20 && Math.abs(kcal - fromMacros) > 0.2 * kcal) {
    console.warn(`check ${where}: ${kcal} kcal vs ${Math.round(fromMacros)} from macros`);
  }
  const food = { id: entry.id, name: entry.name, fdcId: entry.fdcId, per100: { kcal, carbs, protein, fat, fiber } };
  if (fiberMissing) food.fiberMissing = true;
  return food;
}

async function main() {
  const key = process.env.FDC_API_KEY || "DEMO_KEY";
  const catalog = await readCatalog();
  const found = new Map();
  for (let i = 0; i < catalog.length; i += BATCH) {
    const batch = catalog.slice(i, i + BATCH).map((e) => e.fdcId);
    for (const food of await fetchBatch(batch, key)) found.set(food.fdcId, food);
  }
  const foods = catalog.map((entry) => {
    const usda = found.get(entry.fdcId);
    if (!usda) fail(`${entry.id}: fdcId ${entry.fdcId} not found at USDA`);
    return toFood(entry, usda);
  });
  if (!foods.some((f) => f.id === "dau_an")) fail('the catalog must contain "dau_an"');

  const out = { source: "USDA FoodData Central (SR Legacy), CC0", generatedAt: localDateKey(), foods };
  await writeFile(OUT, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote ${foods.length} foods to src/data/foods.json`);
}

await main();
