# Friend Meals Sharing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each user can turn on "Cho bạn bè xem món ăn" (off by default); friends then see that user's meals (time, title, item name, grams, kcal) on `/friends/view`.

**Architecture:** One boolean `shareMeals` on the server-only `social/{uid}` document, written by a new route `PUT /api/friends/me/sharing`. `getFriendDays` reuses the 30-day meals query it already runs and, only when the friend's `shareMeals === true`, adds a `meals` map built by a pure function in `src/lib/friend-days.ts`. No `firestore.rules` change.

**Tech Stack:** Next.js route handlers, firebase-admin, React client components, Vitest, Firestore emulator, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-mealmeal-friend-meals-design.md` (builds on `docs/superpowers/specs/2026-12-09-mealmeal-friends-design.md`).

## Global Constraints

- All UI text Vietnamese; identifiers and commit messages English.
- Numbers through `formatInt` / `formatGrams` (`src/lib/format.ts`), `tabular-nums`; server returns kcal unrounded.
- kcal only through `itemNutrients` / `mealNutrients` (`src/lib/nutrition.ts`).
- Tap targets ≥ 44×44px; no horizontal overflow at 360px.
- Server never logs uid, names, meal titles or the toggle value; the log line stays `friends <route> <code> <ms>ms`.
- `firestore.rules` must not change; no new env vars.
- Lint forbids setState inside effects: keep the existing nonce/result pattern.
- Each task ends with `npm run typecheck && npm run lint && npm test` passing, then a commit.

## Review Focus

- A stored `shareMeals` of `"yes"`, `1` or missing must read as off: owner sees switch off, friends get no `meals` key (Task 2 emulator test).
- Meal documents with broken items or a non-string `title`/`time`/`name`: dropped/blanked, and the day's meal kcal still sums to `consumed` (Task 1 unit test).
- A meal with only broken items still counts in `mealCount`, so it must still appear in `meals` with `items: []`, `kcal: 0` (Task 1 unit test).
- Rapid double tap on the switch while a save is pending: only one request; value flips only on success (Task 4: button `disabled` while busy).
- Renaming or rotating the code after the toggle is on must not reset the switch in the UI (Task 4: client keeps `shareMeals` when applying `{displayName, code}`).

---

### Task 1: Types and meal builder

**Files:**
- Modify: `src/lib/friends-types.ts`, `src/lib/friend-days.ts`
- Test: `tests/friend-days.test.ts`

**Interfaces:**
- Produces in `friends-types.ts`:
  ```ts
  export type FriendMealItem = { name: string; grams: number; kcal: number };
  export type FriendMeal = { time: string; title: string; kcal: number; items: FriendMealItem[] };
  export type FriendsOverview = { me: { displayName: string; code: string; shareMeals: boolean } | null; friends: ... };
  export type FriendDaysResponse = { uid: string; displayName: string; sharesMeals: boolean; days: FriendDay[]; meals?: Record<DateKey, FriendMeal[]> };
  ```
- Produces in `friend-days.ts`: `export function friendMeals(meals: unknown[], to: DateKey, count: number): Record<DateKey, FriendMeal[]>`. It covers the same `count` days ending at `to` as `friendDayRange`, and only those days that have ≥1 meal get a key.

- [ ] **Step 1: Write failing tests** in `tests/friend-days.test.ts`. Use the existing `item(grams, kcal100)` helper, extended with an optional name.
  - `friendMeals groups by day, sorts by time, empty time last`: input meals on 2026-12-09 with times `"12:10"`, `""`, `"07:30"` and titles. Expect keys `["2026-12-09"]` only, times `["07:30","12:10",""]`, and that a meal on `2026-11-01` (outside the 30 days up to 2026-12-09) is absent.
  - `friendMeals drops broken items and blanks bad fields`:
    - input: a meal `{date, time: 730, title: 5, items: [item(100,300) with name 7, {grams:"x"}, null]}`;
    - expect `{time:"", title:"", kcal:300, items:[{name:"",grams:100,kcal:300}]}`;
    - also: a meal with only broken items shows up with `items: []` and `kcal: 0`;
    - also: `time: "7:30"` → `""`.
  - `friendMeals kcal matches consumed`: for the module's `meals` fixture plus a meal with a broken item, `sum(friendMeals(...)[d].map(m=>m.kcal))` `toBeCloseTo(friendDay(...).consumed, 9)` for each date.
  - `friendMeals returns only allowed keys`: `Object.keys(meal).sort()` equals `["items","kcal","time","title"]`, and `Object.keys(item).sort()` equals `["grams","kcal","name"]`, even when the input has `id, description, notes, hasPhoto, confidence, source, per100`.
- [ ] **Step 2:** `npx vitest run tests/friend-days.test.ts` → FAIL (`friendMeals` not exported).
- [ ] **Step 3: Implement.**
  - Reuse `validItems`. Item kcal = `itemNutrients(it).kcal`; meal kcal = `mealNutrients({ items: valid }).kcal`. Use the same zeroed-macro mapping as `friendDay`, or pass items straight in; only kcal is read.
  - `time` must match `/^\d{2}:\d{2}$/`.
  - Sort with a stable sort: non-empty times ascending by string compare, empty times after them.
  - Update the types. `FriendsOverview.me` and `FriendDaysResponse` change shape, so fix the type errors in server code by returning `shareMeals: false` / `sharesMeals: false` placeholders; Task 2 makes them real.
- [ ] **Step 4:** run tests → PASS; `npm run typecheck && npm run lint && npm test`.
- [ ] **Step 5:** `git commit -m "feat: build friend meal lists"`

### Task 2: Server functions

**Files:**
- Modify: `src/lib/server/friends.ts`
- Test: `tests-rules/friends.test.ts` (emulator; run with `npm run test:rules`)

**Interfaces:**
- Consumes: `friendMeals` from Task 1.
- Produces:
  - `export async function setShareMeals(db: Firestore, uid: string, shareMeals: boolean): Promise<{ shareMeals: boolean }>`. It throws `FriendsError("NO_PROFILE")` when `social/{uid}` is missing. It updates `{ shareMeals, updatedAt: serverTimestamp }`, in a transaction or as a single `update` whose not-found case is caught and mapped to NO_PROFILE.
  - `getOverview` returns `me.shareMeals = me.get("shareMeals") === true`.
  - `getFriendDays` returns `sharesMeals = profile.get("shareMeals") === true`. When that is true it spreads in `meals: friendMeals(docs, to, FRIEND_DAYS)`; otherwise the object has no `meals` key at all (not `undefined`).

- [ ] **Step 1: Write failing emulator tests:**
  - `new profile has shareMeals false`: `saveDisplayName`, then `getOverview(...).me.shareMeals === false`.
  - `setShareMeals toggles and overview reflects it`: set it to true, then check the overview is `true`; set it to false, then check it is `false`.
  - `setShareMeals without profile → NO_PROFILE` (`rejectsWith`).
  - `getFriendDays hides meals unless friend shares`. Setup:
    - befriend A and B (the existing helper pattern);
    - write `users/{B}/meals/m1` = `{date: TODAY, time:"07:30", title:"Bữa sáng", description:"secret", notes:"n", items:[{id:"i", name:"Phở", grams:200, per100:{kcal:100,carbs:0,protein:0,fat:0,fiber:0}}]}`.

    Expectations:
    - Before sharing: `sharesMeals === false` and `"meals" in res` is false.
    - Set `social/{B}.shareMeals = "yes"` directly via db: still false, with no key.
    - After `setShareMeals(B, true)`: `res.meals[TODAY]` equals `[{time:"07:30", title:"Bữa sáng", kcal:200, items:[{name:"Phở", grams:200, kcal:200}]}]` (`toEqual`), and `JSON.stringify(res)` does not contain `"secret"`.
- [ ] **Step 2:** `npm run test:rules` → new tests FAIL.
- [ ] **Step 3:** Implement per Interfaces.
- [ ] **Step 4:** `npm run test:rules` → PASS; `npm run typecheck && npm run lint && npm test`.
- [ ] **Step 5:** `git commit -m "feat: store meal sharing switch and return shared meals"`

### Task 3: Route and client

**Files:**
- Create: `src/app/api/friends/me/sharing/route.ts`
- Modify: `src/lib/server/friends-http.ts`, `src/lib/friends-client.ts`
- Test: `tests/friends-route.test.ts`, `tests/friends-client.test.ts`

**Interfaces:**
- Consumes: `setShareMeals` from Task 2.
- Produces:
  - `export async function bodyBoolean(req: Request, field: string): Promise<boolean>` in `friends-http.ts`. It throws `INVALID_INPUT` on bad JSON or a non-boolean value. Refactor `bodyString` and `bodyBoolean` to share a private `bodyField(req, field): Promise<unknown>`.
  - The route exports `PUT` = `handleFriends("sharing", req, async ({uid, db}) => setShareMeals(db, uid, await bodyBoolean(req, "shareMeals")))`.
  - Client: `export function setShareMeals(shareMeals: boolean, getToken: TokenGetter = currentUserToken): Promise<{ shareMeals: boolean }>`. It sends `PUT /api/friends/me/sharing` with `json: { shareMeals }`.

- [ ] **Step 1: Failing tests.**
  - Route test: add `setShareMeals: vi.fn()` to the mocks and the module mock, then import `PUT as PUT_SHARING`.
    - Bodies `{}`, `{shareMeals:"true"}`, `{shareMeals:1}` and the raw body `"not json"` → status 400, `error.code === "INVALID_INPUT"`, and the mock is not called.
    - `{shareMeals:true}` → 200 `{shareMeals:true}`, with the mock called as `(db, uid, true)`.
    - Without a token → 401.
    - The mock throwing `new FriendsError("NO_PROFILE")` → 409.
    - The `console.info` spy is called with a line matching `/^friends sharing OK \d+ms$/` that does not contain the uid.
  - Client test: `setShareMeals(true, token)` → fetch called with `/api/friends/me/sharing`, method `PUT`, body `{"shareMeals":true}`. Follow the existing client test pattern.
- [ ] **Step 2:** `npx vitest run tests/friends-route.test.ts tests/friends-client.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** PASS, then `npm run typecheck && npm run lint && npm test`.
- [ ] **Step 5:** `git commit -m "feat: add meal sharing route"`

