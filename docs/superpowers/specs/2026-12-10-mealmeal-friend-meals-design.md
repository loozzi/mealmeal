# MealMeal: cho bạn bè xem món ăn (tự chọn bật)

- Ngày: 10/12/2026
- Trạng thái: chờ chủ dự án duyệt
- Dựa trên: spec bạn bè `docs/superpowers/specs/2026-12-09-mealmeal-friends-design.md` (gọi tắt "spec bạn bè"). Spec này chỉ ghi những gì thêm hoặc đổi; phần nào không nhắc tới thì giữ nguyên.

## 1. Mục đích

Hiện bạn bè chỉ thấy kcal đã nạp và mục tiêu mỗi ngày của nhau. Tính năng này cho mỗi người **tự chọn** cho bạn bè xem thêm **các món đã ăn**: giờ ăn, tên bữa, tên từng món, gram và kcal từng món.

Lúc kết bạn mọi người chỉ đồng ý chia sẻ calories, nên chia sẻ món ăn **mặc định tắt**. Ai chưa bật thì bạn bè vẫn chỉ thấy như hiện nay.

## 2. Mục tiêu, ngoài phạm vi, điều phải tránh

### 2.1 Mục tiêu

1. Trên `/friends`, mỗi người có công tắc **"Cho bạn bè xem món ăn"**, mặc định tắt.
2. Khi A bật: mọi bạn bè của A, ở trang chi tiết `/friends/view?uid=<A>`, mở một ngày ra là thấy các bữa A ghi hôm đó (giờ, tên bữa, từng món kèm gram và kcal).
3. Khi A tắt lại: lần tải sau bạn bè không còn thấy món ăn của A.

### 2.2 Ngoài phạm vi

- Ảnh món ăn. Ảnh chỉ nằm trên máy đã chụp (AGENTS.md), không thể hiện cho bạn bè.
- Carbs, protein, fat, chất xơ; mô tả bữa (`description`); ghi chú (`notes`); độ tin cậy (`confidence`); nguồn (`source`).
- Chọn bạn nào được xem, ẩn từng bữa hay từng ngày. Một công tắc chung cho mọi bạn bè.
- Món ăn trong danh sách "Hôm nay" ở `/friends`. Món chỉ hiện ở trang chi tiết.
- Bình luận, thả tim món ăn của bạn.

### 2.3 Điều phải tránh

- Bạn bè thấy món ăn của người **chưa bật** công tắc, kể cả khi gọi API trực tiếp.
- Phản hồi API chứa trường ngoài danh sách cho phép ở §4 (đặc biệt `description`, `notes`, `per100`, `id`, `hasPhoto`, `confidence`, `source`).
- Server lưu hay log tên món, tên bữa. Server chỉ đọc bữa ăn lúc trả API, như cách đang tính kcal.
- Tốn thêm lượt đọc Firestore: trang chi tiết đã đọc đủ bữa ăn 30 ngày, phải dùng lại đúng kết quả đó.
- Đổi cấu trúc `users/{uid}` hay quy tắc Firestore của `users/**`.

## 3. Ràng buộc

- Mọi ràng buộc ở `AGENTS.md` và spec bạn bè §3 vẫn áp dụng (chữ tiếng Việt, `formatInt`/`formatGrams`, `tabular-nums`, vùng bấm ≥ 44×44px, 360px không tràn ngang, không thêm biến môi trường).
- **Không đổi `firestore.rules`.** `social/**` đã bị chặn hoàn toàn từ trình duyệt; công tắc lưu ở `social/{uid}` và chỉ server ghi. Vì vậy lần phát hành này không cần deploy rules.
- Chỉ làm tròn lúc hiển thị. Server trả kcal từng món chưa làm tròn.

## 4. Dữ liệu và API

### 4.1 Công tắc

Thêm trường vào `social/{uid}` (spec bạn bè §5.1):

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `shareMeals` | boolean | Không có trường này = `false`. Chỉ giá trị đúng bằng `true` mới tính là bật. |

Hồ sơ mới tạo (`PUT /api/friends/me`) **không** ghi trường này (vẫn là tắt).

**`PUT /api/friends/me/sharing`**, body `{ shareMeals: boolean }`:

- Xác thực, log, `Cache-Control`, khuôn lỗi như mọi route bạn bè (spec bạn bè §6).
- `shareMeals` thiếu hoặc không phải boolean → `INVALID_INPUT`.
- Chưa có `social/{uid}` → `NO_PROFILE`.
- Cập nhật `shareMeals`, `updatedAt`. Trả `{ shareMeals: boolean }`.
- Không giới hạn lượt.

**`GET /api/friends`**: `me` thêm `shareMeals: boolean` (đọc từ cùng document `social/{uid}`, không tốn thêm lượt đọc). `PUT /api/friends/me` và `POST /api/friends/me/code` trả `{ displayName, code }` như cũ; client giữ `shareMeals` đang có.

