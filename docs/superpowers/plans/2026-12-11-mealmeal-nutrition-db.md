# Tra bảng dinh dưỡng — Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-11-mealmeal-nutrition-db-design.md`

**Goal:** model gắn `food_id` cho món có trong bảng USDA SR Legacy; server thay số của model bằng số trong bảng (per100 × gram / 100), có chặn chọn nhầm dòng; trang quản trị hiện tỉ lệ món khớp bảng.

## Task 1: Bảng món và script build

- `scripts/foods/catalog.csv` (`id,name,fdc_id,usda_description`), `scripts/foods/csv.mjs` (`parseCsv`), `scripts/foods/build.mjs` (kiểm tra theo spec §3.3, ghi `src/data/foods.json`), `scripts/foods/search.mjs` (tra `fdcId`).
- `package.json`: `"foods:build": "node scripts/foods/build.mjs"`. `FDC_API_KEY` tùy chọn, mặc định `DEMO_KEY`; không bao giờ vào `.env` của app hay Vercel.
- Test `tests/foods-data.test.ts`: id duy nhất `/^[a-z0-9_]{1,40}$/`, tên 1–60 ký tự, `fdcId` nguyên dương, mọi giá trị ≥ 0, carbs + protein + fat ≤ 100,5 (carbs USDA đã gồm chất xơ), kcal ≤ 902, có `dau_an`.

## Task 2: Schema, prompt, áp số

- `src/lib/schema.ts`: `food_id` trong `modelItemSchema` (preprocess: chuỗi khác rỗng → trim, còn lại → `null`); export `ModelItem`; JSON schema strict thêm `food_id: { type: ["string","null"] }` vào `required`.
- `src/lib/server/foods.ts`: `FOODS`, `findFood(id)`, `FOOD_CATALOG_PROMPT`, `applyFoods(items: ModelItem[]): { items: AnalysisItem[]; matched: number }`.
  - Chặn (§5.3): `dbDensity ≥ 20` → nhận khi `aiDensity / dbDensity` trong [0,5; 2,0] (tính cả biên); `dbDensity < 20` → chỉ bỏ khi `aiDensity > 60`.
  - Kết quả vượt giới hạn của `mealAnalysisSchema` (kcal > 10.000, gram chất > 1.000) → giữ số của model.
  - Kết quả không bao giờ có `food_id`.
- `src/lib/server/prompt.ts`: quy tắc 4 (tách dầu ăn thành món `dau_an`), quy tắc 11 (cách chọn `food_id`), danh mục nối cuối prompt; `JSON_OBJECT_SUFFIX` và ví dụ có `food_id`.
- `src/lib/server/analyze.ts`: gọi `applyFoods` sau khi parse thành công; `tally.items += items.length`, `tally.dbItems += matched`.
- Test `tests/foods.test.ts`: khớp → đúng số bảng, `matched = 1`; `null`/id lạ/rỗng → số model; tỉ lệ 0,49 và 2,01 giữ, 0,5 và 2,0 thay; món < 20 kcal: 60 thay, 61 giữ; vượt 10.000 kcal giữ; không có `food_id`; mọi `id: name` có trong `SYSTEM_PROMPT`; schema strict có `food_id`.
- Test `tests/analyze.test.ts`: `food_id` khớp → số bảng và đếm `items`/`dbItems`; `json_object` thiếu `food_id` vẫn chạy; `food_id: 123` coi như không khớp.

## Task 3: Đếm độ phủ trên trang quản trị

- `UsageTally`, `UsageCounts`: thêm `items`, `dbItems`. `usageIncrements` chỉ cộng hai trường này khi kết quả là `ok`.
- `admin-data.ts`, `admin-stats.ts`: thêm vào `COUNT_KEYS`; tài liệu cũ thiếu trường đọc ra 0 (`num`).
- `AdminDashboard.tsx`: dòng "Món khớp bảng dinh dưỡng: X / Y (Z%)", hoặc "chưa có" khi Y = 0.
- Test: `tests/usage.test.ts` (ok → 3/2, kết quả khác → 0/0), `tests/admin-stats.test.ts` (tổng cộng dồn `items`/`dbItems`); cập nhật literal tally trong các test cũ.

## Task 4: Tài liệu và phát hành

- README "Số liệu dinh dưỡng" (cách cập nhật bảng, trích dẫn USDA); AGENTS.md (spec/plan, quy tắc không sửa tay `foods.json`); spec chính §7.6 trỏ sang spec mới.
- Không đổi `firestore.rules`, không có biến môi trường mới: phát hành chỉ cần push `main`.

Mỗi task kết thúc bằng `npm run typecheck && npm run lint && npm test` đều qua, rồi commit.
