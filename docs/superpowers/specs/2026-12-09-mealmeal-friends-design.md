# MealMeal: kết bạn để xem calories mỗi ngày của nhau

- Ngày: 09/12/2026
- Trạng thái: chờ chủ dự án duyệt
- Dựa trên: spec v1 `docs/superpowers/specs/2026-11-17-mealmeal-design.md`, spec đồng bộ `docs/superpowers/specs/2026-11-17-mealmeal-sync-design.md`, spec quản trị `docs/superpowers/specs/2026-11-18-mealmeal-admin-design.md`. Spec này chỉ ghi những gì thêm hoặc đổi. Phần nào không nhắc tới thì giữ nguyên.

## 1. Mục đích

Hai người dùng MealMeal kết bạn với nhau để xem **mỗi ngày người kia đã nạp bao nhiêu kcal và mục tiêu kcal của họ là bao nhiêu**. Chỉ vậy. Bạn bè không thấy món ăn, ảnh, số đo cơ thể hay bất kỳ thông tin nào khác.

> Cập nhật 10/12/2026: món ăn (giờ, tên bữa, tên món, gram, kcal) hiện cho bạn bè khi chủ tài khoản bật công tắc "Cho bạn bè xem món ăn", xem `docs/superpowers/specs/2026-12-10-mealmeal-friend-meals-design.md`.

Chi phí vận hành vẫn là **0 đồng**: Firebase gói Spark và Vercel gói Hobby đang có, không thêm dịch vụ.

## 2. Mục tiêu, ngoài phạm vi, điều phải tránh

### 2.1 Mục tiêu

1. Mỗi người có một **tên hiển thị** tự đặt và một **mã kết bạn**. Ai nhập mã (hoặc mở link mời) của người khác thì hai người thành bạn ngay, cả hai chiều.
2. Trang `/friends` liệt kê bạn bè kèm kcal đã nạp và mục tiêu **hôm nay**.
3. Trang chi tiết một người bạn: kcal đã nạp và mục tiêu của **30 ngày gần nhất**.
4. Mỗi bên tự hủy kết bạn được; hủy là mất cả hai chiều.
5. Đổi được mã kết bạn (mã cũ hết hiệu lực, bạn bè hiện có giữ nguyên).

### 2.2 Ngoài phạm vi

- Bước gửi lời mời / chấp nhận. Có mã là thành bạn.
- Tìm bạn theo email, tên Google, số điện thoại.
- Bình luận, thả tim, nhắc nhở, thông báo đẩy, bảng xếp hạng.
- Cập nhật trực tiếp (realtime). Số liệu tải lại mỗi lần mở trang hoặc bấm "Tải lại".
- Ẩn từng ngày hoặc chọn cho bạn nào xem cái gì. Đã là bạn thì thấy đủ phần §2.1. (Công tắc chung cho xem món ăn: `docs/superpowers/specs/2026-12-10-mealmeal-friend-meals-design.md`.)
- Chặn (block) người dùng. Hủy kết bạn rồi đổi mã là đủ.
- Ảnh đại diện.
- Xem bạn bè lúc offline. Trang bạn bè cần mạng.

### 2.3 Điều phải tránh

- Bạn bè (hay bất kỳ ai) đọc được **tên món, mô tả, số đo cơ thể, ảnh** của người khác, qua API hay trực tiếp từ Firestore. (Ngoại lệ: tên món, gram, kcal từng món khi chủ tài khoản bật công tắc, xem `docs/superpowers/specs/2026-12-10-mealmeal-friend-meals-design.md`; mô tả, số đo, ảnh vẫn không.)
- Người **không phải bạn** đọc được kcal hay mục tiêu của ai đó, kể cả khi đoán được uid.
- Dò mã kết bạn bằng cách thử hàng loạt.
- Lưu tổng dinh dưỡng vào database (quy tắc AGENTS.md vẫn giữ). Tổng kcal chỉ tính lúc trả API, bằng `src/lib/nutrition.ts`.
- Server log uid, tên hiển thị, mã kết bạn hay nội dung bữa ăn.
- Đổi cấu trúc `users/{uid}` và quy tắc Firestore hiện có của `users/**`.
- Mở trang bạn bè tốn số lượt đọc Firestore vượt xa gói free (50.000 lượt/ngày).

## 3. Ràng buộc

