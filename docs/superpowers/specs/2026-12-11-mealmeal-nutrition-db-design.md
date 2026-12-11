# MealMeal — Tra bảng dinh dưỡng cho từng món

Trạng thái: đã làm (2026-12-11). Plan: `docs/superpowers/plans/2026-12-11-mealmeal-nutrition-db.md`.

Liên quan: spec chính `2026-11-17-mealmeal-design.md` §7 (API phân tích), §7.6 (prompt); spec quản trị `2026-11-18-mealmeal-admin-design.md`.

## 1. Vấn đề và mục tiêu

Hiện `/api/analyze` gọi AI một lần; model tự đoán **cả** khối lượng **lẫn** kcal, carb, protein, béo, xơ của từng món, chỉ bằng kiến thức có sẵn. Cùng một món, hai lần phân tích có thể ra mật độ (kcal/100 g) khác nhau, và có khi lệch xa số liệu chuẩn.

Mục tiêu: với món có trong một **bảng dinh dưỡng chuẩn đóng gói sẵn trong app**, giá trị trên 100 g lấy từ bảng; AI chỉ còn nhận diện món, chọn dòng trong bảng và ước khối lượng. Món không có trong bảng giữ nguyên cách cũ.

Kết quả người dùng thấy: số liệu ổn định hơn và gần số chuẩn hơn. Màn hình, cách lưu, đồng bộ **không đổi**.

### 1.1 Ngoài phạm vi

- Sai số khối lượng (bát cơm 150 g hay 250 g). Bảng không sửa được phần này.
- Tìm kiếm web, mã vạch, đồ đóng gói, món của chuỗi cửa hàng.
- Hiển thị cho người dùng món nào lấy từ bảng. Không lưu nguồn số liệu vào Dexie/Firestore.
- Bảng thành phần thực phẩm Việt Nam (Viện Dinh dưỡng): chỉ có bản sách/PDF, phải nhập tay; để giai đoạn sau. Giai đoạn này chỉ dùng USDA.
- Cho người dùng tự chọn món từ bảng khi sửa bữa ăn.

### 1.2 Điều phải tránh

- Số trong bảng do AI hay người tự gõ. Mọi số phải sinh bằng script từ dữ liệu USDA, có `fdcId` để ai cũng kiểm lại được.
- Model chọn sai dòng (ví dụ "cơm chiên" → dòng "cơm trắng") làm số lệch xa. Có lớp chặn ở §5.3.
- Mất phần dầu mỡ của món chiên xào khi chuyển sang số trong bảng (§4.2).
- Làm `/api/analyze` gọi thêm lượt AI, gọi mạng ra ngoài lúc chạy, hoặc chậm thêm đáng kể. Tra bảng là tra trong bộ nhớ.
- Ghi tên món hay nội dung bữa ăn vào log hoặc số liệu sử dụng.

## 2. Nguồn dữ liệu: USDA FoodData Central

- Dữ liệu công khai (CC0, public domain). Ghi nguồn: "U.S. Department of Agriculture, Agricultural Research Service. FoodData Central. fdc.nal.usda.gov." trong README.
- **Chỉ dùng loại dữ liệu `SR Legacy`**: mỗi dòng có đủ năng lượng kcal. Foundation Foods từ 2020 không còn trường năng lượng 208 nên không dùng.
- Mã chất dinh dưỡng (trường `number` trong format `abridged`), đã kiểm trên API thật:

| Trường trong app | `number` USDA | Tên USDA | Đơn vị |
| --- | --- | --- | --- |
| `kcal` | `208` | Energy | KCAL |
| `protein` | `203` | Protein | G |
| `fat` | `204` | Total lipid (fat) | G |
| `carbs` | `205` | Carbohydrate, by difference | G |
| `fiber` | `291` | Fiber, total dietary | G |

