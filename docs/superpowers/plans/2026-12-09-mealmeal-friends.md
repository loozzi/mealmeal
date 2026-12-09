# MealMeal Friends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng kết bạn bằng mã/link mời và xem kcal đã nạp + mục tiêu mỗi ngày của nhau, không lộ thông tin nào khác.

**Architecture:** Mọi thao tác đi qua route handler `/api/friends/**`. Server xác thực Firebase ID token, đọc/ghi các collection server-only (`social`, `friendCodes`, `friendAttempts`) và đọc `users/{friend}/meals|goals` bằng Admin SDK, cộng kcal bằng `src/lib/nutrition.ts`, chỉ trả số. Client gọi API qua `src/lib/friends-client.ts`; hai trang mới `/friends` và `/friends/view`.

**Tech Stack:** Next.js (bản trong repo — đọc `node_modules/next/dist/docs/` trước khi viết route/page), firebase-admin, Firestore emulator, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-mealmeal-friends-design.md` — đọc cùng plan này. Số mục `§` bên dưới trỏ vào spec.

## Global Constraints

- Mọi ràng buộc của `AGENTS.md` áp dụng: chữ giao diện tiếng Việt, tên code/commit tiếng Anh; số qua `formatInt`, `tabular-nums`; cột `max-w-[480px]`; vùng bấm ≥ 44×44px; `env(safe-area-inset-bottom)`; trang dùng `useSearchParams` bọc `<Suspense>`; không đụng `window`/`navigator`/`sessionStorage` lúc render phía server.
- `DateKey` chỉ tạo bằng `todayKey`/`addDays`/`parseDateKey` trong `src/lib/dates.ts`; cấm `toISOString()` để lấy ngày. Ngày của `friendAttempts` dùng `vnDateKey` (`src/lib/server/vn-date.ts`).
- Tổng kcal không lưu ở đâu; luôn tính bằng `mealNutrients` (`src/lib/nutrition.ts`). Server không làm tròn.
- `firebase-admin` chỉ trong `src/lib/server/**` và `src/app/api/**`.
- Log mỗi request: `console.info` một dòng `friends <route> <CODE|OK> <ms>ms`. Không uid, không tên, không mã.
- Phản hồi lỗi theo khuôn hiện có của `/api/admin/stats`: `{ error: { code, message } }` + `Cache-Control: no-store` (spec §6 ghi `{ error: <code> }`; plan theo khuôn repo, hành vi giữ nguyên).
- Giá trị cố định: mã 6 ký tự từ `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`; tên 1–30 code point; tối đa 50 bạn; thêm bạn 10 lần/phút, 30 lần/ngày (giờ VN); 30 ngày ở trang chi tiết.
- Mỗi task kết thúc: `npm run typecheck && npm run lint && npm test` qua (task có emulator thì thêm `npm run test:rules`), rồi commit.

## Review Focus

1. **Bạn đã hủy hoặc chưa bao giờ là bạn đọc số liệu** — `/days` phải trả `NOT_FRIEND` cho cả uid không tồn tại; test ở Task 2 và Task 3.
2. **Phản hồi API lộ dữ liệu thừa** (tên món, `items`, số đo, email) — test so khóa JSON ở Task 2.
3. **Hai người thêm nhau cùng lúc / thêm lại** làm `friendCount` lệch — test song song ở Task 2.
4. **Link mời bị mất qua đăng nhập/onboarding** — unit ở Task 5, E2E ở Task 8.
5. **Bữa ăn hỏng trong Firestore** (thiếu `items`, `per100.kcal` không phải số) làm cả trang lỗi — test ở Task 1.

---

### Task 1: Shared types, normalization and day math

**Files:**
- Create: `src/lib/friends-types.ts`, `src/lib/friend-days.ts`
- Test: `tests/friends-types.test.ts`, `tests/friend-days.test.ts`

**Interfaces:**
- Produces (`friends-types.ts`, không import `firebase-admin`):
  - `FRIEND_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"`, `FRIEND_CODE_LENGTH = 6`, `MAX_FRIENDS = 50`, `DISPLAY_NAME_MAX = 30`, `FRIEND_DAYS = 30`
  - `type FriendsErrorCode = "UNAUTHENTICATED" | "INVALID_INPUT" | "INVALID_NAME" | "INVALID_CODE" | "NO_PROFILE" | "CODE_NOT_FOUND" | "SELF" | "LIMIT_REACHED" | "FRIEND_LIMIT_REACHED" | "NOT_FRIEND" | "RATE_LIMITED" | "SERVER_ERROR"`
  - `FRIENDS_ERROR_STATUS: Record<FriendsErrorCode, number>` và `FRIENDS_ERROR_MESSAGE: Record<FriendsErrorCode | "NETWORK", string>` — đúng bảng §6.7.
  - `type FriendDay = { date: DateKey; consumed: number; mealCount: number; target: number | null; mode: GoalMode | null }`
  - `type FriendsOverview = { me: { displayName: string; code: string } | null; friends: Array<{ uid: string; displayName: string; since: string; today: FriendDay }> }`
  - `type FriendDaysResponse = { uid: string; displayName: string; days: FriendDay[] }`
  - `normalizeFriendCode(raw: string): string | null` — bỏ khoảng trắng và `-`, chữ hoa, đúng 6 ký tự trong bảng; sai → `null`.
  - `formatFriendCode(code: string): string` — `"ABC234"` → `"ABC-234"`.
  - `normalizeDisplayName(raw: string): string | null` — NFC, gộp khoảng trắng, trim, 1–30 code point, không `\p{Cc}`; sai → `null`.
- Produces (`friend-days.ts`):
  - `friendDay(meals: unknown[], goals: Goal[], date: DateKey): FriendDay` — `meals` là dữ liệu document thô; chỉ đếm bữa có `date === date`.
  - `friendDayRange(meals: unknown[], goals: Goal[], to: DateKey, count: number): FriendDay[]` — `count` phần tử, `to` đầu tiên, lùi bằng `addDays`.

- [ ] **Step 1: Write failing tests**

```ts
// tests/friends-types.test.ts
expect(normalizeFriendCode(" abc-234 ")).toBe("ABC234");
expect(normalizeFriendCode("ab c2 34")).toBe("ABC234");
expect(normalizeFriendCode("ABC23")).toBeNull();
expect(normalizeFriendCode("ABC230")).toBeNull();      // 0 không có trong bảng
expect(normalizeFriendCode("ABCI34")).toBeNull();      // I không có
expect(formatFriendCode("ABC234")).toBe("ABC-234");
expect(normalizeDisplayName("  Thảo  ")).toBe("Thảo");
expect(normalizeDisplayName("Minh\n\tAnh")).toBe("Minh Anh");
expect(normalizeDisplayName("   ")).toBeNull();
expect(normalizeDisplayName("a".repeat(31))).toBeNull();
expect(normalizeDisplayName("a".repeat(30))).toBe("a".repeat(30));
expect(normalizeDisplayName("😀".repeat(30))).toBe("😀".repeat(30)); // đếm code point
expect(normalizeDisplayName("Thào")).toBe("Thào");             // NFC
expect(FRIENDS_ERROR_MESSAGE.SELF).toBe("Đây là mã của chính bạn.");
expect(FRIENDS_ERROR_STATUS.RATE_LIMITED).toBe(429);
```

```ts
// tests/friend-days.test.ts
const item = (grams: number, kcal100: number) => ({ id: "i", name: "x", grams, per100: { kcal: kcal100, carbs: 0, protein: 0, fat: 0, fiber: 0 } });
const goals: Goal[] = [
  { effectiveFrom: "2026-12-05", mode: "cut", targetKcal: 1800, createdAt: "" },
  { effectiveFrom: "2026-12-08", mode: "maintain", targetKcal: 2000, createdAt: "" },
];
const meals = [
  { date: "2026-12-09", items: [item(100, 300)] },
  { date: "2026-12-09", items: [item(200, 225.3)] },
  { date: "2026-12-07", items: [item(100, 500)] },
];
test("sums kcal of the day unrounded and picks the goal in effect", () => {
  expect(friendDay(meals, goals, "2026-12-09")).toEqual({ date: "2026-12-09", consumed: 750.6, mealCount: 2, target: 2000, mode: "maintain" });
  expect(friendDay(meals, goals, "2026-12-07")).toMatchObject({ consumed: 500, mealCount: 1, target: 1800, mode: "cut" });
});
test("days before the first goal use the earliest goal", () => {
  expect(friendDay([], goals, "2026-12-01")).toMatchObject({ consumed: 0, mealCount: 0, target: 1800, mode: "cut" });
});
test("no goals gives null target and mode", () => {
  expect(friendDay(meals, [], "2026-12-09")).toMatchObject({ target: null, mode: null });
});
test("broken meal documents do not break the day", () => {
  const broken = [{ date: "2026-12-09" }, { date: "2026-12-09", items: [item(100, NaN), item(100, 100)] }, null, { date: "2026-12-09", items: "x" }];
  expect(friendDay(broken, [], "2026-12-09")).toMatchObject({ consumed: 100, mealCount: 3 });
});
test("range is newest first, fixed length, across a month boundary", () => {
  const days = friendDayRange(meals, goals, "2026-12-09", 30);
  expect(days).toHaveLength(30);
  expect(days[0].date).toBe("2026-12-09");
  expect(days[29].date).toBe("2026-11-10");
  expect(days[2]).toMatchObject({ date: "2026-12-07", consumed: 500 });
});
```

`mealCount` đếm mọi document có đúng `date` và là object (kể cả document thiếu `items`); món hỏng (`grams` hoặc `per100.kcal` không hữu hạn) bị bỏ khỏi tổng.

- [ ] **Step 2:** `npx vitest run tests/friends-types.test.ts tests/friend-days.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement** both files. `friendDay` lọc món hợp lệ rồi gọi `mealNutrients({ items })`; mục tiêu bằng `goalForDate` (`src/lib/goals.ts`).
- [ ] **Step 4:** chạy lại → PASS; `npm run typecheck && npm run lint && npm test` → PASS.
- [ ] **Step 5: Commit** `feat: add friends shared types and day totals`

---

### Task 2: Server data layer and Firestore rules

**Files:**
- Create: `src/lib/server/friends.ts`
- Modify: `firestore.rules` (thêm 3 khối `match` §5.5, đặt cạnh `usageDaily`)
- Test: `tests-rules/friends.test.ts` (Admin SDK trên emulator, khuôn `tests-rules/usage-store.test.ts`), `tests-rules/rules.test.ts` (thêm case)

**Interfaces:**
- Consumes: Task 1 toàn bộ; `vnDateKey`; `Firestore` từ `firebase-admin/firestore`.
- Produces (mọi hàm nhận `db: Firestore` làm tham số đầu):
  - `class FriendsError extends Error { constructor(public code: FriendsErrorCode) }`
  - `getOverview(db, uid: string, today: DateKey): Promise<FriendsOverview>`
  - `saveDisplayName(db, uid: string, rawName: string, randomCode?: () => string): Promise<{ displayName: string; code: string }>`
  - `rotateCode(db, uid: string, randomCode?: () => string): Promise<{ displayName: string; code: string }>`
  - `checkAddAttempt(db, uid: string, now: Date): Promise<void>` — ném `RATE_LIMITED`
  - `addFriend(db, uid: string, rawCode: string): Promise<{ uid: string; displayName: string }>`
  - `removeFriend(db, uid: string, friendUid: string): Promise<void>`
  - `getFriendDays(db, uid: string, friendUid: string, to: DateKey): Promise<FriendDaysResponse>`
  - `randomFriendCode(): string` — `crypto.randomInt(32)` × 6 (mặc định của tham số `randomCode`).

Dữ liệu đúng §5.1. Thứ tự kiểm của `addFriend` đúng §6.4 bước 2–5 (giới hạn lượt do route gọi `checkAddAttempt` trước). Giới hạn lượt đúng §6.6: transaction trên `friendAttempts/{uid}`; bị từ chối thì không tăng đếm. Sinh mã: thử tối đa 5 lần trong transaction, trùng hết → `SERVER_ERROR`. `getFriendDays`: không có `social/{uid}/friends/{friendUid}` → `NOT_FRIEND`; query `meals` `where("date", ">=", addDays(to, -29)).where("date", "<=", to)`. `getOverview`: query `meals where date == today` mỗi bạn, chạy `Promise.all`; bỏ bạn mà `social/{friendUid}` không còn; sắp xếp theo `displayName.localeCompare(b, "vi")` rồi `since`. `since` trả ISO (`Timestamp.toDate().toISOString()` — đây là thời điểm, không phải DateKey, nên hợp lệ).

- [ ] **Step 1: Write failing emulator tests** in `tests-rules/friends.test.ts`. Mỗi test dùng uid ngẫu nhiên (`crypto.randomUUID()`) để không đụng nhau; `beforeAll` đặt `NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-mealmeal"`. Helper `seed(uid, meals, goals)` ghi thẳng `users/{uid}/meals|goals`. Các case và khẳng định:

```ts
test("saveDisplayName creates a profile with a code, then only renames", ...)
  // { displayName: "Thảo", code: /^[2-9A-HJ-NP-Z]{6}$/ }; friendCodes/{code}.uid === a; social/a.friendCount === 0
  // gọi lại với "Thảo Mới" → cùng code, displayName đổi
test("saveDisplayName rejects an invalid name", ...)            // rejects FriendsError INVALID_NAME, không tạo social/a
test("code collisions are retried, five in a row fail", ...)    // randomCode trả "AAAAAA" đã tồn tại ×2 rồi "BBBBBB" → code "BBBBBB"; luôn "AAAAAA" → SERVER_ERROR
test("addFriend links both sides once", ...)
  // b thêm mã của a (dạng "abc-234" chữ thường) → { uid: a, displayName: "A" }
  // social/a/friends/b và social/b/friends/a tồn tại, cùng since; friendCount a=1, b=1
  // gọi lại → thành công, friendCount vẫn 1
test("concurrent mutual adds keep counts right", ...)           // a thêm b và b thêm a song song → mỗi bên friendCount === 1
test("addFriend errors", ...)
  // "ABC23" → INVALID_CODE; mã hợp lệ không tồn tại → CODE_NOT_FOUND; mã của chính mình → SELF; người gọi chưa có hồ sơ → NO_PROFILE
test("friend limit of 50 on either side", ...)                  // đặt friendCount = 50 trực tiếp: bên mình → LIMIT_REACHED, bên kia → FRIEND_LIMIT_REACHED
test("rotateCode retires the old code and keeps friends", ...)  // mã cũ → CODE_NOT_FOUND; friendCodes/{cũ} không còn; vẫn là bạn; chưa có hồ sơ → NO_PROFILE
test("removeFriend unlinks both sides and is idempotent", ...)  // friendCount về 0, không âm khi gọi lần 2; getFriendDays → NOT_FRIEND cả hai chiều
test("checkAddAttempt: 10 per minute, 30 per VN day, refusals free", ...)
  // t0 = new Date("2026-12-09T03:00:00Z"): 10 lần qua, lần 11 RATE_LIMITED; t0+60s qua tiếp
  // tới lần thứ 31 trong ngày → RATE_LIMITED; dayCount không vượt 30
  // new Date("2026-12-09T17:00:00Z") (đã sang 10/12 giờ VN) → qua
test("getOverview returns only allowed keys and today's numbers", ...)
  // a, b là bạn; b có 2 bữa hôm nay (300 kcal và 450,6 kcal) + 1 bữa hôm qua, goal 1800 cut
  // overview của a: me.code, friends[0].today === { date, consumed: 750.6 (toBeCloseTo), mealCount: 2, target: 1800, mode: "cut" }
  // JSON khóa: Object.keys(friends[0]).sort() === ["displayName","since","today","uid"]; Object.keys(today).sort() === ["consumed","date","mealCount","mode","target"]
  // JSON.stringify(overview) không chứa tên món đã seed ("Cơm gà bí mật")
  // chưa có hồ sơ → { me: null, friends: [] }
test("getOverview drops a friend whose profile is gone and sorts by name", ...)
test("getFriendDays: 30 days newest first, NOT_FRIEND for strangers and unknown uids", ...)
  // days.length 30, days[0].date === to; người lạ c → NOT_FRIEND; uid "khong-ton-tai" → NOT_FRIEND
```

Trong `tests-rules/rules.test.ts` thêm: người dùng `u1` đã đăng nhập `assertFails` khi `get`/`set` `social/u1`, `social/u1/friends/x`, `friendCodes/ABC234`, `friendAttempts/u1`.

- [ ] **Step 2:** `npm run test:rules` → FAIL (module not found / rules cho phép).
- [ ] **Step 3: Implement** `src/lib/server/friends.ts` và sửa `firestore.rules`. Dùng `db.runTransaction` cho `saveDisplayName` (khi tạo), `rotateCode`, `checkAddAttempt`, `addFriend`, `removeFriend`; mọi đọc trong transaction trước mọi ghi.
- [ ] **Step 4:** `npm run test:rules` → PASS; `npm run typecheck && npm run lint && npm test` → PASS.
- [ ] **Step 5: Commit** `feat: add friends data layer and rules`

---

### Task 3: API route handlers

**Files:**
- Create: `src/lib/server/friends-http.ts`, `src/app/api/friends/route.ts` (GET, POST, DELETE), `src/app/api/friends/me/route.ts` (PUT), `src/app/api/friends/me/code/route.ts` (POST), `src/app/api/friends/days/route.ts` (GET)
- Test: `tests/friends-route.test.ts` (mock như `tests/admin-route.test.ts`: `@/lib/server/auth`, `@/lib/server/firebase-admin`, `@/lib/server/friends`, `next/server`)

**Interfaces:**
- Consumes: Task 2 (mọi hàm + `FriendsError`), Task 1 (`FRIENDS_ERROR_STATUS/MESSAGE`).
- Produces: `handleFriends(route: string, req: Request, work: (ctx: { uid: string; db: Firestore }) => Promise<unknown>): Promise<Response>` trong `friends-http.ts` — `await connection()`, đọc Bearer, `verifyIdToken`, `getAdmin()` null → `SERVER_ERROR`, chạy `work`, trả 200 JSON hoặc `{ error: { code, message } }` với status theo bảng; lỗi không phải `FriendsError` → `SERVER_ERROR`; luôn `Cache-Control: no-store`; log một dòng theo Global Constraints. Route: `GET /api/friends?today=`, `POST /api/friends` body `{ code }` (gọi `checkAddAttempt(db, uid, new Date())` rồi `addFriend`), `DELETE /api/friends?uid=` → `{ ok: true }`, `PUT /api/friends/me` body `{ displayName }`, `POST /api/friends/me/code`, `GET /api/friends/days?uid=&to=`.

Kiểm input ở route: `today`/`to` phải khớp `^\d{4}-\d{2}-\d{2}$` và `parseDateKey` khác null; `uid` không rỗng, ≤ 128 ký tự; body không phải JSON hoặc thiếu trường chuỗi → `INVALID_INPUT`.

- [ ] **Step 1: Write failing tests**

```ts
it("waits for a request before reading it")                          // connection gọi trước verify (như admin-route)
it("401 without a token on every route")                            // 6 handler → 401 UNAUTHENTICATED, no-store
it("400 INVALID_INPUT for bad dates", ...)                          // ?today=2026-02-30, ?today=hom-nay, /days?to= thiếu
it("400 INVALID_INPUT for a missing uid or a non-JSON body")
it("POST /api/friends checks attempts before adding", ...)          // checkAddAttempt gọi trước addFriend; khi nó ném RATE_LIMITED → 429, addFriend không được gọi
it("maps FriendsError codes to status and Vietnamese message", ...) // CODE_NOT_FOUND → 404 "Không tìm thấy mã này. Hãy kiểm tra lại."; NOT_FRIEND → 404; LIMIT_REACHED → 409
it("500 SERVER_ERROR when admin is unavailable or work throws a plain Error")
it("logs route, code and duration but no uid, name or code", ...)   // console.info gọi đúng 1 lần; chuỗi log không chứa "u1", tên, mã gửi lên
it("passes today, uid and to through", ...)                         // getOverview(db, "u1", "2026-12-09"); getFriendDays(db, "u1", "f1", "2026-12-09")
```

- [ ] **Step 2:** `npx vitest run tests/friends-route.test.ts` → FAIL.
- [ ] **Step 3: Implement** `friends-http.ts` và 4 file route (Node.js runtime mặc định; đọc tài liệu route handler trong `node_modules/next/dist/docs/` trước).
- [ ] **Step 4:** test → PASS; `npm run typecheck && npm run lint && npm test && npm run build` → PASS (build bắt lỗi prerender route).
- [ ] **Step 5: Commit** `feat: add friends API routes`

---

### Task 4: Client API module

**Files:**
- Create: `src/lib/friends-client.ts`
- Test: `tests/friends-client.test.ts` (mock `fetch` bằng `vi.stubGlobal`, `TokenGetter` giả)

**Interfaces:**
- Consumes: `currentUserToken`, `TokenGetter` (`src/lib/api-client.ts`); Task 1 types.
- Produces:
  - `class FriendsClientError extends Error { code: FriendsErrorCode | "NETWORK" }`
  - `fetchFriends(today: DateKey, getToken?): Promise<FriendsOverview>`
  - `saveDisplayName(displayName: string, getToken?): Promise<{ displayName: string; code: string }>`
  - `rotateFriendCode(getToken?): Promise<{ displayName: string; code: string }>`
  - `addFriendByCode(code: string, getToken?): Promise<{ uid: string; displayName: string }>`
  - `removeFriend(uid: string, getToken?): Promise<void>`
  - `fetchFriendDays(uid: string, to: DateKey, getToken?): Promise<FriendDaysResponse>`
  - `friendsErrorMessage(err: unknown): string` — `FRIENDS_ERROR_MESSAGE[code]`, lỗi lạ → thông điệp `SERVER_ERROR`.

Cơ chế như `src/lib/admin-client.ts`: 401 → lấy token với `forceRefresh=true` và thử lại đúng một lần; `fetch` ném → `NETWORK`; mã lạ trong body → `SERVER_ERROR`. `uid` trong query qua `encodeURIComponent`.

- [ ] **Step 1: Write failing tests:** gửi đúng method/URL/body/header (`addFriendByCode("abc-234")` → `POST /api/friends` body `{"code":"abc-234"}` — chuẩn hóa để server làm); 401 rồi 200 → thành công, getToken gọi `(false)` rồi `(true)`; 401 hai lần → `UNAUTHENTICATED`; fetch ném → `NETWORK`; body `{ error: { code: "CODE_NOT_FOUND" } }` → `code === "CODE_NOT_FOUND"`; `friendsErrorMessage(new Error())` → "Có lỗi xảy ra. Hãy thử lại."
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS + typecheck/lint/test.
- [ ] **Step 5: Commit** `feat: add friends API client`

---

### Task 5: Invite links survive sign-in and onboarding

**Files:**
- Create: `src/lib/pending-invite.ts`
- Modify: `src/components/auth/AppGate.tsx`
- Test: `tests/pending-invite.test.ts`

**Interfaces:**
- Consumes: `normalizeFriendCode` (Task 1).
- Produces:
  - `PENDING_INVITE_KEY = "mealmeal:pendingInvite"`
  - `rememberInvite(pathname: string, search: string, storage?: Storage): void` — chỉ khi `pathname === "/friends"` và `code` trong `search` chuẩn hóa được; lưu mã đã chuẩn hóa.
  - `takeInvite(storage?: Storage): string | null` — đọc rồi xóa.
  - `clearInvite(storage?: Storage): void`
  - Mặc định `storage` là `window.sessionStorage`; mọi lỗi truy cập storage nuốt im (trả `null`).

Trong `AppGate`: một `useEffect` chạy mỗi khi `pathname` đổi gọi `rememberInvite(pathname, window.location.search)` — **trước** mọi `router.replace` của cổng (đặt effect này lên đầu component, trước effect chuyển hướng; effect chạy theo thứ tự khai báo). Thêm một component bên trong `GoalCheck` (chỉ render khi đã qua mọi cổng): nếu `pathname !== "/friends"` thì `takeInvite()` và có mã → `router.replace(\`/friends?code=${code}\`)`.

- [ ] **Step 1: Write failing tests** (storage giả bằng `Map`):

```ts
rememberInvite("/friends", "?code=abc-234", s);  expect(s.getItem(KEY)).toBe("ABC234");
rememberInvite("/friends", "?code=bad", s2);     expect(s2.getItem(KEY)).toBeNull();
rememberInvite("/", "?code=ABC234", s3);         expect(s3.getItem(KEY)).toBeNull();
expect(takeInvite(s)).toBe("ABC234"); expect(takeInvite(s)).toBeNull();
expect(takeInvite(throwingStorage)).toBeNull();
```

- [ ] **Step 2:** FAIL. **Step 3:** implement + AppGate. **Step 4:** PASS + typecheck/lint/test. (Luồng thật được E2E ở Task 8.)
- [ ] **Step 5: Commit** `feat: keep friend invite codes through sign-in`

---

### Task 6: `/friends` page and home entry

**Files:**
- Create: `src/app/friends/page.tsx`, `src/components/friends/FriendsScreen.tsx`, `src/components/friends/FriendRow.tsx`
- Modify: `src/app/page.tsx` (nút "Bạn bè" bên trái nút "Mục tiêu", cùng class `inline-flex size-11 …`, icon hai người SVG nội tuyến), `src/lib/format.ts` (`formatFriendDayLabel`)
- Test: `tests/format.test.ts` (thêm case)

**Interfaces:**
- Consumes: Task 4 client, Task 5 `clearInvite`, Task 1 `formatFriendCode`/`normalizeFriendCode`, `dayStatus`, `DayCircle`, `PageHeader`, `ConfirmDialog`, `ErrorNote`, `Button`, `INPUT_CLASS`, `todayKey`.
- Produces:
  - `formatFriendDayLabel(k: DateKey, today: DateKey): string` — `today` → "Hôm nay", `addDays(today,-1)` → "Hôm qua", còn lại `${WEEKDAY_SHORT[thứ Hai-first]}, dd/MM` ví dụ `"T2, 07/12"`, Chủ Nhật `"CN, 06/12"`.
  - `FriendRow({ friend, href, label? })` — dùng lại ở Task 7 cho một dòng ngày: vòng `DayCircle` + văn bản kcal theo §7.2.
  - `friendStatus(day: FriendDay): DayStatus` (export từ `FriendRow.tsx`) — có `target` và `mode` thì `dayStatus({ mealCount, consumed, target, mode })`, không thì `{ kind: "empty", fill: 0, consumed, target: 0, delta: 0 }`.

Hành vi, chữ và bố cục đúng §7.2 (hai trạng thái chưa/có hồ sơ, sửa tên, chia sẻ, đổi mã + `ConfirmDialog`, thêm bạn với `?code=` điền sẵn và `clearInvite()`, danh sách hôm nay, Tải lại, skeleton, lỗi + Thử lại). `page.tsx` bọc `<Suspense>` vì `FriendsScreen` dùng `useSearchParams`. `today` lấy bằng `todayKey()` trong effect phía client.

- [ ] **Step 1: Write failing tests** cho `formatFriendDayLabel`:

```ts
expect(formatFriendDayLabel("2026-12-09", "2026-12-09")).toBe("Hôm nay");
expect(formatFriendDayLabel("2026-12-08", "2026-12-09")).toBe("Hôm qua");
expect(formatFriendDayLabel("2026-12-07", "2026-12-09")).toBe("T2, 07/12");
expect(formatFriendDayLabel("2026-12-06", "2026-12-09")).toBe("CN, 06/12");
expect(formatFriendDayLabel("2026-11-30", "2026-12-09")).toBe("T2, 30/11");
```

- [ ] **Step 2:** FAIL. **Step 3:** implement format helper, components, page, home button.
- [ ] **Step 4:** typecheck/lint/test → PASS; `npm run dev`, mở `/friends` ở 360px, kiểm không tràn ngang và mọi nút ≥ 44px (DevTools).
- [ ] **Step 5: Commit** `feat: add friends page`

---

### Task 7: `/friends/view` page

**Files:**
- Create: `src/app/friends/view/page.tsx`, `src/components/friends/FriendDaysScreen.tsx`

**Interfaces:**
- Consumes: `fetchFriendDays`, `removeFriend`, `friendsErrorMessage` (Task 4); `FriendRow`, `friendStatus`, `formatFriendDayLabel` (Task 6); `ConfirmDialog`, `PageHeader`.

Hành vi đúng §7.3: tiêu đề = tên bạn (đang tải: "Bạn bè"), `backHref="/friends"`; 30 dòng với nhãn `formatFriendDayLabel`, `mealCount == 0` → "—"; chú thích "Số liệu do AI ước tính và người dùng tự ghi."; Hủy kết bạn qua `ConfirmDialog` ("Hủy kết bạn với {tên}? Hai bạn sẽ không xem được calories của nhau nữa.") rồi `router.replace("/friends")`; `NOT_FRIEND` → "Hai bạn không còn là bạn bè." + nút "Về danh sách bạn bè"; thiếu `uid` → `router.replace("/friends")`. Bọc `<Suspense>`.

- [ ] **Step 1:** implement (hành vi được E2E ở Task 8).
- [ ] **Step 2:** typecheck/lint/test/build → PASS; kiểm 360px như Task 6.
- [ ] **Step 3: Commit** `feat: add friend detail page`

---

### Task 8: End-to-end test and docs

**Files:**
- Create: `e2e/friends.spec.ts`
- Modify: `AGENTS.md`, `README.md`, `docs/superpowers/specs/2026-11-17-mealmeal-sync-design.md` (§5.5 ghi chú) — nội dung đúng spec §12.

**Interfaces:**
- Consumes: `signIn`, `onboard`, `addMeal`, `uniqueEmail`, `trackErrors`, `ANALYSIS` (`e2e/helpers.ts`; `ANALYSIS` tổng 500 kcal).

E2E dùng hai `browser.newContext()` (A và B). `playwright.config.ts` đã chạy app với `FIRESTORE_EMULATOR_HOST`/`FIREBASE_AUTH_EMULATOR_HOST` và project `demo-…`, nên Admin SDK trong route tự nói chuyện với emulator; không cần cấu hình thêm.

- [ ] **Step 1: Write the test**

```ts
test("friends see each other's daily calories and goal", async ({ browser }) => {
  // A: signIn + onboard → bấm "Bạn bè" trên trang chủ → điền "Tên hiển thị" = "An" → "Tiếp tục"
  //    đọc mã hiển thị /^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/
  // B (context mới, CHƯA đăng nhập): goto(`/friends?code=${codeWithoutDash}`) → signIn → onboard
  //    → tự tới /friends; điền tên "Bình" → ô "Mã kết bạn" có giá trị `${code}` dạng XXX-XXX → "Thêm"
  //    → thấy "Đã kết bạn với An"; thấy dòng "An"
  // B: addMeal (ANALYSIS, 500 kcal) hôm nay
  // A: goto /friends → thấy "Bình" và "500 / 2.000 kcal" (mục tiêu onboard của helper là 2.000)
  // A: bấm "Bình" → /friends/view, tiêu đề "Bình", dòng "Hôm nay" có "500 / 2.000", 30 dòng ngày
  // A: "Hủy kết bạn" → xác nhận → về /friends, thấy "Chưa có bạn bè."
  // B: reload /friends → không còn "An"
  // A: nhập mã của chính A → thấy "Đây là mã của chính bạn."
  // trackErrors trống ở cả hai trang
});
```

- [ ] **Step 2:** `npx playwright test e2e/friends.spec.ts` → PASS (chạy sau Task 7 nên không có bước FAIL riêng).
- [ ] **Step 3:** sửa `AGENTS.md` (dòng spec/plan mới ở đầu; dòng "Server không lưu…" theo spec §12), `README.md` (bước deploy rules §9 + mô tả ngắn), sync spec §5.5.
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm test && npm run test:rules && npm run e2e` → PASS.
- [ ] **Step 5: Commit** `feat: add friends e2e test and docs`

Sau khi merge: chủ dự án chạy `firebase deploy --only firestore:rules` (hoặc dán rules vào console) **trước** khi deploy Vercel.