- Mọi ràng buộc ở `AGENTS.md` vẫn áp dụng: chữ giao diện tiếng Việt, số kiểu Việt Nam (`formatInt`), `tabular-nums`, cột `max-w-[480px]`, vùng bấm ≥ 44×44px, `env(safe-area-inset-bottom)`, trang dùng `useSearchParams` bọc `<Suspense>`, đọc tài liệu bản hiện hành của Next.js (`node_modules/next/dist/docs/`), `firebase-admin`, Upstash trước khi dùng API.
- Quy tắc riêng tư được nới như sau (sửa AGENTS.md, xem §11): **server được lưu tên hiển thị người dùng tự đặt, mã kết bạn và danh sách bạn bè (uid ↔ uid)**. Server vẫn không lưu email, ảnh, mô tả bữa ăn. Log vẫn chỉ có mã kết quả và thời gian xử lý.
- Không thêm biến `NEXT_PUBLIC_`. Không thêm biến môi trường bắt buộc mới.
- `firebase-admin` chỉ ở `src/lib/server/**` và route handler, như hiện nay.

## 4. Các hướng đã cân nhắc

| Hướng | Mô tả | Kết luận |
|---|---|---|
| **A. Server tính hộ** | Mọi việc kết bạn và đọc số liệu đi qua API. Server kiểm quan hệ bạn bè, đọc bữa ăn và mục tiêu của bạn bằng Admin SDK, cộng kcal bằng `nutrition.ts`, chỉ trả số. | **Chủ dự án chọn.** Giữ quy tắc "không lưu tổng"; bữa ăn vẫn khóa chỉ chủ tài khoản đọc; số luôn khớp dữ liệu gốc. Đổi lại: mỗi lần xem tốn lượt đọc Firestore, không realtime. |
| B. Lưu sẵn tổng mỗi ngày | App ghi `users/{uid}/dailyKcal/{date}` mỗi khi bữa ăn đổi, rules cho bạn bè đọc. | Bỏ: phá quy tắc "không lưu tổng", dễ lệch khi sửa offline trên hai máy, phải tính lại dữ liệu cũ, mọi chỗ ghi bữa đều phải nhớ cập nhật. |
| C. Bạn bè đọc thẳng bữa ăn | Rules cho bạn bè đọc `users/{uid}/meals`, client tự cộng. | Bỏ: lộ tên món, trái yêu cầu "chỉ calories". |

Cách tìm nhau: **mã kết bạn + tên hiển thị tự đặt** (chủ dự án đồng ý). Tìm theo email bị bỏ vì phải lưu email lên server.

## 5. Dữ liệu

### 5.1 Cấu trúc Firestore

Thêm bốn collection ở gốc (`social`, `friendCodes`, `friendAttempts`, và collection con `social/{uid}/friends`). **Chỉ server đọc và ghi** (Admin SDK). Rules chặn hoàn toàn từ trình duyệt.

**`social/{uid}`**: hồ sơ kết bạn của một người.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `displayName` | string | 1–30 ký tự sau khi chuẩn hóa (§5.3) |
| `code` | string | mã hiện hành, 6 ký tự (§5.2) |
| `friendCount` | number | số bạn hiện có, để kiểm giới hạn 50 mà không phải đếm |
| `createdAt`, `updatedAt` | Timestamp | `FieldValue.serverTimestamp()` |

**`friendCodes/{code}`**: tra mã → người. `{ uid: string, createdAt: Timestamp }`. Id document chính là mã (chữ hoa).

**`friendAttempts/{uid}`**: bộ đếm lượt thêm bạn (§6.6). `{ minuteStart: number (ms), minuteCount: number, day: DateKey (giờ VN), dayCount: number }`.

**`social/{uid}/friends/{friendUid}`**: một quan hệ, lưu ở **cả hai phía**. `{ since: Timestamp }`. Tên hiển thị **không** chép vào đây; lúc trả danh sách thì đọc `social/{friendUid}` để luôn lấy tên mới nhất.

Không có document nào trong `users/**` bị đổi hay thêm.

### 5.2 Mã kết bạn