### 4.2 Món ăn trong trang 30 ngày

`GET /api/friends/days` (spec bạn bè §6.5) đổi kiểu trả về:

```ts
type FriendMealItem = { name: string; grams: number; kcal: number }; // kcal chưa làm tròn
type FriendMeal = { time: string; title: string; kcal: number; items: FriendMealItem[] };

type FriendDaysResponse = {
  uid: string;
  displayName: string;
  sharesMeals: boolean;   // người bạn có bật công tắc không
  days: FriendDay[];      // như cũ
  meals?: Record<DateKey, FriendMeal[]>; // CHỈ có khi sharesMeals === true
};
```

- `sharesMeals` = `social/{friendUid}.shareMeals === true` (document này đã được đọc để lấy tên).
- `sharesMeals === false`: **không có khóa `meals`** trong JSON.
- `sharesMeals === true`: `meals` có một khóa cho mỗi ngày trong 30 ngày **có ít nhất một bữa**; ngày không có bữa thì không có khóa.
- Mỗi `FriendMeal` dựng từ một document bữa ăn đã đọc (cùng truy vấn đang dùng để tính `days`):
  - `time`: `meal.time` nếu là chuỗi khớp `^\d{2}:\d{2}$`, ngược lại `""`.
  - `title`: `meal.title` nếu là chuỗi, ngược lại `""`.
  - `items`: các món hợp lệ theo đúng điều kiện đang dùng để tính kcal (`grams` và `per100.kcal` là số hữu hạn), cộng thêm `name` là chuỗi (không phải chuỗi thì `""`). Món hỏng bị bỏ, như khi tính kcal.
  - `items[].kcal` = `itemNutrients(item).kcal` (`src/lib/nutrition.ts`), `items[].grams` = `item.grams`.
  - `kcal` của bữa = `mealNutrients({ items }).kcal`. Tổng `kcal` các bữa trong ngày phải bằng `days[i].consumed` của ngày đó.
- Thứ tự: bữa trong một ngày theo `time` tăng dần (bữa có `time` rỗng xếp cuối, giữ thứ tự đọc); món trong bữa giữ thứ tự trong document.
- Không có trường nào khác. Test so khóa JSON với danh sách cho phép ở trên.
- `GET /api/friends` (danh sách "Hôm nay") **không** trả món ăn.

### 4.3 Lượt đọc

Không đổi so với spec bạn bè §8: `PUT /sharing` tốn 1 lượt đọc + 1 lượt ghi; trang chi tiết dùng lại truy vấn bữa ăn đã có.

## 5. Màn hình

### 5.1 `/friends`: công tắc

Trong khối hồ sơ (dưới dòng mã và các nút "Chia sẻ mã" / "Đổi mã"):

```
┌──────────────────────────────┐
│ Thảo                  [Sửa]   │
│ Mã của bạn  ABC-234           │
│ [Chia sẻ mã]   [Đổi mã]       │
│                               │
│ Cho bạn bè xem món ăn   [○ ]  │
│ Bạn bè sẽ thấy giờ ăn, tên    │
│ món, gram và kcal từng món.   │
│ Không thấy ảnh hay ghi chú.   │
└──────────────────────────────┘
```

- Công tắc là `<button role="switch" aria-checked>` có nhãn "Cho bạn bè xem món ăn", vùng bấm ≥ 44×44px. Dòng mô tả chữ nhỏ màu muted đúng như sketch.
- Bấm: gọi `PUT /api/friends/me/sharing` với giá trị ngược lại. Trong lúc chờ, công tắc bị khóa (`aria-busy`, không bấm lại được) và vẫn hiện giá trị cũ; thành công mới đổi. Lỗi: giữ giá trị cũ, hiện thông báo theo spec bạn bè §6.7 ngay dưới công tắc.
- Không hỏi xác nhận khi bật hay tắt.
- Chỉ hiện khi đã có hồ sơ (`me != null`).

### 5.2 `/friends/view?uid=…`: món ăn

**Người bạn đã bật** (`sharesMeals === true`): dòng nào có `meals[date]` thì bấm được để mở ra danh sách bữa ngay bên dưới dòng đó.

```
│ Hôm nay   ( ◔ )  920 / 1.800 ⌄│
│   07:30 Bữa sáng       420 kcal│
│     Bánh mì trứng · 150 g  380 │
│     Cà phê sữa · 200 g      40 │
│   12:10 Cơm trưa       500 kcal│
│     …                          │
│ Hôm qua   ( ● ) 1.790 / 1.800 ›│
```