### Task 4: `/friends` switch

**Files:**
- Modify: `src/components/friends/FriendsScreen.tsx`
- Create (optional): `src/components/friends/ShareMealsSwitch.tsx`

**Interfaces:**
- Consumes: `setShareMeals` (client) from Task 3; `FriendsOverview.me.shareMeals`.

Behavior (spec §5.1):
- **Where:** in the profile block, below the code buttons, and only when `me != null`.
- **Markup:** `<button type="button" role="switch" aria-checked={value} aria-busy={saving} disabled={saving}>`.
  - Visible label "Cho bạn bè xem món ăn".
  - The whole row is the button, `min-h-11` or more.
- **Description** (`text-xs text-muted`): "Bạn bè sẽ thấy giờ ăn, tên món, gram và kcal từng món. Không thấy ảnh hay ghi chú."
- **On click:** call `setShareMeals(!value)`. On success, set the local value from the response. On error, keep the old value and show `friendsErrorMessage(err)` under the switch with `role="alert"`. Clear the error on the next click.
- **Keep the value on rename and code rotation:** wherever the screen applies a `{displayName, code}` result to `me`, merge it so `shareMeals` is kept (`{...me, ...profile}`).

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test` pass. Run `npm run dev` with the emulator, or rely on Task 6 e2e, to check behavior.
- [ ] **Step 3:** `git commit -m "feat: add meal sharing switch to friends page"`

### Task 5: `/friends/view` meals

**Files:**
- Modify: `src/components/friends/FriendDaysScreen.tsx`
- Create: `src/components/friends/FriendMealList.tsx`

**Interfaces:**
- Consumes: `FriendDaysResponse.sharesMeals`, `.meals`, and `FriendRow` / `friendStatus` from `FriendRow.tsx`.
- Produces: `FriendMealList({ meals }: { meals: FriendMeal[] })`.

Behavior (spec §5.2):
- **Note when the friend does not share:** if `sharesMeals` is false, render `<p className="text-xs text-muted px-4">{displayName} chưa bật cho bạn bè xem món ăn.</p>` directly under the "30 ngày gần nhất" heading. Rows stay plain `FriendRow`.
- **Day rows that have meals:** when `meals?.[day.date]` exists, the row is a `<button type="button" aria-expanded aria-controls>`. It reuses the `FriendRow` look: circle, label, kcal text, `min-h-12`, and a chevron that rotates when open.
  - Simplest is to add an optional `onToggle?: () => void; expanded?: boolean` prop to `FriendRow` that renders a `<button>` instead of `<div>`.
  - Below an open row, show `FriendMealList`.
- **Open state:** `Set<DateKey>`, stored inside the result object or reset by keying on `result.nonce`, so reload or "Thử lại" closes everything without setState in an effect.
- **`FriendMealList` content:**
  - **Meal header:** `time` (omitted if empty) and `title || "Bữa ăn"` on the left; `${formatInt(kcal)} kcal` on the right, with `tabular-nums`.
  - **Item rows:** `${name || "Món ăn"} · ${formatGrams(grams)} g` with `min-w-0 break-words` (no truncate); `formatInt(kcal)` on the right.
  - **Indent and background:** indent with `pl-12` or similar, and use a light background so it reads as nested.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test` pass.