- 6 ký tự từ bảng `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (32 ký tự, bỏ `0 1 I O` cho khỏi nhầm). 32⁶ ≈ 1,07 tỷ mã.
- Sinh bằng `crypto.randomInt` (Node) ở server. Không dùng `Math.random`.
- Hiển thị dạng `ABC-123` (gạch giữa 3 ký tự đầu và 3 ký tự sau) chỉ để dễ đọc; lưu không có gạch.
- Chuẩn hóa mã người dùng nhập: bỏ mọi khoảng trắng và `-`, đổi sang chữ hoa. Sau chuẩn hóa phải đúng 6 ký tự trong bảng trên, nếu không → `INVALID_CODE` (không cần tra Firestore).
- Tạo mã trong transaction: sinh mã, nếu `friendCodes/{code}` đã tồn tại thì sinh lại (tối đa 5 lần, quá thì `SERVER_ERROR`).
- **Đổi mã**: trong một transaction, xóa `friendCodes/{cũ}`, tạo `friendCodes/{mới}`, cập nhật `social/{uid}.code`.

### 5.3 Tên hiển thị

- Chuẩn hóa: `trim()`, gộp mọi chuỗi khoảng trắng (kể cả xuống dòng, tab) thành một dấu cách, chuẩn hóa Unicode NFC.
- Hợp lệ khi dài 1–30 ký tự (đếm theo code point, `[...s].length`) sau chuẩn hóa và không chứa ký tự điều khiển (`\p{Cc}`). Sai → `INVALID_NAME`.
- Không kiểm trùng tên. Không lọc từ ngữ.
- Hiển thị luôn như văn bản thuần (React đã escape), không bao giờ `dangerouslySetInnerHTML`.

### 5.4 Số liệu một ngày của một người bạn

Với người bạn `f` và ngày `d` (`DateKey`):

- `consumed` = tổng `mealNutrients(meal).kcal` của mọi document `users/{f}/meals` có `date == d`. **Không làm tròn** ở server; client làm tròn khi hiển thị bằng `formatInt`.
- `mealCount` = số bữa đó.
- Mục tiêu: `goalForDate(goals, d)` với `goals` là toàn bộ `users/{f}/goals`. Có thì `target = goal.targetKcal`, `mode = goal.mode`. Không có (danh sách rỗng) thì `target = null`, `mode = null`.

Ngày `d` là ngày ghi trên bữa ăn của người bạn (giờ trên máy của họ lúc ghi), **không** đổi sang giờ Việt Nam hay giờ máy chủ. "Hôm nay" là `DateKey` giờ máy của **người đang xem**, client gửi lên (§6).

Bữa ăn lưu ở Firestore dạng document có `items[].grams` và `items[].per100.kcal`. Server đọc document, dựng `{ items }` đủ cho `mealNutrients` rồi gọi hàm đó; không tự viết công thức khác. Document hỏng (thiếu `items`, số không hữu hạn) thì bỏ món hỏng đó, không làm hỏng cả ngày.

Kiểu trả về:

```ts
type FriendDay = {
  date: DateKey;
  consumed: number;      // kcal, chưa làm tròn
  mealCount: number;
  target: number | null; // kcal
  mode: GoalMode | null;
};
```

`mode` được trả vì nó thuộc mục tiêu và cần để tính "đạt / vượt" bằng `dayStatus` có sẵn (chủ dự án đồng ý cho bạn bè thấy mục tiêu).

### 5.5 Firestore Security Rules

Thêm vào `firestore.rules`:

```
match /social/{document=**} { allow read, write: if false; }
match /friendCodes/{code} { allow read, write: if false; }
match /friendAttempts/{uid} { allow read, write: if false; }
```

Quy tắc của `users/**`, `usageDaily`, `usageTotals` giữ nguyên. Thêm test rules: người đã đăng nhập không đọc/ghi được `social/{chính uid}`, `social/{uid}/friends/x`, `friendCodes/x`, `friendAttempts/{chính uid}`.

## 6. API

Tất cả là route handler Node.js trong `src/app/api/friends/`, theo đúng khuôn `src/app/api/admin/stats/route.ts`:

- `await connection()` đầu handler.
- Xác thực bằng `Authorization: Bearer <Firebase ID token>` qua `verifyIdToken` trong `src/lib/server/auth.ts`. Thiếu/sai → `UNAUTHENTICATED`.
- `getAdmin()` trả null → `SERVER_ERROR`.
- Mọi phản hồi có `Cache-Control: no-store`.
- Log một dòng mỗi request: tên route, mã kết quả, thời gian xử lý ms. Không uid, không tên, không mã.
- Lỗi trả `{ error: <code> }` với HTTP status theo bảng §6.7.

Logic nằm ở `src/lib/server/friends.ts` (nhận Firestore Admin làm tham số để test được bằng emulator hoặc giả lập), route handler chỉ đọc input, gọi hàm, đổi lỗi thành response.

### 6.1 `GET /api/friends?today=YYYY-MM-DD`

Trả hồ sơ của mình và danh sách bạn bè kèm số liệu ngày `today`.

- `today` phải khớp `^\d{4}-\d{2}-\d{2}$` và là ngày có thật (`parseDateKey` khác null), nếu không → `INVALID_INPUT`.
- Chưa có `social/{uid}` → `{ me: null, friends: [] }`.

```ts
type FriendsResponse = {
  me: { displayName: string; code: string } | null;
  friends: Array<{ uid: string; displayName: string; since: string /* ISO */; today: FriendDay }>;
};
```

- Sắp xếp `friends` theo `displayName` (so sánh `localeCompare(…, "vi")`), trùng tên thì theo `since`.
- Người bạn mà `social/{friendUid}` không còn (dữ liệu hỏng): bỏ khỏi danh sách, không lỗi.
- Đọc song song theo từng bạn (`Promise.all`). Mỗi bạn: 1 lượt đọc `social/{f}`, 1 truy vấn `meals where date == today`, 1 truy vấn `goals` (toàn bộ, thường vài document).

### 6.2 `PUT /api/friends/me` — body `{ displayName: string }`

- Chuẩn hóa và kiểm tên (§5.3).
- Chưa có `social/{uid}`: tạo cùng mã mới (§5.2), `friendCount = 0`.
- Đã có: chỉ cập nhật `displayName`, `updatedAt`.
- Trả `{ displayName, code }`.

### 6.3 `POST /api/friends/me/code`

- Chưa có `social/{uid}` → `NO_PROFILE`.
- Đổi mã (§5.2). Trả `{ displayName, code }`.

### 6.4 `POST /api/friends` — body `{ code: string }`

Thứ tự kiểm:

1. Giới hạn lượt (§6.6) → `RATE_LIMITED`.
2. Chuẩn hóa mã; sai dạng → `INVALID_CODE`.
3. Người gọi chưa có `social/{uid}` → `NO_PROFILE`.
4. Trong một transaction:
   - đọc `friendCodes/{code}`; không có → `CODE_NOT_FOUND`;
   - `friendUid == uid` → `SELF`;
   - đã có `social/{uid}/friends/{friendUid}` → trả thành công luôn (không đổi gì, không tăng đếm);
   - `friendCount` của bên nào ≥ 50 → `LIMIT_REACHED` (bên mình) hoặc `FRIEND_LIMIT_REACHED` (bên kia);
   - ghi `social/{uid}/friends/{friendUid}` và `social/{friendUid}/friends/{uid}` với cùng `since`, tăng `friendCount` hai bên 1.
5. Trả `{ uid: friendUid, displayName }` của người vừa thêm.

### 6.5 `DELETE /api/friends?uid=<friendUid>` và `GET /api/friends/days?uid=<friendUid>&to=YYYY-MM-DD`

**Hủy kết bạn (`DELETE`)**: transaction xóa cả hai document quan hệ, giảm `friendCount` hai bên 1 (không xuống dưới 0). Không phải bạn → vẫn trả thành công (idempotent). Trả `{ ok: true }`.

**30 ngày (`GET /days`)**:

- `to` kiểm như `today` ở §6.1. `from` = `to` − 29 ngày (dùng hàm cộng ngày trong `src/lib/dates.ts` nếu có, không dùng `toISOString`).
- Không có `social/{uid}/friends/{friendUid}` → `NOT_FRIEND` (cùng một lỗi cho cả uid không tồn tại, để không dò được uid).
- Một truy vấn `meals where date >= from and date <= to`, một truy vấn `goals`, một lượt đọc `social/{friendUid}`.
- Trả `{ uid, displayName, days: FriendDay[] }`, đủ 30 phần tử, **mới nhất trước** (`to` ở đầu), ngày không có bữa thì `consumed: 0, mealCount: 0`.

Dùng query param thay vì segment động (`/api/friends/[uid]`) cho gọn; builder có thể đổi nếu tài liệu Next.js hiện hành khuyên khác, miễn giữ hành vi.

### 6.6 Giới hạn lượt

- Chỉ áp cho **`POST /api/friends`** (thêm bạn): **10 lần/phút, 30 lần/ngày** mỗi uid.
- **Đếm bằng Firestore, không dùng `rate-limit.ts`** (quyết định của người viết spec): production hiện **không có Upstash** (đã kiểm `vercel env ls` ngày 09/12/2026), và limiter trong bộ nhớ không chia sẻ giữa các instance serverless, nên không chặn được dò mã. Firestore thì dùng chung và miễn phí.
- Cách đếm: transaction riêng trên `friendAttempts/{uid}` **trước** khi tra mã:
  - cửa sổ phút cố định: `now − minuteStart ≥ 60.000 ms` thì đặt lại `minuteStart = now, minuteCount = 0`;
  - cửa sổ ngày theo giờ Việt Nam: `day != vnDateKey(now)` thì đặt lại `day = vnDateKey(now), dayCount = 0`;
  - `minuteCount ≥ 10` hoặc `dayCount ≥ 30` → `RATE_LIMITED`, **không** tăng đếm (giống limiter hiện có: lần bị từ chối không tốn lượt);
  - còn lại: tăng cả hai đếm 1 rồi mới xử lý tiếp. Lần được cho qua thì luôn tính, dù kết quả sau đó là thành công hay lỗi.
- Hàm đếm nhận `now` làm tham số để test được.
- Với 30 lần/ngày và ~1 tỷ mã, dò trúng một mã bất kỳ gần như không thể.
- Các route khác không giới hạn lượt (chỉ đọc dữ liệu của chính mình hoặc của bạn đã kết).

### 6.7 Mã lỗi

| Mã | HTTP | Thông báo trên giao diện |
|---|---|---|
| `UNAUTHENTICATED` | 401 | Phiên đăng nhập đã hết. Hãy đăng nhập lại. |
| `INVALID_INPUT` | 400 | Dữ liệu gửi lên không hợp lệ. |
| `INVALID_NAME` | 400 | Tên hiển thị dài 1–30 ký tự. |
| `INVALID_CODE` | 400 | Mã kết bạn gồm 6 ký tự, ví dụ ABC-234. |
| `NO_PROFILE` | 409 | Hãy đặt tên hiển thị trước. |
| `CODE_NOT_FOUND` | 404 | Không tìm thấy mã này. Hãy kiểm tra lại. |
| `SELF` | 400 | Đây là mã của chính bạn. |
| `LIMIT_REACHED` | 409 | Bạn đã có 50 bạn, hãy hủy bớt trước khi thêm. |
| `FRIEND_LIMIT_REACHED` | 409 | Người này đã đủ 50 bạn. |
| `NOT_FRIEND` | 404 | Hai bạn không còn là bạn bè. |
| `RATE_LIMITED` | 429 | Bạn thử quá nhiều lần. Hãy đợi một lát. |
| `SERVER_ERROR` | 500 | Có lỗi xảy ra. Hãy thử lại. |
| (client) `NETWORK` | — | Không có kết nối mạng. |

Mã lỗi, status và thông báo đặt trong `src/lib/friends-types.ts` (dùng chung client/server, không import `firebase-admin`), theo khuôn `src/lib/admin-types.ts`. Client gọi API qua `src/lib/friends-client.ts`, lấy token bằng `currentUserToken` trong `api-client.ts`; gặp 401 thì thử lại một lần với `forceRefresh = true` như `api-client.ts` đang làm (nếu có), rồi mới báo lỗi.

## 7. Màn hình

### 7.1 Lối vào

Trang chủ `/`: thêm nút biểu tượng "Bạn bè" (hai hình người, SVG nội tuyến như các icon hiện có) ngay **bên trái** nút "Mục tiêu" ở header, `aria-label="Bạn bè"`, vùng bấm 44×44px, dẫn tới `/friends`.

### 7.2 `/friends`

Có cổng đăng nhập như mọi trang. `PageHeader` tiêu đề "Bạn bè", `backHref="/"`. Dùng `useSearchParams` (đọc `code`) nên bọc `<Suspense>`.

**Chưa có hồ sơ (`me == null`)**:

```
┌──────────────────────────────┐
│ ← Bạn bè                     │
│ Đặt tên để bạn bè nhận ra bạn │
│ Tên hiển thị                  │
│ [ Thảo                     ]  │
│ Bạn bè chỉ thấy tên này cùng  │
│ calories đã nạp và mục tiêu   │
│ mỗi ngày của bạn.             │
│ [        Tiếp tục          ]  │
└──────────────────────────────┘
```

- Ô tên **bắt đầu trống** (placeholder "Ví dụ: Thảo"). **Không** đọc hay điền sẵn tên tài khoản Google, để tên lưu lên server luôn là tên người dùng tự gõ.
- Lưu thành công thì chuyển sang trạng thái có hồ sơ. Nếu URL có `?code=` thì vẫn giữ mã đó để điền vào ô thêm bạn sau khi đặt tên.

**Có hồ sơ**:

```
┌──────────────────────────────┐
│ ← Bạn bè                     │
│ Thảo                  [Sửa]   │
│ Mã của bạn  ABC-234           │
│ [Chia sẻ mã]   [Đổi mã]       │
│──────────────────────────────│
│ Thêm bạn                      │
│ [ Nhập mã…          ] [Thêm]  │
│──────────────────────────────│
│ Hôm nay                       │
│ ( ◔ ) Lan    920 / 1.800 kcal›│
│ ( ● ) Minh 1.850 / 2.000 kcal›│
│ (   ) Hùng  Chưa ghi bữa nào ›│
└──────────────────────────────┘
```

- **Sửa tên**: bấm "Sửa" thì dòng tên thành ô nhập + nút "Lưu" / "Hủy" (`PUT /api/friends/me`).
- **Chia sẻ mã**: link `${location.origin}/friends?code=ABC234`. Có `navigator.share` thì dùng (title "Kết bạn trên MealMeal", text "Mã kết bạn của mình trên MealMeal: ABC-234"), không có thì chép link vào clipboard và hiện "Đã chép link". Chỉ gọi lúc bấm, không lúc render.
- **Đổi mã**: hỏi lại bằng `ConfirmDialog` có sẵn: "Đổi mã kết bạn? Mã cũ sẽ không dùng được nữa. Bạn bè hiện có vẫn giữ nguyên." → `POST /api/friends/me/code`.
- **Thêm bạn**: ô nhập `autoCapitalize="characters"`, `aria-label="Mã kết bạn"`. Mở trang với `?code=` thì điền sẵn (đã chuẩn hóa, hiển thị dạng `ABC-234`), **không tự bấm Thêm**. Thành công: xóa ô, hiện "Đã kết bạn với {tên}", tải lại danh sách, xóa `code` khỏi URL (`router.replace("/friends")`). Lỗi: hiện thông báo §6.7 dưới ô.
- **Danh sách "Hôm nay"**: mỗi dòng là link tới `/friends/view?uid=…`, cao ≥ 44px:
  - Vòng tròn nhỏ dùng lại `DayCircle`/`DayRing` và `dayStatus` có sẵn khi có `target` và `mode`; không có mục tiêu thì vòng rỗng.
  - Có mục tiêu: `{formatInt(consumed)} / {formatInt(target)} kcal`. Không có mục tiêu: `{formatInt(consumed)} kcal`. `mealCount == 0`: "Chưa ghi bữa nào".
  - Chưa có bạn: "Chưa có bạn bè. Gửi mã của bạn cho người khác hoặc nhập mã của họ."
- Nút "Tải lại" nhỏ cạnh tiêu đề "Hôm nay" (44×44px, `aria-label="Tải lại"`).
- Đang tải lần đầu: khung xám (skeleton) cho phần hồ sơ và 3 dòng danh sách. Lỗi tải: `ErrorNote` có sẵn với thông báo §6.7 và nút "Thử lại".

### 7.2a Link mời với người chưa đăng nhập hoặc chưa có mục tiêu

Link mời phải dùng được cho người mới hoàn toàn (chưa đăng nhập, chưa qua onboarding). Hiện `AppGate` chuyển người chưa đăng nhập sang `/login` rồi về `/`, người chưa có mục tiêu sang `/onboarding`, nên `?code=` bị mất. Cách giữ:

- Khi đường dẫn hiện tại là `/friends` và có `?code=`, `AppGate` (hoặc một module nhỏ nó gọi, ví dụ `src/lib/pending-invite.ts`) **lưu mã đã chuẩn hóa vào `sessionStorage`** khóa `mealmeal:pendingInvite` **trước** khi chuyển hướng đi bất cứ đâu. Mã sai dạng thì không lưu.
- Sau khi người dùng đi hết cổng (đã đăng nhập, đã có mục tiêu) và đang ở trang khác `/friends`: nếu `sessionStorage` có mã đang chờ thì `router.replace("/friends?code=<mã>")` **một lần** và xóa khóa đó.
- Ở `/friends`, khi đã điền mã từ URL vào ô thì xóa khóa đó luôn (nếu còn).
- Chỉ dùng `sessionStorage` trong `useEffect` (không lúc render phía server). Không tự bấm Thêm.
- Test: unit cho module lưu/lấy mã; E2E: B chưa đăng nhập mở link → đăng nhập → onboarding → tới `/friends` với ô mã đã điền.

### 7.3 `/friends/view?uid=…`

Bọc `<Suspense>`. `PageHeader` tiêu đề là tên hiển thị của bạn (lúc đang tải: "Bạn bè"), `backHref="/friends"`.

```
┌──────────────────────────────┐
│ ← Lan                        │
│ 30 ngày gần nhất              │
│ Hôm nay   ( ◔ )  920 / 1.800  │
│ Hôm qua   ( ● ) 1.790 / 1.800 │
│ T2, 07/12 ( ◕ ) 1.500 / 1.800 │
│ CN, 06/12        —            │
│ …                             │
│──────────────────────────────│
│ [     Hủy kết bạn      ]      │
└──────────────────────────────┘
```

- Gọi `GET /api/friends/days?uid=…&to=<hôm nay theo giờ máy>`.
- Mỗi ngày một dòng: nhãn ngày ("Hôm nay", "Hôm qua", còn lại dạng `T2, 07/12` — builder viết hàm định dạng trong `format.ts` theo khuôn `formatDayLong`, dùng nhãn thứ ngắn `WEEKDAY_SHORT`), vòng tròn trạng thái, `consumed / target kcal`. `mealCount == 0` → "—".
- Dòng chú thích dưới danh sách, chữ nhỏ màu muted: "Số liệu do AI ước tính và người dùng tự ghi."
- **Hủy kết bạn**: `ConfirmDialog`: "Hủy kết bạn với {tên}? Hai bạn sẽ không xem được calories của nhau nữa." → `DELETE` → quay về `/friends`.
- `NOT_FRIEND` → hiện "Hai bạn không còn là bạn bè." và nút "Về danh sách bạn bè".
- Thiếu `uid` trong URL → chuyển về `/friends`.

## 8. Đọc Firestore và chi phí

Ước tính lượt đọc (Firestore tính mỗi document trả về là 1 lượt, truy vấn rỗng tính 1):

- `/friends` với N bạn: 1 (`social/{me}`) + 1 truy vấn bạn bè (N doc) + mỗi bạn ≈ 1 + (số bữa hôm nay, ~3) + (số mục tiêu, ~2) ≈ 6. N = 10 → ~70 lượt.
- `/friends/view`: ~90 bữa trong 30 ngày + vài mục tiêu + 2 ≈ 100 lượt.

Gói free có 50.000 lượt/ngày; đủ cho vài trăm lần mở trang mỗi ngày. Không cần cache. Nếu sau này cần thì làm riêng.

Index: `meals where date == d` và `date >= from and date <= to` dùng index đơn trường Firestore tự tạo, không cần thêm `firestore.indexes.json`. Builder xác nhận bằng emulator; nếu Firestore yêu cầu index thì thêm vào file index và ghi rõ.

## 9. Việc chủ dự án làm trên Firebase console

- Deploy `firestore.rules` mới (`firebase deploy --only firestore:rules` hoặc dán vào tab Rules). Builder ghi bước này vào README.
- Không cần biến môi trường mới, không cần Upstash (giới hạn lượt thêm bạn đếm bằng Firestore, §6.6).

## 10. Tiêu chí nghiệm thu

1. Người A chưa có hồ sơ mở `/friends` thấy form đặt tên; đặt "  Thảo  " → lưu thành "Thảo", nhận mã 6 ký tự hiển thị dạng `XXX-XXX`.
2. Tên rỗng, toàn khoảng trắng, hoặc 31 ký tự → `INVALID_NAME`, không lưu.
3. B nhập mã của A (có/không gạch, chữ thường, có khoảng trắng) → hai người thành bạn; cả A và B đều thấy nhau trong danh sách.
4. B nhập lại mã của A → thành công, `friendCount` hai bên không đổi.
5. A nhập mã của chính mình → `SELF`. Mã sai dạng → `INVALID_CODE`. Mã đúng dạng nhưng không tồn tại → `CODE_NOT_FOUND`.
6. Lần gọi thêm bạn thứ 11 trong một phút → `RATE_LIMITED`; lần thứ 31 trong ngày (giờ VN) → `RATE_LIMITED`. Hoạt động đúng trên production không có Upstash (đếm ở `friendAttempts`).
7. A có 50 bạn, thêm người thứ 51 → `LIMIT_REACHED`; người thứ 51 thêm A → `FRIEND_LIMIT_REACHED`.
8. B ghi hai bữa hôm nay (300 + 450,6 kcal) và có mục tiêu 1.800 → A thấy B "751 / 1.800 kcal". B sửa kcal một món (tính năng hiện có) → A bấm Tải lại thấy số mới.
9. Đổi mục tiêu của B từ ngày D: ngày trước D trong trang 30 ngày vẫn hiện mục tiêu cũ (theo `goalForDate`).
10. Phản hồi API không chứa tên món, mô tả, `items`, số đo cơ thể, email. Test kiểm bằng cách so khóa JSON trả về với danh sách cho phép.
11. C (không phải bạn của B) gọi `/api/friends/days?uid=<B>` → `NOT_FRIEND`. Gọi với uid không tồn tại → cũng `NOT_FRIEND`.
12. Từ trình duyệt, đọc/ghi trực tiếp `social/**` hay `friendCodes/**` bằng Firestore SDK bị rules từ chối (test rules).
13. A đổi mã → mã cũ trả `CODE_NOT_FOUND`, B vẫn là bạn của A.
14. A hủy kết bạn với B → cả hai không còn thấy nhau; `friendCount` hai bên giảm 1; B gọi `/days?uid=<A>` → `NOT_FRIEND`.
15. Mở link `/friends?code=ABC234` → ô mã điền sẵn `ABC-234`, chưa tự thêm. Người chưa đăng nhập và chưa có mục tiêu mở link đó → sau đăng nhập và onboarding thì tới `/friends` với ô mã đã điền (§7.2a).
18. Ô tên hiển thị lúc đầu trống, không chứa tên Google.
16. Không còn log nào chứa uid, tên hiển thị hay mã. Log mỗi request chỉ có route, mã kết quả, thời gian.
17. Giao diện ở 360px không tràn ngang; mọi nút ≥ 44×44px; số dạng `1.850`.

## 11. Kiểm thử

- **Unit (Vitest)**:
  - chuẩn hóa/kiểm mã và tên (`friends-types.ts` hoặc module riêng);
  - tính `FriendDay` từ danh sách bữa + mục tiêu (bữa hỏng, ngày không có bữa, không có mục tiêu, `goalForDate` trước mục tiêu đầu tiên);
  - route handler với Firestore giả lập hoặc emulator: các mã lỗi §6.7, idempotent khi thêm lại và hủy lại, giới hạn 50, đủ 30 ngày mới nhất trước;
  - kiểm khóa JSON trả về chỉ gồm khóa cho phép (§10.10).
- **Rules (`npm run test:rules`)**: §10.12.
- **E2E (Playwright, emulator)**: hai người dùng (hai context trình duyệt): A đặt tên → lấy mã; B đặt tên → mở `/friends?code=…` → Thêm; B ghi một bữa (mock `/api/analyze` như `main-flow.spec.ts`); A tải lại thấy kcal của B; A mở trang chi tiết; A hủy kết bạn; B không còn thấy A.

## 12. Thay đổi tài liệu đi kèm

- `AGENTS.md`, mục "Ràng buộc chung", sửa dòng về server lưu gì thành: server chỉ lưu uid kèm số đếm sử dụng (`usageDaily`, `usageTotals`) **và dữ liệu kết bạn (`social`, `friendCodes`, `friendAttempts`: tên hiển thị tự đặt, mã kết bạn, danh sách uid bạn bè)**. Thêm dòng spec/plan của tính năng này vào đầu file.
- `README.md`: bước deploy rules mới (§9), mô tả ngắn tính năng bạn bè.
- Spec đồng bộ §5.5: ghi chú rằng `social/**`, `friendCodes/**`, `friendAttempts/**` bị chặn hoàn toàn từ trình duyệt.

## 13. Phần để builder tự quyết

- Cách tổ chức file trong `src/lib/server/friends.ts` và cách tiêm Firestore để test.
- Kiểu skeleton, icon "Bạn bè", vị trí chính xác các nút, miễn giữ đúng sketch §7 và các ràng buộc giao diện.
- Có thêm segment động cho route API hay không (§6.5).