- Dòng ngày là `<button aria-expanded>` (vẫn cao ≥ 44px, giữ nhãn ngày, vòng tròn và số như `FriendRow`). Bấm lần nữa thì đóng. Mở nhiều ngày cùng lúc được. Mặc định đóng hết.
- Mỗi bữa: `time` (bỏ qua nếu rỗng), `title` (rỗng thì "Bữa ăn"), `formatInt(kcal) kcal` bên phải.
- Mỗi món: `name` (rỗng thì "Món ăn") · `formatGrams(grams) g`, bên phải `formatInt(kcal)`. Tên dài thì xuống dòng, không tràn ngang.
- Ngày không có bữa: dòng như hiện nay ("—"), không bấm được.
- Tải lại trang (hoặc "Thử lại") thì đóng hết.

**Người bạn chưa bật** (`sharesMeals === false`): danh sách 30 ngày như hiện nay, không dòng nào bấm được. Ngay dưới tiêu đề "30 ngày gần nhất" thêm dòng chữ nhỏ màu muted: "{tên} chưa bật cho bạn bè xem món ăn."

Dòng chú thích "Số liệu do AI ước tính và người dùng tự ghi." giữ nguyên.

## 6. Tiêu chí nghiệm thu

1. Hồ sơ mới: `GET /api/friends` trả `me.shareMeals === false`; công tắc hiện tắt.
2. B chưa bật: `GET /api/friends/days?uid=<B>` của A trả `sharesMeals: false` và JSON **không có khóa `meals`**; trang chi tiết hiện "{tên B} chưa bật cho bạn bè xem món ăn." và các dòng không bấm được.
3. B bật công tắc → `PUT /sharing` trả `{ shareMeals: true }`; A tải lại trang chi tiết thấy `sharesMeals: true`, mở "Hôm nay" thấy đúng bữa, món, gram, kcal của B.
4. Tổng `kcal` các bữa trong `meals[d]` bằng `days[d].consumed` (test unit với bữa có món hỏng).
5. Khóa JSON của mỗi `FriendMeal` chỉ gồm `time, title, kcal, items`; mỗi món chỉ `name, grams, kcal`. Không có `description`, `notes`, `per100`, `id`, `hasPhoto`, `confidence`, `source`, `date`.
6. B tắt lại → A tải lại không còn khóa `meals`.
7. `PUT /sharing` với body `{}`, `{ shareMeals: "true" }`, `{ shareMeals: 1 }` → `INVALID_INPUT`; người chưa có hồ sơ → `NO_PROFILE`; không đăng nhập → `UNAUTHENTICATED`.
8. `shareMeals` lưu giá trị không phải `true` (ví dụ `"yes"`, `1`) → coi như tắt.
9. Log của route mới chỉ có tên route, mã kết quả, thời gian; không uid, không giá trị công tắc.
10. Ở 360px: trang `/friends` và trang chi tiết đang mở một ngày không tràn ngang; mọi nút ≥ 44×44px; số dạng `1.850`.
11. Từ trình duyệt, ghi trực tiếp `social/{chính uid}.shareMeals` bằng Firestore SDK vẫn bị rules từ chối (test rules hiện có đã phủ; không cần test mới nếu test đó ghi vào `social/{uid}`).

## 7. Kiểm thử

- **Unit (Vitest)**:
  - hàm dựng `FriendMeal` trong `src/lib/friend-days.ts`: món hỏng bị bỏ, `time`/`title`/`name` sai kiểu, sắp xếp theo giờ, tổng khớp `consumed`, khóa cho phép;
  - `src/lib/server/friends.ts` với Firestore giả lập như test hiện có: `setShareMeals` (đúng, `NO_PROFILE`), `getFriendDays` khi bật/tắt/giá trị lạ, `getOverview` trả `me.shareMeals`;
  - route `PUT /api/friends/me/sharing`: `INVALID_INPUT` cho các body ở §6.7;
  - `friends-client.ts`: hàm gọi `/sharing`.
- **Rules**: không đổi.
- **E2E (`e2e/friends.spec.ts`)**: thêm vào luồng hiện có: trước khi B ăn, A mở trang chi tiết của B thấy dòng "chưa bật"; B bật công tắc; A tải lại, mở "Hôm nay" thấy tên bữa và món của B; kiểm 360px khi đang mở.

## 8. Thay đổi tài liệu đi kèm

- Spec bạn bè: §1, §2.2 ("Ẩn từng ngày…") và §2.3 (dòng "Bạn bè đọc được tên món…") thêm câu trỏ sang spec này: tên món hiện cho bạn bè khi chủ tài khoản bật công tắc.
- `AGENTS.md`: thêm dòng spec/plan của tính năng này ở đầu file. Dòng về dữ liệu server lưu: thêm "công tắc chia sẻ món ăn" vào phần `social`.
- `README.md`: một câu trong mục "Bạn bè" về công tắc. Ghi rõ lần này không cần deploy rules.

## 9. Phần để builder tự quyết

- Kiểu dáng công tắc (màu, kích thước núm), miễn đủ vùng bấm và có `role="switch"`.
- Mở/đóng ngày có hiệu ứng hay không (nếu có thì tôn trọng `prefers-reduced-motion`).
- Tách component cho dòng ngày mở được hay sửa `FriendRow`.
