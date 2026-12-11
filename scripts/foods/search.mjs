// Helper for choosing fdc_id values: lists SR Legacy foods matching an English query.
// Usage: FDC_API_KEY=... node scripts/foods/search.mjs "rice white cooked"

const query = process.argv.slice(2).join(" ").trim();
if (!query) {
  console.error('usage: node scripts/foods/search.mjs "<english keywords>"');
  process.exit(1);
}

const params = new URLSearchParams({
  api_key: process.env.FDC_API_KEY || "DEMO_KEY",
  query,
  dataType: "SR Legacy",
  pageSize: "10",
});
const res = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?${params}`);
if (!res.ok) {
  console.error(`USDA API answered ${res.status} ${res.statusText}`);
  process.exit(1);
}
const { foods = [] } = await res.json();
for (const f of foods) {
  const kcal = f.foodNutrients?.find((n) => String(n.nutrientNumber) === "208")?.value ?? "?";
  console.log(`${f.fdcId} | ${f.description} | ${kcal} kcal/100g`);
}