- API (chỉ script dùng, app lúc chạy **không** gọi):
  - Lấy nhiều món: `POST https://api.nal.usda.gov/fdc/v1/foods?api_key=KEY`, body `{"fdcIds":[...],"format":"abridged","nutrients":[203,204,205,208,291]}`, tối đa **20** id mỗi lần. Id không tồn tại bị bỏ qua im lặng (script phải tự phát hiện).
  - Tìm: `GET https://api.nal.usda.gov/fdc/v1/foods/search?api_key=KEY&query=...&dataType=SR%20Legacy&pageSize=10`.
  - Key: biến `FDC_API_KEY` khi chạy script; thiếu thì dùng `DEMO_KEY` (30 lượt/giờ, 50 lượt/ngày theo IP). Key **không** vào `.env` của app, không vào Vercel, không commit (USDA vô hiệu key bị lộ trên repo).
  - Trước khi viết script: đọc lại https://fdc.nal.usda.gov/api-guide. Nếu tên trường thực tế khác bảng trên, làm theo API thật và sửa spec.
- Nếu USDA thiếu chất xơ (`291`) cho một món: lấy `0` và ghi `"fiberMissing": true` trong dòng đó. Thiếu bất kỳ trường nào khác: script **báo lỗi và dừng**, không ghi file.

## 3. Bảng món (catalog)

### 3.1 File

- `scripts/foods/catalog.csv` — danh sách do người soạn (nguồn sự thật cho id, tên, fdcId). Cột:
  `id,name,fdc_id,usda_description`
  - `id`: `[a-z0-9_]+`, ≤ 40 ký tự, duy nhất, không bao giờ đổi khi đã phát hành (ví dụ `com_trang`, `ga_luoc_bo_da`).
  - `name`: tên tiếng Việt ngắn, ghi rõ trạng thái chế biến, ≤ 60 ký tự (ví dụ "Cơm trắng (đã nấu)", "Ức gà nướng, bỏ da").
  - `fdc_id`: số nguyên, dòng SR Legacy.
  - `usda_description`: mô tả gốc của USDA, chép từ kết quả tìm, để người review đối chiếu.
- `scripts/foods/search.mjs "<từ khóa tiếng Anh>"` — in 10 kết quả SR Legacy: `fdcId | description | kcal/100g`. Công cụ để chọn `fdc_id`, không chạy trong CI.
- `scripts/foods/build.mjs` — đọc CSV, lấy số từ USDA theo lô 20, kiểm tra (§3.3), ghi `src/data/foods.json`. Chạy: `node scripts/foods/build.mjs`. Thêm script npm `"foods:build": "node scripts/foods/build.mjs"`.
- `src/data/foods.json` — **file sinh ra, có commit**. App và test chỉ đọc file này. Không sửa tay.

Định dạng `foods.json`:

```json
{
  "source": "USDA FoodData Central (SR Legacy), CC0",
  "generatedAt": "2026-12-11",
  "foods": [
    { "id": "com_trang", "name": "Cơm trắng (đã nấu)", "fdcId": 168878,
      "per100": { "kcal": 130, "carbs": 28.17, "protein": 2.69, "fat": 0.28, "fiber": 0.4 } }
  ]
}
```

(Số trong ví dụ chỉ minh họa định dạng; số thật do script sinh.) `generatedAt` là ngày chạy script theo giờ máy (`getFullYear/getMonth/getDate`, không `toISOString`). Thứ tự `foods` theo thứ tự trong CSV. `per100` giữ nguyên số USDA, không làm tròn.

### 3.2 Nội dung bảng giai đoạn 1

Khoảng **150–250 dòng**, ưu tiên thứ hay xuất hiện trong bữa ăn Việt, **ở trạng thái ăn được** (đã nấu chín nếu thường ăn chín). Món tổng hợp (phở bò, bún chả, cơm tấm sườn) **không** đưa vào: model đã tách chúng thành thành phần (quy tắc 1 của prompt), từng thành phần mới tra bảng.

Nhóm bắt buộc có (người soạn tự chọn dòng USDA khớp nhất; không có dòng khớp thì bỏ, không chọn dòng "gần giống"):

