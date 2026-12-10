# MealMeal — Admin xem món ăn của người dùng

Trạng thái: đã duyệt (chủ dự án chọn "Món ăn của mọi người", 2026-12-10), đã làm.

## 1. Mục tiêu

Trên `/admin`, admin bấm vào một người dùng để xem 30 ngày gần nhất của họ: calories mỗi ngày so với mục tiêu, và với mỗi ngày có bữa ăn thì mở ra xem từng bữa (giờ, tên bữa, tên món, gram, kcal từng món). Admin luôn xem được, **bất kể** công tắc "Cho bạn bè xem món ăn" của người dùng.

## 2. Quyền riêng tư (thay đổi so với admin spec §2.3)

- Admin thấy đúng những trường bạn bè thấy khi bật công tắc (friend meals spec §3): `time`, `title`, `items[].name`, `items[].grams`, kcal tính từ `per100.kcal`. **Không** có mô tả (`description`), ghi chú (`notes`), ảnh, macro khác.
- Server đọc `users/{uid}/meals` và `users/{uid}/goals` lúc có yêu cầu, bằng `firebase-admin`, và không lưu lại gì. Không thêm collection, không đổi `firestore.rules`.
- Log chỉ có `admin user-days {mã kết quả} {ms}ms`, không uid, không email.
- README (mục Trang quản trị) ghi rõ admin xem được món ăn của mọi người.

## 3. API

`GET /api/admin/user-days?uid={uid}&to={YYYY-MM-DD}` — Bearer token, cùng kiểm tra admin như `/api/admin/stats` (`isAdmin(claims, ADMIN_EMAILS)`).

- `uid`: không rỗng, ≤ 128 ký tự, không có `/`; sai → 400 `INVALID_INPUT`.
- `to`: ngày thật `YYYY-MM-DD` (hôm nay theo máy admin); sai → 400 `INVALID_INPUT`.
- 200, `Cache-Control: no-store`:

```ts
type AdminUserDays = {
  uid: string;
  email: string | null;          // null khi tài khoản đã xóa
  days: FriendDay[];              // 30 ngày, mới nhất trước (friendDayRange)
  meals: Record<DateKey, FriendMeal[]>; // friendMeals, luôn có
};
```

- Lỗi giống `/api/admin/stats`: 401, 403, 503 (`ADMIN_UNAVAILABLE`), 502 (`ADMIN_ERROR` khi đọc lỗi).
- Mã `INVALID_INPUT` đổi thông điệp thành "Yêu cầu không hợp lệ." (dùng chung cho cả hai route).

## 4. Giao diện

- Thẻ người dùng trong danh sách `/admin` thành link tới `/admin/user?uid={uid}` (vùng bấm cả thẻ, có mũi tên).
- `/admin/user?uid=` (bọc `<Suspense>`): tiêu đề là email (hoặc "Tài khoản đã xóa"), nút quay lại `/admin`. Danh sách 30 ngày giống trang bạn bè: mỗi ngày có bữa là nút mở/đóng (`aria-expanded`), bên dưới là danh sách bữa ăn. Có nút "Làm mới". Lỗi FORBIDDEN hiện như trang `/admin`; lỗi khác hiện ErrorNote + "Thử lại". Thiếu `uid` → về `/admin`.
- Dùng lại `FriendRow`, `FriendMealList`, và danh sách ngày tách từ `FriendDaysScreen`.