- [ ] **Step 3:** `git commit -m "feat: show shared meals on friend detail page"`

### Task 6: E2E and docs

**Files:**
- Modify: `e2e/friends.spec.ts`, `docs/superpowers/specs/2026-12-09-mealmeal-friends-design.md`, `AGENTS.md`, `README.md`

- [ ] **Step 1: Extend test 1 in `e2e/friends.spec.ts`:**
  - **Before B shares:** after A opens B's detail page and before unfriending, expect the text "Bình chưa bật cho bạn bè xem món ăn." to be visible, and no button with `aria-expanded` to exist.
  - **B turns the switch on:** B goes to `/friends`, expects `getByRole("switch", {name: /Cho bạn bè xem món ăn/})` with `aria-checked="false"`, clicks it, and expects `aria-checked="true"`.
  - **A sees the meal:** A reloads the detail page; the "chưa bật" text is gone. A clicks the "Hôm nay" row button (`aria-expanded="false"`) and expects it to become `"true"`.
    - Expect B's meal title "Cơm gà", or whatever the existing `addMeal` writes, and its item name to be visible.
    - Run `checkNarrowLayout(page)` while the day is open.
  - **Fill in the item name:** read the `addMeal` helper to learn the exact title and item name it writes, and assert those.
- [ ] **Step 2:** `npm run e2e` → PASS.
- [ ] **Step 3: Docs** (spec §8):
  - **Friends spec:** in §1, §2.2 and §2.3, add a one-line pointer: "Món ăn hiện cho bạn bè khi chủ tài khoản bật công tắc, xem `docs/superpowers/specs/2026-12-10-mealmeal-friend-meals-design.md`."
  - **`AGENTS.md`:**
    - add the line "Spec chia sẻ món ăn: … ; plan: …";
    - in the "Server chỉ lưu…" line, change the `social` part to "tên hiển thị tự đặt, công tắc chia sẻ món ăn, mã kết bạn, …".
  - **`README.md`**, Friends section: one sentence about the switch, plus "Phát hành tính năng này không cần deploy rules."
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm test` pass; `git diff main --stat -- firestore.rules` is empty.
- [ ] **Step 5:** `git commit -m "test: cover meal sharing end to end; docs"`