- **Tinh bột:** cơm trắng, gạo lứt nấu, xôi/gạo nếp nấu, bún/bánh phở (rice noodles, cooked), miến (glass/mung bean noodles, cooked), mì trứng luộc, mì ăn liền (đã nấu), bánh mì (bánh mì trắng/baguette), khoai lang luộc, khoai tây luộc, khoai tây chiên, ngô luộc, yến mạch nấu.
- **Thịt, cá, trứng, đậu:** từng loại theo cách chế biến phổ biến — thịt heo nạc, ba chỉ, sườn, thịt heo xay; ức gà, đùi gà (có/không da; luộc, nướng, chiên); thịt bò nạc, bò xay; trứng gà luộc, trứng chiên; cá hồi, cá ngừ, cá basa/cá da trơn, cá thu; tôm luộc, mực, cua; đậu phụ, đậu phụ chiên; xúc xích; giăm bông.
- **Rau, củ:** rau muống, cải bẹ/cải xanh, bắp cải, súp lơ xanh, cà rốt, cà chua, dưa chuột, giá đỗ, xà lách, đậu đũa/đậu que, bí đỏ, mướp, rau cải luộc — có bản sống và bản luộc nếu USDA có.
- **Trái cây:** chuối, xoài, dưa hấu, cam, táo, đu đủ, thanh long, dứa, ổi, nho, bơ.
- **Chất béo, gia vị, nước chấm:** dầu ăn (dầu thực vật), mỡ lợn, bơ (butter), nước mắm, nước tương, tương ớt, tương cà, mayonnaise, đường, mật ong, sữa đặc có đường.
- **Đồ uống, sữa:** sữa tươi (nguyên kem, ít béo), sữa chua, phô mai, cà phê đen, nước ngọt có ga, bia, nước cam ép.

Phải có dòng `dau_an` (dầu thực vật) vì quy tắc §4.2 dùng nó.

### 3.3 Kiểm tra trong `build.mjs` (lỗi nào cũng dừng, không ghi file)

1. CSV đúng 4 cột; `id` đúng mẫu và duy nhất; `name` 1–60 ký tự; `fdc_id` là số nguyên dương và duy nhất.
2. Mọi `fdc_id` có trong kết quả USDA, đúng `dataType` "SR Legacy".
3. Có đủ `208, 203, 204, 205` (đơn vị KCAL/G); `291` thiếu thì theo §2.
4. Mọi giá trị ≥ 0; `carbs + protein + fat ≤ 100` (sai số 0,5; carb "by difference" của USDA đã gồm chất xơ nên không cộng `fiber`); `kcal ≤ 902`.
5. In cảnh báo (không dừng) khi `kcal` lệch quá 20% so với `4·carbs + 4·protein + 9·fat` và lớn hơn 20 kcal — để người soạn xem lại dòng đó (rượu, đường alcohol có thể làm lệch thật).

Unit test `tests/foods-data.test.ts` kiểm lại 1, 3 (trừ đơn vị), 4 trên `foods.json` đã commit, và có dòng `dau_an`.

## 4. Thay đổi prompt và schema

### 4.1 Model trả thêm `food_id`

Mỗi món trong `items` có thêm `food_id`: một `id` trong danh mục, hoặc `null`.

- JSON schema strict (`mealAnalysisJsonSchema`): thêm `food_id: { type: ["string", "null"] }` vào `properties` và vào `required` của item. Không dùng `enum` (danh sách dài vượt giới hạn enum của strict mode).
- Zod `modelItemSchema`: `food_id` không bắt buộc (`json_object` mode có thể thiếu), chuỗi rỗng hoặc không phải chuỗi → `null`. Không làm hỏng cả kết quả vì `food_id` sai.
- Model **vẫn trả đủ** `kcal, carbs_g, protein_g, fat_g, fiber_g` cho mọi món (dùng làm dự phòng và để chặn §5.3).

### 4.2 Prompt

`SYSTEM_PROMPT` giữ 10 quy tắc cũ, sửa và thêm như sau. Danh mục nằm **cuối** system prompt và không đổi giữa các lần gọi, để nhà cung cấp cache được phần đầu prompt.

- Thêm quy tắc 11: "Với mỗi món, chọn `food_id` là mã trong DANH MỤC bên dưới khi món đó **đúng là** thực phẩm đó ở **đúng trạng thái chế biến** (ví dụ gà luộc khác gà rán). Không có mã nào đúng thì để `food_id` là null. Không chọn mã chỉ vì gần giống."
- Sửa quy tắc 4, thêm câu: "Nếu một món có `food_id` mà mã đó không gồm dầu mỡ, nước sốt hay đường đã dùng khi nấu, hãy tách phần đó thành món riêng (dầu ăn dùng mã `dau_an`) với khối lượng hợp lý."
- Cuối prompt, sinh từ `foods.json` lúc tải module:

```
DANH MỤC (mã: tên):
com_trang: Cơm trắng (đã nấu)
...
```

- `JSON_OBJECT_SUFFIX`: thêm dòng `- food_id: string | null — mã trong DANH MỤC hoặc null`, và thêm `"food_id": "com_trang"` vào ví dụ.
- Cập nhật spec chính §7.6 cho khớp (chú thích trỏ về spec này).

Chi phí: mỗi lần gọi thêm khoảng 2.000–4.000 token vào (tùy số dòng). Nhà cung cấp có cache prompt thì phần lặp lại rẻ hơn. Trang quản trị đã hiện token và chi phí, nên theo dõi được sau khi phát hành.

## 5. Xử lý phía server

### 5.1 Nạp bảng

`src/lib/server/foods.ts` (chỉ server):

- `import data from "@/data/foods.json"`; dựng `Map<string, Food>` một lần lúc tải module.
- `export function findFood(id: string | null | undefined): Food | undefined`.
- `export const FOOD_CATALOG_PROMPT: string` — phần "DANH MỤC" ở §4.2.
- Kiểu `Food = { id: string; name: string; fdcId: number; per100: Nutrients; fiberMissing?: boolean }` (dùng `Nutrients` sẵn có trong `src/lib/types.ts`).

### 5.2 Áp số từ bảng

Hàm thuần `applyFoods(items: ModelItem[]): { items: AnalysisItem[]; matched: number }` trong `src/lib/server/foods.ts`, gọi trong `analyzeMeal` ngay sau khi parse thành công, trước khi trả kết quả.

Với mỗi món:

1. `food = findFood(item.food_id)`. Không có → giữ số của AI.
2. Có → kiểm tra chặn §5.3. Qua → thay:
   - `kcal = food.per100.kcal × grams / 100`
   - `carbs_g = food.per100.carbs × grams / 100`, tương tự `protein_g`, `fat_g`, `fiber_g`.
   - Không làm tròn. `name`, `grams` giữ của AI.
3. Kết quả trả ra client **không có** `food_id` (giữ đúng `mealAnalysisSchema` hiện tại; client không đổi).
4. `matched` = số món đã thay số.

Kiểm tra giới hạn của `mealAnalysisSchema` (`kcal ≤ 10.000`, macro ≤ 1.000 g) vẫn áp dụng sau khi thay; vì `grams ≤ 5.000` và `kcal/100 g ≤ 902` nên `kcal` có thể tới 45.100 — nếu vượt giới hạn thì **giữ số của AI** cho món đó (không thay), không báo lỗi.

### 5.3 Chặn chọn nhầm dòng

Mật độ AI: `aiDensity = item.kcal × 100 / item.grams`. Mật độ bảng: `dbDensity = food.per100.kcal`.

- Nếu `dbDensity ≥ 20` và `aiDensity / dbDensity` nằm ngoài **[0,5 ; 2,0]** → coi là chọn nhầm, giữ số của AI.
- Nếu `dbDensity < 20` (rau, nước, cà phê đen…): chỉ chặn khi `aiDensity > 60`.

Ví dụ: AI ghi "Cơm chiên" 250 g / 450 kcal (180 kcal/100 g) nhưng chọn `com_trang` (130) → tỉ lệ 1,38, vẫn thay (chấp nhận được vì quy tắc 4 đã tách dầu). AI ghi "Gà rán" 200 g / 600 kcal (300) chọn `ga_luoc` (~170) → 1,76, thay. Hai ngưỡng này là điểm khởi đầu; chỉnh sau khi xem số liệu §6.

### 5.4 Không đổi

`/api/analyze` request/response, mã lỗi, rate limit, số lần thử lại, Dexie, Firestore, rules, client — giữ nguyên. Nếu `foods.json` rỗng hoặc lỗi lúc build thì build phải hỏng (import JSON tĩnh), không có trạng thái "chạy không có bảng".

## 6. Đo độ phủ trên trang quản trị

Để biết bảng có ích không, server đếm **số** món, không ghi tên món:

- Thêm vào `UsageCounts` (`src/lib/admin-types.ts`) hai trường: `items` (tổng số món trong các lần phân tích OK) và `dbItems` (số món đã thay số từ bảng). Cộng vào `usageDaily`/`usageTotals` như các bộ đếm khác (thêm vào `COUNT_KEYS` của `admin-data.ts`, `usageIncrements`, `UsageTally` nếu cần). Chỉ cộng khi outcome là OK.
- Bản ghi cũ không có hai trường này → đọc ra 0 (đã có `num()` xử lý).
- `/admin` thêm một dòng dưới "Bữa ăn đã ghi": "Món khớp bảng dinh dưỡng: {dbItems} / {items} ({tỉ lệ}%)". `items = 0` thì hiện "Món khớp bảng dinh dưỡng: chưa có". Tỉ lệ làm tròn số nguyên lúc hiển thị bằng hàm trong `format.ts`.
- `firestore.rules` đã chặn mọi truy cập app vào `usageDaily`/`usageTotals`; không cần đổi. Chạy lại `npm run test:rules` để chắc.

## 7. Kiểm thử và nghiệm thu

Unit test (Vitest):

- `tests/foods-data.test.ts`: §3.3.
- `tests/foods.test.ts` cho `applyFoods`:
  - `food_id` hợp lệ, mật độ trong ngưỡng → số = per100 × grams / 100, chính xác (không làm tròn), `matched` = 1.
  - `food_id` null / không có trong bảng / chuỗi rỗng → giữ nguyên số AI.
  - Tỉ lệ 0,49 và 2,01 → giữ số AI; 0,5 và 2,0 → thay (biên tính là trong ngưỡng).
  - Dòng `dbDensity < 20`: AI 50 kcal/100 g → thay; 61 → giữ.
  - Kết quả vượt `kcal 10.000` → giữ số AI.
  - Kết quả không có trường `food_id`.
- `tests/analyze.test.ts` (đã có): model trả `food_id` → kết quả dùng số bảng; `json_object` mode thiếu `food_id` → vẫn OK; `food_id: 123` (sai kiểu) → coi là null, không lỗi.
- Prompt: `SYSTEM_PROMPT` chứa mọi `id` trong `foods.json` và chứa `dau_an`; schema strict có `food_id` trong `required`.
- Usage: OK với 3 món, 2 khớp → `items: 3, dbItems: 2`; outcome khác OK → cả hai bằng 0. Admin stats cộng đúng và hiện dòng §6 (test `admin-stats`).

E2E: không cần test mới (AI bị giả lập trong e2e); bộ hiện có phải qua.

Nghiệm thu thủ công (chủ dự án, sau khi phát hành, với model thật): mô tả bằng chữ "1 bát cơm trắng, 1 quả trứng luộc, đĩa rau muống luộc" ba lần → kcal của cơm và trứng mỗi lần bằng `per100 × grams/100` của bảng; trang quản trị hiện tỉ lệ khớp > 0.

## 8. Tài liệu

- README: đoạn ngắn "Số liệu dinh dưỡng" (AI nhận diện và ước khối lượng; món có trong bảng USDA dùng số của bảng), cách cập nhật bảng (`FDC_API_KEY=... npm run foods:build`), dòng ghi nguồn USDA, mục spec/plan.
- AGENTS.md: dòng spec/plan; thêm ràng buộc "Không sửa tay `src/data/foods.json`; sửa `scripts/foods/catalog.csv` rồi chạy `npm run foods:build`."
- Spec chính §7.6: chú thích trỏ về spec này.

## 9. Phần để builder tự quyết

- Cách đọc CSV trong script (tự viết, không thêm thư viện nếu không cần; tên món không chứa dấu phẩy — nếu cần thì dùng dấu ngoặc kép chuẩn CSV và xử lý).
- Cấu trúc nội bộ `build.mjs`, thông điệp lỗi của script (tiếng Anh được, vì là công cụ dev).
- Chọn cụ thể từng `fdc_id` trong §3.2; người review sẽ đối chiếu `usda_description`.
